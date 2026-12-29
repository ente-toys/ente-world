import assert from 'node:assert/strict';
import test from 'node:test';
import {RoomClient,OfflineFleet} from '../src/multiplayer/room-client.js';
import {mapOf} from '../src/world/island-maps.js';
import {ISLANDS} from '../src/gameplay/islands.js';
const PLAIN=ISLANDS.find(island => island.id!=='home' && mapOf(island.id).home)?.id ?? 'home';
import {destinationsFor,harborOf,boatSpots,boatHome,boatSlot,MOORING_CLEAR,harborApproachClear,boatRoom} from '../src/gameplay/islands.js';
import {JUMP_SECONDS,JUMP_CROUCH,JUMP_AIR,JUMP_LAND,JUMP_RISE,RUN_SPEED,jumpHeight,jumpPose,startJump,walkStep} from '../src/gameplay/player-motion.js';

function setup() {
  const events=[],sent=[];
  const room=new RoomClient(()=>{},()=>{},()=>{},()=>{},state=>events.push(state));
  room.id='player';
  room.socket={readyState:WebSocket.OPEN,send:data=>sent.push(JSON.parse(data)),close(){}};
  room.configure({route:(x,y,tx,ty)=>[[tx,ty]],clearLine:()=>true},{width:5800,height:4400});
  return {room,events,sent};
}
const packet=(tick,islandId='home',mode='walking')=>({epoch:'epoch',tick,islandId,online:2,
  players:[{id:'player',boatId:mode==='sailing'?'home-0':null,islandId,mode,x:mode==='sailing'?3960:1800,y:mode==='sailing'?6400:430,turn:0,action:0,emoteVersion:0,travel:0}],
  boats:[{id:'home-0',islandId,x:mode==='sailing'?3960:1800,y:mode==='sailing'?6400:430,turn:0,occupant:mode==='sailing'?'player':null}],
  self:{ack:0,path:[],emoteLeft:0},
});

test('a player outside the capped peer list still receives its authoritative pose', () => {
  const {room}=setup();
  const snapshot=packet(1);
  snapshot.self.pose=snapshot.players.pop();
  room.snapshot(snapshot);
  assert.equal(room.snapshotPlayers.get(room.id),snapshot.self.pose);
  assert.equal(room.player.x,snapshot.self.pose.x);
  assert.deepEqual(room.poses().map(p=>p.id),['player']);
  room.dispose();
});

test('remote movement catches up sooner and stops predicting when updates stall', t => {
  let clock=0;
  t.mock.method(performance,'now',()=>clock);
  const {room}=setup();
  t.after(()=>room.dispose());
  const peerAt = time => room.poses(time).find(pose=>pose.id==='peer').x;
  const receive = (tick,x,travel) => {
    const snapshot=packet(tick);
    snapshot.players.push({...snapshot.players[0],id:'peer',x,travel});
    room.snapshot(snapshot);
  };
  receive(1,1800,0);
  clock=100;
  receive(2,1810,100);
  assert.equal(peerAt(.125),1805);
  assert.equal(peerAt(.15),1810);
  assert.equal(peerAt(.2),1815);
  assert.equal(peerAt(.7),1815);

  clock=200;
  receive(3,1820,0);
  assert.equal(peerAt(.5),1820);
  clock=300;
  receive(4,2400,0);
  assert.equal(peerAt(.3),2400);
});

test('delayed nearby walkers recover smoothly through a burst, including when they stopped', t => {
  let clock=0;
  t.mock.method(performance,'now',()=>clock);
  const {room}=setup();
  t.after(()=>room.dispose());
  let tick=0;
  const receive=(at,x,travel)=>{
    clock=at;
    const snapshot=packet(++tick);
    snapshot.players.push({...snapshot.players[0],id:'peer',x,travel,action:travel?1:0});
    room.snapshot(snapshot);
  };
  const view=at=>room.poses(at/1000).find(pose=>pose.id==='peer');
  receive(0,1800,245);
  receive(100,1824.5,245);
  const frozen=view(1249).x;
  receive(1250,1849,245); // first frame released from a delayed burst
  receive(1250,2045,245);
  receive(1250,2069.5,0); // the duck completed its walk during the gap
  assert.equal(view(1250).x,frozen);
  assert.equal(view(1267).action,1);
  assert.ok(view(1267).x-frozen<7);
  receive(1350,2069.5,0);
  assert.ok(view(1367).x-view(1350).x<7);
  assert.equal(view(2200).x,2069.5);
  assert.equal(view(2200).action,0);
  receive(2600,5000,0);
  assert.equal(view(2600).x,5000,'a real relocation still snaps');
});

test('distant positions interpolate through repeated snapshots and rejoin the nearby stream', t => {
  let clock=0;
  t.mock.method(performance,'now',()=>clock);
  const {room}=setup();
  t.after(()=>room.dispose());
  const receive = (tick, at, x, positionSampleMs) => {
    clock=at;
    const snapshot=packet(tick);
    snapshot.players.push({...snapshot.players[0],id:'peer',x,travel:400,positionSampleMs});
    room.snapshot(snapshot);
  };
  const peerAt = time => room.poses(time).find(pose=>pose.id==='peer').x;

  receive(1,0,1800,1000);
  receive(2,1000,2200,1000);
  assert.equal(peerAt(1),1800);
  receive(3,1100,2200,1000);
  receive(4,1200,2200,1000);
  assert.equal(peerAt(1.5),2000);
  assert.equal(peerAt(2),2200);
  receive(5,1500,2400,0);
  assert.equal(peerAt(1.5),2000);
  assert.ok(Math.abs(peerAt(1.65)-2400)<1e-9);
});

test('try-again-later backs off across failed upgrades and resets on welcome', t => {
  let retry, delay;
  t.mock.method(globalThis,'setTimeout',(callback,ms)=>{retry=callback;delay=ms;});
  t.mock.method(Math,'random',()=>.5);
  t.mock.property(globalThis,'WebSocket',class {
    send() {}
    close() {}
  });
  const previousLocation = Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:{href:'https://room.example/'}});
  t.after(()=>{
    if(previousLocation)Object.defineProperty(globalThis,'location',previousLocation);
    else delete globalThis.location;
  });
  const room=new RoomClient(()=>{});
  t.after(()=>room.dispose());
  room.connect();
  room.socket.onclose({code:1013,wasClean:true});
  assert.equal(delay,2250);
  retry();
  room.socket.onclose({code:1006,wasClean:false});
  assert.equal(delay,4500);
  retry();
  room.socket.onmessage({data:JSON.stringify({type:'welcome',id:'player'})});
  room.socket.onclose({code:1006,wasClean:false});
  assert.equal(delay,262.5);
});

test('only an existing page reconnect sends its previous player ID', t => {
  const originalSocket = globalThis.WebSocket;
  const originalLocation = Object.getOwnPropertyDescriptor(globalThis,'location');
  const room = new RoomClient(() => {});
  globalThis.WebSocket = class {
    constructor(url) { this.url = url; }
    send() {}
    close() {}
  };
  globalThis.location = {href:'https://island.example/'};
  t.after(() => {
    room.dispose();
    globalThis.WebSocket = originalSocket;
    if (originalLocation) Object.defineProperty(globalThis,'location',originalLocation);
    else delete globalThis.location;
  });

  room.connect();
  assert.equal(room.socket.url.searchParams.has('resume'),false);
  room.socket.onmessage({data:JSON.stringify({type:'welcome',id:'player'})});
  room.socket.onclose({code:1006});
  room.connect(true,true);
  assert.equal(room.socket.url.searchParams.get('resume'),'player');
  room.connect();
  assert.equal(room.socket.url.searchParams.has('resume'),false);
});

test('ice reduced-motion input changes preserve corrected interpolation and resend without steering changes',()=>{
  const {room,sent}=setup();
  room.snapshot(packet(1));
  room.offsetX=12;room.offsetY=-4;
  const before=room.view();
  room.step(1/60,{x:1,y:0,reducedMotion:true});
  assert.deepEqual(room.prev,{x:before.x,y:before.y,turn:before.turn});
  assert.equal(sent.at(-1).reducedMotion,true);
  assert.equal(room.player.reducedMotion,true);
  const count=sent.length;
  room.step(1/60,{x:1,y:0,reducedMotion:false});
  assert.equal(sent.length,count+1);
  assert.equal(sent.at(-1).reducedMotion,false);
  assert.equal(room.player.reducedMotion,false);
  room.dispose();
});

test('jump prediction keeps walking, prevents repeated jumps, reconciles and lands remote ducks',()=>{
  const {room,sent}=setup();
  room.snapshot(packet(1));
  room.destination(1900,430);
  const path=room.player.path;
  assert.equal(room.jump(),true);
  assert.equal(room.player.jumpLeft,JUMP_SECONDS);
  assert.equal(room.player.path,path);
  const count=sent.length;
  assert.equal(room.jump(),false);
  assert.equal(sent.length,count);
  room.step(.1,{x:1,y:0});
  assert.ok(room.player.x>1800);
  assert.ok(room.player.jumpLeft<JUMP_SECONDS);
  const acknowledged=packet(2);
  acknowledged.players[0].jumpLeft=.2;
  acknowledged.players.push({...acknowledged.players[0],id:'remote',jumpLeft:.4});
  acknowledged.self.ack=room.seq;
  room.snapshot(acknowledged);
  assert.equal(room.player.jumpLeft,.2);
  assert.equal(room.poses(performance.now()/1000+.8).find(duck=>duck.id==='remote').jumpLeft,0);
  room.snapshot(packet(3,'home','sailing'));
  assert.equal(room.jump(),false);
  room.reset();
  assert.equal(room.jump(),false);
  room.dispose();
});

test('jump arc lands exactly, respects reduced motion and keeps ground collision rules',()=>{
  const actor={x:0,y:0,action:0,turn:0,path:[],until:0,travel:0};
  assert.equal(startJump(actor),true);
  assert.equal(jumpHeight(JUMP_SECONDS),0);
  assert.equal(jumpHeight(0),0);
  const apex=JUMP_SECONDS-JUMP_CROUCH-JUMP_AIR/2;
  assert.equal(jumpHeight(apex),JUMP_RISE);
  assert.ok(jumpHeight(apex,true)>0 && jumpHeight(apex,true)<jumpHeight(apex));
  for(let i=0;i<40;i++) walkStep(actor,{clearLine:()=>false,walkable:()=>false},.05,i*.05,{x:1,y:0});
  assert.equal(actor.jumpLeft,0);
  assert.deepEqual([actor.x,actor.y],[0,0]);
  assert.equal(startJump(actor),true);
  assert.equal(startJump({...actor,mode:'sailing',jumpLeft:0}),false);
});

test('the jump crouches, stretches up, leans the way it walks, squashes on landing and settles (boss 6 Nov)',()=>{
  const at=t=>jumpPose(JUMP_SECONDS-t,false,{turn:Math.PI/2,moving:true});
  assert.ok(JUMP_SECONDS>=.45 && JUMP_SECONDS<=.6);
  const crouch=at(JUMP_CROUCH*.95);
  assert.equal(crouch.phase,'crouch'); assert.equal(crouch.lift,0);
  assert.ok(crouch.sy<.8 && crouch.sx>1.15,'anticipation squash before takeoff');
  const rising=at(JUMP_CROUCH+JUMP_AIR*.15);
  assert.equal(rising.phase,'air');
  assert.ok(rising.sy>1.1 && rising.sx<.95,'stretched on the way up');
  assert.ok(at(JUMP_CROUCH+JUMP_AIR*.6).rotation>.03,'leans into the walking direction');
  assert.ok(jumpPose(JUMP_SECONDS-JUMP_CROUCH-JUMP_AIR*.6,false,{turn:-Math.PI/2,moving:true}).rotation<-.03,'and the other way walking left');
  const lift=u=>at(JUMP_CROUCH+JUMP_AIR*u).lift;
  assert.ok(lift(.2)-lift(0)>lift(.5)-lift(.3));
  assert.ok(lift(.8)-lift(1)>lift(.6)-lift(.8),'falls faster at the end');
  const top=at(JUMP_CROUCH+JUMP_AIR/2);
  assert.ok(top.shadowScale<.6 && top.shadow<.1,'the shadow shrinks and fades at the top');
  const land=at(JUMP_CROUCH+JUMP_AIR+.001);
  assert.equal(land.phase,'land'); assert.equal(land.lift,0);
  assert.ok(land.sy<.75 && land.sx>1.2,'squash on landing');
  const settled=at(JUMP_SECONDS-.0001);
  assert.ok(Math.abs(settled.sy-1)<.01 && Math.abs(settled.sx-1)<.01,'settles back to rest');
  assert.deepEqual(jumpPose(0),{lift:0,sx:1,sy:1,rotation:0,shadow:0,shadowScale:1,phase:'ground'});
  const calm=jumpPose(JUMP_SECONDS-JUMP_CROUCH-JUMP_AIR*.2,true);
  assert.equal(calm.sx,1); assert.equal(calm.rotation,0);
});

test('Shift sends a run flag with keyboard input and changing it alone resends input (boss 6 Nov)',()=>{
  const {room,sent}=setup();
  room.snapshot(packet(1));
  room.step(1/60,{x:1,y:0});
  assert.equal(sent.at(-1).type,'input'); assert.equal(sent.at(-1).run,undefined);
  room.step(1/60,{x:1,y:0,run:true});
  assert.equal(sent.at(-1).run,true);
  room.step(1/60,{x:1,y:0});
  assert.equal(sent.at(-1).run,undefined);
  room.dispose();
});

test('position corrections remain continuous at snapshots and between prediction steps',()=>{
  const {room}=setup();
  room.snapshot(packet(1));
  room.step(1/60,{x:0,y:0});
  room.setAlpha(.5);
  const before=room.view().x;
  const next=packet(2);
  next.players[0].x+=20;
  room.snapshot(next);
  assert.equal(room.view().x,before,'receiving a snapshot does not move the rendered duck');
  room.setAlpha(1);
  const endOfStep=room.view().x;
  room.step(1/60,{x:0,y:0});
  room.setAlpha(0);
  assert.equal(room.view().x,endOfStep,'starting a step does not jump to the newly decayed correction');
  room.setAlpha(1);
  assert.ok(room.view().x>endOfStep,'the correction still converges toward the server');
  const late=packet(3);
  late.players[0].x-=20;
  room.snapshot(late);
  const beforeWalk=room.view().x;
  room.step(1/60,{x:1,y:0});
  assert.ok(room.view().x>beforeWalk,'catching up to the server does not pull a walking duck backwards');
  room.dispose();
});

test('repeated server corrections do not kick walking speed forward and back',()=>{
  const {room}=setup();
  room.snapshot(packet(1));
  room.setAlpha(1);
  const input={x:1,y:0};
  for(let i=0;i<12;i++)room.step(1/60,input);
  let previousStep=245/60;
  for(let i=0;i<120;i++){
    const before=room.view().x;
    if(i%6===0){
      const next=packet(2+i);
      Object.assign(next.players[0],room.player,{x:room.player.x+(i%12===0?-8:8)});
      next.self.ack=room.seq;
      room.snapshot(next);
      assert.ok(Math.abs(room.view().x-before)<1e-9,'snapshot preserves the drawn position');
    }
    room.step(1/60,input);
    const step=room.view().x-before;
    assert.ok(step>0,'walking never reverses');
    assert.ok(Math.abs(step-previousStep)<.8,'network corrections accelerate smoothly');
    previousStep=step;
  }
  room.stopInput();
  for(let i=0;i<180;i++)room.step(1/60,{x:0,y:0});
  assert.ok(Math.hypot(room.offsetX,room.offsetY)<.001,'correction settles after stopping');
  room.dispose();
});

test('sprinting stays continuous when server ticks fall behind, then snaps on a real relocation',t=>{
  let clock=0;
  t.mock.method(performance,'now',()=>clock);
  const {room}=setup();
  t.after(()=>room.dispose());
  room.navHere=()=>({clearLine:()=>true});
  room.snapshot(packet(1));
  room.setAlpha(1);
  const input={x:1,y:0,run:true};
  let serverX=room.player.x;
  let tick=1;
  for(let frame=1;frame<=120;frame++){
    clock=frame*1000/60;
    const before=room.view().x;
    room.step(1/60,input);
    assert.ok(room.view().x>=before-1e-9,'the running duck does not move backward');
    if(frame%24!==0)continue;
    serverX+=RUN_SPEED*.1;
    const late=packet(++tick);
    Object.assign(late.players[0],{x:serverX,travel:RUN_SPEED});
    late.self.ack=room.seq;
    const drawn=room.view().x;
    room.snapshot(late);
    assert.ok(Math.abs(room.view().x-drawn)<1e-9,'a late snapshot must not snap the running duck backward');
  }
  clock+=50;
  const relocated=packet(++tick);
  relocated.players[0].x=serverX+1000;
  relocated.self.ack=room.seq;
  // Delta handling merges the pose into this map before calling snapshot.
  room.snapshotPlayers.set(room.id,relocated.players[0]);
  room.snapshot(relocated);
  assert.equal(room.view().x,relocated.players[0].x);
});

test('nearby friends choose the closest live account, retain it, and respect saves, dismissals and reconnects',()=>{
  const {room}=setup();
  const candidates=[];
  room.onNearby=player=>candidates.push(player);
  const next=packet(1);
  Object.assign(next.players[0],{accountId:'1',login:'self'});
  next.players.push(
    {...next.players[0],id:'far',accountId:'2',login:'far',x:1970},
    {...next.players[0],id:'close',accountId:'3',login:'close',x:1900},
    {...next.players[0],id:'npc',accountId:undefined,login:undefined,x:1801},
    {...next.players[0],id:'other-island',accountId:'4',login:'other',islandId:'blossom',x:1801},
  );
  room.snapshot(next);
  assert.equal(candidates.length,0,'friends must load before prompting');
  room.setFriends([]);
  assert.equal(candidates.at(-1).id,'close');
  next.tick++;
  next.players.find(player=>player.id==='far').x=1810;
  room.snapshot(next);
  assert.equal(candidates.length,1,'a nearer arrival does not replace the current prompt');
  room.dismissFriend('3');
  assert.equal(candidates.at(-1).id,'far');
  room.setFriends([{accountId:'2'}]);
  assert.equal(candidates.at(-1),null);
  room.reset();
  room.id='player';
  next.tick++;
  room.snapshot(next);
  assert.equal(candidates.at(-1),null,'reconnecting keeps saved and dismissed accounts excluded');
  room.clearFriends();
  room.setFriends([]);
  assert.equal(candidates.at(-1).id,'far');
  next.tick++;
  next.players=next.players.filter(player=>player.id!=='far');
  room.snapshot(next);
  assert.equal(candidates.at(-1).id,'close');
  next.tick++;
  next.players.find(player=>player.id==='close').x=1981;
  room.snapshot(next);
  assert.equal(candidates.at(-1),null);
  room.dispose();
});

test('boarding and island changes clear prediction and boat interpolation without replaying old commands',()=>{
  const {room,events,sent}=setup();
  room.snapshot(packet(1));
  room.destination(1850,430);
  assert.equal(room.pending.length,1);
  room.offsetX=12;
  room.snapshot(packet(2,'home','sailing'));
  assert.equal(room.pending.length,0);
  assert.equal(room.offsetX,0);
  assert.ok(room.emote(3),'dance is allowed on a boat');assert.equal(room.emote(4),false,'other emotes still wait for land');
  const commandCount=sent.length;
  assert.equal(room.destination(3960,6500),null);
  assert.equal(sent.length,commandCount);
  assert.equal(room.player.sailTarget,null);
  room.snapshot(packet(3,'blossom','sailing'));
  assert.equal(room.pending.length,0);
  assert.equal(room.player.sailTarget,null);
  assert.equal(room.islandId,'blossom');
  room.snapshot(packet(2));
  assert.equal(room.islandId,'blossom');
  assert.equal(events.at(-1).islandId,'blossom');
  room.dispose();
});

test('sailing prediction uses bounded motion and sends the authoritative island with commands',()=>{
  const {room,sent}=setup();
  room.snapshot(packet(1,PLAIN,'sailing'));
  room.step(.05,{x:0,y:1});
  assert.ok(Math.abs(room.player.y-(6400+570*.05))<1e-6);
  assert.equal(sent.at(-1).islandId,PLAIN);
  room.disembark();
  assert.equal(room.player.docking,true);
  room.step(.05,{x:1,y:0});
  assert.equal(room.player.docking,false);
  assert.equal(room.player.sailTarget,null);
  room.stopInput();
  const next=packet(2,PLAIN,'sailing');
  next.self.sailTarget={x:3960,y:6500};
  room.snapshot(next);
  assert.equal(room.player.sailTarget,null,'unacknowledged stop survives reconciliation');
  room.dispose();
});

test('only spectators can request a different island',()=>{
  const {room,sent}=setup();
  room.watch('blossom');
  assert.equal(sent.length,0);
  room.id=null;
  room.watch('unknown');
  assert.equal(sent.length,0);
  room.watch('blossom');
  assert.deepEqual(sent,[{type:'watch',islandId:'blossom'}]);
  room.dispose();
});

test('the dock button asks the server to dock at the nearest shore',()=>{
  const {room,sent}=setup();
  const next=packet(1,'home','sailing');
  const target=destinationsFor('home')[0].dock;
  Object.assign(next.players[0],{x:target.x,y:target.y-250});
  room.snapshot(next);
  room.disembark();
  assert.equal(sent.at(-1).type,'disembark');
  room.dispose();
});

const moored=(fleet,islandId)=>fleet.boats(islandId).filter(boat=>!boat.occupant && boatSpots(islandId).some(spot=>spot.x===boat.x && spot.y===boat.y));
test('offline: every island starts with all its moored boats',()=>{
  const fleet=new OfflineFleet();
  for (const id of ['home',...destinationsFor('home').map(d=>d.destination)]) assert.equal(moored(fleet,id).length,boatSpots(id).length,id);
  assert.equal(new Set(fleet.list.map(boat=>boat.id)).size,fleet.list.length,'ids are never shared');
});

test('offline: a taken boat refills its mooring once the sailor is clear, and only then',()=>{
  const fleet=new OfflineFleet(), spot=boatSpots()[4];
  assert.ok(fleet.take('home-4','me'));
  assert.equal(fleet.take('home-5','me'),null,'one boat at a time');
  assert.equal(fleet.sail('me',{x:spot.x+MOORING_CLEAR-20,y:spot.y,turn:0,islandId:'home'}),false,'still beside the mooring: no refill yet');
  assert.equal(moored(fleet,'home').length,boatSpots('home').length-1);
  assert.equal(fleet.sail('me',{x:spot.x+MOORING_CLEAR+40,y:spot.y,turn:0,islandId:'home'}),true);
  const fresh=fleet.boats('home').find(boat=>boat.id!=='home-4' && boatSlot(boat)===4 && boatHome(boat)==='home');
  assert.ok(fresh && !fresh.occupant,'a fresh boat waits at the mooring');
  assert.deepEqual([fresh.x,fresh.y],[spot.x,spot.y]);
  assert.equal(moored(fleet,'home').length,boatSpots('home').length);
  assert.equal(fleet.boats('home').length,boatSpots('home').length+1,'every mooring full + 1 sailing');
  assert.ok(fleet.take(fresh.id,'friend'),'the next sailor takes the refill');
});

test('offline: crossing to another island refills home and keeps the boat where you landed',()=>{
  const fleet=new OfflineFleet(), away=destinationsFor('home')[0], there=away.destination, per=boatSpots(there).length;
  fleet.take('home-0','me');
  const water=harborOf(there).water;
  assert.equal(fleet.sail('me',{x:water.x,y:water.y,turn:0,islandId:there}),true);
  assert.equal(moored(fleet,'home').length,boatSpots('home').length,'the jetty you left is full again');
  assert.equal(moored(fleet,there).length,per,'the island you reach already has all its boats');
  const boat=fleet.land('me');
  assert.equal(boat.id,'home-0');
  assert.ok(fleet.list.includes(boat));
  assert.equal(boat.occupant,null);
  assert.ok(harborApproachClear(boat));assert.ok(boatRoom(boat,fleet.list));
  assert.equal(fleet.boats(there).length,per+1);
  assert.ok(fleet.take(boat.id,'friend'),'another sailor can take the parked arrival boat');
  assert.equal(fleet.boats('home').length,boatSpots('home').length);
});

test('offline: stepping off beside your own empty mooring ties the boat back up',()=>{
  const fleet=new OfflineFleet(), spot=boatSpots()[1];
  fleet.take('home-1','me');
  fleet.sail('me',{x:spot.x+60,y:spot.y+40,turn:1,islandId:'home'});
  fleet.land('me');
  const boat=fleet.list.find(boat=>boat.id==='home-1');
  assert.ok(boat && !boat.occupant);
  assert.deepEqual([boat.x,boat.y],[spot.x,spot.y]);
  assert.equal(fleet.boats('home').length,boatSpots('home').length);
});

test('a refilled boat appears at its mooring, never slides in from the sailing one',()=>{
  const {room}=setup(), spot=boatSpots()[2];
  const first=packet(1,'home','sailing');
  first.boats=[{id:'home-2',islandId:'home',x:spot.x+400,y:spot.y,turn:0,occupant:'player'}];
  room.snapshot(first);
  const next=packet(2,'home','sailing');
  next.boats=[...first.boats,{id:'home-2~a',islandId:'home',x:spot.x,y:spot.y,turn:spot.turn,occupant:null,spawnedAt:Date.now()}];
  room.snapshot(next);
  const fresh=room.boatPoses().find(boat=>boat.id==='home-2~a');
  assert.deepEqual([fresh.x,fresh.y],[spot.x,spot.y]);
  assert.equal(fresh.travel,0);
  room.dispose();
});

test('fresh snapshots keep the socket alive while a pong is missing', t => {
  let clock = 0;
  let heartbeat;
  t.mock.method(performance, 'now', () => clock);
  t.mock.method(globalThis, 'setInterval', callback => { heartbeat = callback; });
  globalThis.location = {href: 'https://room.example/'};
  globalThis.document = {hidden: false};
  t.after(() => {
    delete globalThis.location;
    delete globalThis.document;
  });
  t.mock.property(globalThis, 'WebSocket', class {
    static OPEN = 1;
    readyState = 1;
    sent = [];
    send(message) { this.sent.push(message); }
    close() {}
  });

  const room = new RoomClient(() => {});
  t.after(() => room.dispose());
  room.connect();
  const socket = room.socket;
  const receive = message => socket.onmessage({data: JSON.stringify(message)});
  socket.onopen();
  receive({type: 'welcome', id: 'player'});
  receive({type: 'snapshot', ...packet(1)});
  clock = 5000;
  heartbeat();

  clock = 14_900;
  receive({type: 'delta', epoch: 'epoch', islandId: 'home', baseTick: 1, tick: 2,
    players: {removed: [], changed: []}, boats: {removed: [], changed: []}, self: packet(2).self});
  clock = 15_000;
  heartbeat();
  assert.strictEqual(room.socket, socket);
  assert.deepEqual(socket.sent, ['{"type":"updates","nearby":true}', 'ping', 'ping']);

  clock = 24_900;
  receive({type: 'snapshot', ...packet(2)});
  clock = 25_000;
  heartbeat();
  assert.notStrictEqual(room.socket, socket);
});

test('a handoff keeps the source scene through a failed upgrade and accepts a fresh baseline', t => {
  const originalLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
  Object.defineProperty(globalThis,'location',{configurable:true,value:{href:'https://room.example/'}});
  t.after(()=>originalLocation ? Object.defineProperty(globalThis,'location',originalLocation) : delete globalThis.location);
  class Socket {
    static OPEN=1;
    readyState=1;
    sent=[];
    send(data){this.sent.push(JSON.parse(data));}
    close(){this.readyState=3;}
  }
  t.mock.property(globalThis,'WebSocket',Socket);
  let retry;
  t.mock.method(globalThis,'setTimeout',fn=>{retry=fn;});
  const room=new RoomClient(()=>{});
  t.after(()=>room.dispose());
  const receive=(socket,message)=>socket.onmessage({data:JSON.stringify(message)});
  room.connect(true);
  const original=room.socket;
  receive(original,{type:'welcome',id:'player',protocol:2});
  receive(original,{type:'snapshot',...packet(15)});
  receive(original,{type:'transfer',version:1,player:'player',generation:2});
  assert.equal(original.readyState,1);
  room.socket.onclose({code:1006,wasClean:false});
  assert.equal(room.player.id,'player');
  retry();
  const destination=room.socket;
  receive(destination,{type:'welcome',id:'player',protocol:2,ack:14});
  receive(destination,{type:'snapshot',...packet(1,'sunset','sailing'),epoch:'destination'});
  assert.equal(original.readyState,3);
  assert.equal(room.mode,'sailing');
  assert.equal(room.islandId,'sunset');
  assert.deepEqual(destination.sent.at(-1),{type:'snapshot-ack',epoch:'destination',tick:1});
});

test('walking speed stays even when snapshots arrive unevenly',t=>{
  let clock=0;
  t.mock.method(performance,'now',()=>clock);
  const {room}=setup();
  t.after(()=>room.dispose());
  room.navHere=()=>({clearLine:()=>true});
  room.snapshot(packet(1));
  room.setAlpha(1);
  const startX=room.player.x, speed=245;
  // The server moves the duck 0.1 s per snapshot; delivery jitters by up to 120 ms, as seen live.
  const delays=[.02,.13,.05,.11,.01,.09,.12,.03,.07,.1];
  const arrivals=Array.from({length:60},(_,i)=>({k:i+1,t:(i+1)*.1+.06+delays[i%delays.length]})).sort((a,b)=>a.t-b.t);
  let next=0,tick=1,latest=0;
  const speeds=[];
  for(let frame=1;frame<=360;frame++){
    clock=frame*1000/60;
    const before=room.view().x;
    room.step(1/60,{x:1,y:0});
    while(next<arrivals.length&&arrivals[next].t<=clock/1000){
      const {k}=arrivals[next++];
      if(k<latest)continue;
      latest=k;
      const late=packet(++tick);
      late.players[0].x=startX+Math.max(0,k*.1-.06)*speed;
      late.self.ack=room.seq;
      room.snapshot(late);
    }
    if(frame>90)speeds.push((room.view().x-before)*60);
  }
  const low=Math.min(...speeds), high=Math.max(...speeds);
  assert.ok(low>speed*.85&&high<speed*1.15,`drawn speed ranges ${Math.round(low)}-${Math.round(high)} per second`);
});
