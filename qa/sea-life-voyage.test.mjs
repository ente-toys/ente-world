// Sails away from every harbour on 24 headings for a minute, on a computer and on a phone, with the real sea module,
// and measures how long a player waits for something to look at. Wave lines are not counted, and neither is kelp,
// which is only a faint shape under water.
import test from 'node:test';
import assert from 'node:assert/strict';
import {Container,Texture,TextureSource} from 'pixi.js';
import {createSeaLife} from '../src/rendering/pixi/sea-life.js';
import {ISLANDS,harborOf,canSail,SAIL_SPEED} from '../src/gameplay/islands.js';
import {mapOf} from '../src/world/island-maps.js';
import {seaPosition} from '../src/world/sphere-coordinates.js';
import {SEA_LIFE_ART} from '../src/world/sea-life-spots.js';

const VIEWS={computer:[750,500],phone:[487,1055]}, HEADINGS=24, MINUTE=60, DT=.1;
const home=mapOf('home'), start=id=>{const p=seaPosition(id,harborOf(id).water);return {x:p.x+home.cx,y:p.y+home.cy};};
// More sprites than this at once, on any screen, would be a change of cost and should be a decision.
const SPRITES=48, BIRDS=9;

async function launch(seed,extra={}){
  let n=seed;const random=()=>(n=n*16807%2147483647)/2147483647, water=new Container(), air=new Container();
  const sea=createSeaLife(water,{random,air,unload(){},load:async src=>new Texture({label:src,source:new TextureSource({width:200,height:100})}),...extra});
  // everything drawn that is not a wave line, a ring or a fish still under water
  const shown=()=>[...sea.layer.children.flatMap(g=>g.children),...air.children].filter(s=>s.visible&&s.label&&/^(?:spot|guest|leap)-/.test(s.label));
  const waves=()=>sea.layer.children.flatMap(g=>g.children).filter(s=>s.visible&&s.texture?.label===SEA_LIFE_ART.wave.src);
  return {sea,air,shown,waves};
}
// The part of the sea a sprite covers: left, top, right, bottom.
const boxOf=s=>{const w=Math.abs(s.scale.x)*s.texture.width,h=Math.abs(s.scale.y)*s.texture.height;return [s.x-w*s.anchor.x,s.y-h*s.anchor.y,s.x+w*(1-s.anchor.x),s.y+h*(1-s.anchor.y)];};
const touch=(a,b,by=0)=>a[0]+by<b[2]&&b[0]+by<a[2]&&a[1]+by<b[3]&&b[1]+by<a[3];
// Wave lines are watched as well: one that is new, or has been moved, must be out of view when it happens.
function watchWaves(waves){
  let before=new Map();
  return (cx,cy,hw,hh)=>{
    const now=new Map(),out=[];
    for(const s of waves()){
      const b=boxOf(s),was=before.get(s);now.set(s,[s.x,s.y,s.alpha]);
      if((!was||Math.hypot(was[0]-s.x,was[1]-s.y)>150)&&s.alpha>.35&&touch(b,[cx-hw,cy-hh,cx+hw,cy+hh],8))out.push(`wave line at ${s.x-cx|0},${s.y-cy|0}`);
    }
    before=now;return out;
  };
}
// Is there a shore in view? Then the player has an island to look at.
function shore(cx,cy,hw,hh){
  for(let x=60-hw;x<=hw-60;x+=180)for(let y=60-hh;y<=hh-60;y+=180)if(!canSail(cx+x,cy+y,'home',30))return true;
  return false;
}
async function voyage({x,y,turn,hw,hh,seed,reduced=false,seconds=MINUTE,speed=SAIL_SPEED}){
  const {sea,air,shown,waves}=await launch(seed), boat={id:'me',occupant:'duck',travel:speed,turn,x,y};
  let t=0;const update=()=>sea.update({boats:[boat],t,player:boat,camera:{x:boat.x,y:boat.y-90},islandId:'home',sailing:true,halfWidth:hw,halfHeight:hh,reduced});
  update();await new Promise(setImmediate);update();
  const waits=[], kinds={}, order=[], groups=new Map(), born=new Set(shown()), out={sprites:0,birds:0,pops:[],leaps:0,bare:0}, rolled=watchWaves(waves);
  rolled(boat.x,boat.y-90,hw,hh);let last=0,clear=0,land=true,side=1,mark={...boat,t:0};
  for(let k=1;(t=k*DT)<seconds;k++){
    if(speed){
      // hold the course; along a coast, turn just enough to clear it and keep to the side already chosen
      const turns=[.25,.5,.8,1.2,1.6,2.1,2.7];let go=null;
      for(const o of [0,...turns.map(o=>o*side),...turns.map(o=>-o*side)]){
        const a=turn+o,q={x:boat.x+Math.sin(a)*speed*DT,y:boat.y+Math.cos(a)*speed*DT};
        if(canSail(q.x,q.y,'home',90)){go={...q,turn:a};if(o)side=Math.sign(o);break;}
      }
      if(!go)break;Object.assign(boat,go);
      // in a bay with nowhere to go: this crossing is over
      if(t-mark.t>=4){if(Math.hypot(boat.x-mark.x,boat.y-mark.y)<700)break;mark={...boat,t};}
    }
    update();
    const cx=boat.x,cy=boat.y-90,now=new Set();
    out.sprites=Math.max(out.sprites,sea.stats.sprites);out.birds=Math.max(out.birds,sea.stats.birds);
    if(k%5===1)land=shore(cx,cy,hw,hh);
    let any=land;const moved=rolled(cx,cy,hw,hh);if(t>1||reduced)out.pops.push(...moved);   // as the sea fades in, the first few are already there
    for(const s of shown()){
      const jumps=/fish-jump/.test(s.texture?.label??'');
      // nothing may appear inside the view, except a fish that leaps out of the water
      if(!jumps){now.add(s);if(!born.has(s)&&Math.abs(s.x-cx)<hw&&Math.abs(s.y-cy)<hh)out.pops.push(`${s.label} at ${s.x-cx|0},${s.y-cy|0}`);}
      if(s.label.startsWith('leap-')){out.leaps++;continue;}   // the small leaps beside the boat are a bonus
      // seen means solid enough to notice, well inside the view, and there for the best part of a second
      if(s.texture?.label===SEA_LIFE_ART.kelp.src||s.alpha<.45||Math.abs(s.x-cx)>hw-50||Math.abs(s.y-cy)>hh-50)continue;
      any=true;let g=groups.get(s.label);if(!g||t-g.to>2.5)groups.set(s.label,g={from:t,to:t,counted:false});
      g.to=t;if(g.counted||t-g.from<.9)continue;
      g.counted=true;const kind=s.label.startsWith('spot')?'placed':s.label.split('-')[1];kinds[kind]=(kinds[kind]??0)+1;
      if(kind!=='placed')order.push(kind);
      // pieces of one group that come in together are one arrival
      if(g.from-last>1.5)waits.push(g.from-last);last=Math.max(last,g.from);
    }
    born.clear();for(const s of now)born.add(s);
    if(land)last=t;
    if(any)clear=t;else out.bare=Math.max(out.bare,t-clear);
  }
  if(t-last>1.5)out.rest=t-last;
  sea.dispose();assert.equal(air.children.length,0,'gulls go with the sea');
  return {...out,waits,kinds,order};
}
const middle=list=>[...list].sort((a,b)=>a-b)[list.length>>1];

for(const [view,[hw,hh]]of Object.entries(VIEWS))test(`on any heading from any harbour something worth seeing comes into view, on a ${view}`,async t=>{
  const waits=[],kinds={};let longest=[0],sprites=0,birds=0,bare=0;
  for(const [n,{id,name}]of ISLANDS.entries())for(let k=0;k<HEADINGS;k++){
    const turn=k*2*Math.PI/HEADINGS,r=await voyage({...start(id),turn,hw,hh,seed:1+n*1009+k*31});
    assert.deepEqual(r.pops,[],`${name}, heading ${k*15}`);
    for(const w of [...r.waits,r.rest??0])if(w>longest[0])longest=[w,name,k*15];
    waits.push(...r.waits);for(const q in r.kinds)kinds[q]=(kinds[q]??0)+r.kinds[q];
    sprites=Math.max(sprites,r.sprites);birds=Math.max(birds,r.birds);bare=Math.max(bare,r.bare);
  }
  const usual=middle(waits),late=waits.filter(w=>w>8).length/waits.length;
  t.diagnostic(`${view}: longest wait ${longest[0].toFixed(1)} s (${longest[1]}, heading ${longest[2]}), median ${usual.toFixed(1)} s, over 8 s ${(late*100).toFixed(1)}% of ${waits.length}, nothing at all in view for at most ${bare.toFixed(1)} s, at most ${sprites} sprites and ${birds} gulls, ${JSON.stringify(kinds)}`);
  assert.ok(usual>4&&usual<7,`usual wait ${usual} s: neither crowded nor bare`);
  // a long wait only ever happens while an earlier shoal is still keeping the boat company
  assert.ok(late<.01,`${late*100}% of waits are over 8 s`);assert.ok(longest[0]<12,`${longest}`);assert.ok(bare<8,`${bare} s of nothing but waves`);
  assert.ok(sprites<=SPRITES,`${sprites} sprites`);assert.ok(birds<=BIRDS,`${birds} gulls`);
  // no one sight takes over
  const company=Object.entries(kinds).filter(([q])=>q!=='placed'),all=company.reduce((n,[,c])=>n+c,0);
  assert.equal(company.length,5);for(const [q,c]of company)assert.ok(c/all>.05&&c/all<.4,`${q} ${c} of ${all}`);
});
test('the company that comes along never falls into an obvious pattern',async()=>{
  const r=await voyage({...start('home'),turn:0,hw:750,hh:500,seed:5,seconds:120}),q=await voyage({...start('home'),turn:0,hw:750,hh:500,seed:6,seconds:120});
  assert.ok(r.order.length>=10);assert.notDeepEqual(r.order.slice(0,8),q.order.slice(0,8));
  const gaps=r.waits.map(w=>Math.round(w*2));assert.ok(new Set(gaps).size>=4,`${gaps}`);
});
test('a boat at rest in harbour is not crowded',async()=>{
  for(const {id,name}of ISLANDS)for(const [hw,hh]of Object.values(VIEWS)){
    for(const seed of [9,10,11]){
      const r=await voyage({...start(id),turn:Math.PI,hw,hh,seed,speed:0}),n=r.order.length;
      assert.ok(n<=4,`${name}: ${n} groups in a minute`);assert.deepEqual(r.pops,[],name);
    }
  }
});
test('with reduced motion the company waits in the water ahead, quite still, and nothing flies or leaps',async()=>{
  for(const [hw,hh]of Object.values(VIEWS)){
    const waits=[];
    for(const id of ['home','isle-250','isle-249'])for(let k=0;k<8;k++){
      const r=await voyage({...start(id),turn:k*Math.PI/4,hw,hh,seed:3+k,reduced:true});
      assert.deepEqual(r.pops,[]);assert.equal(r.leaps,0);assert.equal(r.birds,0);assert.ok(!r.kinds.leapers&&!r.kinds.gulls);waits.push(...r.waits);assert.ok(r.bare<8,`${id}, heading ${k*45}: ${r.bare} s of nothing but waves`);
    }
    assert.ok(Math.max(...waits)<12&&middle(waits)<7,`${Math.max(...waits)} ${middle(waits)}`);
  }
  // sailing past at full speed, each fish keeps its place in the water
  const {sea,shown}=await launch(4),boat={id:'me',occupant:'duck',travel:SAIL_SPEED,turn:0,x:-3000+home.cx,y:5200+home.cy},was=new Map();let seen=0;
  for(let k=0;k<600;k++){
    boat.y+=SAIL_SPEED*.02;sea.update({boats:[boat],t:k*.02,player:boat,camera:{x:boat.x,y:boat.y-90},islandId:'home',sailing:true,halfWidth:750,halfHeight:500,reduced:true});if(k<2)await new Promise(setImmediate);
    const now=shown().filter(s=>s.label.startsWith('guest-'));
    for(const s of now){const p=was.get(s);if(p&&p[0]===s.label){seen++;assert.deepEqual(p,[s.label,s.x,s.y,s.rotation]);}was.set(s,[s.label,s.x,s.y,s.rotation]);}
  }
  assert.ok(seen>100);sea.dispose();
});
test('ten minutes of steering and stopping: nothing pops, wave lines cross nothing, no fish leaps out of the sand, and the pool stops growing',async()=>{
  for(const [n,[hw,hh]]of Object.values(VIEWS).entries()){
    const {sea,air,shown,waves}=await launch(31+n),boat={id:'me',occupant:'duck',travel:SAIL_SPEED,turn:0,...start('home')},rolled=watchWaves(waves);
    let m=7+n,t=0,want=0,turnAt=6,restTill=-1,was=new Set(),half=0,leaps=0;const rnd=()=>(m=m*16807%2147483647)/2147483647,dt=.05;
    const update=()=>sea.update({boats:[boat],t,player:boat,camera:{x:boat.x,y:boat.y-90},islandId:'home',sailing:true,halfWidth:hw,halfHeight:hh});
    update();await new Promise(setImmediate);update();
    for(let k=1;(t=k*dt)<600;k++){
      if(t>turnAt){want=boat.turn+(rnd()-.5)*4;turnAt=t+4+rnd()*18;if(rnd()<.25)restTill=t+3+rnd()*6;}
      const d=Math.atan2(Math.sin(want-boat.turn),Math.cos(want-boat.turn));boat.turn+=Math.max(-.15,Math.min(.15,d));boat.travel=t<restTill?0:SAIL_SPEED;
      const q={x:boat.x+Math.sin(boat.turn)*boat.travel*dt,y:boat.y+Math.cos(boat.turn)*boat.travel*dt};
      if(canSail(q.x,q.y,'home',90))Object.assign(boat,q);else{want=boat.turn+1.2;boat.travel=0;}
      update();const cx=boat.x,cy=boat.y-90,view=[cx-hw,cy-hh,cx+hw,cy+hh],now=new Set(shown()),moved=rolled(cx,cy,hw,hh);
      if(t>1)assert.deepEqual(moved,[],`at ${t.toFixed(1)} s`);
      for(const s of now)if(!was.has(s)&&k>2&&!/fish-jump/.test(s.texture?.label??''))assert.ok(Math.abs(s.x-cx)>hw||Math.abs(s.y-cy)>hh,`${s.label} pops at ${t.toFixed(1)} s`);
      was=now;if(t<300)half=Math.max(half,sea.stats.sprites+sea.stats.birds);
      if(k%4)continue;
      const solid=[...now].filter(s=>/rock|sandbar|buoy/.test(s.texture?.label??'')&&touch(boxOf(s),view)).map(s=>[s.label,boxOf(s)]),lines=waves().filter(s=>s.alpha>.35&&touch(boxOf(s),view)).map(boxOf);
      for(const [i,a]of lines.entries()){for(const b of lines.slice(0,i))assert.ok(!touch(a,b,12),`wave lines cross at ${t.toFixed(1)} s`);for(const [name,b]of solid)assert.ok(!touch(a,b,12),`a wave line runs into ${name} at ${t.toFixed(1)} s`);}
      for(const s of now)if(/fish-jump/.test(s.texture?.label??'')){leaps++;for(const [name,b]of solid)assert.ok(!touch(boxOf(s),b,30),`a fish leaps out of ${name} at ${t.toFixed(1)} s`);}
    }
    assert.ok(leaps>100);assert.ok(sea.stats.sprites+sea.stats.birds<=half+6,`${half} sprites after five minutes, ${sea.stats.sprites+sea.stats.birds} after ten`);
    sea.dispose();assert.equal(air.children.length,0);
  }
});
test('fish under water slip aside for a passing boat, and never dart',async()=>{
  // straight through every shoal that can be met in two minutes, one frame at a time
  let close=0;
  for(const seed of [3,8,21,34]){
    const {sea,shown}=await launch(seed),boat={id:'me',occupant:'duck',travel:SAIL_SPEED,turn:seed,...start('home')},was=new Map();boat.x-=3000;boat.y+=1500;let t=0;
    const dt=1/60,update=()=>sea.update({boats:[boat],t,player:boat,camera:{x:boat.x,y:boat.y-90},islandId:'home',sailing:true,halfWidth:750,halfHeight:500});update();await new Promise(setImmediate);
    for(let k=1;(t=k*dt)<90;k++){
      boat.turn=seed+t*.25;boat.x+=Math.sin(boat.turn)*SAIL_SPEED*dt;boat.y+=Math.cos(boat.turn)*SAIL_SPEED*dt;update();
      for(const s of shown())if(s.label.startsWith('guest-')&&/fish-school/.test(s.texture?.label??'')){
        const p=was.get(s);if(p&&p[0]===s.label){const step=Math.hypot(s.x-p[1],s.y-p[2]);assert.ok(step<18,`${s.label} jumps ${step.toFixed(0)} in a frame`);if(Math.hypot(s.x-boat.x,s.y-boat.y)<260)close++;}
        was.set(s,[s.label,s.x,s.y]);
      }
    }
    sea.dispose();
  }
  assert.ok(close>50,`${close} frames beside a fish`);
});
test('shoals and gulls hold their place on screen through a change of island',async()=>{
  const {sea,shown,air}=await launch(12),at=(id,x,y,t)=>{
    const m=mapOf(id),o=seaPosition(id,{x:0,y:0}),p={x:x-o.x,y:y-o.y},boat={id:'me',occupant:'duck',travel:SAIL_SPEED,turn:0,...p};assert.ok(m);
    sea.update({boats:[boat],t,player:boat,camera:{x:p.x,y:p.y-90},islandId:id,sailing:true,halfWidth:750,halfHeight:500});
    return shown().map(s=>[s.label,Math.round((s.x-p.x)*10)/10,Math.round((s.y-p.y)*10)/10,s.rotation.toFixed(3)]).sort((a,b)=>a<b?-1:1);
  };
  at('home',-6000,7000,0);await new Promise(setImmediate);let flew=0,swam=0;
  for(let k=1;k<900;k++){
    const t=k*.05,y=7000+(k%440)*28.5,before=at('home',-6000,y,t);if(k%20)continue;
    assert.deepEqual(at('isle-250',-6000,y,t),before);assert.deepEqual(at('isle-249',-6000,y,t),before);
    if(before.some(([l])=>/gulls/.test(l)))flew++;if(before.some(([l])=>/shoal|fry|pair/.test(l)))swam++;
  }
  assert.ok(flew>1&&swam>3,`${flew} ${swam}`);
  // the engine draws copies of an island one node at a time, so it must be given each gull
  assert.deepEqual(new Set(sea.transient()),new Set(air.children));sea.dispose();
});
