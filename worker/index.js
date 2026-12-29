import {seaViewPose} from '../src/world/sea-view.js';
import {SEA_VERSION,SEA_WIDTH,FLAT_ISLETS,nearestSeaX,nearestSeaY} from '../src/world/flat-layout.js';
import {nearbyCell, validNearbyCell, nearbyIndex, nearbyPoses} from '../src/multiplayer/nearby.js';
import {placeRigid,seaCentreY,unplaceRigid} from '../src/world/rigid.js';
import {reframeIslet} from '../src/world/islet-placement.js';
import {ISLETS} from '../src/world/islets.js';
import {mapOf} from '../src/world/island-maps.js';
import {BOG_ISLAND,bogLandingNotice} from '../src/features/bog-combat/entry.js';
import {getPlayerKarma} from '../src/features/bog-combat/karma.js';
import {LiveBogRoom} from './bog-room.js';
import {DURATIONS, playEmote, playSailEmote, SAIL_EMOTES, startJump, JUMP_SLACK, separateActors, setWalkDestination, walkStep, atMuseumDoor} from '../src/gameplay/player-motion.js';
import {chatText} from '../src/multiplayer/chat.js';
import {FRIEND_RADIUS} from '../src/multiplayer/friends.js';
import {migrateSeaPosition, islandFor, harborOf, boatSpots, boatRoom, freeBoatPosition, refusedLandingPosition, createBoats, near, canSail, setSailDestination, sailStep, crossIsland, boardingPoint, dockingSpot, HARBOR_ONLY, landingApproach, parkedBoatPosition, parkFleetBoat, placeFleetBoatHome, navOf, canWalkTo} from '../src/gameplay/islands.js';
import {randomOutfit, validOutfit} from '../src/gameplay/outfits.js';
import {pickSpawnIsland,pickWorldSpawn} from '../src/gameplay/world-spawn.js';
import {BEHIND_STEPS, sliding} from '../src/gameplay/rink-slide.js';
import {RoomKarma} from './karma.js';
import {atTeleporter, TELEPORTERS, teleportPrice} from '../src/gameplay/teleport.js';

const STARGAZER_LIMIT = 5000;
const TEST_LOGIN = /^test-[0-9a-f]{8}$/;
const RESUME_MS = 30_000;
const BOAT_RETURN_MS = 6 * 60 * 60 * 1000;
export const BOAT_RETURN_RETRY_MS = 60_000;
const CHECKPOINT_MS = 1_000;
const PRESENCE_UPDATE_MS = 100;
const GLOBE_UPDATE_MS = 500;
const FAR_POSITION_INTERVAL_MS = 1000;
const SOCKET_COMMAND_BURST = 300;
const SOCKET_COMMANDS_PER_SECOND = 240;
// A held key is sent again every 100 ms. One lost packet can hold the line up for half a second; that is not a key let go.
const INPUT_TIMEOUT_MS = 800;
const DESTINATION_MS = 400;
const TICK_MS = 50, TICK_STEPS = 3;   // walking steps of 1/60 s in one tick
// After a short hold-up the room runs the ticks it missed, this close together. A longer one is not made up for.
const CATCH_UP_GAP_MS = 10, CATCH_UP_MS = 150;
const SESSION_MS = 7 * 24 * 60 * 60 * 1000;
const FLOW_MS = 10 * 60 * 1000;
const ZERO = {x:0,y:0};

function takeCommandToken(info, now) {
  info.tokens = Math.min(SOCKET_COMMAND_BURST, info.tokens + (now - info.tokenTime) * SOCKET_COMMANDS_PER_SECOND / 1000);
  info.tokenTime = now;
  if (info.tokens < 1) return false;
  info.tokens--;
  return true;
}

function validMovementInput(command) {
  return [-1, 0, 1].includes(command.x) && [-1, 0, 1].includes(command.y);
}

function reply(data, status = 200) {
  return Response.json(data, {status, headers:{'Cache-Control':'no-store'}});
}

function publicPose(actor) {
  const {id,x,y,turn,travel,action,emoteVersion,outfit,jumpLeft=0,islandId='home',mode='walking',boatId=null,exitLocked=false} = actor;
  return {id,x,y,turn,travel,action,emoteVersion,outfit,jumpLeft,islandId,mode,boatId,exitLocked,karma:actor.karma??0,
    ice:mode==='walking'?actor.ice??null:null,reducedMotion:actor.reducedMotion===true};
}
// Persist the chart version privately; wire poses keep their existing public shape.
const savedPose=actor=>({...publicPose(actor),seaVersion:actor.seaVersion??SEA_VERSION});
// a built boat's owner is an account id: clients only learn which boats are theirs (from their own self block)
const ghostBoat = boat => Boolean(boat.occupant && Number.isFinite(boat.unattendedAt));
function wireBoat({owner, ownershipVersion, buildRevision, unattendedAt, returnRetryAt, retireOnReturn, ...boat}) {
  return owner ? {...boat, built:true} : boat;
}
const r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
export function wirePose(actor) {
  const pose = publicPose(actor);
  if (pose.ice) pose.ice={phase:pose.ice.phase,elapsed:pose.ice.elapsed};
  pose.x = r2(pose.x); pose.y = r2(pose.y); pose.turn = r3(pose.turn); pose.travel = r2(pose.travel); pose.jumpLeft = r3(pose.jumpLeft);
  return pose;
}
function recoverIsland(actor) {
  if (actor && !islandFor(actor.islandId)) {
    const [x,y] = mapOf('home').world.zones.plaza.spawn;
    Object.assign(actor,{islandId:'home',mode:'walking',boatId:null,x,y,turn:0,path:[],
      sailTarget:null,sailRoute:null,docking:false,exitLocked:false,heading:null,pace:0});
  }
  if(actor)migrateSeaPosition(actor);
  return actor;
}
export class IslandRoom {
  getPlayerKarma(actor,account) {
    if(!actor||!account)return 0;
    actor.karma=this.karma.balance(account);
    return getPlayerKarma(actor);
  }

  allowLanding(socket,info,islandId) {
    const text=bogLandingNotice(islandId,this.getPlayerKarma(info.actor,info.account));
    if(!text)return true;
    info.landing=null;
    const waiting=refusedLandingPosition(info.actor,islandId,this.boats);
    if(waiting){
      Object.assign(info.actor,waiting,{travel:0});
      const boat=this.boats.find(b=>b.id===info.actor.boatId && b.occupant===info.actor.id);
      if(boat)Object.assign(boat,waiting);
    }
    Object.assign(info.actor,{docking:false,sailTarget:null,sailRoute:null});
    info.input=ZERO;
    if(Date.now()-(info.karmaNoticeAt??-Infinity)>3000){
      this.send(socket,{type:'travel-notice',text});info.karmaNoticeAt=Date.now();
    }
    return false;
  }
  chargeBogLanding(socket,info,islandId){
    if(islandId!==BOG_ISLAND)return true;
    if(!this.karma.beginBogEntry(info.account))return this.allowLanding(socket,info,islandId);
    info.actor.karma=this.karma.balance(info.account);
    return true;
  }
  teleport(socket, info, command) {
    const {actor, account} = info;
    const destination = command.destination;
    const machine = TELEPORTERS.get(destination);
    if (!account || command.islandId !== actor.islandId ||
        !atTeleporter(actor,this.navFor(actor.islandId))) return 'Walk up to the teleporter first.';
    if (actor.islandId === BOG_ISLAND &&
        [...(this.bog?.members.values() ?? [])].some(member => member.account === account && member.team)) {
      return 'Return to the island before using the teleporter.';
    }
    if (!machine || destination === actor.islandId) return 'Choose another island.';
    const arrival = {islandId:destination,...machine.arrival,mode:'walking',turn:0,
      boatId:null,path:[],travel:0,pace:0,heading:null,sailTarget:null,sailRoute:null,
      dockTarget:null,docking:false,exitLocked:false,ice:null,jumpLeft:0,action:0,until:0};
    if (!this.standable(arrival)) return 'That teleporter is unavailable.';
    const fare = teleportPrice(destination);
    if (this.karma.balance(account) < fare) return `You need ${fare} golden feathers for that trip.`;
    const before = this.simulation && {actor:structuredClone(actor)};
    let balance = actor.karma;
    if (!this.simulation) {
      const pose = JSON.stringify(savedPose({...actor,...arrival,karma:this.karma.balance(account)-fare}));
      try {
        balance = this.karma.payTeleport(account,actor.islandId,destination,() => {
          this.sql.exec('INSERT OR REPLACE INTO room_checkpoints VALUES(?,?,?)',account,info.digest,pose);
          this.sql.exec('DELETE FROM resumes WHERE account=?',account);
        });
      } catch (error) {
        console.error('Teleport transaction failed',error);
        return 'The teleporter is unavailable. Try again.';
      }
      if (balance === null) return `You need ${fare} golden feathers for that trip.`;
      this.savedCheckpointRows.set(account,{digest:info.digest,pose});
    }
    Object.assign(actor,arrival,{karma:balance});
    Object.assign(info,{islandId:destination,boarding:null,landing:null,input:ZERO,inputExpires:0,throttled:null});
    if (this.simulation) this.transferIfNeeded(socket,info,null,before,fare);
    return null;
  }
  constructor(ctx, bindings, simulation = null, inactiveWorld = false) {
    this.simulation = simulation;
    this.ctx = ctx;
    this.sql = ctx.storage.sql;
    this.connections = new Map();
    this.globeSubscribers = new Set();
    this.tickCount = 0;
    this.epoch = crypto.randomUUID();
    this.sql.exec(`CREATE TABLE IF NOT EXISTS flows (
      state TEXT PRIMARY KEY, verifier TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, account TEXT NOT NULL, login TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS resumes (
      account TEXT PRIMARY KEY, pose TEXT NOT NULL, expires INTEGER NOT NULL);`);
    if (!this.sql.exec('PRAGMA table_info(sessions)').toArray().some(column => column.name === 'can_play')) {
      this.sql.exec('ALTER TABLE sessions ADD COLUMN can_play INTEGER NOT NULL DEFAULT 0');
      this.sql.exec('DELETE FROM resumes');
    }
    if (!this.sql.exec('PRAGMA table_info(sessions)').toArray().some(column => column.name === 'github_token')) {
      this.sql.exec('ALTER TABLE sessions ADD COLUMN github_token TEXT');
    }
    this.sql.exec(`CREATE TABLE IF NOT EXISTS accounts (
      account TEXT PRIMARY KEY, login TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS friends (
      owner_account_id TEXT NOT NULL, friend_account_id TEXT NOT NULL, created_at INTEGER NOT NULL,
      PRIMARY KEY (owner_account_id, friend_account_id), CHECK (owner_account_id <> friend_account_id));`);
    this.sql.exec(`INSERT OR IGNORE INTO accounts (account,login)
      SELECT account,login FROM sessions WHERE expires>? ORDER BY expires DESC`, Date.now());
    this.migrateFriends();
    if (!this.sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='stargazers'").toArray().length) {
      this.sql.exec('CREATE TABLE stargazers (account TEXT PRIMARY KEY)');
      this.sql.exec('INSERT OR IGNORE INTO stargazers SELECT account FROM sessions WHERE can_play=1 AND expires>?', Date.now());
    }
    this.sql.exec('CREATE TABLE IF NOT EXISTS star_count (id INTEGER PRIMARY KEY, count INTEGER NOT NULL, checked INTEGER NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS outfits (account TEXT PRIMARY KEY, outfit TEXT NOT NULL)');
    this.sql.exec('CREATE TABLE IF NOT EXISTS boats (id INTEGER PRIMARY KEY, state TEXT NOT NULL)');
    const saved = this.sql.exec('SELECT state FROM boats WHERE id=1').toArray()[0];
    this.sql.exec('CREATE TABLE IF NOT EXISTS boat_states (id TEXT PRIMARY KEY, state TEXT NOT NULL)');
    const rows = this.sql.exec('SELECT id,state FROM boat_states').toArray();
    const boats = saved ? JSON.parse(saved.state) : rows.length ? rows.map(row => JSON.parse(row.state)) : simulation || inactiveWorld ? [] : createBoats();
    for(const boat of boats) {
      if(boat.seaVersion!==SEA_VERSION && islandFor(boat.islandId) && (boat.occupant||boat.parked)) {
        const pose={...boat,mode:'sailing'};migrateSeaPosition(pose);Object.assign(boat,{x:pose.x,y:pose.y});
        if(boat.landing){const landing={...boat.landing,islandId:boat.islandId,mode:'walking'};migrateSeaPosition(landing);boat.landing=near(pose,landing,420)?{x:landing.x,y:landing.y}:null;}
      }
      boat.seaVersion=SEA_VERSION;
    }
    this.boats = boats;
    // Restore pending water reservations before recovering or returning any boats.
    // Fresh and legacy rooms do not have the split simulation's incoming table.
    this.parkingReservations=new Map();
    if(simulation&&this.sql.exec("SELECT 1 FROM sqlite_master WHERE type='table' AND name='incoming'").toArray().length)
      for(const row of this.sql.exec('SELECT id,payload FROM incoming').toArray()){
        const data=JSON.parse(row.payload);
        if(data.parkingReserved)this.parkingReservations.set(row.id,data.boat);
      }
    this.savedBoatRows = new Map(saved ? [] : rows.map(row => [row.id, row.state]));
    this.sql.exec('CREATE TABLE IF NOT EXISTS room_checkpoints (account TEXT PRIMARY KEY, digest TEXT NOT NULL, pose TEXT NOT NULL)');
    this.savedCheckpointRows = new Map(this.sql.exec('SELECT account,digest,pose FROM room_checkpoints').toArray()
      .map(row => [row.account, row]));
    this.checkpointAt = 0;
    this.legacyBoats = Boolean(saved);
    for (const socket of inactiveWorld ? [] : ctx.getWebSockets()) {
      if (socket.readyState !== 1) continue;
      const info = socket.deserializeAttachment();
      if (!info) continue;
      if(info.bog)continue;
      const actor = recoverIsland(info.actor && this.session(info.digest)?.canPlay ? {islandId:'home',mode:'walking',boatId:null,...info.actor, action:0, travel:0, path:[], until:0,jumpLeft:0} : null);
      const login = info.login ?? (actor ? this.session(info.digest)?.login : null);
      const restored = {...info, actor, islandId:actor?.islandId ?? (islandFor(info.islandId) ? info.islandId : 'home'), login, input:ZERO, inputExpires:0, ackSteps:0, tokens:SOCKET_COMMAND_BURST, tokenTime:Date.now()};
      this.connections.set(socket, restored);
      if (restored.globeFeed && restored.globeSubscriptionId !== undefined) this.globeSubscribers.add(socket);
      this.recoverSailingPosition(actor);
      this.attach(socket, restored);
    }
    if (!inactiveWorld) {
      this.restoreCheckpoints(Date.now());
      this.reconcileBoats();
    }
    this.karma=new RoomKarma(this);
    for(const socket of inactiveWorld ? [] : ctx.getWebSockets()){
      const saved=socket.readyState===1&&socket.deserializeAttachment()?.bog;
      if(saved&&!(this.bog??=new LiveBogRoom(this)).open(socket,saved))socket.close(1008,'Bog visit ended');
    }
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping','pong'));
    this.updateGlobeTimer();
    ctx.waitUntil(this.scheduleExpiry());
  }

  navFor(islandId='home') { return navOf(islandId); }

  restoreCheckpoints(now) {
    // A reset can remove the sockets before webSocketClose gets a chance to save a resume.
    const live = new Set([...this.connections.values()].filter(info => info.actor).map(info => info.account));
    const orphaned = [...this.savedCheckpointRows.values()].filter(row => !live.has(row.account));
    if (!orphaned.length) return;
    const restore = () => {
      for (const row of orphaned) {
        const session = this.session(row.digest, now);
        if (this.simulation || session?.canPlay && session.account === row.account) {
          this.sql.exec('INSERT OR IGNORE INTO resumes VALUES(?,?,?)', row.account, row.pose, this.simulation ? Number.MAX_SAFE_INTEGER : now+RESUME_MS);
        }
        this.sql.exec('DELETE FROM room_checkpoints WHERE account=?', row.account);
      }
    };
    if (this.ctx.storage.transactionSync) this.ctx.storage.transactionSync(restore);
    else restore();
    for (const {account} of orphaned) this.savedCheckpointRows.delete(account);
  }

  saveBoats(now = Date.now(), departed = null) {
    // Commit sailing poses with their boats so a restart can't restore different versions of them.
    for(const boat of this.boats)boat.seaVersion=SEA_VERSION;
    const next = new Map(this.boats.map(boat => [String(boat.id), JSON.stringify(boat)]));
    const checkpoints = new Map();
    for (const {actor, account, digest, expires} of this.connections.values()) {
      if (actor && account && digest && expires > now) checkpoints.set(account, {digest, pose:JSON.stringify(savedPose(actor))});
    }
    const changedBoats = [...next].filter(([id, state]) => this.savedBoatRows.get(id) !== state);
    const removedBoats = [...this.savedBoatRows.keys()].filter(id => !next.has(id));
    const changedCheckpoints = [...checkpoints].filter(([account, row]) => {
      const previous = this.savedCheckpointRows.get(account);
      return previous?.digest !== row.digest || previous.pose !== row.pose;
    });
    const removedCheckpoints = [...this.savedCheckpointRows.keys()].filter(account => !checkpoints.has(account));
    this.checkpointAt = now + CHECKPOINT_MS;
    if (!changedBoats.length && !removedBoats.length && !changedCheckpoints.length &&
        !removedCheckpoints.length && !this.legacyBoats && !departed) return;
    const save = () => {
      for (const [id, state] of changedBoats) {
        this.sql.exec('INSERT OR REPLACE INTO boat_states VALUES(?,?)', id, state);
      }
      for (const id of removedBoats) this.sql.exec('DELETE FROM boat_states WHERE id=?', id);
      for (const [account, {digest, pose}] of changedCheckpoints) {
        this.sql.exec('INSERT OR REPLACE INTO room_checkpoints VALUES(?,?,?)', account, digest, pose);
      }
      for (const account of removedCheckpoints) this.sql.exec('DELETE FROM room_checkpoints WHERE account=?', account);
      if (departed) {
        this.sql.exec('INSERT OR REPLACE INTO resumes VALUES(?,?,?)',
          departed.account, JSON.stringify(savedPose(departed.actor)), this.simulation ? Number.MAX_SAFE_INTEGER : now+RESUME_MS);
      }
      if (this.legacyBoats) this.sql.exec('DELETE FROM boats WHERE id=1');
    };
    if (this.ctx.storage.transactionSync) this.ctx.storage.transactionSync(save);
    else save();
    this.savedBoatRows = next;
    this.savedCheckpointRows = checkpoints;
    this.legacyBoats = false;
    return true;
  }

  boatObstacles() {
    if(!this.remoteBoats?.length&&!this.parkingReservations?.size)return this.boats;
    return [...this.boats,...(this.remoteBoats??[]),...(this.parkingReservations?.values()??[])];
  }

  // A sailor who disconnected keeps the boat for a resume, but nobody is in it to draw.
  // Others neither see nor sail into it until the rider comes back.
  liveBoats(boats) {
    return boats.some(ghostBoat) ? boats.filter(boat => !ghostBoat(boat)) : boats;
  }

  boatParking(boat,landing) {
    return parkedBoatPosition(boat,this.boatObstacles(),1040,landing);
  }

  parkBoat(boat,landing=null,now=Date.now(),planned=null) {
    if(!parkFleetBoat(boat,this.boatObstacles(),now,landing,planned))return false;
    this.boatsDirty = true;
    return true;
  }

  boatReturnAt(boat) {
    const since = boat.occupant ? boat.unattendedAt : boat.parked ? boat.parkedAt : undefined;
    return Number.isFinite(since) ? Math.max(since + BOAT_RETURN_MS, boat.returnRetryAt ?? 0) : Infinity;
  }

  placeReturnedBoat(boat, now) {
    const home = placeFleetBoatHome(boat,this.boatObstacles());
    if (!home) {
      boat.returnRetryAt = now + BOAT_RETURN_RETRY_MS;
      return;
    }
    this.clearBoatResume(boat);
    Object.assign(boat,home);
    delete boat.parkedAt;
    delete boat.unattendedAt;
    delete boat.returnRetryAt;
  }

  clearBoatResume(boat) {
    if (boat.occupant) this.sql.exec("DELETE FROM resumes WHERE json_extract(pose,'$.id')=?",boat.occupant);
  }

  returnIdleBoats(now) {
    for (const boat of this.boats) {
      if (this.boatReturnAt(boat) > now) continue;
      if (boat.retireOnReturn) {
        this.clearBoatResume(boat);
        this.boats = this.boats.filter(item => item !== boat);
      } else this.placeReturnedBoat(boat,now);
    }
  }

  releaseBoat(actorId) {
    const boat=this.boats.find(boat => boat.occupant === actorId);
    if (boat) this.parkBoat(boat);
  }

  reconcileBoats() {
    const now=Date.now();
    const active=new Set([...this.connections.values()].filter(info => info.actor).map(info => info.actor.id));
    const retained=new Set(active);
    if (this.simulation) for (const row of this.sql.exec('SELECT pose FROM resumes WHERE expires>?',now)) retained.add(JSON.parse(row.pose).id);
    for (const row of this.sql.exec('SELECT r.pose FROM resumes r JOIN sessions s ON s.account=r.account WHERE r.expires>? AND s.expires>? AND s.can_play=1',now,now).toArray()) retained.add(JSON.parse(row.pose).id);
    for (const boat of this.boats) {
      if (active.has(boat.occupant)) delete boat.unattendedAt;
      else if (boat.occupant && !retained.has(boat.occupant)) this.parkBoat(boat,null,boat.unattendedAt ?? now);
      else if (boat.occupant) boat.unattendedAt ??= now;
      else if (boat.parked) boat.parkedAt ??= now;
    }
    // Reposition only free parked shore boats during restoration, never active sailors.
    // Keep IDs and the fixed fleet; surplus-fleet repair remains a separate migration.
    for(const boat of this.boats){
      if(boat.occupant||boat.owner||!boat.parked||!boat.landing)continue;
      if(near(boat,boat.landing,240)&&boatRoom(boat,this.boatObstacles()))continue;
      const at=parkedBoatPosition(boat,this.boatObstacles(),0);
      if(at&&(at.x!==boat.x||at.y!==boat.y)){Object.assign(boat,at);this.boatsDirty=true;}
    }
    this.saveBoats(now);
  }

  recoverSailingPosition(actor,obstacles=this.boatObstacles()) {
    if (actor?.mode !== 'sailing') return false;
    const boat = this.boats.find(boat => boat.id === actor.boatId && boat.occupant === actor.id);
    if(!boat)return false;
    if(canSail(actor.x,actor.y,actor.islandId) && boatRoom(actor,obstacles)) {
      if(boat.x!==actor.x||boat.y!==actor.y||boat.islandId!==actor.islandId){Object.assign(boat,{x:actor.x,y:actor.y,islandId:actor.islandId,seaVersion:SEA_VERSION});return true;}
      return false;
    }
    const reserved=[...obstacles,...boatSpots(actor.islandId).map((p,i)=>({...p,islandId:actor.islandId,id:`reserved-${i}`}))];
    const position=freeBoatPosition(actor,reserved,520) ??
      freeBoatPosition({...actor,...harborOf(actor.islandId).water},reserved,4160);
    if (!position) return false;
    const {x, y} = position, docking=actor.docking && near(position,harborOf(actor.islandId).water,650);
    Object.assign(actor, {x, y, travel:0, sailTarget:null, sailRoute:null, docking:Boolean(docking), dockTarget:docking?position:null, exitLocked:false,seaVersion:SEA_VERSION});
    Object.assign(boat, {x, y, islandId:actor.islandId,seaVersion:SEA_VERSION});
    return true;
  }

  session(digest, now = Date.now()) {
    if (!digest) return null;
    return this.sql.exec('SELECT account, login, expires, can_play AS canPlay, github_token AS githubToken FROM sessions WHERE digest=? AND expires>?', digest, now).toArray()[0] ?? null;
  }

  prune(now) {
    for (const table of ['flows','sessions','resumes']) this.sql.exec(`DELETE FROM ${table} WHERE expires<=?`, now);
    this.reconcileBoats();
  }

  async fetch(request) {
    const {pathname} = new URL(request.url);
    const now = Date.now();
    this.expire(now);
    if (pathname === '/room') return this.join(request, now);
    if (pathname === '/bog-room') {
      if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return reply({},426);
      const params=new URL(request.url).searchParams,digest=request.headers.get('X-Session-Digest');
      const bog=this.bog??=new LiveBogRoom(this);
      if(!bog.admitted(digest))return reply({error:'Land at the Bog harbour with 5 karma first.'},403);
      const team=params.get('mode')==='lobby'?null:params.get('team');
      if(team===null&&params.get('mode')!=='lobby'||team!==null&&!['karma','evil'].includes(team))return reply({},400);
      const [client,socket]=Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(socket);if(!bog.open(socket,{digest,team}))socket.close(1008,'Bog visit ended');
      return new Response(null,{status:101,webSocket:client});
    }
    const data = await request.json();
    if (pathname === '/friends') return this.friends(data, now);
    if (pathname === '/outfit') return this.saveOutfit(data, now);
    if (pathname === '/stars') return this.stars(data, now);
    if (pathname === '/stars/count') {
      if (Number.isSafeInteger(data.count) && data.count >= 0) this.sql.exec('INSERT OR REPLACE INTO star_count VALUES(1,?,?)', data.count, now);
      return reply({});
    }
    if (pathname === '/flow') {
      if (data.previous) this.sql.exec('DELETE FROM flows WHERE state=?', data.previous);
      if (this.sql.exec('SELECT count(*) AS count FROM flows WHERE expires>?', now).one().count >= 256) return reply({}, 429);
      this.sql.exec('INSERT INTO flows VALUES(?,?,?)', data.state, data.verifier, now+FLOW_MS);
      this.ctx.waitUntil(this.scheduleExpiry());
      return reply({});
    }
    if (pathname === '/consume') {
      const flow = this.sql.exec('DELETE FROM flows WHERE state=? AND expires>? RETURNING verifier', data.state, now).toArray()[0];
      return flow ? reply(flow) : reply({}, 404);
    }
    if (pathname === '/session/new') {
      this.sql.exec('INSERT INTO accounts (account,login) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET login=excluded.login',
        data.account, data.login);
      this.stargazer(data.account, data.canPlay === true);
      this.sql.exec('UPDATE sessions SET login=? WHERE account=?', data.login, data.account);
      for (const [socket,info] of this.connections) {
        if (info.account === data.account) {info.login=data.login; this.attach(socket,info);}
      }
      this.sql.exec('INSERT INTO sessions (digest,account,login,expires,can_play,github_token) VALUES(?,?,?,?,?,?)',
        data.digest, data.account, data.login, now+SESSION_MS, data.canPlay === true ? 1 : 0, data.githubToken);
      this.ctx.waitUntil(this.scheduleExpiry());
      return reply({});
    }
    if (pathname === '/session/get') return reply(this.session(data.digest));
    if (pathname === '/session/access' || pathname === '/session/revoke') return this.updateSession(pathname,data,now);
    return reply({}, 404);
  }

  updateSession(pathname,data,now = Date.now()) {
    if (pathname === '/session/access') {
      this.sql.exec('UPDATE sessions SET can_play=? WHERE digest=?', data.canPlay === true ? 1 : 0, data.digest);
      const checked = this.session(data.digest, now);
      if (checked && typeof data.starred === 'boolean') this.stargazer(checked.account, data.starred);
      if (!data.canPlay) {
        const user = this.session(data.digest);
        if (user && !this.simulation) this.sql.exec('DELETE FROM resumes WHERE account=?',user.account);
        for (const [socket,info] of this.connections) {
          if (info.digest === data.digest && info.actor) this.demote(socket,info,'star-required');
        }
        this.reconcileBoats();
        this.broadcast();
      }
      return reply({});
    }
    if (pathname === '/session/revoke') {
      this.sql.exec('DELETE FROM sessions WHERE digest=?', data.digest);
      for (const [socket, info] of this.connections) {
        if (info.digest === data.digest) this.demote(socket, info, 'signed-out');
      }
      this.reconcileBoats();
      this.broadcast();
      this.ctx.waitUntil(this.scheduleExpiry());
      return reply({});
    }
  }

  migrateFriends() {
    if (this.sql.exec('PRAGMA table_info(friend_requests)').toArray().length) return;
    const migrate = () => {
      this.sql.exec(`CREATE TABLE friend_requests (
        sender_account_id TEXT NOT NULL, receiver_account_id TEXT NOT NULL, created_at INTEGER NOT NULL,
        PRIMARY KEY (sender_account_id,receiver_account_id), CHECK (sender_account_id <> receiver_account_id));
        INSERT INTO friend_requests SELECT f.owner_account_id,f.friend_account_id,f.created_at FROM friends f
        WHERE NOT EXISTS (SELECT 1 FROM friends reverse WHERE reverse.owner_account_id=f.friend_account_id AND reverse.friend_account_id=f.owner_account_id);
        DELETE FROM friends WHERE NOT EXISTS (SELECT 1 FROM friends reverse WHERE reverse.owner_account_id=friends.friend_account_id AND reverse.friend_account_id=friends.owner_account_id);`);
    };
    if (this.ctx.storage.transactionSync) this.ctx.storage.transactionSync(migrate);
    else migrate();
  }

  friendState(account) {
    const friends = this.sql.exec(`SELECT a.account AS accountId,a.login,f.created_at AS createdAt
      FROM friends f JOIN accounts a ON a.account=f.friend_account_id
      WHERE f.owner_account_id=? ORDER BY f.created_at DESC,f.friend_account_id`, account).toArray();
    const incoming = this.sql.exec(`SELECT a.account AS accountId,a.login,r.created_at AS createdAt
      FROM friend_requests r JOIN accounts a ON a.account=r.sender_account_id
      WHERE r.receiver_account_id=? ORDER BY r.created_at,r.sender_account_id`, account).toArray();
    const outgoing = this.sql.exec(`SELECT a.account AS accountId,a.login,r.created_at AS createdAt
      FROM friend_requests r JOIN accounts a ON a.account=r.receiver_account_id
      WHERE r.sender_account_id=? ORDER BY r.created_at,r.receiver_account_id`, account).toArray();
    // Where each friend is right now, if they are playing, so the mini-map and globe can show them.
    // Friends only: requests and strangers never get a location.
    const now = Date.now(), playing = new Map();
    if (friends.length) for (const info of this.connections.values())
      if (info.actor && info.account && info.expires > now) playing.set(String(info.account), info);
    for (const friend of friends) {
      const live = playing.get(String(friend.accountId));
      if (live) friend.where = {islandId:live.actor.islandId, x:Math.round(live.actor.x), y:Math.round(live.actor.y), mode:live.actor.mode};
    }
    return {friends,incoming,outgoing};
  }

  stargazer(account, starred) {
    if (starred) this.sql.exec('INSERT OR IGNORE INTO stargazers VALUES(?)', account);
    else this.sql.exec('DELETE FROM stargazers WHERE account=?', account);
  }

  stars(data, now) {
    const user = this.session(data.digest, now);
    if (!user) return reply({error:'Please sign in again to look through the telescope.'},401);
    const count = this.sql.exec('SELECT count,checked FROM star_count WHERE id=1').toArray()[0];
    const named = new Map(this.sql.exec(`
      SELECT account, login FROM accounts
      WHERE account IN (SELECT account FROM stargazers)
        AND NOT (
          length(login) = 13 AND substr(login, 1, 5) = 'test-'
          AND trim(substr(login, 6), '0123456789abcdef') = ''
        )
      ORDER BY account LIMIT ?
    `, STARGAZER_LIMIT)
      .toArray().map(row => [row.account,row.login]));
    const playing = [...this.connections.values()].filter(info => info.actor && info.account && info.expires > now && !TEST_LOGIN.test(info.login));
    for (const info of playing) if (info.login) named.set(info.account, info.login);
    const players = [...named], online = [...new Set(playing.map(info => info.account))];
    const friends = this.sql.exec('SELECT friend_account_id AS account FROM friends WHERE owner_account_id=?', user.account)
      .toArray().map(row => row.account);
    return reply({total:count?.count ?? null, checked:count?.checked ?? 0,
      me:{accountId:user.account,login:user.login,starred:!!user.canPlay && !TEST_LOGIN.test(user.login)}, players, online, friends});
  }

  saveOutfit(data, now) {
    const user = this.session(data.digest, now);
    if (!user) return reply({error:'Please sign in again to save your outfit.'},401);
    if (!user.canPlay) return reply({error:'Unlock play to save your outfit.'},403);
    if (!validOutfit(data.outfit)) return reply({error:'Invalid outfit. Randomize and try again.'},400);
    const outfit = data.outfit;
    this.sql.exec('INSERT INTO outfits (account,outfit) VALUES(?,?) ON CONFLICT(account) DO UPDATE SET outfit=excluded.outfit',
      user.account, JSON.stringify(outfit));
    for (const [socket,info] of this.connections) {
      if (info.account !== user.account || !info.actor) continue;
      info.actor.outfit = outfit;
      this.attach(socket,info);
    }
    this.broadcast();
    return reply({outfit});
  }

  friends(data, now, nearbyAccount = null) {
    const user = this.session(data.digest, now);
    if (!user) return reply({error:'Please sign in again to manage friends.'}, 401);
    if (data.method === 'GET') return reply(this.friendState(user.account));
    let account;
    if (data.method === 'POST' && nearbyAccount) {
      if (nearbyAccount === user.account) return reply({},400);
      account = nearbyAccount;
    } else if (data.method === 'POST') {
      if (typeof data.playerId !== 'string' || data.playerId.length > 64) return reply({error:'Invalid player.'},400);
      const entries = [...this.connections.entries()].filter(([socket,info]) =>
        socket.readyState === 1 && info.actor && info.expires > now);
      const owner = entries.find(([,info]) => info.account === user.account)?.[1];
      const target = entries.find(([,info]) => info.actor.id === data.playerId)?.[1];
      if (!owner || !user.canPlay) return reply({error:'Join the island to send a friend request.'},403);
      if (!target) return reply({error:'That player has left the island.'},409);
      if (target.account === user.account) return reply({error:'You cannot add yourself.'},400);
      if (owner.actor.islandId !== target.actor.islandId || !near(owner.actor,target.actor,FRIEND_RADIUS)) {
        return reply({error:'That player moved away. Walk closer and try again.'},409);
      }
      account = target.account;
    } else if (data.method === 'PATCH' || data.method === 'DELETE') {
      if (typeof data.accountId !== 'string' || !/^[1-9][0-9]*$/.test(data.accountId) || data.accountId.length > 32 || data.accountId === user.account) {
        return reply({error:'Invalid friend.'},400);
      }
      if (data.method === 'PATCH' && !['accept','decline','cancel'].includes(data.action)) return reply({error:'Invalid action.'},400);
      account = data.accountId;
    } else return reply({error:'Method not allowed.'},405);

    const accepted = this.sql.exec('SELECT 1 FROM friends WHERE owner_account_id=? AND friend_account_id=?',user.account,account).toArray().length > 0;
    const incoming = this.sql.exec('SELECT 1 FROM friend_requests WHERE sender_account_id=? AND receiver_account_id=?',account,user.account).toArray().length > 0;
    if (data.method === 'PATCH' && data.action === 'accept' && !incoming && !accepted) {
      return reply({error:'That friend request is no longer available.'},409);
    }
    const mutate = () => {
      if ((data.method === 'PATCH' && data.action === 'accept') || (data.method === 'POST' && incoming)) {
        this.sql.exec(`INSERT OR IGNORE INTO friends VALUES(?,?,?),(?,?,?)`,user.account,account,now,account,user.account,now);
        this.sql.exec('DELETE FROM friend_requests WHERE (sender_account_id=? AND receiver_account_id=?) OR (sender_account_id=? AND receiver_account_id=?)',user.account,account,account,user.account);
      } else if (data.method === 'POST' && !accepted) {
        this.sql.exec('INSERT OR IGNORE INTO friend_requests VALUES(?,?,?)',user.account,account,now);
      } else if (data.method === 'PATCH') {
        const sender = data.action === 'cancel' ? user.account : account;
        const receiver = data.action === 'cancel' ? account : user.account;
        this.sql.exec('DELETE FROM friend_requests WHERE sender_account_id=? AND receiver_account_id=?',sender,receiver);
      } else if (data.method === 'DELETE') {
        this.sql.exec('DELETE FROM friends WHERE (owner_account_id=? AND friend_account_id=?) OR (owner_account_id=? AND friend_account_id=?)',user.account,account,account,user.account);
        this.sql.exec('DELETE FROM friend_requests WHERE (sender_account_id=? AND receiver_account_id=?) OR (sender_account_id=? AND receiver_account_id=?)',user.account,account,account,user.account);
      }
    };
    if (this.ctx.storage.transactionSync) this.ctx.storage.transactionSync(mutate);
    else mutate();
    for (const [socket,info] of this.connections) {
      if ((info.account === user.account || info.account === account) && info.digest && info.expires > now) this.send(socket,{type:'friends-changed'});
    }
    return reply(this.friendState(user.account));
  }

  standable({islandId = 'home', x, y}) {
    return Number.isFinite(x) && Number.isFinite(y) && canWalkTo(islandId, x, y) && this.navFor(islandId).walkable(x, y);
  }

  pickSpawn(_account, occupied, onlinePlayers = 0, allowIslandSpawn = false, present = occupied) {
    const islandId = this.simulation?.owner ?? pickSpawnIsland(onlinePlayers);
    if (this.simulation && islandId !== 'home' && !allowIslandSpawn) return null;
    return pickWorldSpawn({occupied, present, hasRoom:id => id === islandId}) ??
      {islandId, ...mapOf(islandId).spawn, name:islandFor(islandId).name};
  }

  join(request, now) {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') return reply({}, 426);
    const digest = request.headers.get('X-Session-Digest');
    const user = this.session(digest, now);
    const params = new URL(request.url).searchParams;
    const wantsPlayer = params.get('play') === '1';
    const globeFeed = params.get('globeFeed') === '1';
    const resumeId = params.get('resume');
    const canPlay = user?.canPlay && wantsPlayer;
    const previous = canPlay ? [...this.connections].find(([,info]) => info.actor && info.account === user.account) : undefined;
    const resume = canPlay && this.sql.exec('SELECT pose FROM resumes WHERE account=? AND expires>?', user.account, now).toArray()[0];
    // A transport reconnect sends its previous player ID.
    // Revalidate walking poses in case the map changed while the room was offline.
    const resumed = resume ? JSON.parse(resume.pose) : null;
    const live = previous?.[1].actor;
    const saved = resumed && (this.simulation || resumed.id === resumeId) ? resumed : null;
    const unwalkable = saved?.mode === 'walking' && islandFor(saved.islandId) && !this.standable(saved);
    const from = (live && (live.id === resumeId || this.simulation) ? live : null) ?? (unwalkable ? null : saved);
    let spawn = null;
    if (canPlay && !from) {
      const actors = [...this.connections.values()].flatMap(info => info.actor ? [info.actor] : []);
      const held = this.sql.exec('SELECT pose FROM resumes WHERE expires>?', now).toArray().map(row => JSON.parse(row.pose));
      const allowIslandSpawn = request.headers.get('X-Initial-Spawn') === '1' ||
        (unwalkable && Boolean(islandFor(this.simulation?.owner)));
      spawn = this.pickSpawn(user.account, [...actors, ...held], actors.length, allowIslandSpawn, actors);
    }
    const playing = Boolean(canPlay && (from || spawn));
    const [client, socket] = Object.values(new WebSocketPair());
    const info = {actor:null, ...(this.simulation && {generation:Number(request.headers.get('X-Owner-Generation')),islandId:this.simulation.owner}), digest:user ? digest : null, account:user?.account, expires:user?.expires, login:user?.login, globeFeed,
      nearby:params.get('nearby') === '1', input:ZERO, inputExpires:0, tokens:SOCKET_COMMAND_BURST, tokenTime:now, ack:0, ackSteps:0, lastDestination:-Infinity, lastEmote:-Infinity};
    if (playing) {
      const [x,y] = mapOf('home').world.zones.plaza.spawn;
      const savedOutfit = this.sql.exec('SELECT outfit FROM outfits WHERE account=?',user.account).toArray()[0];
      const previousOutfit = (from ?? saved)?.outfit;
      const outfit = savedOutfit ? JSON.parse(savedOutfit.outfit) : validOutfit(previousOutfit) ? previousOutfit : randomOutfit();
      if (!savedOutfit) this.sql.exec('INSERT INTO outfits (account,outfit) VALUES(?,?)',user.account,JSON.stringify(outfit));
      const pose = from ?? {islandId:spawn.islandId, x:spawn.x, y:spawn.y};
      info.actor = {id:crypto.randomUUID(), turn:0, emoteVersion:0,
        islandId:'home',mode:'walking',boatId:null,...pose,outfit, action:0,travel:0,until:0,path:[],jumpLeft:0};
      recoverIsland(info.actor);
      this.recoverSailingPosition(info.actor);
      const boat = this.boats.find(boat => boat.occupant === info.actor.id);
      if (boat) delete boat.unattendedAt;
      if(!this.simulation && (info.actor.islandId!==BOG_ISLAND||info.actor.mode!=='walking'))this.karma.endBogEntry(user.account);
      info.actor.karma=this.karma.balance(user.account);
      if (mapOf(info.actor.islandId).home && info.actor.mode === 'walking' && atMuseumDoor(info.actor.x,info.actor.y)) Object.assign(info.actor,{x,y,turn:0});
      this.sql.exec('DELETE FROM resumes WHERE account=?', user.account);
      if (live && live.id !== from?.id) this.releaseBoat(live.id);
      if (resumed && resumed.id !== from?.id) this.releaseBoat(resumed.id);
      if (previous) this.demote(previous[0], previous[1], 'taken-over');
    }
    this.ctx.acceptWebSocket(socket);
    this.connections.set(socket, info);
    if (playing) {
      info.ack = Number(request.headers.get('X-Transfer-Ack')) || 0;
      this.saveBoats(now);
    }
    this.attach(socket, info);
    this.send(socket, {type:'welcome', id:info.actor?.id ?? null,...(this.simulation && {protocol:2,ack:info.ack}),
      ...(globeFeed ? {globeFeed:true} : {}),
      ...(spawn ? {arrival:spawn.name} : {}),
      reason:user && wantsPlayer && !user.canPlay ? 'star-required' : null});
    if (playing && !previous && !resume) {
      for (const [viewer,viewerInfo] of this.connections) {
        if (viewer === socket || viewerInfo.account === user.account) continue;
        if ((viewerInfo.actor?.islandId ?? viewerInfo.islandId ?? 'home') !== info.actor.islandId) continue;
        this.send(viewer,{type:'joined',id:info.actor.id,
          ...(viewerInfo.digest && viewerInfo.expires > now ? {login:user.login} : {})});
      }
    }
    this.broadcast(socket);
    if (this.connections.size > 1) this.schedulePresenceBroadcast();
    this.ctx.waitUntil(this.scheduleExpiry());
    return new Response(null, {status:101, webSocket:client});
  }

  attach(socket, info) {
    const {actor,account,digest,expires,login,ack,lastDestination,lastEmote,tokens,tokenTime,islandId,deltas,nearby,watchCell,globeFeed,globeSubscriptionId} = info;
    info.lastAttachmentAt = Date.now();
    socket.serializeAttachment({...(this.simulation && {generation:info.generation,transferring:info.transferring}),actor:actor ? savedPose(actor) : null, account,digest,expires,login,ack,lastDestination,lastEmote,tokens,tokenTime,islandId,deltas,nearby,watchCell,globeFeed,globeSubscriptionId});
  }

  send(socket, message) {
    if (socket.readyState !== 1) return;
    try { socket.send(JSON.stringify(message)); } catch { socket.close(1011, 'Connection lost'); }
  }

  serializeGlobePlayers(named, now) {
    const players = [];
    for (const info of this.connections.values()) {
      if (!info.actor || (info.expires && info.expires <= now)) continue;
      const {id, islandId = 'home', x, y, mode = 'walking'} = info.actor;
      players.push({id, islandId, x:r2(x), y:r2(y), mode, ...(named && info.login ? {login:info.login} : {})});
    }
    return JSON.stringify(players);
  }

  broadcastGlobe(recipients = this.globeSubscribers) {
    const now = Date.now(), lists = new Map();
    for (const socket of recipients) {
      const info = this.connections.get(socket);
      if (!info || socket.readyState !== 1) {
        this.globeSubscribers.delete(socket);
        continue;
      }
      const named = Boolean(info.digest && info.expires > now);
      if (!lists.has(named)) lists.set(named, this.serializeGlobePlayers(named, now));
      this.sendText(socket, `{"type":"globe-players","subscriptionId":${info.globeSubscriptionId},"players":${lists.get(named)}}`);
    }
    this.updateGlobeTimer();
  }

  updateGlobeTimer() {
    if (this.globeSubscribers.size && this.globeTimer == null) {
      this.globeTimer = setInterval(() => this.broadcastGlobe(), GLOBE_UPDATE_MS);
    } else if (!this.globeSubscribers.size && this.globeTimer != null) {
      clearInterval(this.globeTimer);
      this.globeTimer = null;
    }
  }

  schedulePresenceBroadcast() {
    if (!this.connections.size) {
      this.clearPresenceBroadcast();
    } else if (this.presenceTimer == null) {
      this.presenceTimer = setTimeout(() => this.broadcast(), PRESENCE_UPDATE_MS);
    }
  }

  clearPresenceBroadcast() {
    if (this.presenceTimer == null) return;
    clearTimeout(this.presenceTimer);
    this.presenceTimer = null;
  }

  broadcast(target = null) {
    if (!target) this.clearPresenceBroadcast();
    const info = target ? this.connections.get(target) : null;
    if (target ? !info : !this.connections.size) return;
    const recipients = target ? [[target, info]] : this.connections;
    const now = Date.now();
    if (this.simulation) this.broadcastKarma(now, recipients);
    else this.karma.broadcast(now, recipients);
    const online = this.remotePresence?.online ?? new Set([...this.connections].map(([socket,info]) =>
      info.account && info.expires > now ? info.account : socket)).size;
    const tick = ++this.tickCount;
    const groups = new Map();
    const combatAccounts=new Set([...(this.bog?.arena.state.players.values()??[])].map(p=>p.profile));
    for (const info of this.connections.values()) {
      if (!info.actor||combatAccounts.has(info.account)) continue;
      const islandId = info.actor.islandId, pose = wirePose(info.actor);
      if (!groups.has(islandId)) groups.set(islandId, {guests:[], named:[]});
      const group = groups.get(islandId);
      group.guests.push(pose); group.named.push({...pose, login:info.login, accountId:info.account});
    }
    const liveAccounts = this.simulation && new Set([...this.connections.values()].filter(i=>i.actor).map(i=>i.account));
    for (const peer of this.remotePresence?.players ?? []) {
      if (!peer.pose || peer.owner === this.simulation.owner || liveAccounts.has(peer.account) ||
          (peer.owner !== 'sea' && this.simulation.owner !== 'sea')) continue;
      const island = peer.pose.islandId;
      if (!groups.has(island)) groups.set(island,{guests:[],named:[]});
      groups.get(island).guests.push(peer.pose);
      groups.get(island).named.push({...peer.pose,login:peer.login,accountId:peer.account});
    }
    if(this.simulation && now >= (this.farPosesAt ?? 0)) {
      this.farPoses=new Map();
      for(const group of groups.values()) for(const pose of group.guests) {
        this.farPoses.set(pose.id,{x:pose.x,y:pose.y,turn:pose.turn,travel:pose.travel,islandId:pose.islandId});
      }
      this.farPosesAt=now+FAR_POSITION_INTERVAL_MS;
    }
    const boatsForView = this.liveBoats(this.remoteBoats ? [...this.boats,...this.remoteBoats] : this.boats);
    const legacyGlobeFields = new Map();
    const shared = new Map(), indexes = new Map(), empty = {guests:[], named:[]};
    const snapshotView = (islandId, named, info) => {
      const combatSelf=!!info.actor&&combatAccounts.has(info.account);
      // Main-island walkers share a canonical packet, including wrapped sailors.
      // Islet visitors and sailors need the periodic image around their position.
      const actor=info.actor,m=mapOf(islandId);
      const onIslet=actor&&ISLETS.some(i=>{if(i.home!==actor.islandId)return false;const p=FLAT_ISLETS[i.id];return near(actor,{x:m.cx+p.x,y:m.cy+p.y},i.radius+200);});
      const chartViewer=actor&&(actor.mode==='sailing'||onIslet)?actor:null;
      const localViewer={islandId,x:m.cx,y:m.cy};
      // Cache viewers in the same square together. Players within one square
      // of any viewer in it keep the full update rate; distant motion is sampled.
      const centreY=seaCentreY(islandId);
      const shiftY=actor?.mode==='sailing'?actor.y-nearestSeaY(actor.y,centreY):0;
      const cell = info.nearby ? (actor ? nearbyCell({x:actor.x,y:actor.y-shiftY}) : info.watchCell ?? nearbyCell(m.spawn)) :
        this.simulation && actor && !chartViewer && (groups.get(islandId)?.guests.length ?? 0)>=40 ?
        {x:Math.floor(actor.x/1024),y:Math.floor(actor.y/1024)} : null;
      const scope = `${named ? 1 : 0}|${islandId}${chartViewer?'|sea:'+chartViewer.id:''}${combatSelf?'|'+info.account:''}${info.nearby?'|nearby':''}`;
      const key = cell ? `${scope}|cell:${cell.x},${cell.y}` : scope;
      if (!shared.has(key)) {
        const group = groups.get(islandId) ?? empty;
        let poses=named?group.named:group.guests;
        if (info.nearby) {
          const kind = actor?.mode === 'sailing' ? 'sea' : chartViewer ? 'islet' : 'land';
          const indexKey = `${islandId}|${kind}|${named}`;
          if (!indexes.has(indexKey)) {
            const canonical = {islandId,x:m.cx,y:m.cy};
            const candidates = chartViewer ? [...groups.values()].flatMap(g=>named?g.named:g.guests)
              .filter(p=>p.islandId===islandId || kind==='sea' || p.mode==='sailing') : poses;
            const projected=candidates.map(p=>seaViewPose(canonical,p));
            const images=kind==='sea'?projected.flatMap(p=>{
              const reflected={...p,x:p.x+SEA_WIDTH/2,y:2*centreY+SEA_WIDTH/2-p.y,
                turn:Math.atan2(Math.sin(p.turn),-Math.cos(p.turn))};
              return [p,reflected].flatMap(image=>[-SEA_WIDTH,0,SEA_WIDTH].map(offset=>({...image,y:image.y+offset})));
            }):projected;
            indexes.set(indexKey, nearbyIndex(images));
          }
          poses = nearbyPoses(indexes.get(indexKey),cell);
          if (chartViewer) poses=poses.map(p=>({...p,x:nearestSeaX(p.x,chartViewer.x),y:p.y+shiftY}));
        } else if(this.simulation && !chartViewer) poses=poses.map(p=>{
          const nearby = !cell || (Math.abs(Math.floor(p.x/1024)-cell.x)<=1 && Math.abs(Math.floor(p.y/1024)-cell.y)<=1);
          const prior = nearby ? null : this.farPoses.get(p.id);
          return prior?.islandId===p.islandId
            ? {...p,...prior,positionSampleMs:FAR_POSITION_INTERVAL_MS}
            : {...p,positionSampleMs:0};
        });
        if(!info.nearby && chartViewer) {
          poses=[...groups.values()].flatMap(g=>named?g.named:g.guests).map(p=>seaViewPose(info.actor,p,p.islandId===islandId?Infinity:8000))
            .filter(p=>p && (p.islandId===islandId || info.actor.mode==='sailing' || p.mode==='sailing'));
        } else if(!info.nearby && localViewer)poses=poses.map(p=>seaViewPose(localViewer,p));
        const visibleBoats=chartViewer?boatsForView.map(b=>seaViewPose(info.actor,b,b.islandId===islandId?Infinity:8000)).filter(Boolean):boatsForView.filter(b=>b.islandId===islandId).map(b=>localViewer?seaViewPose(localViewer,b):b);
        const players=combatSelf?[...poses,{...wirePose(info.actor),...(named?{login:info.login,accountId:info.account}:{})}]:poses;
        shared.set(key, {scope, players, playerIds:info.nearby ? new Set(players.map(p=>p.id)) : null, boats: visibleBoats.map(wireBoat)});
      }
      return shared.get(key);
    };
    const snapshotPrefix = `{"type":"snapshot","epoch":${JSON.stringify(this.epoch)},"tick":${tick},"online":${online}`;
    const fullSnapshot = (view, islandId, self, globeField) => {
      view.text ??= snapshotPrefix + `,"islandId":${JSON.stringify(islandId)},"boats":${JSON.stringify(view.boats)},"players":${JSON.stringify(view.players)},"self":`;
      return view.text + JSON.stringify(self) + globeField + '}';
    };
    // built boats by owner, once per broadcast (each player's self block lists theirs)
    const owned = new Map();
    for (const boat of this.boats) if (boat.owner) owned.set(boat.owner, [...(owned.get(boat.owner) ?? []), boat.id]);
    // Acknowledged streams can afford less frequent full snapshots.
    const keyframeTicks = this.simulation ? 300 : 50;
    for (const [socket, info] of recipients) {
      if (info.transferring) continue;
      if (this.simulation && info.deltas) {
        if ((info.unacknowledged ??= []).length >= 3) {
          info.snapshotMissed = true;
          continue;
        }
        // WebSockets deliver the outstanding frames in order. Resume the delta
        // chain from the last frame sent, even when interim ticks were skipped.
        info.snapshotMissed = false;
        info.unacknowledged.push(tick);
      }
      const actor = info.actor;
      const islandId = actor?.islandId ?? info.islandId ?? 'home';
      const self = actor ? {ack:info.ack, steps:Math.max(0,info.ackSteps), path:actor.path, sailTarget:actor.sailTarget ?? null, docking:!!actor.docking, emoteLeft:Math.max(0,actor.until-now/1000),ice:actor.ice??null,reducedMotion:actor.reducedMotion===true,
        ownBoats:owned.get(info.account) ?? []} : null;
      const named = !!(info.digest && info.expires > now);
      let globeField = '';
      if (!info.globeFeed) {
        if (!legacyGlobeFields.has(named)) legacyGlobeFields.set(named, `,"globePlayers":${this.serializeGlobePlayers(named, now)}`);
        globeField = legacyGlobeFields.get(named);
      }
      const view = snapshotView(islandId, named, info);
      if (now - (info.lastTimingProbeAt ?? -Infinity) <= 10_000) {
        globeField += `,"roomSentAt":${Date.now()}`;
        info.lastTimingSnapshot = tick;
      }
      if (self && info.nearby && !view.playerIds.has(actor.id)) {
        self.pose = named ? {...wirePose(actor),login:info.login,accountId:info.account} : wirePose(actor);
      }
      if (!info.deltas) {this.sendText(socket, fullSnapshot(view, islandId, self, globeField)); continue;}
      // Deltas can describe a new spatial cell within the same chart and
      // identity scope. Full snapshots are needed when the scope itself changes.
      if (!view.deltaGroup) {
        view.deltaGroup = {tick, players: new Map(view.players.map(p => [p.id, p])), boats: new Map(view.boats.map(b => [b.id, b])), patches: new WeakMap()};
      }
      const group = view.deltaGroup;
      const base = info.snapshotBase;
      if (!base || base.scope !== view.scope || tick - base.fullTick >= keyframeTicks) {
        this.sendText(socket, fullSnapshot(view, islandId, self, globeField));
        info.snapshotBase = {scope:view.scope, group, fullTick:tick};
        continue;
      }
      let prefix = group.patches.get(base.group);
      if (!prefix) {
        const diff = (before, after) => ({
          changed: [...after].flatMap(([id, value]) => {
            const old = before.get(id);
            if (!old) return [value];
            const fields = Object.fromEntries(Object.entries(value).filter(([field, v]) => v !== old[field] &&
              (typeof v !== 'object' || JSON.stringify(v) !== JSON.stringify(old[field]))));
            return Object.keys(fields).length ? [{id, ...fields}] : [];
          }),
          removed: [...before.keys()].filter(id => !after.has(id)),
        });
        prefix = JSON.stringify({
          type:'delta', epoch:this.epoch, tick, baseTick:base.group.tick, islandId, online,
          players:diff(base.group.players, group.players),
          boats:diff(base.group.boats, group.boats),
        }).slice(0,-1) + ',"self":';
        group.patches.set(base.group, prefix);
      }
      this.sendText(socket, prefix + JSON.stringify(self) + globeField + '}');
      info.snapshotBase = {scope:view.scope, group, fullTick:base.fullTick};
    }
  }

  sendText(socket, text) {
    if (socket.readyState !== 1) return;
    try { socket.send(text); } catch { socket.close(1011, 'Connection lost'); }
  }

  demote(socket, info, reason) {
    this.sailRoutes?.cancel(info.actor);
    if (info.actor && reason !== 'taken-over') {
      if (this.simulation) this.saveSailingResume(info,Date.now());
      else this.releaseBoat(info.actor.id);
    }
    info.islandId = info.actor?.islandId ?? info.islandId ?? 'home';
    info.actor = null;
    info.input = ZERO;
    if (!['taken-over','star-required'].includes(reason)) {
      info.digest = null;
      info.account = null;
      info.expires = null;
      info.login = null;
    }
    this.attach(socket, info);
    this.send(socket, {type:'role', reason, id:null});
  }

  expire(now) {
    let changed = false;
    for (const [socket, info] of this.connections) {
      if (info.expires && info.expires <= now) {
        this.demote(socket, info, 'expired');
        changed = true;
      }
    }
    if (changed) {
      this.saveBoats(now);
      this.broadcast();
    }
  }

  async scheduleExpiry() {
    const {next: sessionExpiry} = this.sql.exec('SELECT min(next) AS next FROM (SELECT min(expires) AS next FROM flows UNION ALL SELECT min(expires) AS next FROM sessions UNION ALL SELECT min(expires) AS next FROM resumes WHERE expires<9007199254740991)').one();
    const due = this.boats.reduce((earliest,boat) => Math.min(earliest,this.boatReturnAt(boat)),sessionExpiry ?? Infinity);
    const next = Number.isFinite(due) ? due : null;
    if (next === this.expiryAt) return;
    if (next === null) await this.ctx.storage.deleteAlarm();
    else await this.ctx.storage.setAlarm(next);
    this.expiryAt = next;
  }

  async alarm() {
    const now = Date.now();
    this.expiryAt = undefined;
    this.prune(now);
    this.expire(now);
    this.returnIdleBoats(now);
    this.saveBoats(now);
    this.broadcast();
    await this.scheduleExpiry();
  }

  webSocketMessage(socket, message) {
    if(this.bog?.members.has(socket)){this.bog.message(socket,message);return;}
    const info = this.connections.get(socket);
    if (!info || info.transferring) return;
    const now = Date.now();
    const expired = info.expires && now >= info.expires;
    if (expired) {
      this.expire(now);
      this.ctx.waitUntil(this.scheduleExpiry());
      if (!this.connections.has(socket)) return;
    }
    let rejectionReason;
    if (typeof message !== 'string') rejectionReason = 'non_text_message';
    else if (message.length > 512) rejectionReason = 'message_too_large';
    if (rejectionReason) {
      const closeCode = 1008;
      this.reportSocketRejection?.(rejectionReason, closeCode);
      socket.close(closeCode, 'Invalid or excessive commands');
      return;
    }
    let command;
    try { command = JSON.parse(message); } catch { return; }
    if (command?.type === 'snapshot-ack' && this.simulation) {
      if (command.epoch === this.epoch && info.unacknowledged?.includes(command.tick)) {
        info.unacknowledged = info.unacknowledged.filter(tick => tick > command.tick);
        if (info.snapshotMissed && !this.timer) this.broadcast(socket);
      }
      return;
    }
    if (!takeCommandToken(info, now)) {
      const actor = info.actor;
      const lastSequence = Math.max(info.ack, info.throttled?.seq ?? 0);
      if (!actor || expired || !Number.isSafeInteger(command?.seq) || command.seq <= lastSequence) return;
      // Only movement may be deferred. Acknowledge dropped actions on the next
      // tick so the client can clear any prediction for them.
      let movement = info.throttled?.movement;
      if (command.type === 'input' && validMovementInput(command) && (!command.islandId || command.islandId === actor.islandId)) {
        movement = {command, islandId: actor.islandId, mode: actor.mode, receivedAt: now};
      }
      info.throttled = {seq: command.seq, movement};
      this.startTicking(now);
      return;
    }
    if (command?.type === 'room-timing') {
      if (!info.actor || !info.account?.startsWith('test-') || !Number.isSafeInteger(command.id) ||
          command.id < 0 || now - (info.lastTimingProbeAt ?? -Infinity) < 1000) return;
      info.lastTimingProbeAt = now;
      this.send(socket, {
        type:'room-timing', id:command.id, roomAt:now, epoch:this.epoch,
        owner:this.simulation?.owner ?? 'legacy', workerVersion:this.env?.CF_VERSION_METADATA?.id,
        tick:this.tickCount, snapshotTick:info.lastTimingSnapshot ?? null,
        pendingAcks:info.unacknowledged?.length ?? 0,
        maxTickGapMs:this.health?.maxGap ?? null, slowTicks:this.health?.over150 ?? null,
      });
      return;
    }
    if (command?.type === 'globe-subscription') {
      const {open, subscriptionId} = command;
      if (!info.globeFeed || typeof open !== 'boolean' || !Number.isSafeInteger(subscriptionId) || subscriptionId < 1) return;
      const activeId = open ? subscriptionId : undefined;
      if (activeId === info.globeSubscriptionId) return;
      info.globeSubscriptionId = activeId;
      this.attach(socket, info);
      if (open) {
        this.globeSubscribers.add(socket);
        this.broadcastGlobe([socket]);
      } else {
        this.globeSubscribers.delete(socket);
        this.updateGlobeTimer();
      }
      return;
    }
    if (expired) return;
    if (command?.type === 'updates') {
      if (info.deltas && (info.nearby || command.nearby !== true)) return;
      info.deltas = true;
      info.nearby = command.nearby === true;
      info.snapshotBase = null;
      this.attach(socket, info);
      this.broadcast(socket);
      return;
    }
    if (command?.type === 'watch-cell' && info.nearby && !info.actor &&
        command.islandId === (info.islandId ?? 'home') && validNearbyCell(command)) {
      const {x,y} = command;
      if (now - (info.watchCellAt ?? -Infinity) < 200 || (info.watchCell?.x === x && info.watchCell.y === y)) return;
      info.watchCell = {x,y};
      info.watchCellAt = now;
      this.attach(socket,info);
      if (!this.timer) this.schedulePresenceBroadcast();
      return;
    }
    if (command?.type === 'watch' && !info.actor && islandFor(command.islandId)) {
      if (this.simulation || (info.islandId ?? 'home') === command.islandId) return;
      info.islandId = command.islandId;
      info.watchCell = undefined;
      info.snapshotBase = null;
      this.attach(socket,info);
      this.broadcast(socket);
      return;
    }
    if (!info.actor) return;
    if (command?.type === 'chat') {
      const text = chatText(command.text);
      if (text === null || now - (info.lastChat ?? -Infinity) < 100) return;
      info.lastChat = now;
      const event = {type:'chat', id:info.actor.id, text};
      for (const [peer, viewer] of this.connections) {
        if (viewer.digest && viewer.expires > now && (viewer.actor?.islandId ?? viewer.islandId ?? 'home') === info.actor.islandId) this.send(peer, event);
      }
      return;
    }
    if (!command || !Number.isSafeInteger(command.seq) || command.seq <= Math.max(info.ack, info.throttled?.seq ?? 0)) return;
    const actor = info.actor;
    if (command.type === 'teleport') {
      info.earlier = info.nextDestination = null;
      this.acknowledge(info, command.seq);
      const notice = this.teleport(socket,info,command);
      this.attach(socket,info);
      if (notice) this.send(socket,{type:'travel-notice',text:notice});
      this.broadcast();
      return;
    }
    if (command.islandId && command.islandId !== actor.islandId) {
      this.acknowledge(info,command.seq); this.attach(socket,info); this.broadcast(); return;
    }
    if (command.type === 'board') this.finishKeys(info, command, now);
    if (!['input','jump','destination'].includes(command.type)) info.earlier = info.nextDestination = null;
    switch (command.type) {
      case 'jump':
        startJump(actor, JUMP_SLACK);
        break;
      case 'input':
        if (!validMovementInput(command)) return;
        this.applyMovementInput(info, command, now);
        break;
      case 'destination':
        if (!Number.isFinite(command.x) || !Number.isFinite(command.y)) return;
        if (actor.mode === 'sailing' || !canWalkTo(actor.islandId,command.x,command.y)) return;
        // Finding a way costs work, so taps are paced. The newest one waits its turn, unacknowledged, instead of being lost.
        info.nextDestination = this.walkTo(info, command, now, true) ? null : {...command, at:now};
        info.earlier = null;
        if (info.nextDestination) {this.startTicking(now); return;}
        break;
      case 'board': {
        if (actor.mode !== 'walking' || typeof command.boatId !== 'string') break;
        info.boarding=null; actor.path=[]; info.input=ZERO;
        const boat = this.boats.find(boat => boat.id === command.boatId && boat.islandId === actor.islandId);
        if (!boat || boat.occupant) {
          this.send(socket,{type:'travel-notice',text:'Boat taken.'});
          break;
        }
        info.input=ZERO;
        const nav=this.navFor(actor.islandId), deck=boardingPoint(boat,nav);
        if (near(actor,deck,45) || setWalkDestination(actor,nav,deck.x,deck.y)) info.boarding=boat.id;
        break;
      }
      case 'build': {
        this.send(socket,{type:'travel-notice',text:'Use an existing boat to travel between islands.'});
        break;
      }
      case 'disembark':
        if (actor.mode === 'sailing') {
          const targeted=command.x !== undefined || command.y !== undefined;
          if (targeted && (!Number.isFinite(command.x) || !Number.isFinite(command.y))) return;
          const spot=dockingSpot(actor,targeted ? {x:command.x,y:command.y} : null);
          if (!spot) {this.send(socket,{type:'travel-notice',text:HARBOR_ONLY.has(actor.islandId)?'Boats land at the dock on Booquack.':'Sail closer to the shore to dock.'}); break;}
          if (!spot.islet&&!this.allowLanding(socket,info,spot.islandId)) break;
          info.input=ZERO; info.landing=null;
          actor.sailTarget=null; actor.sailRoute=null; actor.docking=false;
          this.planDock(socket, info, spot);
        }
        break;
      case 'emote':
        if (actor.mode === 'sailing') {
          if (SAIL_EMOTES.has(command.action) && (now-info.lastEmote >= 300 || (command.action === 3 && actor.action === 2))) {
            info.lastEmote = now; playSailEmote(actor, command.action, now/1000);
          }
          break;
        }
        info.boarding=null;
        if (!Number.isInteger(command.action) || !Object.hasOwn(DURATIONS, command.action)) return;
        if (now-info.lastEmote >= 300 || (command.action === 3 && actor.action === 2)) {
          info.lastEmote = now;
          playEmote(actor, command.action, now/1000);
        }
        break;
      default:
        return;
    }
    // A walk to a tapped spot starts with all that is left of the coming tick; anything else, also a tap that waits for a
    // slide to end, counts from the moment it arrived.
    const begun = info.begun ?? 0;
    this.acknowledge(info, command.seq, command.type === 'destination' && !sliding(actor) ? begun : Math.max(begun, this.stepsInto(now)));
    if (command.type !== 'input' || now - (info.lastAttachmentAt ?? 0) >= CHECKPOINT_MS) this.attach(socket, info);
    this.startTicking(now);
  }

  // Three quick taps are fine, then one every 400 ms.
  walkTo(info, command, now, fresh = false) {
    const due = Math.max(now, info.lastDestination+DESTINATION_MS);
    if (due-now > DESTINATION_MS*2) return false;
    info.lastDestination = due;
    if (fresh) this.finishKeys(info, command, now);
    info.earlier = null;   // a key let go before a tap that had to wait its turn would call this walk off
    info.input = ZERO;
    info.boarding = null;
    info.landing = null;
    setWalkDestination(info.actor, this.navFor(info.actor.islandId), command.x, command.y);
    return true;
  }

  // Keys held until a tap or the Board button count up to that moment. Beside ice those steps decide between a walk and a slide.
  // When it `slides` in the browser already, the room takes the few steps it is behind now, and sits them out later.
  finishKeys(info, {slides}, now) {
    const into = this.stepsInto(now), {actor} = info, nav = this.navFor(actor.islandId);
    slides = slides === true && !!nav.rink;
    if (actor.mode !== 'walking' || !(slides || into && (info.earlier || info.input.x || info.input.y))) return;
    const walk = (dt, input) => walkStep(actor, nav, dt, now/1000, input);
    this.moveFor(info, walk, into);
    info.begun = Math.max(info.begun ?? 0, into);
    info.earlier = null;
    while (slides && !sliding(actor) && info.begun < into+BEHIND_STEPS) {walk(1/60, info.input); info.begun++;}
  }

  // setInterval counts from the end of the last tick, a few ms late every time: the room walked 5% slower than the
  // browsers and a long walk ended in a pull back. Each tick is aimed at its own place on a 50 ms grid instead.
  startTicking(now) {
    if (this.timer) return;
    this.steppedAt = now;
    let due = now+TICK_MS;
    const tick = () => {
      const at = Date.now();
      due = Math.min(Math.max(due, at-CATCH_UP_MS), at)+TICK_MS;
      this.timer = setTimeout(tick, Math.max(CATCH_UP_GAP_MS, due-at));
      this.step();
    };
    this.timer = setTimeout(tick, TICK_MS);
  }

  // How many of the coming tick's walking steps were already over when a command arrived.
  stepsInto(at) {
    return this.timer ? Math.max(0, Math.min(TICK_STEPS, Math.round((at-this.steppedAt)/TICK_MS*TICK_STEPS))) : 0;
  }

  // `ackSteps` counts the walking steps run since the last command took effect. The browser drops that much of its own
  // walk after the same command and replays the rest, so it stays in step with the room whatever the connection's delay.
  // A tap still waiting its turn is not confirmed, nor is anything sent after it, or the browser would forget the tap.
  acknowledge(info, seq, into = 0) {
    if (info.nextDestination && seq > info.nextDestination.seq) {info.ackAfter = {seq, at:Date.now()}; return;}
    info.ack = seq;
    info.ackSteps = -into;
  }

  // Keys change in the middle of a tick. The old keys count up to that moment and the new ones for the rest, so a
  // quick tap still moves the Ducky and letting go stops it, or its boat, where the browser did.
  // `begun` is how much of this tick finishKeys has already walked.
  moveFor(info, move, steps = TICK_STEPS) {
    const actor = info.actor, {x, y} = actor, begun = info.begun ?? 0;
    let done = begun;
    for (const {until, input} of info.earlier ?? []) {
      const end = Math.min(until, steps);
      if (end > done) move((end-done)/60, input);
      done = Math.max(done, end);
    }
    if (done < steps) move((steps-done)/60, info.input);
    if (done > begun) actor.travel = Math.hypot(actor.x-x, actor.y-y)*60/(steps-begun);
  }

  applyMovementInput(info, command, receivedAt) {
    const actor = info.actor, steers = (command.x || command.y) && !sliding(actor);   // on the ice a key steers nothing, so it calls nothing off
    if (steers || (command.stop === true && !info.landing)) this.sailRoutes?.cancel(actor);
    if (steers) {info.boarding = null; info.landing = null;}
    else if (command.stop === true) info.boarding = null;
    if (steers || command.stop === true) info.nextDestination = null;
    if (command.stop === true && !info.landing) {actor.path=[];actor.sailTarget=null;actor.docking=false;actor.pace=0;actor.heading=null;}
    const input = {x:command.x,y:command.y,run:command.run === true}, held = info.input;
    if (held.x !== input.x || held.y !== input.y || Boolean(held.run) !== input.run) {
      const pressed = info.earlier?.at(-1);
      let until = this.stepsInto(receivedAt);
      // A key counts for one step at least, also when the line hands over its press and its release together.
      if ((held.x || held.y) && until <= info.changedAt) {
        if (info.changedAt < TICK_STEPS) until = info.changedAt+1;
        else if (pressed) pressed.until--;
      }
      (info.earlier ??= []).push({until, input:held});
      info.changedAt = until;
    }
    info.input = input;
    if (typeof command.reducedMotion==='boolean') actor.reducedMotion=command.reducedMotion;
    info.inputExpires = receivedAt + INPUT_TIMEOUT_MS;
  }

  applyThrottledCommands(info, now) {
    const {seq, movement} = info.throttled;
    if (movement && movement.command.seq > info.ack && now - movement.receivedAt < INPUT_TIMEOUT_MS &&
        movement.islandId === info.actor.islandId && movement.mode === info.actor.mode) {
      if (!takeCommandToken(info, now)) return;
      this.applyMovementInput(info, movement.command, movement.receivedAt);
    }
    this.acknowledge(info, Math.max(info.ack, seq));
    info.throttled = null;
  }

  planDock(socket, info, spot) {
    const actor = info.actor;
    if (spot.harbor) {
      const id=actor.islandId;
      const water=placeRigid(id,id,harborOf(id).water,actor);
      const target=setSailDestination(actor,water.x,water.y,this.boatObstacles());
      actor.docking=Boolean(target);
      actor.dockTarget=target?{x:target[0],y:target[1]}:null;
      return;
    }
    spot.approach=landingApproach(actor,spot,this.boatObstacles());
    info.landing=spot;
    if (!near(actor,spot.approach,14) && !setSailDestination(actor,spot.approach.x,spot.approach.y,this.boatObstacles()))
      info.landing={...spot,approach:{x:actor.x,y:actor.y}};
  }

  stepMovement(now) {
    let active = false;
    let changedTravel = false;
    const obstacles=this.liveBoats(this.boatObstacles());
    for (const [socket, info] of this.connections) {
      const actor = info.actor;
      if (!actor) continue;
      if (info.throttled) {
        this.applyThrottledCommands(info, now);
        active ||= Boolean(info.throttled);
      }
      if (now >= info.inputExpires) info.input = ZERO;
      const next = info.nextDestination;
      const lost = next && (actor.mode === 'sailing' || (next.islandId ?? actor.islandId) !== actor.islandId);
      if (next && (lost || this.walkTo(info, next, now))) {
        info.nextDestination = null;
        // The browser has walked there all the while. The steps it is ahead by count as run, or it stays ahead to the end.
        const last = info.ackAfter?.seq > next.seq ? info.ackAfter : next;
        this.acknowledge(info, last.seq, Math.min(0, TICK_STEPS-Math.round((now-last.at)/TICK_MS*TICK_STEPS)));
      }
      info.ackSteps += TICK_STEPS;
      const previousBoat = actor.boatId;
      const crossing = this.simulation && (info.boarding || info.landing || actor.docking);
      const before = crossing && {actor:structuredClone(actor),
        boat:structuredClone(this.boats.find(b=>b.id === (previousBoat ?? info.boarding)) ?? null)};
      if (actor.mode === 'sailing') {
        this.recoverSailingPosition(actor,obstacles);
        this.moveFor(info, (dt,input) => sailStep(actor,dt,input,now/1000,obstacles,this.sailRoutes && ((actor,x,y) => {
          if (!this.queueSailRoute(socket,info,x,y,'reroute',now)) return false;
          actor.sailTarget=null;
          actor.sailRoute=null;
          return true;
        })));
        const boat=this.boats.find(boat => boat.id === actor.boatId && boat.occupant === actor.id);
        if (!boat) info.landing=null;
        if (boat) {
          const routePending = this.sailRoutes?.has(actor);
          if (!routePending && !info.landing && crossIsland(actor,id=>this.allowLanding(socket,info,id),obstacles)) {
            changedTravel = true;
            info.input=ZERO;
            info.inputExpires=0;
          }
          Object.assign(boat,{x:actor.x,y:actor.y,turn:actor.turn,islandId:actor.islandId});
          if (!routePending && info.landing && (near(actor,info.landing.approach,14) || !actor.sailTarget)) {
            const spot=info.landing; info.landing=null;
            if (!spot.islet&&!this.allowLanding(socket,info,spot.islandId)) continue;
            const local=spot.islet?reframeIslet(actor.islandId,spot.islandId,ISLETS.find(i=>i.id===spot.islet),actor):unplaceRigid(actor.islandId,spot.islandId,actor);
            const parking=this.boatParking({...boat,...local,islandId:spot.islandId},spot);
            if(!parking){
              actor.sailTarget=null;actor.sailRoute=null;actor.docking=false;
              this.send(socket,{type:'travel-notice',text:'No room to park here. Try another stretch of shore.'});
              continue;
            }
            if(!spot.islet&&!this.chargeBogLanding(socket,info,spot.islandId))continue;
            Object.assign(actor,local); actor.islandId=spot.islandId; info.islandId=spot.islandId;
            Object.assign(boat,{x:actor.x,y:actor.y,islandId:actor.islandId});
            this.parkBoat(boat,spot,now,parking);
            changedTravel = true;
            const landed=boat.landing ?? spot;
            Object.assign(actor,{x:landed.x,y:landed.y,mode:'walking',boatId:null,path:[],travel:0,pace:0,heading:null,docking:false,sailTarget:null,sailRoute:null});
            info.input=ZERO;
          } else if (!routePending && actor.docking && near(actor,actor.dockTarget??harborOf(actor.islandId).water,12)) {
            const local=unplaceRigid(actor.islandId,actor.islandId,boat);
            const landing=harborOf(actor.islandId).land;
            const parking=this.boatParking({...boat,...local},landing);
            if(!parking){
              actor.docking=false;actor.sailTarget=null;actor.sailRoute=null;
              this.send(socket,{type:'travel-notice',text:'No room at this dock. Try another stretch of shore.'});
              continue;
            }
            if (!this.allowLanding(socket,info,actor.islandId)||!this.chargeBogLanding(socket,info,actor.islandId)) continue;
            Object.assign(boat,local);
            this.parkBoat(boat,landing,now,parking);
            changedTravel = true;
            const landed=boat.landing ?? landing;
            Object.assign(actor,{x:landed.x,y:landed.y,mode:'walking',boatId:null,path:[],travel:0,pace:0,heading:null,docking:false,sailTarget:null});
            info.input=ZERO;
          }
        }
      } else {
        info.landing=null;
        const nav=this.navFor(actor.islandId);
        this.moveFor(info, (dt, input) => walkStep(actor, nav, dt, now/1000, input));
        if ((info.input.x || info.input.y) && !sliding(actor)) info.boarding=null;   // a key held since the slide
        const boat=info.boarding && this.boats.find(boat => boat.id === info.boarding && boat.islandId === actor.islandId);
        const aboard=boat && near(actor,boardingPoint(boat,nav),45);
        if (info.boarding && (aboard || !actor.path.length)) {
          info.boarding=null;
          actor.path=[];
          // A boat someone else holds is taken; a free boat you could not walk to is out of reach.
          if (!boat || boat.occupant) this.send(socket,{type:'travel-notice',text:'Boat taken.'});
          else if (!aboard) this.send(socket,{type:'travel-notice',text:"Can't walk to that boat from here."});
          else {
            if(actor.islandId===BOG_ISLAND)this.karma.endBogEntry(info.account);
            boat.occupant=actor.id; boat.departure=actor.islandId;
            delete boat.unattendedAt;
            delete boat.returnRetryAt;
            if (boat.landing) boat.landing=null;
            Object.assign(actor,{x:boat.x,y:boat.y,turn:boat.turn,mode:'sailing',boatId:boat.id,action:0,until:0,travel:0,pace:0,heading:null,ice:null,sailTarget:null,exitLocked:false,jumpLeft:0});
            changedTravel = true;
            info.input=ZERO;
          }
        }
      }
      if (this.simulation && this.transferIfNeeded(socket, info, previousBoat, before)) continue;
      active ||= !!(info.nextDestination || info.input.x || info.input.y || actor.travel || actor.path.length || actor.sailTarget || info.boarding || info.landing || actor.jumpLeft > 0 || actor.until > now/1000 || sliding(actor));
    }
    this.steppedAt = now;
    const walking = new Map();
    for (const info of this.connections.values()) {
      const actor = info.actor;
      info.earlier = null;
      info.begun = Math.max(0, (info.begun ?? 0)-TICK_STEPS);
      info.changedAt -= TICK_STEPS;
      if (actor?.mode !== 'walking') continue;
      if (!walking.has(actor.islandId)) walking.set(actor.islandId, []);
      walking.get(actor.islandId).push(actor);
    }
    for (const [islandId, walkers] of walking) if (walkers.length > 1 && separateActors(walkers,this.navFor(islandId),.05)) active=true;
    return {active, changedTravel};
  }

  step() {
    const now = Date.now();
    this.expire(now);
    let {active, changedTravel} = this.stepMovement(now);
    active ||= Boolean(this.sailRoutes?.size);
    if (this.simulation) this.updateKarma(now);
    else this.karma.update(now);
    for (const [socket, info] of this.connections) {
      if (info.actor && (changedTravel || !active || now - (info.lastAttachmentAt ?? 0) >= CHECKPOINT_MS)) this.attach(socket, info);
    }
    if (changedTravel || this.boatsDirty || now >= this.checkpointAt || !active) {
      if (changedTravel || this.boatsDirty) this.ctx.waitUntil(this.scheduleExpiry());
      this.boatsDirty = false;
      this.saveBoats(now);
    }
    this.stepCount = (this.stepCount ?? 0)+1;
    if (!active || this.stepCount % 2 === 0) this.broadcast();
    if (!active) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }

  saveSailingResume(info, now) {
    const boat = this.boats.find(boat => boat.occupant === info.actor.id);
    if (boat) boat.unattendedAt = now;
    this.saveBoats(now,info);
  }

  webSocketClose(socket) {
    if(this.bog?.members.has(socket)){this.bog.close(socket);return;}
    const info = this.connections.get(socket);
    if (!info) return;
    this.sailRoutes?.cancel(info.actor);
    this.connections.delete(socket);
    if (this.globeSubscribers.delete(socket)) this.updateGlobeTimer();
    if (info.actor) {
      const now = Date.now();
      const resumable = this.simulation || this.session(info.digest,now)?.canPlay;
      if (!resumable) this.releaseBoat(info.actor.id);
      if (resumable) this.saveSailingResume(info,now);
      else this.saveBoats(now);
    }
    this.schedulePresenceBroadcast();
    this.ctx.waitUntil(this.scheduleExpiry());
  }

  webSocketError(socket) {
    this.webSocketClose(socket);
    socket.close(1011, 'Connection lost');
  }
}

export default {fetch:() => new Response('Not found', {status:404})};
