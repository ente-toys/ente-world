import assert from 'node:assert/strict';
import test from 'node:test';
import {seeded} from './room-harness.mjs';
import {mapOf,prepareIslandMap} from '../src/world/island-maps.js';
import {navOf} from '../src/gameplay/islands.js';

const walked=(from,path)=>path.reduce(([sum,a],b)=>[sum+Math.hypot(b[0]-a[0],b[1]-a[1]),b],[0,from])[0];

for(const [id,name] of [['home','Home'],['isle-250','Campfire'],['isle-55','Iceland'],['isle-249','Booquack']])
test(`${name}: tapping a house, a tree or a rock walks you to its near side`,async()=>{
 await prepareIslandMap(id);
 const map=mapOf(id),nav=navOf(id),random=seeded(77),{origin={x:0,y:0},width,height}=map.walk;let taps=0;
 while(taps<220){
  const from=[origin.x+random()*width,origin.y+random()*height],to=[from[0]+(random()*2-1)*600,from[1]+(random()*2-1)*400];
  if(!nav.walkable(...from)||nav.walkable(...to)||!map.landAt(...to))continue;
  if(!nav.route(map.spawn.x,map.spawn.y,...from).length)continue;taps++;
  const path=nav.route(...from,...to),where=`${from.map(Math.round)} tapping ${to.map(Math.round)}`;
  assert.ok(path.length,`${where}: nothing happened`);
  // an open spot as near to the tap, but with a much shorter walk, must not be passed over
  const length=walked(from,path),close=nav.nearest(...to);
  if(!close||length<Math.hypot(to[0]-from[0],to[1]-from[1])+400)continue;
  const reach=Math.hypot(close[0]-to[0],close[1]-to[1])+30;
  for(let a=0;a<12;a++){
   const spot=[to[0]+Math.cos(a*Math.PI/6)*reach,to[1]+Math.sin(a*Math.PI/6)*reach];if(!nav.walkable(...spot))continue;
   const other=nav.route(...from,...spot);if(other.length)assert.ok(length<walked(from,other)+400,`${where}: walked ${length|0} px, ${walked(from,other)|0} would do`);
  }
 }
});
