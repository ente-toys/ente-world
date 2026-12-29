import assert from 'node:assert/strict';
import test from 'node:test';
import {mapOf,prepareIslandMap} from '../src/world/island-maps.js';
import {canSail,dockingSpot,navOf} from '../src/gameplay/islands.js';

// Beside these, a scrap of shore is walled in by loungers (Campfire) or a rampart (Booquack).
for(const [name,id,x0,y0,x1,y1] of [['Campfire','isle-250',6660,3520,6960,3820],['Booquack','isle-249',7380,2400,7800,2700]])
test(`${name}: a boat never sets a Ducky down on shore it cannot walk away from`,async()=>{
 await prepareIslandMap(id);const nav=navOf(id),spawn=mapOf(id).spawn;let landings=0;
 for(let y=y0;y<=y1;y+=20)for(let x=x0;x<=x1;x+=20){
  if(!canSail(x,y,id))continue;
  const spot=dockingSpot({islandId:id,mode:'sailing',x,y,turn:0});if(!spot||spot.islandId!==id||spot.islet)continue;
  landings++;const end=nav.route(spot.x,spot.y,spawn.x,spawn.y).at(-1);
  assert.ok(end&&Math.hypot(end[0]-spawn.x,end[1]-spawn.y)<3,`from ${x},${y} it lands at ${spot.x},${spot.y}, which is walled in`);
 }
 assert.ok(landings>10,`only ${landings} landings were tried`);
});
