import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {mapFor} from '../src/world/island-maps.js';
import {newSeats,removedBenches} from './campfire-stage-scope.mjs';
const read=f=>JSON.parse(readFileSync(new URL(f,import.meta.url)));
const world=read('../assets/world/themes/community/world.json'),walk=read('../assets/world/themes/community/walk-world.json');
const art=read('../public/pixi-art/themes/community/art.json'),record=read('../assets/world/themes/community/ten-benches.json'),sleepers=read('../assets/world/themes/community/sleepers.json');
const box=p=>{const w=p.width*(p.scale??1),h=p.height*(p.scale??1),x=p.x-w*(p.anchor?.x??.5),y=p.y-h*(p.anchor?.y??1);return [x,y,x+w,y+h];};
const middle=o=>o.poly?[0,1].map(i=>o.poly.reduce((n,q)=>n+q[i],0)/o.poly.length):[o.x,o.y];

test('Campfire has none of Home\'s curved benches left, and the four empty places left nothing behind',()=>{
 for(const v of [world,walk,art]){
  assert.ok(!v.props.some(p=>/ten-arc-|polish-bench/.test(p.src)),'an old curved drawing is still in use');
  for(const id of removedBenches){assert.ok(!v.props.some(p=>p.id===id),id);assert.ok(!(v.obstacles??[]).some(o=>[o.id,o.prop,o.name].includes(id)),id+' still blocks the ground');}
 }
 assert.deepEqual(record.map(s=>[s.id,s.src,s.x,s.y,s.flip]),Object.entries(newSeats).map(([id,s])=>[id,...s]));
});
test('each seat stands upright, is solid exactly at its feet, and can be walked up to from the front',()=>{
 const m=mapFor('community'),nav=m.nav();
 for(const {id,x,y,foot}of record){
  for(const v of [world,walk]){
   const p=v.props.find(p=>p.id===id);assert.ok(!p.rotation&&!p.angle,id+' is not tilted');assert.equal(p.y,p.sortY,id);
   assert.deepEqual(v.obstacles.filter(o=>o.prop===id),[{id,prop:id,...foot}],id);
   // one footprint only: nothing unnamed is left where the seat stands
   assert.equal(v.obstacles.filter(o=>{const [ox,oy]=middle(o);return Math.abs(ox-x)<130&&Math.abs(oy-foot.y)<60;}).length,1,id+' footprint');
  }
  for(const u of [-.7,0,.7])assert.equal(nav.walkable(x+foot.rx*u,foot.y),false,id+' is solid');
  // the middle of the seat and at least one side of it; a game table stands before one end of the game lawn's bench
  const reached=u=>{const at=[x+u,y+50];return nav.walkable(...at)&&String(nav.route(m.spawn.x,m.spawn.y,...at).at(-1))===String(at);};
  assert.ok(reached(0)&&(reached(-60)||reached(60)),id+' can be reached from the front');
 }
});
test('no seat hides a sleeper or is drawn over by anything standing in front of it',()=>{
 const spots=JSON.stringify(sleepers).match(/"x":-?[\d.]+,"y":-?[\d.]+/g).map(s=>s.match(/-?[\d.]+/g).map(Number));assert.ok(spots.length>5);
 for(const {id}of record){
  const p=art.props.find(p=>p.id===id),b=box(p);
  for(const [x,y]of spots)assert.ok(x<b[0]-40||x>b[2]+40||y<b[1]-20||y>b[3]+70,`${id} and the sleeper at ${x},${y}`);
  for(const q of art.props){
   if(q===p||(q.sortY??q.y)<=p.sortY)continue;
   const c=box(q);assert.ok(c[0]>=b[2]-8||c[2]<=b[0]+8||c[1]>=b[3]-8||c[3]<=b[1]+8,`${q.id} is drawn over ${id}`);
  }
 }
});
