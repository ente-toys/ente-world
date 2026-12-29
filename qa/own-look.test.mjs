// Sunbob, Rosyblossom and Pagepond each have their own benches, lamps and trees instead of Home's.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {mapFor} from '../src/world/island-maps.js';
import {inShape} from '../assets/world/island-geometry.mjs';
import {OWN_LOOK,ownLook,ownArt,ownWorld,ownWalk,layoutBeforeOwnLook,hiddenShare,hiddenDuckies} from './lib/own-look.mjs';

// Home's timber benches: the plain ones, the curved copies round the plazas, and the ones drawn at a tilt in three Pagepond hamlets.
const HOME_SEAT=/street--bench|pink-arc-|arc-globe|arc-bookstore|close-arc|benches\/|meadow\/bench-|bedtime\/bench-west|paperboat\/bench-west|reading-bench-courtyard-(?:east|west)/;
const HOME_TREE=/(?:plants|reuse)\/tree-[1-5]\.svg$/;
const look={
 sunflower:{bench:'own/sunbob-bench.svg',tree:/^own\/sunbob-tree\.svg$/,share:[.25,.34],seats:{
  'bench-38':[2185,2258],'bench-55':[830,1262],'bigger-seed-meadow-bench':[7535,5165],'bigger-west-grove-bench':[-235,4765],'bigger-pond-bench':[240,2010],
  'hamlet-petalpost-bench-west':[4014,5264],'hamlet-petalpost-bench-east':[4682,5264],'bloom-bench-0':[4345,1985],'bloom-bench-2':[3346,2056],'sunbob-outer-194':[7645,2330]},stepped:{}},
 pink:{bench:'detail/bow-bench.svg',tree:/^detail\/tree-(?:cherry|willow)\.svg$/,share:[.25,.34],seats:{
  'pink-arc-plaza-55':[4447,3238],'pink-arc-plaza-125':[3560,3236],'pink-arc-cafe-30':[2652,3548],'pink-arc-festival-45':[3330,3560],'pink-arc-pond-65':[5520,1508],
  'pink-arc-picnic--130':[2660,900],'pink-arc-meadow--145':[4960,862],'hamlet-ribbonwick-bench-east':[1055,487],'hamlet-ribbonwick-bench-west':[238,466],'rosy-b-hill-bench':[7975,838]},stepped:{'community-pink-364':[2515,-260]}},
 library:{bench:'book-bench.svg',tree:/^own\/pagepond-tree\.svg$/,share:[.25,.34],seats:{
  'arc-globe--143':[1672,2170],'arc-globe--35':[3170,2170],'arc-bookstore-134':[5240,2250],'arc-bookstore-48':[6510,2250],'close-arc-2--120':[5730,3412],'close-arc-2--60':[6420,3412],
  'close-arc-1--135':[2932,880],'close-arc-1--45':[3440,868],'lib-252':[1822,4908],'lib-257':[4652,4830],'lib-258':[742,2688],
  'meadow-bench-sw':[1890,3728],'meadow-bench-se':[2200,3728],
  'hamlet-inkleaf-reading-bench-courtyard-west':[8370,1022],'hamlet-paperboat-bench-west':[8134,6030],'hamlet-bedtime-bench-west':[-1085,5040]},
  // Reading benches that already were Pagepond's own but stood behind a tree or a lamp.
  stepped:{'lib-9':[1770,1806],'meadow-folio-north-bench':[1038,-620],'meadow-almanac-green-bench':[690,330],'meadow-index-garden-bench':[5108,-470],'meadow-vellum-oaks-bench':[6690,-840],
  'meadow-east-leaf-rest-bench':[9650,2436],'meadow-west-quiet-lawn-bench':[-575,3450],'meadow-bedtime-birches-bench':[-1975,4025],'meadow-cushion-meadow-bench':[-285,6530],
  'meadow-south-folio-grove-bench':[1046,6852],'meadow-moonrise-reading-bench':[2480,5764],'meadow-last-page-lawn-bench':[2685,6600],'meadow-east-essay-copse-bench':[8990,3765],
  'meadow-lighthouse-leaves-bench':[9478,4582],'meadow-east-reading-fold-bench':[8290,4905],'meadow-south-west-story-bench':[4935,6495]}},
};
const SOFA={'hamlet-bedtime-bench-west':'hamlets/bedtime/bench-northeast.svg'}; // Bedtime has its own cushioned sofa
const FITTED=new Set(['hamlet-quillwick-north-east-oak','hamlet-inkleaf-tree-01','hamlet-paperboat-tree-13']);
const size=p=>p.width*(p.scale??1);
const box=o=>o.poly?[Math.min(...o.poly.map(q=>q[0])),Math.min(...o.poly.map(q=>q[1])),Math.max(...o.poly.map(q=>q[0])),Math.max(...o.poly.map(q=>q[1]))]:[o.x-o.rx,o.y-o.ry,o.x+o.rx,o.y+o.ry];

for(const theme of OWN_LOOK){
 const want=look[theme],record=ownLook(theme),art=ownArt(theme),world=ownWorld(theme),walk=ownWalk(theme),before=layoutBeforeOwnLook(theme);
 const now=new Map(art.props.map(p=>[p.id,p])),then=new Map(before.props.map(p=>[p.id,p])),changed=Object.keys(record.changed);

 test(`${theme}: no brown Home bench is left and every new seat is upright at its chosen spot`,()=>{
  for(const p of art.props)assert.ok(!HOME_SEAT.test(p.src),`${p.id} ${p.src}`);
  assert.deepEqual(changed.filter(id=>HOME_SEAT.test(then.get(id).src)).sort(),Object.keys(want.seats).sort());
  // lib-7 was Pagepond's own bench, hidden behind the tree by the stall with its back to the globe.
  assert.ok(Object.values(record.removed).every(r=>HOME_SEAT.test(r.prop.src)||r.prop.id==='lib-7'),'only benches with nothing to face were removed');
  for(const [id,at] of Object.entries({...want.seats,...want.stepped})){
   const p=now.get(id);assert.equal(p.src,SOFA[id]??want.bench,id);assert.deepEqual([p.x,p.y],at,id);
   assert.equal(p.sortY??p.y,p.y,id+' sorts by its feet');
   const foot=p.footprint&&box(p.footprint);if(foot)assert.ok(Math.abs((foot[0]+foot[2])/2-p.x)<12&&foot[3]<=p.y+14&&foot[1]>p.y-120,id+' footprint moved with it');
   assert.equal(p.rotation??0,0);assert.ok(size(p)>=145&&size(p)<=202,`${id} about two Duckies wide`);
  }
 });

 test(`${theme}: Duckies stop at the new seats, can walk up to them and never sleep behind them`,()=>{
  const map=mapFor(theme),nav=map.nav();
  for(const id of Object.keys({...want.seats,...want.stepped})){
   const p=now.get(id),a=world.obstacles.filter(o=>o.name===id),b=walk.obstacles.filter(o=>o.name===id);
   assert.equal(a.length,1,`${id} one blocker`);assert.deepEqual(a,b,`${id} same blocker in both walk files`);
   const foot=box(a[0]);assert.ok(Math.abs((foot[0]+foot[2])/2-p.x)<12&&foot[1]<p.y-20&&foot[3]<=p.y+14,`${id} blocker sits under the drawing`);
   assert.ok(map.walk.obstacles.some(o=>(o.prop??o.name)===id),`${id} blocks in the running game`);
   const h=p.height*p.scale;
   for(const [dx,dy] of [[0,-h*.2],[0,-h*.5],[-size(p)*.3,-h*.3],[size(p)*.3,-h*.3]])assert.ok(!nav.walkable(p.x+dx,p.y+dy),`${id} seat blocks ${dx},${dy}`);
   const front=[p.x,p.y+34],side=[p.x-size(p)*.5-46,p.y-10],spot=[front,side,[p.x+size(p)*.5+46,p.y-10]].find(q=>nav.walkable(...q));
   assert.ok(spot,`${id} has open ground beside it`);assert.deepEqual(nav.route(map.spawn.x,map.spawn.y,...spot).at(-1),spot,`${id} can be reached`);
   for(const s of map.sleepers)assert.ok(Math.abs(s.x-p.x)>size(p)/2+20||s.y>p.y+30||s.y<p.y-h+10,`${id} clear of the Ducky asleep at ${s.x},${s.y}`);
  }
  for(const {prop} of Object.values(record.removed)){assert.ok(!now.has(prop.id));assert.ok(![...world.obstacles,...walk.obstacles,...map.walk.obstacles].some(o=>o.prop===prop.id||(o.name??o.id)===prop.id),`${prop.id} leaves no invisible wall`);}
  const gone=Object.entries(record.blocks).filter(([id])=>!world.obstacles.some(o=>o.name===id));
  for(const [id,{world:{before:o}}] of gone)assert.ok(record.removed[id]||record.removed[o.prop],`${id} only went with its bench`);
  assert.equal(world.obstacles.length,before.world.length-gone.length);assert.equal(walk.obstacles.length,before.walk.length-gone.length);
 });

 test(`${theme}: a hand-picked share of Home's trees became the island's own, on the same trunk spots`,()=>{
  const home=before.props.filter(p=>HOME_TREE.test(p.src)),swapped=changed.filter(id=>HOME_TREE.test(then.get(id).src));
  const share=swapped.length/home.length;assert.ok(share>=want.share[0]&&share<=want.share[1],`${swapped.length} of ${home.length}`);
  for(const id of swapped){
   const p=now.get(id),old=then.get(id);assert.match(p.src,want.tree,id);
   assert.deepEqual([p.x,p.y,p.sortY,p.z],[old.x,old.y,old.sortY,old.z],`${id} trunk stays`);
   // three Pagepond trees are a little smaller, so the Ducky asleep behind each one stays in view
   assert.ok(size(p)/size(old)>=(FITTED.has(id)?.84:.999)&&size(p)/size(old)<=1.13,`${id} canopy matches the old footprint`);
  }
  for(const id of changed){const p=now.get(id),old=then.get(id);if(p.src===old.src)assert.ok(want.stepped[id]||p.flip!==old.flip,`${id} is listed for a reason`);}
 });

 test(`${theme}: no new seat or lamp stands in a path, and no sleeping Ducky is more hidden than before`,async()=>{
  const map=mapFor(theme);
  const routes=JSON.parse(fs.readFileSync(new URL(`../scripts/${{sunflower:'sunbob',pink:'rosy',library:'pagepond'}[theme]}-ground/sampled-routes.json`,import.meta.url))),samples=routes.flatMap(r=>r.samples.map(q=>[...q,r.id]));
  assert.ok(samples.length>1000);
  for(const id of Object.keys(record.changed).filter(id=>/bench|lamp/.test(now.get(id)?.src??'')))for(const o of map.walk.obstacles.filter(o=>(o.prop??o.name)===id)){
   const body=o.poly??Array.from({length:24},(_,i)=>[o.x+Math.cos(i*Math.PI/12)*o.rx,o.y+Math.sin(i*Math.PI/12)*o.ry]);
   for(const [x,y,route] of samples){if(Math.abs(x-now.get(id).x)>260||Math.abs(y-now.get(id).y)>260)continue;
    const gap=Math.min(...body.map((a,i)=>{const b=body[(i+1)%body.length],dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy);}));
    assert.ok(gap>=30&&!inShape(x,y,{poly:body}),`${id} is clear of ${route} at ${Math.round(x)},${Math.round(y)}`);}
  }
  const sleepers=map.sleepers.map((d,i)=>({id:i,...d})),was=await hiddenDuckies(theme,before.props,sleepers),is=await hiddenDuckies(theme,art.props,sleepers);
  assert.equal(is.length,sleepers.length);
  for(const [i,d] of sleepers.entries())assert.ok(is[i]<=was[i]+.03,`the ${d.pose} Ducky at ${Math.round(d.x)},${Math.round(d.y)} is ${Math.round(is[i]*100)}% hidden, was ${Math.round(was[i]*100)}%`);
 });

 test(`${theme}: every bench can be seen, none stands behind a tree or a lamp`,async()=>{
  const hidden=await hiddenShare(theme,art.props,p=>/bench/.test(p.src)&&!/workbench|potting-bench/.test(p.src));
  assert.ok(hidden.size>=Object.keys(want.seats).length);
  for(const [id,{share,by}] of hidden)assert.ok(share<.05,`${id} is ${Math.round(share*100)}% behind ${by.join(', ')}`);
 });
}

test('Sunbob lights its paths with its own sunflower lamp',()=>{
 const lamps=ownArt('sunflower').props.filter(p=>/lamp|lantern/.test(p.src)),map=mapFor('sunflower'),nav=map.nav();
 assert.equal(lamps.length,17);
 for(const p of lamps){
  assert.equal(p.src,'own/sunbob-lamp.svg',p.id);assert.ok(!nav.walkable(p.x,p.y-4),`${p.id} post blocks`);
  for(const q of lamps)if(q!==p)assert.ok(Math.hypot(p.x-q.x,p.y-q.y)>300,`${p.id} stands clear of ${q.id}`);
 }
});

test('the new pieces are flat vector drawings in house ink',()=>{
 for(const f of ['sunflower/own/sunbob-bench.svg','sunflower/own/sunbob-lamp.svg','sunflower/own/sunbob-tree.svg','library/own/pagepond-tree.svg']){
  const svg=fs.readFileSync(new URL('../public/pixi-art/themes/'+f,import.meta.url),'utf8');
  assert.match(svg,/#39472d/i,f);assert.doesNotMatch(svg,/<image\b|data:|foreignObject|(?:linear|radial)Gradient/i,f);
 }
});

test('the ground shows through the gap in the reading bench',()=>{
 const svg=fs.readFileSync(new URL('../public/pixi-art/themes/library/book-bench.svg',import.meta.url),'utf8');
 assert.doesNotMatch(svg,/#F8F8F7/i);assert.match(svg,/fill-rule="evenodd"/);
});
