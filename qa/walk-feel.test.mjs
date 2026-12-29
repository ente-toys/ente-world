import assert from 'node:assert/strict';
import nodeTest from 'node:test';
import {delayedRoom,delayedSimulation,join,hold,pass,start,timersLate,pauseRoom} from './helpers/delayed-room.mjs';
import {seeded} from './room-harness.mjs';
import {mapOf} from '../src/world/island-maps.js';
import {boardingPoint} from '../src/gameplay/islands.js';
import {JUMP_SECONDS,RUN_SPEED,WALK_SPEED,walkStep} from '../src/gameplay/player-motion.js';

// Once with exact timers, and once with the few ms late they have on Cloudflare.
const test=(name,run)=>{for(const late of [0,3])nodeTest(late?`${name}, timers ${late} ms late`:name,()=>{timersLate(late);return run();});};
const nav=mapOf('home').nav(),spawn=mapOf('home').spawn;
const clearAround=(x,y,r)=>{for(let d=0;d<=r;d+=20)for(let a=0;a<24;a++)if(!nav.walkable(x+Math.cos(a*Math.PI/12)*d,y+Math.sin(a*Math.PI/12)*d))return false;return true;};
// A meadow with nothing in the way, so only the connection can disturb the walk.
const meadow=(()=>{for(let y=0;y<6000;y+=60)for(let x=-1000;x<7000;x+=60)if(clearAround(x,y,520))return {x,y};throw Error('no open meadow on Home');})();
const DELAYS=[15,50,100];
async function player(delay,at=meadow,random=seeded(9)){const room=await delayedRoom(),p=join(room,{...at,delay,uneven:20,random});start(room,[p]);return p;}
// A player on a line that can be held up: messages sent while `line.held` is set arrive that many ms late, and the rest queue behind them.
async function onLine(delay,at){const line={held:0},room=await delayedRoom(),p=join(room,{...at,delay,uneven:1,random:()=>line.held});start(room,[p]);
 return Object.assign(p,{hiccup(ms,each){line.held=ms;pass([p],60,each);line.held=0;}});}
// How far your Ducky goes back along x while `ms` pass.
const backward=(p,ms,others=[])=>{let last=p.client.view().x,back=0;pass([p,...others],ms,()=>{const {x}=p.client.view();back+=Math.max(0,last-x);last=x;});return back;};

test('letting go stops your Ducky where it would stop with no delay at all',async()=>{
 for(const delay of DELAYS)for(const run of [false,true])for(let i=0;i<6;i++){
  const p=await player(delay,{x:meadow.x-400,y:meadow.y});
  hold(p,1,0,run);pass([p],1000+i*7);
  const from=p.client.view().x;let back=0,last=from;
  hold(p,0,0);pass([p],1200,()=>{const {x}=p.client.view();back+=Math.max(0,last-x);last=x;});
  const coast=(run?RUN_SPEED:WALK_SPEED)*.06;
  assert.ok(last-from<coast+16,`${delay} ms ${run?'run':'walk'} slid ${(last-from).toFixed(0)} px, ${coast.toFixed(0)} is its own coast`);
  assert.ok(back<10,`${delay} ms: crept back ${back.toFixed(1)} px`);
 }
});

test('a turn neither skids nor looks the wrong way first',async()=>{
 for(const delay of DELAYS)for(let i=0;i<6;i++){
  const p=await player(delay,{x:meadow.x-300,y:meadow.y-200});
  hold(p,1,0);pass([p],800+i*7);
  const from=p.client.view().x;let turn=p.client.player.turn;
  hold(p,0,1);pass([p],600,()=>{assert.ok(Math.abs(p.client.player.turn)<=Math.abs(turn)+.05,`${delay} ms: faced away again`);turn=p.client.player.turn;});
  assert.ok(Math.abs(p.client.view().x-from)<12,`${delay} ms: skidded ${(p.client.view().x-from).toFixed(0)} px`);
 }
});

test('holding a key keeps an even speed',async()=>{
 for(const delay of DELAYS){
  const p=await player(delay,{x:meadow.x-400,y:meadow.y});let last,slow=Infinity,n=0;
  hold(p,1,0);pass([p],2000,()=>{const {x}=p.client.view();if(++n>14)slow=Math.min(slow,(x-last)*60);last=x;});
  assert.ok(slow>WALK_SPEED*.95,`${delay} ms: dropped to ${slow.toFixed(0)}`);
 }
});

test('your Ducky is not drawn inside the thing it walks into',async()=>{
 const random=seeded(5),dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];
 const deep=({x,y})=>{for(let r=0;r<120;r+=4)for(let a=0;a<16;a++)if(nav.walkable(x+Math.cos(a*Math.PI/8)*r,y+Math.sin(a*Math.PI/8)*r))return r;return 120;};
 for(let i=0;i<24;i++){
  let x,y;do{x=spawn.x+(random()*2-1)*1500;y=spawn.y+(random()*2-1)*1100;}while(!nav.walkable(x,y));
  const p=await player(90,{x,y},random);let worst=0;const look=()=>{worst=Math.max(worst,deep(p.client.view()));};
  hold(p,...dirs[i%8],i%2===1);pass([p],2200,look);hold(p,0,0);pass([p],600,look);
  // every solid thing keeps at least 16 px of clear ground round it, so less than that never reaches the drawing
  assert.ok(worst<16,`${x|0},${y|0}: ${worst} px in`);
 }
});

test('a jump plays forward, and Space on landing always jumps again',async()=>{
 for(const delay of DELAYS){
  const p=await player(delay,{x:meadow.x-400,y:meadow.y});hold(p,1,0);
  for(let i=0;i<8;i++){
   assert.ok(p.client.jump(),`${delay} ms: press ${i+1} was refused`);
   let left=p.client.player.jumpLeft,room=0;
   pass([p],JUMP_SECONDS*1000+10,()=>{assert.ok(p.client.player.jumpLeft<=left+1e-9,`${delay} ms: played backwards`);left=p.client.player.jumpLeft;room=Math.max(room,p.actor.jumpLeft);});
   assert.ok(room>JUMP_SECONDS-.11,`${delay} ms: the room dropped jump ${i+1}`);
  }
 }
});

test('the last of several quick taps is where your Ducky goes',async()=>{
 for(const delay of DELAYS)for(const taps of [2,6]){
  const p=await player(delay);
  for(let i=0;i<taps;i++){p.client.destination(meadow.x+(i%2?-300:300),meadow.y+i*10);pass([p],90);}
  pass([p],4000);const goal={x:meadow.x-300,y:meadow.y+(taps-1)*10};
  assert.ok(Math.hypot(p.actor.x-goal.x,p.actor.y-goal.y)<2,`${taps} taps at ${delay} ms ended at ${p.actor.x|0},${p.actor.y|0}`);
  assert.ok(Math.hypot(p.client.view().x-goal.x,p.client.view().y-goal.y)<3);
 }
 // a key pressed while a tap waits its turn wins over it
 const p=await player(50);for(let i=0;i<6;i++){p.client.destination(meadow.x-300,meadow.y+i*10);pass([p],30);}
 hold(p,1,0);pass([p],300);hold(p,0,0);pass([p],1500);assert.ok(p.actor.x>meadow.x-60,'the old tap did not come back');assert.equal(p.actor.path.length,0);
});

test('a key tapped for less than a room tick still moves your Ducky in the room',async()=>{
 for(let i=0;i<10;i++){const p=await player(50);const from=p.actor.x;pass([p],i*5);hold(p,1,0);pass([p],34);hold(p,0,0);pass([p],800);
  assert.ok(p.actor.x>from+1,'it moved');assert.ok(Math.abs(p.client.view().x-p.actor.x)<1);}
});

test('the browser and the room take the same way round everything',()=>{
 const random=seeded(11),dirs=[[1,0],[1,1],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1],[1,-1]];let met=0;
 for(let i=0;i<900;i++){
  const x=spawn.x+(random()*2-1)*2200,y=spawn.y+(random()*2-1)*1500,[dx,dy]=dirs[i%8],far=500/Math.hypot(dx,dy);
  if(!nav.walkable(x,y)||nav.clearLine([x,y],[x+dx*far,y+dy*far]))continue;met++;
  const duck=()=>({x,y,previousX:x,previousY:y,turn:0,path:[],until:0,action:0,travel:0}),here=duck(),there=duck(),keys={x:dx,y:dy,run:i%3===0};
  for(let t=0;t<3;t+=.05){
   for(let k=0;k<3;k++)walkStep(here,nav,1/60,t,keys);
   walkStep(there,nav,.05,t,keys);
   assert.ok(Math.hypot(here.x-there.x,here.y-there.y)<1,`${x|0},${y|0} going ${dx},${dy}`);
  }
 }
 assert.ok(met>150,`${met} walks met something`);
});

test('a room that does not count steps still works',async()=>{
 const p=await player(50,{x:meadow.x-400,y:meadow.y}),{client}=p,take=client.snapshot.bind(client);
 client.snapshot=message=>take({...message,self:{...message.self,steps:undefined}});
 hold(p,1,0);pass([p],1000);hold(p,0,0);pass([p],1500);
 assert.ok(Math.abs(client.view().x-p.actor.x)<1);assert.ok(p.actor.x>meadow.x-300);
});

test('a boat stops where you let go, without snapping',async()=>{
 for(const delay of DELAYS){
  const room=await delayedRoom(),boat=room.boats.find(b=>b.islandId==='home'&&!b.occupant),at=boardingPoint(boat,nav);
  const p=join(room,{x:at.x,y:at.y,delay,uneven:10,random:seeded(3)});start(room,[p]);
  p.client.board(boat.id);pass([p],1500);assert.equal(p.client.mode,'sailing');
  let moved=0;
  for(const [x,y] of [[1,0],[0,1],[-1,0],[0,-1]]){
   const from={...p.client.view()};let last=from,step=0;const watch=()=>{const v=p.client.view();step=Math.max(step,Math.hypot(v.x-last.x,v.y-last.y));last={...v};};
   hold(p,x,y);pass([p],2000,watch);const off={...p.client.view()};moved+=Math.hypot(off.x-from.x,off.y-from.y);
   hold(p,0,0);pass([p],1500,watch);const end=p.client.view(),drift=Math.hypot(end.x-off.x,end.y-off.y);
   assert.ok(drift<20,`${delay} ms, ${x},${y}: the boat went on ${drift.toFixed(1)} px`);
   assert.ok(step<20,`${delay} ms, ${x},${y}: the boat jumped ${step.toFixed(1)} px in one frame`);
  }
  assert.ok(moved>300,`the boat only sailed ${moved.toFixed(0)} px`);
 }
});

test('a key held straight at the corner of a wall goes round it, and straight at the wall stops',()=>{
 const wall=(x,y)=>x<0&&y<0,open={walkable:(x,y)=>!wall(x,y),clearLine:(a,b)=>{for(let i=0;i<=20;i++)if(wall(a[0]+(b[0]-a[0])*i/20,a[1]+(b[1]-a[1])*i/20))return false;return true;}};
 const walk=(x,y,keys)=>{const a={x,y,path:[],until:0,action:0,travel:0,turn:0};for(let i=0;i<120;i++)walkStep(a,open,1/60,i/60,keys);return a;};
 const round=walk(40,40,{x:-1,y:-1});assert.ok(Math.min(round.x,round.y)<-100,`stuck on the corner at ${round.x.toFixed(0)},${round.y.toFixed(0)}`);
 const stopped=walk(-200,60,{x:0,y:-1});assert.ok(Math.abs(stopped.x+200)<1&&stopped.y>=0&&stopped.travel<1,`slid along the wall to ${stopped.x.toFixed(0)},${stopped.y.toFixed(0)}`);
});

test('a walk under way when the connection drops is finished after it is back',async()=>{
 const room=await delayedRoom(),p=join(room,{x:meadow.x-300,y:meadow.y});start(room,[p]);
 const drop=()=>{p.client.reset();const info=[...room.connections.values()][0];Object.assign(info,{ack:0,ackSteps:0,input:{x:0,y:0}});Object.assign(p.actor,{path:[],pace:0,travel:0});p.client.id=p.actor.id;};
 p.client.destination(meadow.x+300,meadow.y);pass([p],600);drop();pass([p],4000);
 assert.ok(Math.hypot(p.actor.x-meadow.x-300,p.actor.y-meadow.y)<3,`stopped at ${p.actor.x.toFixed(0)}, ${(meadow.x+300-p.actor.x).toFixed(0)} px short`);
 const at=p.actor.x;drop();pass([p],1500);assert.ok(Math.abs(p.actor.x-at)<1,'and one that was over does not start again');
});

test('and one interrupted long ago is not, while one to a boat ends aboard',async()=>{
 const drop=(room,p)=>{p.client.reset();const info=[...room.connections.values()][0];Object.assign(info,{ack:0,ackSteps:0,input:{x:0,y:0},boarding:null});Object.assign(p.actor,{path:[],pace:0,travel:0});};
 const room=await delayedRoom(),p=join(room,{x:meadow.x-300,y:meadow.y});start(room,[p]);
 p.client.destination(meadow.x+300,meadow.y);pass([p],600);drop(room,p);const at=p.actor.x;pass([],60_000);p.client.id=p.actor.id;room.broadcast();pass([p],2000);
 assert.ok(p.client.player,'it is back');assert.ok(Math.abs(p.actor.x-at)<1,`set off by itself, ${(p.actor.x-at).toFixed(0)} px`);
 const harbor=await delayedRoom(),boat=harbor.boats.find(b=>b.islandId==='home'&&!b.occupant),to=boardingPoint(boat,nav);
 let from;for(let a=0;a<48&&!from;a++){const x=to.x+Math.cos(a*Math.PI/24)*300,y=to.y+Math.sin(a*Math.PI/24)*300;if(nav.walkable(x,y)&&nav.route(x,y,to.x,to.y).length)from={x,y};}
 const q=join(harbor,from);start(harbor,[q]);q.client.board(boat.id);pass([q],400);assert.equal(q.client.mode,'walking');
 drop(harbor,q);q.client.id=q.actor.id;pass([q],6000);assert.equal(q.client.mode,'sailing','it walked to the boat and stood there');
});

test('standing still for ten minutes costs nothing, and someone else can still walk past',async()=>{
 const room=await delayedRoom(),p=join(room,{...meadow}),other=join(room,{x:meadow.x-300,y:meadow.y+150});start(room,[p,other]);
 pass([p],600_000);
 // every snapshot goes through this list, so its length is what a snapshot costs
 assert.ok(p.client.walked.length<=62,`${p.client.walked.length} steps remembered`);
 hold(other,1,0);pass([p,other],1000);assert.ok(other.actor.x>meadow.x-100);
 assert.ok(p.client.walked.length<=62);assert.ok(Math.hypot(p.client.view().x-meadow.x,p.client.view().y-meadow.y)<.5);
});

test('a long walk to where you tapped stays in step with the room, so the next key does not pull you back',async()=>{
 for(const delay of DELAYS){
  const p=await player(delay,{x:-900,y:0});p.client.destination(3000,0);pass([p],10_000);assert.ok(p.actor.x>1300,`walked to ${p.actor.x|0}`);
  hold(p,0,1);const back=backward(p,1500);assert.ok(back<12,`${delay} ms: pulled back ${back.toFixed(0)} px`);
 }
});

test('nor after the room was held up on the way',async()=>{
 for(const delay of DELAYS)for(const held of [300,500,1000]){
  const p=await player(delay,{x:-900,y:0});p.client.destination(3000,0);pass([p],2000);
  pauseRoom(held);let last=p.client.view().x,jump=0,back=0;const watch=()=>{const {x}=p.client.view();jump=Math.max(jump,Math.abs(x-last));back+=Math.max(0,last-x);last=x;};
  pass([p],3000,watch);assert.ok(back<3&&jump<WALK_SPEED/60*2,`${delay} ms, ${held} ms held up: ${back.toFixed(0)} px back, ${jump.toFixed(0)} px in a frame`);
  hold(p,0,1);back=backward(p,1500);assert.ok(back<20,`${delay} ms, ${held} ms held up: the key pulled back ${back.toFixed(0)} px`);
 }
});

test('a line that is held up for half a second does not pull you back after you let go',async()=>{
 for(const delay of DELAYS)for(const held of [300,400,600])for(const run of [false,true])for(const before of [0,100,250]){
  const p=await onLine(delay,{x:meadow.x-450,y:meadow.y});hold(p,1,0,run);pass([p],700);
  let last=p.client.view().x,back=0;const watch=()=>{const {x}=p.client.view();back+=Math.max(0,last-x);last=x;};
  p.hiccup(held,watch);pass([p],before,watch);hold(p,0,0);pass([p],2000,watch);
  assert.ok(back<10,`${delay} ms, ${held} ms held up, let go ${before} ms later: ${back.toFixed(0)} px back`);
  assert.ok(Math.abs(p.client.view().x-p.actor.x)<1,'and it stands where the room has it');
 }
});

test('a line that is held up for longer than the browser remembers still ends in step with the room',async()=>{
 for(const delay of DELAYS){
  const p=await onLine(delay,{x:-900,y:0});p.client.destination(3000,0);p.hiccup(1500);pass([p],1700);
  const back=backward(p,2000);hold(p,0,1);const key=backward(p,1500);
  assert.ok(back<3&&key<15,`${delay} ms: ${back.toFixed(0)} px back on the way, ${key.toFixed(0)} px at the key`);
 }
});

test('a jump or a key let go does not lose the tap that waits its turn',async()=>{
 for(const delay of DELAYS)for(const [name,act] of [['jump',p=>p.client.jump()],['key let go',p=>{hold(p,1,0);pass([p],20);hold(p,0,0);p.client.destination(meadow.x+300,meadow.y);pass([p],20);}]]){
  const p=await player(delay);for(let i=0;i<6;i++){p.client.destination(meadow.x+(i%2?300:-300),meadow.y);pass([p],80);}
  act(p);pass([p],120);const wrong=backward(p,900);pass([p],2600);
  assert.ok(wrong<8,`${name} at ${delay} ms: went ${wrong.toFixed(0)} px the other way first`);
  assert.ok(Math.abs(p.actor.x-meadow.x-300)<2,`${name} at ${delay} ms: ended ${(p.actor.x-meadow.x).toFixed(0)}`);
 }
 // and the walk there has not run ahead of the room by the time the tap waited
 for(const delay of DELAYS){
  const p=await player(delay,{x:-900,y:0});for(let i=0;i<6;i++){p.client.destination(3000,0);pass([p],80);}
  pass([p],3000);hold(p,0,1);const back=backward(p,1500);assert.ok(back<15,`${delay} ms: pulled back ${back.toFixed(0)} px`);
 }
});

test('stopping beside another Ducky does not slide you backwards',async()=>{
 for(const delay of DELAYS)for(const run of [false,true]){
  const slid=[];
  for(let i=0;i<12;i++){
   const room=await delayedRoom(),p=join(room,{x:meadow.x-300,y:meadow.y,delay}),other=join(room,{x:meadow.x,y:meadow.y+(i%5-2)*8,delay:20});start(room,[p,other]);
   hold(p,1,0,run);pass([p,other],256/(run?RUN_SPEED:WALK_SPEED)*1000+40+i*15);
   hold(p,0,0);slid.push(backward(p,1500,[other]));
   assert.ok(Math.hypot(p.client.view().x-p.actor.x,p.client.view().y-p.actor.y)<1,'the room agrees');
  }
  slid.sort((a,b)=>a-b);assert.ok(slid[6]<6,`${delay} ms ${run?'run':'walk'}: slid back ${slid.map(x=>x.toFixed(0))}`);
 }
});

test('the same holds in the split rooms production runs, over deltas',async()=>{
 for(const delay of DELAYS)for(const run of [false,true]){
  const room=await delayedSimulation(),p=join(room,{x:meadow.x-300,y:meadow.y,delay,uneven:10,random:seeded(5)});start(room,[p]);
  assert.ok(p.client.player,'the Ducky is there');
  let last=p.client.view(),slow=Infinity,back=0;const speed=run?RUN_SPEED:WALK_SPEED;
  const watch=()=>{const v=p.client.view();slow=Math.min(slow,(v.x-last.x)*60);back=Math.max(back,last.x-v.x);last={...v};};
  hold(p,1,0,run);pass([p],600);last=p.client.view();pass([p],800,watch);
  assert.ok(slow>speed*.93,`${delay} ms: dropped to ${slow.toFixed(0)} of ${speed}`);
  hold(p,0,0);const off=p.client.view().x;back=0;pass([p],1500,watch);
  const slid=p.client.view().x-off,coast=run?24:14;
  assert.ok(slid<coast+14,`${delay} ms: slid on ${slid.toFixed(1)} px`);assert.ok(back<8,`${delay} ms: crept back ${back.toFixed(1)} px`);
  assert.ok(Math.abs(p.client.view().x-p.actor.x)<1,'the room agrees');
  assert.ok(p.client.heard.filter(type=>type==='delta').length>10,`only heard ${[...new Set(p.client.heard)]}`);
 }
});
