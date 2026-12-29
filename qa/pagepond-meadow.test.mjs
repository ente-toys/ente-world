import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {geometry, inPoly} from '../assets/world/island-geometry.mjs';
import {mapOf} from '../src/world/island-maps.js';
import {homePropY, homePropRotation} from '../src/rendering/pixi/environment/home-motion.js';

import {layoutBeforeOwnLook} from './lib/own-look.mjs';
const read = p => JSON.parse(fs.readFileSync(p));
const before = layoutBeforeOwnLook('library'), ownBenches = ['meadow-bench-sw','meadow-bench-se'];
const placement = read('scripts/pagepond-meadow/placements.json');
const art = read('public/pixi-art/themes/library/art.json');
const world = read('assets/world/themes/library/world.json');
const walk = read('assets/world/themes/library/walk-world.json');
const base = 'public/pixi-art/themes/library/';

test('Pagepond meadow installs the chosen SVG floors and upright anchors in authored order', () => {
  const floors = art.flats.filter(p => placement.floorTiles.some(f => f.id === p.id));
  assert.deepEqual(floors.map(f => f.id), placement.floorTiles.toSorted((a,b) => a.order-b.order).map(f => f.id));
  for (const f of floors) {
    const source = placement.floorTiles.find(p => p.id === f.id);
    assert.equal(f.topLeft, true);
    assert.deepEqual([f.x,f.y,f.width,f.height], [source.x,source.y,source.width,source.height]);
  }
  for (const p of placement.props.filter(p => !['meadow-bench-nw','meadow-bench-ne','meadow-quill-1','meadow-quill-2'].includes(p.id))) {
    const actual = (ownBenches.includes(p.id) ? before : art).props.find(a => a.id === p.id);
    assert(actual, p.id);
    for (const key of ['x','y','width','height','anchor','scale','sortY','shadow','wind']) assert.deepEqual(actual[key],p[key],p.id+' '+key);
    if (!ownBenches.includes(p.id)) assert.deepEqual(world.props.find(a => a.id === p.id), actual);
  }
  assert.equal(art.props.filter(p => p.id === 'meadow-book-lighthouse').length, 1);
  assert(placement.poolBounds.y > world.zones.plaza.y + world.zones.plaza.ry);
});

test('Pagepond meadow assets use flat vector fills and the approved outline ink', () => {
  for (const name of Object.keys(placement.assetManifest)) {
    const svg = fs.readFileSync(base+'pagepond/meadow/'+name, 'utf8');
    assert(!/<(?:image|foreignObject|filter|linearGradient|radialGradient)\b|data:image/i.test(svg),name);
    for (const [tag] of svg.matchAll(/<[^>]+\bfill="(?!none")[^"]+"[^>]*\bstroke="#[a-f\d]+"[^>]*>/gi)) {
      const stroke = tag.match(/\bstroke="([^"]+)"/)[1].toLowerCase();
      assert(stroke === '#39472d' || /^(stone-rim|island-grass)-floor\.svg$/.test(name) && stroke === '#938b57',name+' outline ink');
    }
    if (!/^(pool-floor|water-ripples-floor|boat-wake|contact-shadows-floor)\.svg$/.test(name)) assert(svg.includes('stroke="#39472d"'),name+' common ink');
  }
});

test('Pagepond pool blocks walking in client, authority and runtime while its stepping route stays continuous', () => {
  assert.deepEqual(world.water,walk.water);
  assert.deepEqual(world.obstacles,walk.obstacles);
  const map = mapOf('isle-251');
  assert.equal(map.id,'library');
  assert.equal(map.walk.navigationCellSize,16,'outline grid resolves the padded stepping-stone necks');
  for (const data of [world, walk, map.walk]) {
    const {walkable} = geometry({...data,obstacles:map.walk.obstacles,indexPropContours:true});
    for (const p of [[1800,3990],[2370,4140],[2070,4093]]) assert(!walkable(...p), 'water or lighthouse '+p);
    assert(walkable(2028,4395),'dry rim');
    assert(!walkable(2059,3960),'retained visible solid still blocks');
    for(const p of [[1890,4060],[2230,4070],[1930,4090],[1590,4320]]){
      assert(walkable(...p),'ground freed by narrower body padding '+p);
      assert.deepEqual(map.nav().route(map.spawn.x,map.spawn.y,...p).at(-1),p,'freed ground connects to spawn');
    }
    // The old bank point and lighthouse loop ran under retained prop art.
    const bank=[1608,4256],access=map.nav().route(...bank,...placement.walkable.routeWorld[0]);
    assert.deepEqual(access.at(-1),placement.walkable.routeWorld[0],'uncovered bank reaches first tread');
    const route = [bank,...access,...placement.walkable.routeWorld.slice(1),[1938,4104]];
    for (let i=1;i<route.length;i++) {
      const a=route[i-1],b=route[i],n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/2);
      for (let j=0;j<=n;j++) {
        const x=a[0]+(b[0]-a[0])*j/n,y=a[1]+(b[1]-a[1])*j/n;
        assert(walkable(x,y),'continuous tread access '+x+','+y);
      }
    }
    for (const p of [[1900,4100],[2100,4116],[2240,4104],[2060,4180]]) assert(walkable(...p),'island loop '+p);
  }
  for (const water of placement.waterRegions) assert.deepEqual(world.water.find(w => w.id===water.id),water);
  for (const solid of placement.solidFootprints) assert.deepEqual((ownBenches.includes(solid.id)?before.world:world.obstacles).find(w => w.id===solid.id),solid);
  for (const boat of placement.props.filter(p => p.waterOnly)) assert(!world.obstacles.some(o => o.id===boat.id));
  assert(!world.boatWater.some(poly => inPoly(1800,3990,poly)),'closed decorative water stays out of sailing');
});

test('Pool island circulation is reachable from the bank with the real padded runtime geometry', () => {
  const {walkable} = geometry(mapOf('isle-251').walk);
  const R=2,x0=1440,y0=3710,w=600,h=400,key=(x,y)=>x+','+y;
  const grid=p=>[Math.round((p[0]-x0)/R),Math.round((p[1]-y0)/R)];
  const start=grid([1608,4256]),seen=new Set([key(...start)]),queue=[start];
  for (let i=0;i<queue.length;i++) {
    const [x,y]=queue[i];
    for (const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const a=x+dx,b=y+dy,k=key(a,b);
      if(a<0||b<0||a>=w||b>=h||seen.has(k)||!walkable(x0+a*R,y0+b*R))continue;
      seen.add(k);queue.push([a,b]);
    }
  }
  for(const p of [[1900,4100],[2100,4116],[2240,4104],[2060,4180]]) assert(seen.has(key(...grid(p))),'reachable island side '+p);
  const map=mapOf('isle-251'),nav=map.nav(),target=[1938,4104];
  const route=nav.route(map.spawn.x,map.spawn.y,...target);
  assert.deepEqual(route.at(-1),target,'click navigation reaches the lighthouse island from the plaza');
  let previous=[map.spawn.x,map.spawn.y];
  for(const point of route){assert(nav.clearLine(previous,point),'route stays on dry ground and treads');previous=point;}
});

test('All five paper boats reuse Home bob with independent gentle phases and fixed sort anchors', () => {
  const boats = art.props.filter(p => /^meadow-paper-boat-\d$/.test(p.id));
  assert.equal(boats.length,5);
  assert.equal(new Set(boats.map(p => p.animation.phaseRadians)).size,5);
  for (const boat of boats) {
    assert.equal(boat.boat,true);
    assert.equal(boat.sortY,boat.y);
    for(let t=0;t<20;t+=.1) {
      assert(Math.abs(homePropY(boat,t)-boat.y)<=2.4+1e-9);
      assert(Math.abs(homePropRotation(boat,t))<=.018+1e-9);
      assert.equal(homePropY(boat,t,true),boat.y);
      assert.equal(homePropRotation(boat,t,true),0);
    }
    assert.equal(boat.sortY,boat.y,'motion never changes sorting');
    assert(art.flats.some(f => f.id===boat.id+'-wake'));
  }
  for (const t of [0,1,8]) {
    const home={boat:true,y:100};
    assert.equal(homePropY(home,t,false,3),100+Math.sin(t*1.5+3)*3);
    assert.equal(homePropRotation(home,t,false,3),Math.sin(t*1.1+3)*.008);
  }
  const benches = art.props.filter(p => /^meadow-bench-/.test(p.id));
  assert.deepEqual(benches.map(p=>p.id).sort(),['meadow-bench-se','meadow-bench-sw']);
  // Drawn from the front, so they stand on the north bank and look down over the pool, either side of the lighthouse.
  const lighthouse = art.props.find(p => p.id==='meadow-book-lighthouse');
  for (const p of benches) assert(p.src==='book-bench.svg' && p.y<placement.poolBounds.y && p.y>placement.poolBounds.y-60 && p.flip===(p.x<lighthouse.x),p.id+' faces the pool');
});
