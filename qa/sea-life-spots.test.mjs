import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync} from 'node:fs';
import {SEA_SPOTS,SEA_LIFE_ART,spotBox} from '../src/world/sea-life-spots.js';
import {ISLANDS,harborOf,destinationsFor,sailRoute,boatSpots,canSail,SAIL_SPEED} from '../src/gameplay/islands.js';
import {mapOf} from '../src/world/island-maps.js';
import {FLAT_POSITIONS,FLAT_ISLETS,wrapSea} from '../src/world/flat-layout.js';
import {seaPosition} from '../src/world/sphere-coordinates.js';
import {coastPolygons} from '../src/world/island-coasts.js';
import {ISLETS} from '../src/world/islets.js';
import {isletHull} from '../src/world/islet-shores.js';
import {sinkFor,nudgeFor,DRIFT} from '../src/rendering/pixi/sea-life.js';

// Everything is compared on the flat sea chart, with x wrapped across the map edge.
const chart=(id,p)=>{const q=seaPosition(id,p);return [q.x,q.y];};
const along=(ring,step)=>ring.flatMap((a,k)=>{const b=ring[(k+1)%ring.length],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/step));
  return Array.from({length:n},(_,j)=>[a[0]+(b[0]-a[0])*j/n,a[1]+(b[1]-a[1])*j/n]);});
const land=[
  ...ISLANDS.flatMap(({id})=>{const m=mapOf(id),{foot,tip,width}=m.JETTY;
    return coastPolygons(m.world,m.walk,{foot:[foot.x,foot.y],tip:[tip.x,tip.y],width}).flatMap(r=>along(r.map(([x,y])=>chart(id,{x,y})),50));}),
  ...ISLETS.flatMap(i=>{const p=FLAT_ISLETS[i.id],c=FLAT_POSITIONS[i.home];return along(isletHull(i).map(([x,y])=>[x+p.x+c.x,y+p.y+c.y]),50);}),
];
const moored=ISLANDS.flatMap(({id})=>boatSpots(id).map(p=>chart(id,p)));
// The routes the game itself plans, both ways, between every pair of neighbouring harbours.
const lanes=ISLANDS.flatMap(({id,name})=>destinationsFor(id).map(d=>{
  const from=harborOf(id).water,route=sailRoute(id,from,d.dock);assert.ok(route,`${name} to ${d.name}`);
  const points=[from,...route].map(p=>chart(id,p)),steps=[];
  for(let k=1;k<points.length;k++){const [a,b]=[points[k-1],points[k]],n=Math.max(1,Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/(SAIL_SPEED/10)));
    for(let j=0;j<n;j++)steps.push({x:a[0]+(b[0]-a[0])*j/n,y:a[1]+(b[1]-a[1])*j/n,turn:Math.atan2(b[0]-a[0],b[1]-a[1])});}
  return {name:`${name} to ${d.name}`,steps};
}));
const gap=(box,x,y)=>Math.hypot(Math.max(0,Math.abs(wrapSea(x-(box.x0+box.x1)/2))-(box.x1-box.x0)/2),Math.max(0,box.y0-y,y-box.y1));
const says=s=>`${s.kind} at ${s.x},${s.y}`;
const buoys=SEA_SPOTS.filter(s=>s.kind==='red'||s.kind==='yellow');

test('every sea piece names real flat vector art and keeps its proportions',()=>{
  for(const [kind,a]of Object.entries(SEA_LIFE_ART)){
    const url=new URL('../public'+a.src,import.meta.url);assert.ok(existsSync(url),a.src);
    const text=readFileSync(url,'utf8'),[,w,h]=text.match(/width="([\d.]+)" height="([\d.]+)"/).map(Number);
    assert.ok(Math.abs(a.width/a.height/(w/h)-1)<.01,kind);assert.doesNotMatch(text,/<(?:image|linearGradient|radialGradient|filter)\b/);
  }
  for(const s of SEA_SPOTS){assert.ok(SEA_LIFE_ART[s.kind],s.kind);assert.ok(Math.abs(s.x)<=40000&&Math.abs(s.y)<24000&&s.size>=.5&&s.size<=1.2,says(s));}
});
test('rocks, sandbanks and buoys stay clear of coasts, piers, islets, moored boats and one another',()=>{
  const solid=SEA_SPOTS.filter(s=>['rock','sandbar','red','yellow'].includes(s.kind));
  for(const s of SEA_SPOTS){
    if(s.kind==='school')continue;
    const box=spotBox(s),need=s.kind==='kelp'?50:s.kind==='rock'||s.kind==='sandbar'?250:80;
    let nearest=Infinity;for(const [x,y]of land)nearest=Math.min(nearest,gap(box,x,y));
    assert.ok(nearest>=need,`${says(s)} is ${nearest|0} from land`);
    if(s.kind!=='kelp')for(const [x,y]of moored)assert.ok(gap(box,x,y)>=240,`${says(s)} by a moored boat`);
  }
  for(const [k,a]of solid.entries())for(const b of solid.slice(0,k)){
    const p=spotBox(a),q=spotBox(b);
    assert.ok(p.x0>=q.x1||q.x0>=p.x1||p.y0>=q.y1||q.y0>=p.y1,`${says(a)} touches ${says(b)}`);
  }
});
test('every piece lies in the water, never on an island, over the whole beat of a drifting school',()=>{
  // distance to a shoreline alone cannot tell the sea from the middle of an island
  const {cx,cy}=mapOf('home');
  for(const s of SEA_SPOTS){
    const b=spotBox(s),reach=s.kind==='school'?DRIFT:0,wide=b.x1-b.x0+reach*2;
    for(const u of [0,.25,.5,.75,1])for(const v of [0,.5,1])
      assert.ok(canSail(b.x0-reach+wide*u+cx,b.y0+(b.y1-b.y0)*v+cy,'home',40),`${says(s)} is on land`);
  }
});
test('no planned crossing between neighbouring harbours meets a rock, a sandbank or a buoy',()=>{
  const need={rock:120,sandbar:90,red:85,yellow:85};
  for(const s of SEA_SPOTS){
    if(!need[s.kind])continue;
    const box=spotBox(s);
    for(const lane of lanes)for(const p of lane.steps){
      const x=s.x+wrapSea(p.x-s.x);if(Math.abs(x-s.x)>900||Math.abs(p.y-s.y)>900)continue;
      assert.ok(gap(box,x,p.y)>=need[s.kind],`${says(s)} is ${gap(box,x,p.y)|0} from ${lane.name}`);
      // where the boat is, and where it looks a moment ahead (sea-life.js)
      if(s.kind==='rock')for(const t of [0,.17,.34])assert.equal(sinkFor(box,{x:x+Math.sin(p.turn)*SAIL_SPEED*t,y:p.y+Math.cos(p.turn)*SAIL_SPEED*t,turn:p.turn}),0,`${says(s)} stays proud for ${lane.name}`);
      if(s.kind==='red'||s.kind==='yellow')assert.deepEqual(nudgeFor(s,{x,y:p.y,turn:p.turn}),{x:0,y:0},says(s));
    }
  }
});
test('each harbour approach is marked by a red and yellow pair with a crossing running between them',()=>{
  assert.equal(buoys.length%2,0);
  for(const {id,name}of ISLANDS){
    const [hx,hy]=chart(id,harborOf(id).water),gates=[];
    for(let k=0;k<buoys.length;k+=2){const [a,b]=buoys.slice(k,k+2);if(Math.hypot(wrapSea((a.x+b.x)/2-hx),(a.y+b.y)/2-hy)<3000)gates.push([a,b]);}
    assert.ok(gates.length>=1,name);
    for(const [a,b]of gates){
      assert.notEqual(a.kind,b.kind);const w=Math.hypot(a.x-b.x,a.y-b.y);assert.ok(w>380&&w<950,`${name} gate ${w|0}`);
      const side=(p,q,r)=>Math.sign((q.x-p.x)*(r.y-p.y)-(q.y-p.y)*(r.x-p.x));
      assert.ok(lanes.some(l=>l.steps.some((p,i)=>{const q=l.steps[i+1];return q&&Math.hypot(q.x-p.x,q.y-p.y)<200&&side(a,b,p)!==side(a,b,q)&&side(p,q,a)!==side(p,q,b)&&
        Math.hypot(wrapSea(p.x-(a.x+b.x)/2),p.y-(a.y+b.y)/2)<w;})),`a boat sails through the ${name} gate at ${a.x},${a.y}`);
    }
  }
});
test('something new comes into view at least every 8 seconds on every crossing, on a computer and on a phone',()=>{
  // half of the default view: 1500 by 1000 units on a computer, 975 by 2110 on a phone. The camera sits 90 above the boat.
  for(const [halfWidth,halfHeight]of [[750,500],[487,1055]]){
    const gaps=[];
    for(const lane of lanes){
      const seen=new Set();let last=0;
      lane.steps.forEach(({x,y},k)=>{
        let shore=land.some(p=>Math.abs(p[1]-y+90)<halfHeight&&Math.abs(wrapSea(p[0]-x))<halfWidth),fresh=false;
        for(const s of SEA_SPOTS){if(seen.has(s))continue;const b=spotBox(s);
          if(Math.abs(wrapSea((b.x0+b.x1)/2-x))<halfWidth+(b.x1-b.x0)/2-40&&b.y0<y-90+halfHeight-30&&b.y1>y-90-halfHeight+30){seen.add(s);fresh=true;}}
        if(!fresh&&!shore)return;
        const wait=(k-last)/10;assert.ok(wait<=8,`${lane.name}: ${wait} s of empty sea before ${x|0},${y|0}`);
        if(wait>1.5)gaps.push(wait);last=k;
      });
    }
    gaps.sort((a,b)=>a-b);const middle=gaps[gaps.length>>1];
    assert.ok(middle>3.5&&middle<7,`usual wait ${middle} s: neither crowded nor bare`);
  }
});
