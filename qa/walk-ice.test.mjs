import assert from 'node:assert/strict';
import nodeTest from 'node:test';
import {delayedRoom,delayedSimulation,hold,join,pass,start,timersLate} from './helpers/delayed-room.mjs';
import {addPlayer,seeded} from './room-harness.mjs';
import {IslandRoom} from '../worker/index.js';
import {mapOf,prepareIslandMap} from '../src/world/island-maps.js';
import {WORLD_ISLANDS} from '../src/world/world-map.js';
import {boardingPoint,navOf} from '../src/gameplay/islands.js';
import {ARRIVAL_SPOTS} from '../src/gameplay/arrival-spots.js';
import {DURATIONS,RUN_SPEED,WALK_SPEED,playEmote,setWalkDestination,startJump,walkStep} from '../src/gameplay/player-motion.js';
import {BEHIND_STEPS,ICE_CRASH,onIce,onRink,sliding} from '../src/gameplay/rink-slide.js';

// Once with exact timers, and once with the few ms late they have on Cloudflare.
const test=(name,run)=>{for(const late of [0,3])nodeTest(late?`${name}, timers ${late} ms late`:name,()=>{timersLate(late);return run();});};
const islandId=WORLD_ISLANDS.find(i=>i.theme==='snow').id;await prepareIslandMap(islandId);
const map=mapOf(islandId),nav=navOf(islandId),FRAME=1000/60,still={x:0,y:0},DELAYS=[30,60,100,200];
const gap=(a,b)=>Math.hypot(a.x-b[0],a.y-b[1]);
const duck=([x,y])=>({x,y,previousX:x,previousY:y,turn:0,path:[],until:0,pace:0,travel:0,action:0,emoteVersion:0,mode:'walking',heading:null,jumpLeft:0});

// Straight lines across an ice path with snow on both sides. `at(d)` is d px along it; the ice runs from `near` to `far`.
const lanes=[];
for(const {samples} of nav.icePaths)for(let i=4;i<samples.length-4;i+=5){
 const [x,y]=samples[i],[ax,ay]=samples[i-1],[bx,by]=samples[i+1],l=Math.hypot(bx-ax,by-ay)||1,at=d=>[x-(by-ay)/l*d,y+(bx-ax)/l*d];
 if(!onIce(nav,x,y)||!nav.clearLine(at(-320),at(320)))continue;
 let near=0,far=0;while(onIce(nav,...at(near-1)))near--;while(onIce(nav,...at(far+1)))far++;
 let more=false;for(let d=-320;d<=320;d+=4)more||=(d<near-2||d>far+2)&&onIce(nav,...at(d));
 if(!more&&far-near<200)lanes.push({at,near,far});
}
// Spots 60 px out on the snow with the lake straight ahead, for walking onto it with a key.
const [cx,cy]=nav.rink.heart,shores=[];
for(const [dx,dy] of [[0,-1],[0,1],[1,0],[-1,0],[1,1],[-1,-1],[1,-1],[-1,1]])for(const side of [-200,-100,0,100,200]){
 const l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l;let x=cx-uy*side,y=cy+ux*side;if(!onRink(nav.rink,x,y))continue;
 while(onIce(nav,x,y)){x-=ux;y-=uy;}
 if(nav.clearLine([x-ux*80,y-uy*80],[x+ux*20,y+uy*20])&&!onIce(nav,x-ux*60,y-uy*60))shores.push({x:x-ux*60,y:y-uy*60,dx,dy});
}
const until=(done,step,what)=>{for(let n=0;n<1500;n++){if(done())return;step();}assert.fail(`never ${what}`);};
const reaches=(from,to)=>{const end=nav.route(...from,...to).at(-1);return !!end&&Math.hypot(end[0]-to[0],end[1]-to[1])<1;};
async function player([x,y],delay,uneven=0,random=seeded(3)){const room=await delayedRoom(),p=join(room,{islandId,x,y,delay,uneven,random});start(room,[p]);return p;}
// Notes the furthest your Ducky was drawn from where this browser has it, and its longest step in one frame.
function watch(p){let last={...p.client.view()};const seen={off:0,step:0,each(){const v=p.client.view();seen.off=Math.max(seen.off,Math.hypot(p.client.offsetX,p.client.offsetY));seen.step=Math.max(seen.step,Math.hypot(v.x-last.x,v.y-last.y));last={...v};}};return seen;}
async function slider(i,delay,uneven=0,random){
 const shore=shores[i%shores.length],p=await player([shore.x,shore.y],delay,uneven,random);hold(p,shore.dx,shore.dy);
 until(()=>p.client.player.ice?.phase==='glide',()=>pass([p],FRAME),'reached the ice');
 return p;
}
const arrived=(p,goal,what)=>{assert.ok(gap(p.actor,goal)<1,`${what}: the room stopped ${gap(p.actor,goal).toFixed(0)} px short`);assert.ok(gap(p.client.view(),goal)<1,`${what}: the browser shows it ${gap(p.client.view(),goal).toFixed(0)} px away`);};

nodeTest('the map still has ice to test on',()=>{assert.ok(lanes.length>5,`${lanes.length} lanes`);assert.ok(shores.length>5,`${shores.length} shores`);});

nodeTest('a tapped walk ends where you tapped, however much ice is on the way',()=>{
 const random=seeded(20261222),{origin:o={x:0,y:0},width,height}=map.walk,spots=ARRIVAL_SPOTS[islandId];let crossed=0;
 const spot=ice=>{for(;;){const p=[o.x+random()*width,o.y+random()*height];if(nav.walkable(...p)&&(ice===undefined||onIce(nav,...p)===ice)&&reaches(spots[0],p))return p;}};
 for(let i=0;i<60;i++){
  const from=i%3?spot(i%3===2):spots[i%spots.length];let to;do to=spot(i%4===0?true:undefined);while(i%2&&Math.hypot(to[0]-from[0],to[1]-from[1])>900);
  const a=duck(from);setWalkDestination(a,nav,...to);let ice=false;
  for(let t=0;t<90&&a.path.length;t+=.05){walkStep(a,nav,.05,t,still);ice||=onIce(nav,a.x,a.y);}
  for(let t=0;t<2;t+=.05)walkStep(a,nav,.05,t,still);
  crossed+=ice;assert.ok(gap(a,to)<=12,`${from.map(Math.round)} to ${to.map(Math.round)} ended ${gap(a,to).toFixed(0)} px away`);
 }
 assert.ok(crossed>30,`only ${crossed} walks met ice`);
});

nodeTest('it glides over at an even walking pace, without a spin, and is back on its feet on the snow',()=>{
 for(const {at} of lanes)for(const reducedMotion of [false,true]){
  const a=duck(at(-300)),input={...still,reducedMotion};setWalkDestination(a,nav,...at(300));let turned=0,glided=0;
  for(let i=0;i<20;i++)walkStep(a,nav,1/60,0,input);
  until(()=>gap(a,at(300))<=40,()=>{
   const {turn}=a;walkStep(a,nav,1/60,0,input);turned+=Math.abs(a.turn-turn);
   assert.ok(Math.abs(a.travel-WALK_SPEED)<1,`went ${a.travel.toFixed(0)} px a second`);
   if(a.ice){glided++;assert.equal(a.ice.phase,'done');}
  },'got across');
  assert.ok(turned<.2,`turned ${turned.toFixed(1)}`);assert.ok(glided>5,'other players see it glide');assert.equal(a.ice,null,'and walk again on the snow');
 }
});

nodeTest('after arriving on ice it stands there through a jump and an emote, until a key moves it',()=>{
 for(const {at} of lanes){
  const a=duck(at(-200)),goal=at(0);setWalkDestination(a,nav,...goal);let t=0;const wait=s=>{for(let i=0;i<s*60;i++)walkStep(a,nav,1/60,t+=1/60,still);};
  wait(4);assert.ok(gap(a,goal)<.01,`moved ${gap(a,goal).toFixed(0)} px`);assert.equal(a.action,0);
  startJump(a);wait(.3);assert.ok(a.jumpLeft>0);wait(1);
  playEmote(a,5,t);wait(1);assert.equal(a.action,5,'the emote plays');wait(DURATIONS[5]);assert.equal(a.action,0);assert.ok(gap(a,goal)<.01,'and it is still there');
  const {turn}=a;walkStep(a,nav,1/60,t,{x:1,y:0});assert.equal(a.ice?.phase,'glide');wait(.2);assert.ok(gap(a,goal)>30);assert.ok(a.turn-turn>1,'a key spins it off');
 }
 // an emote on the way calls the walk off, on ice as on snow
 const {at,near}=lanes[0],a=duck(at(-200));setWalkDestination(a,nav,...at(200));let t=0;until(()=>gap(a,at(near+20))<5,()=>walkStep(a,nav,1/60,t+=1/60,still),'walked onto the ice');
 playEmote(a,3,t);const {x,y}=a;for(let i=0;i<500;i++)walkStep(a,nav,1/60,t+=1/60,still);assert.ok(gap(a,[x,y])<.01);
});

nodeTest('a key on the way over ice calls the walk off and slides, as from the snow',()=>{
 const {at,near}=lanes[0],a=duck(at(-200)),keys={x:1,y:0};setWalkDestination(a,nav,...at(200));let t=0;
 until(()=>gap(a,at(near+20))<5,()=>walkStep(a,nav,1/60,t+=1/60,still),'walked onto the ice');
 const b=duck([a.x,a.y]);b.turn=a.turn;let crashed=false;
 for(let i=0;i<900;i++){const input=i<5?keys:still;walkStep(a,nav,1/60,t+=1/60,input);walkStep(b,nav,1/60,t,input);
  assert.ok(gap(a,[b.x,b.y])<.01&&Math.abs(a.turn-b.turn)<1e-9,'the very same slide');crashed||=a.ice?.phase==='crash';}
 assert.ok(crashed);assert.equal(a.path.length,0);
});

nodeTest('a spot tapped during a slide or its crash waits for both, and is then walked to from there',()=>{
 for(const [i,{x,y,dx,dy}] of shores.entries())for(const wait of [1,20,'crash']){
  const a=duck([x,y]),free=duck([x,y]),keys={x:dx,y:dy};let t=0,slid=0,tapped=false,crash=0;const to=lanes[i%lanes.length].at(i%2?-300:0);
  for(let n=0;n<4000&&!(tapped&&!a.path.length&&!a.ice?.vx);n++){
   const input=slid?still:keys;walkStep(a,nav,1/60,t+=1/60,input);walkStep(free,nav,1/60,t,input);if(a.ice)slid++;
   if(!tapped&&(wait==='crash'?a.ice?.phase==='crash':slid===wait)){tapped=true;assert.ok(setWalkDestination(a,nav,...to));}
   if(a.ice?.phase==='crash'){crash++;assert.ok(gap(a,[free.x,free.y])<.01,'the slide ends where it would have');}
  }
  assert.ok(Math.abs(crash/60-ICE_CRASH)<.05,`the crash took ${(crash/60).toFixed(2)} s`);
  assert.ok(gap(a,to)<1,`tapped ${wait}: ended ${gap(a,to).toFixed(0)} px away`);
 }
});

test('room and browser agree all the way when you tap before, on and after the edge of the ice',async()=>{
 let i=0;for(const delay of DELAYS)for(const [from,to] of [['snow','snow'],['snow','before'],['snow','edge'],['snow','ice'],['snow','after'],['ice','snow'],['ice','ice']]){
  const {at,near,far}=lanes[i++%lanes.length],d={snow:280,before:near-3,edge:near+3,ice:0,after:far+3};
  const p=await player(at(from==='ice'?near+10:-280),delay,20),goal=at(from==='ice'&&to==='ice'?far-10:d[to]),seen=watch(p),what=`${from} to ${to} at ${delay} ms`;
  p.client.destination(...goal);pass([p],3500,seen.each);arrived(p,goal,what);
  assert.ok(seen.off<1,`${what}: pulled ${seen.off.toFixed(1)} px`);assert.ok(seen.step<WALK_SPEED/60+.1,`${what}: ${seen.step.toFixed(1)} px in a frame`);
 }
});

test('and when you tap during a slide, in the crash, many times, or with the key still down',async()=>{
 let i=0;for(const delay of DELAYS)for(const when of [1,2,3,8,30,'crash','many','held','held at once']){
  const p=await slider(i,delay,10),what=`${when} at ${delay} ms`,goal=lanes[i%lanes.length].at(i++%2?-300:0);
  const held=String(when).startsWith('held');if(!held)hold(p,0,0);
  if(when==='crash')until(()=>p.client.player.ice?.phase==='crash',()=>pass([p],FRAME),'crashed');else if(when!=='held at once')pass([p],FRAME*(when>0?when-1:12));
  const seen=watch(p);if(when==='many')for(let k=0;k<6;k++){p.client.destination(...lanes[k%lanes.length].at(300));pass([p],70);}
  p.client.destination(...goal);if(held){pass([p],250,seen.each);hold(p,0,0);}
  let s=0;do pass([p],1000,when==='many'?()=>{}:seen.each);while((p.actor.path.length||p.actor.ice?.vx)&&++s<60);
  pass([p],1500);arrived(p,goal,what);assert.ok(seen.off<12,`${what}: pulled ${seen.off.toFixed(1)} px`);
 }
});

// The room can still be a few steps short of the ice then.
test('a tap in the very first moment of a slide, on an uneven line, pulls nothing back either',async()=>{
 for(const delay of DELAYS)for(let i=0;i<20;i++){
  const p=await slider(i,delay,30,seeded(i)),goal=lanes[i%lanes.length].at(i%2?-300:0),seen=watch(p);p.client.destination(...goal);hold(p,0,0);pass([p],1200,seen.each);
  assert.ok(seen.off<20,`${delay} ms, ${i}: pulled ${seen.off.toFixed(0)} px`);assert.ok(sliding(p.actor)||p.actor.path.length||gap(p.actor,goal)<1,'and it is not forgotten');
 }
});

test('a key pressed on a tapped walk over ice slides in the room and the browser alike',async()=>{
 for(const delay of DELAYS)for(let i=0;i<3;i++){
  const {at,near}=lanes[i],p=await player(at(-250),delay);p.client.destination(...at(280));until(()=>gap(p.client.player,at(near+30))<5,()=>pass([p],FRAME),'walked onto the ice');
  const seen=watch(p);hold(p,1,0);pass([p],450,seen.each);assert.ok(sliding(p.client.player)&&sliding(p.actor));hold(p,0,0);pass([p],9000,seen.each);
  assert.ok(seen.off<8,`${delay} ms: pulled ${seen.off.toFixed(1)} px`);assert.ok(gap(p.client.view(),[p.actor.x,p.actor.y])<1);assert.equal(p.actor.path.length,0);
 }
});

test('the shortest press of a key slides in the room too, also when the line hands it over with its release',async()=>{
 for(const delay of DELAYS)for(let i=0;i<24;i++){
  const {at}=lanes[i%lanes.length],p=await player(at(-60),delay,30,seeded(i));p.client.destination(...at(0));pass([p],1500+i*7);arrived(p,at(0),'before the key');
  const seen=watch(p);let slid=false;hold(p,...[[1,0],[-1,0],[0,1],[0,-1]][i%4]);pass([p],17,seen.each);hold(p,0,0);pass([p],800,()=>{seen.each();slid||=sliding(p.actor);});
  assert.ok(slid,`${delay} ms, ${i}: the room never heard of the key`);assert.ok(seen.off<12,`${delay} ms, ${i}: pulled ${seen.off.toFixed(0)} px`);
 }
});

test('a tap that has to wait its turn is not lost to a key let go in the same moment',async()=>{
 let ran=0;
 for(const delay of DELAYS)for(let i=0;i<20;i++){
  const {at,near}=lanes[i%lanes.length],from=at(near-100),goal=at(i%2?0:-310);if(!nav.walkable(...from)||!reaches(from,goal))continue;
  const p=await player(from,delay,0,seeded(i));ran++;
  for(let k=0;k<3;k++){p.client.destination(...at(near-90-k*12));pass([p],FRAME*(3+i%5));}
  hold(p,...[[1,0],[-1,0],[0,1],[0,-1]][i%4]);pass([p],FRAME*(1+i%3));hold(p,0,0);p.client.destination(...goal);until(()=>!p.actor.path.length&&!p.client.player.path.length,()=>pass([p],500),'came to rest');pass([p],1500);
  arrived(p,goal,`${delay} ms, ${i}`);
 }
 assert.ok(ran>30,`${ran} cases`);
});

test('a tap on a Ducky that the slide runs into is not lost',async()=>{
 let ran=0;
 for(const delay of DELAYS)for(let i=0;i<shores.length&&i<8;i++){
  const {x,y,dx,dy}=shores[i],l=Math.hypot(dx,dy),ahead=[x+dx/l*290,y+dy/l*290];if(!onIce(nav,...ahead)||!nav.clearLine([x,y],ahead))continue;ran++;
  const p=await player([x,y],delay),other=join(p.room,{islandId,x:ahead[0],y:ahead[1],delay});start(p.room,[p,other]);
  hold(p,dx,dy);until(()=>p.client.player.ice?.phase==='glide',()=>pass([p,other],FRAME),'reached the ice');pass([p,other],100);hold(p,0,0);p.client.destination(...ahead);
  let met=false;const each=()=>{met||=sliding(p.actor)&&gap(p.actor,[other.actor.x,other.actor.y])<46;};pass([p,other],delay+100,each);
  until(()=>!sliding(p.actor)&&!p.actor.path.length,()=>pass([p,other],100,each),'came to rest');pass([p,other],1000);
  assert.ok(met,'it slid into the other Ducky');const beside=gap(p.actor,[other.actor.x,other.actor.y]);assert.ok(beside<60,`${delay} ms, ${i}: stopped ${beside.toFixed(0)} px from the Ducky it was sent to`);
 }
 assert.ok(ran>8,`${ran} cases`);
});

nodeTest('keys, taps and the Board button sent as fast as can be make nobody faster, and end no slide early',async()=>{
 timersLate(0);const random=seeded(8);let slides=0;
 for(let i=0;i<16;i++){
  // An honest room first. Then every tap claims to come from a slide: a few steps in advance, which are paid back.
  const lead=i%2?BEHIND_STEPS/60*RUN_SPEED:0,room=await delayedRoom(),{x,y,dx,dy}=shores[i%shores.length],{socket,actor}=addPlayer(room,900+i,{islandId,x,y}),{id:boatId}=room.boats.find(b=>b.islandId===islandId),step=room.step.bind(room);
  let seq=0,phase=null;const trail=[[x,y]],send=command=>room.webSocketMessage(socket,JSON.stringify({seq:++seq,islandId,...(lead&&{slides:true}),...command})),any=()=>Math.floor(random()*3)-1;
  room.step=()=>{step();if(actor.mode!=='walking')return;for(const n of [1,20])if(trail.length>=n)assert.ok(gap(actor,trail.at(-n))<=RUN_SPEED*.05*n+lead+.01,`went ${gap(actor,trail.at(-n)).toFixed(1)} px in ${n} ticks`);trail.push([actor.x,actor.y]);
   const now=actor.ice?.phase??null;if(now!==phase){slides+=now==='glide';if(phase==='glide')assert.equal(now,'crash');}phase=now;};
  for(let n=0;n<200&&actor.mode==='walking';n++){
   for(let k=0;k<4;k++){const r=random();send(r<.35?{type:'input',...(r<.25?{x:dx,y:dy}:{x:any(),y:any()}),run:true}:r<.6?{type:'input',x:0,y:0}:r<.7?{type:'input',x:0,y:0,stop:true}:r<.96?{type:'destination',x:actor.x+any()*200,y:actor.y+any()*200}:{type:'board',boatId});}
   pass([],3+random()*25);
  }
  clearTimeout(room.timer);
 }
 assert.ok(slides>5,`${slides} slides`);
});

// Then the room may stop a hair short of the ice that the browser already slides on. The room has the last word.
test('a key let go right at the edge of the ice leaves the Ducky in one place, not two',async()=>{
 let slid=0,stood=0;
 for(const delay of DELAYS)for(let i=0;i<48;i++){
  const {x,y,dx,dy}=shores[i%4],l=Math.hypot(dx,dy),ux=dx/l,uy=dy/l,back=i*.35,p=await player([x-ux*back,y-uy*back],delay,20,seeded(i));
  hold(p,dx,dy);until(()=>onIce(nav,p.client.player.x+ux*16,p.client.player.y+uy*16),()=>pass([p],FRAME),'came near the ice');hold(p,0,0);
  let on=false;pass([p],14000,()=>{on||=!!p.actor.ice;});if(on)slid++;else stood++;
  const off=gap(p.client.view(),[p.actor.x,p.actor.y]);assert.ok(off<1,`${delay} ms, ${i}: ${off.toFixed(0)} px apart`);
 }
 assert.ok(slid&&stood,`both happen: ${slid} slid, ${stood} stood`);
});

test('the same holds in the split rooms production runs, over deltas',async()=>{
 for(const delay of DELAYS)for(const from of ['snow','slide']){
  const {at}=lanes[1],shore=shores[0],start0=from==='snow'?at(-280):[shore.x,shore.y],goal=at(280),room=await delayedSimulation(islandId);
  const p=join(room,{islandId,x:start0[0],y:start0[1],delay,uneven:10,random:seeded(5)});start(room,[p]);pass([p],700);assert.ok(p.client.player,'the Ducky is there');
  if(from==='slide'){hold(p,shore.dx,shore.dy);until(()=>p.client.player.ice?.phase==='glide',()=>pass([p],FRAME),'reached the ice');pass([p],150);hold(p,0,0);}
  const seen=watch(p);p.client.destination(...goal);until(()=>!p.actor.path.length&&!sliding(p.actor)&&gap(p.actor,goal)<1,()=>pass([p],100,seen.each),`arrived from ${from}`);
  pass([p],1000,seen.each);arrived(p,goal,`${from} at ${delay} ms`);assert.ok(seen.off<8,`${from} at ${delay} ms: pulled ${seen.off.toFixed(1)} px`);
  assert.ok(p.client.heard.filter(type=>type==='delta').length>10);
 }
});

nodeTest('a room falls asleep around a Ducky that stands on ice, and others are told it does not slide',async()=>{
 timersLate(0);const {at}=lanes[0],p=await player(at(-200),50),seen=join(p.room,{islandId,x:at(-300)[0],y:at(-300)[1],delay:20});start(p.room,[p,seen]);
 p.client.destination(...at(0));pass([p,seen],3000);assert.equal(p.room.timer,null,'the room still ticks');
 const pose=seen.client.poses().find(q=>q.id===p.actor.id);assert.deepEqual(pose.ice,{phase:'done',elapsed:0});assert.ok(gap(pose,at(0))<1);
 pass([p,seen],60_000);arrived(p,at(0),'a minute later');
 // and it is not left behind on the way to another island
 hold(p,1,0);pass([p,seen],60);hold(p,0,0);pass([p,seen],6000);assert.equal(p.actor.ice,null);
});

nodeTest('standing on ice survives a restart of the room, and a walk cut off by the connection is finished',async()=>{
 timersLate(0);const {at}=lanes[0],room=await delayedRoom(),p=join(room,{islandId,x:at(-200)[0],y:at(-200)[1]}),[[socket]]=room.connections;let saved;
 socket.serializeAttachment=info=>{saved=JSON.stringify(info);};start(room,[p]);p.client.destination(...at(0));pass([p],3000);
 socket.deserializeAttachment=()=>JSON.parse(saved);room.ctx.getWebSockets=()=>[socket];const again=new IslandRoom(room.ctx),{actor}=again.connections.get(socket);
 for(let i=0;i<60;i++)again.step();assert.ok(gap(actor,at(0))<1,`moved ${gap(actor,at(0)).toFixed(0)} px`);
 again.connections.get(socket).input={x:1,y:0};again.connections.get(socket).inputExpires=Infinity;again.step();assert.equal(actor.ice?.phase,'glide','a key still slides');
 for(const cut of ['ice','slide']){
  const q=cut==='ice'?await player(at(-200),50):await slider(1,50),goal=at(250);
  if(cut==='slide'){hold(q,0,0);pass([q],100);}
  q.client.destination(...goal);pass([q],cut==='ice'?800:300);assert.ok(q.actor.ice,'cut off on the ice');
  q.client.reset();Object.assign([...q.room.connections.values()][0],{ack:0,ackSteps:0,input:still});Object.assign(q.actor,{path:[],pace:0,travel:0});q.client.id=q.actor.id;q.room.broadcast();
  for(let s=0;s<60&&(s<3||q.actor.path.length||q.actor.ice?.vx);s++)pass([q],1000);pass([q],1500);arrived(q,goal,cut);
 }
});

nodeTest('a boat is reached and boarded across the ice, also when asked for in a slide, and the ice stays behind',async()=>{
 timersLate(0);const sample=await delayedRoom(),boats=sample.boats.filter(b=>b.islandId===islandId&&!b.occupant);assert.ok(boats.length);
 const crosses=(from,path)=>path.some((q,i)=>{const a=i?path[i-1]:from;for(let k=0;k<=20;k++)if(onIce(nav,a[0]+(q[0]-a[0])*k/20,a[1]+(q[1]-a[1])*k/20))return true;return false;});
 const from=ARRIVAL_SPOTS[islandId].concat(shores.map(s=>[s.x,s.y])).find(s=>{const to=boardingPoint(boats[0],nav);return reaches(s,[to.x,to.y])&&crosses(s,nav.route(...s,to.x,to.y));});
 assert.ok(from,'a walk to the boat that crosses ice');
 for(const sliding of [false,true]){
  const p=sliding?await slider(0,60):await player(from,60);
  // The key is still down when the button is pressed, and let go before the crash.
  p.client.board(boats[0].id);if(sliding){pass([p],250);hold(p,0,0);}
  for(let s=0;s<90&&p.actor.mode!=='sailing';s++)pass([p],1000);pass([p],300);
  assert.equal(p.client.mode,'sailing',sliding?'asked for in a slide':'walked');assert.equal(p.actor.ice,null);assert.equal(p.client.player.ice,null);
 }
});
