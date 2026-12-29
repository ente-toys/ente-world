// The real RoomClient playing in the real IslandRoom, on a clock the test drives, over a connection with delay.
let clock=1_900_000_000_000;const born=clock;
Date.now=()=>clock;performance.now=()=>clock-born+1e6;
// Cloudflare fires a timer a few ms late, and an interval counts its next round from there: every 50 ms becomes every 53.
let late=0,paused=0;const timers=new Set();
export const timersLate=ms=>{late=ms;};
const timer=(fn,ms,again)=>{const id={fn,ms,again,next:clock+ms+late,ref(){return id;},unref(){return id;}};timers.add(id);return id;};
globalThis.setInterval=(fn,ms)=>timer(fn,ms,true);
globalThis.setTimeout=(fn,ms=0)=>timer(fn,ms,false);
globalThis.clearInterval=globalThis.clearTimeout=id=>{timers.delete(id);};
// The room does nothing for `ms`, as when a slow job holds it up. What it is sent meanwhile waits.
export const pauseRoom=ms=>{paused=clock+ms;};
globalThis.location??={href:'http://localhost/'};globalThis.document??={hidden:false};globalThis.WebSocket=class{static OPEN=1;static last=null;readyState=1;constructor(){WebSocket.last=this;}send(){}close(){}};
const {makeRoom,addPlayer}=await import('../room-harness.mjs');
const {RoomClient}=await import('../../src/multiplayer/room-client.js');
const {mapOf}=await import('../../src/world/island-maps.js');
const wires=[];let joined=0;

export async function delayedRoom(){const room=await makeRoom();room.schedulePresenceBroadcast=()=>{};return room;}
// The room production runs: one simulation per island, which sends deltas and waits for them to be acknowledged.
export async function delayedSimulation(owner='home'){
 const {IslandSimulation}=await import('../../worker/simulation.js'),{ctx}=await makeRoom();
 ctx.storage.kv=new Map([['simulation-key',JSON.stringify(['walk-feel',owner])]]);
 const namespace={idFromName:name=>name,get:()=>({fetch:async()=>new Response(null,{status:204})})};
 const {room}=new IslandSimulation(ctx,{ISLAND:namespace,WORLD_PRESENCE:namespace,ISLAND_SIM:namespace,SEA_SIM:namespace});
 room.schedulePresenceBroadcast=()=>{};return room;
}

// `delay` is one way, in ms. `uneven` adds up to that much more, different for every message.
export function join(room,{islandId='home',x,y,delay=50,uneven=0,random=Math.random}={}){
 const {socket,actor}=addPlayer(room,++joined,{islandId,x,y});let down=0,up=0;
 const wire=(last,run,room=false)=>{const at=Math.max(clock+delay+random()*uneven,last);wires.push({at,run,room});return at;};
 const client=new RoomClient(()=>{});
 socket.send=data=>{down=wire(down,()=>{const message=JSON.parse(data);if(message.type==='snapshot')client.snapshot(message);});};
 client.configure(mapOf('home').nav(),mapOf('home').walk);client.id=actor.id;client.islandId=islandId;
 client.socket={readyState:1,close(){},send(data){up=wire(up,()=>room.webSocketMessage(socket,data),true);}};
 if(room.simulation){
  // Through the browser's own connection code, so deltas are merged and acknowledged as they are in the game.
  const heard=[];client.heard=heard;client.connect(true);const browser=WebSocket.last;
  socket.send=data=>{down=wire(down,()=>{heard.push(JSON.parse(data).type);browser.onmessage({data});});};
  browser.send=data=>{up=wire(up,()=>room.webSocketMessage(socket,data),true);};
  browser.onopen();socket.send(JSON.stringify({type:'welcome',id:actor.id,protocol:2,ack:0,reason:null}));
 }
 return {client,actor,room,keys:{x:0,y:0,reducedMotion:false}};
}
export const hold=(player,x,y,run=false)=>{player.keys={x,y,reducedMotion:false,...(run&&{run:true})};};

// Let `ms` pass. Every player steps 60 times a second, like a browser; `each` runs after each of those frames.
let frame=clock;
export function pass(players,ms,each=()=>{}){
 const end=clock+ms;
 const due=w=>w.room?Math.max(w.at,paused):w.at,rings=t=>Math.max(t.next,paused);
 while(clock<end-1e-6){
  clock=Math.max(clock,Math.min(end,frame,...wires.map(due),...[...timers].map(rings)));
  wires.sort((a,b)=>due(a)-due(b)||a.at-b.at);while(wires.length&&due(wires[0])<=clock+1e-9)wires.shift().run();
  for(const t of [...timers])if(rings(t)<=clock+1e-9&&timers.has(t)){if(t.again)t.next=clock+t.ms+late;else timers.delete(t);t.fn();}
  if(frame<=clock+1e-9){frame+=1000/60;for(const p of players)p.client.step(1/60,p.keys);each();}
 }
}
export function start(room,players){room.broadcast();pass(players,300);}
