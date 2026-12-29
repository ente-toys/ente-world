const walkMoves={"lib-139":{"x":1500,"y":3856},"lib-339":{"x":2818.74,"y":705.07},"lib-340":{"x":3412.9,"y":690.9},"lib-54":{"x":1037.1,"y":2666.7},"hamlet-paperboat-mooring-post-midwest":{"x":8095.15,"y":6758.82},"hamlet-paperboat-mooring-post-mideast":{"x":8897.5,"y":6821.25},"lib-166":{"x":3247.8,"y":1060.3},"lib-10":{"x":3552.7,"y":1912.13},"lib-128":{"x":3343.44,"y":1163.47}};
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {layoutBeforeOwnLook} from './lib/own-look.mjs';
import {ids,changedIds,contour} from '../scripts/pagepond-benches/geometry.mjs';
import {dist} from '../scripts/pagepond/geometry.mjs';
import {inPoly,inShape} from '../assets/world/island-geometry.mjs';
const read=p=>JSON.parse(fs.readFileSync(p)),A='public/pixi-art/themes/library/',D='assets/world/themes/library/';
const art=read(A+'art.json'),world=read(D+'world.json'),walk=read(D+'walk-world.json'),records=read('scripts/pagepond-benches/placement.json');
const oldArt=read('scripts/bigger-library/original/art.json'),old=read('scripts/bigger-library/original/world.json');
const before=layoutBeforeOwnLook('library');
const source=fs.readFileSync('scripts/pagepond-ground/data/centre-ground.svg','utf8');

// The curved timber benches round the two courts became Pagepond's own upright reading benches. A seat drawn
// from the front cannot look in from a south rim, so only the north and side seats stayed.
const kept=['arc-bookstore-134','arc-bookstore-48','close-arc-2--120','close-arc-2--60'];
const seats=kept.map(id=>{const p=art.props.find(p=>p.id===id),o=world.obstacles.find(o=>o.name===id);return {id,p,o,court:ids.court.includes(id)?'court':'bookstore',footprint:Array.from({length:24},(_,i)=>[o.x+Math.cos(i*Math.PI/12)*o.rx,o.y+Math.sin(i*Math.PI/12)*o.ry])};});

test('Pagepond court benches stand upright on the paving in facing pairs',()=>{
 assert.deepEqual([...changedIds].filter(id=>art.props.some(p=>p.id===id)).sort(),[...kept].sort());
 for(const court of Object.keys(ids)){
  const [a,b]=seats.filter(s=>s.court===court).sort((a,b)=>a.p.x-b.p.x),z=world.zones[court==='court'?'activity-3':'bookstore'];
  assert.equal(a.p.y,b.p.y,court+' pair is level');assert.deepEqual([a.p.flip,b.p.flip],[true,false],court+' pair turns in to the middle');
  assert(a.p.x<z.x&&b.p.x>z.x,court+' one bench each side');
 }
 for(const b of seats){
  const border=contour(b.court,world,source);assert.equal(b.p.src,'book-bench.svg');
  for(const point of b.footprint)assert(inPoly(...point,border),b.id+' full contact on paving');
  assert.deepEqual(walk.obstacles.filter(o=>o.name===b.id),[b.o]);
 }
});

test('Pagepond bench correction preserves every other prop, original obstacle and source drawing',()=>{
 const keep=read('scripts/pagepond-ground/data/keep.json');
 const allowed=new Set(['src','x','y','width','height','scale','anchor','flip','shadow','wind','footprint','shadowSize','shadowOffset']);
 for(const id of changedIds){const p=before.props.find(p=>p.id===id),prior=keep.props.find(p=>p.id===id);assert(prior,id+' existing seat retained');for(const key of Object.keys(prior))if(!allowed.has(key))assert.deepEqual(p[key],prior[key],id+' preserves '+key);}
 const indices=new Set(records.map(b=>b.originalObstacleIndex??b.obstacleIndex));assert.equal(indices.size,9);
 const bridgeFix=read('scripts/pagepond-bridges/report.json'),cleared=new Set([...bridgeFix.clearedLandscape,...bridgeFix.retiredBridgeParts]);
 for(let i=0;i<old.obstacles.length;i++)if(!indices.has(i)){const o=old.obstacles[i];if(cleared.has(o.name)||!o.name&&bridgeFix.clearedProps.some(p=>Math.abs(o.x-p.x)<2&&Math.abs(o.y-p.y)<40))continue;const expected=structuredClone(o);if(walkMoves[o.name]){const prior=oldArt.props.find(p=>p.id===o.name),dx=walkMoves[o.name].x-prior.x,dy=walkMoves[o.name].y-prior.y;if(expected.poly)expected.poly=expected.poly.map(([x,y])=>[x+dx,y+dy]);else{expected.x+=dx;expected.y+=dy;}}assert(before.world.some(q=>JSON.stringify(q)===JSON.stringify(expected)),'original obstacle retained at its prop '+i);}
 for(const b of records){const p=oldArt.props.find(p=>p.id===b.id),o=old.obstacles[b.originalObstacleIndex??b.obstacleIndex];assert(o.name===b.id||o.x===p.x&&Math.abs(o.y-p.y)<40,b.id+' replaces its own original blocker');}
 const placements=read(D+'placements.json');assert.deepEqual(placements,art.props);
});

test('Pagepond court bench contacts stay clear of other fixed furniture',()=>{
 for(const b of seats)for(const [i,o]of world.obstacles.entries()){
  if(o.name===b.id)continue;
  assert(!b.footprint.some(p=>inShape(...p,o,10)),b.id+' clears obstacle '+(o.name??i));
 }
});


test('Pagepond court benches leave the full width of every existing approach lane clear',()=>{
 const routes=read('scripts/pagepond-ground/sampled-routes.json');
 for(const b of seats)for(const route of routes)for(const p of route.samples){
  if(Math.abs(p[0]-b.o.x)>240||Math.abs(p[1]-b.o.y)>240)continue;
  assert(!inPoly(...p,b.footprint),b.id+' outside '+route.id);
  const gap=Math.min(...b.footprint.map((q,i)=>dist(p,q,b.footprint[(i+1)%b.footprint.length])));
  assert(gap>=route.width/2+8,b.id+' full lane clearance '+route.id);
 }
});
