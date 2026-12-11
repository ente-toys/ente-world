#!/usr/bin/env node
// Place the open-air cinema arena on Rosyblossom's east lawn.
// Safe to run again: it replaces its own props and re-applies the plant moves from layout.json.
//   node scripts/rosy-cinema/build.mjs && node scripts/globe-svg/build.mjs
import {readFileSync,writeFileSync} from 'node:fs';
import {packHomeScene,unpackHomeScene} from '../../src/world/home/scene-pack.js';
import {outlineOf,bodyOf} from './outlines.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const write=(file,data,indent=1)=>writeFileSync(file,JSON.stringify(data,null,indent)+'\n');
const cinema=read('scripts/rosy-cinema/layout.json');
const ZONE='cinema', PREFIX='rosy-cinema-';
const [cx,cy]=cinema.centre;

const piece=(id,name,src,x,y,width,height,more={})=>({id:PREFIX+id,name,src:'cinema/'+src,x:cx+x,y:cy+y,width,height,
  anchor:{x:.5,y:1},scale:1,flip:false,zone:ZONE,shadow:false,wind:false,...more});
const {rx,ry}=cinema.arena;
const props=[
  // The ring wall stands on the rim of the oval floor, behind the screen and round to both sides.
  ...cinema.wall.map(([x,y],i)=>piece(`wall-${i+1}`,'Cinema arena arcade wall','arcade-wall.svg',x,y,200,330)),
  piece('screen','Cinema screen board','screen-board.svg',...cinema.screen.at,860,560),
  ...cinema.seats.rows.flatMap((y,i)=>cinema.seats.blocks.map((x,j)=>
    piece(`seats-${i+1}-${j+1}`,'Cinema seat row','seat-row.svg',x,y,234,84))),
  piece('projector','Film projector table','projector-table.svg',...cinema.projector,150,190,{scale:.8}),
  piece('popcorn-cart','Popcorn cart','popcorn-cart.svg',...cinema.popcornCart,220,250),
  piece('sign','Cinema clapperboard sign','cinema-sign.svg',...cinema.sign,170,210),
  ...cinema.lamps.map(([x,y],i)=>({id:`${PREFIX}lamp-${i+1}`,name:'Heart lamp',src:'detail/lamp-heart.svg',x:cx+x,y:cy+y,width:250,height:696,
    anchor:{x:.5,y:.99},scale:.3305,flip:false,zone:ZONE,shadow:true,shadowSize:[18.18,5],shadowOffset:[-.77,-.44]})),
];
const floor={id:PREFIX+'floor',name:'Cinema arena floor',src:'cinema/plaza.svg',x:cx,y:cy+ry,width:rx*2,height:ry*2,zone:ZONE};

const ours=item=>String(item.id??item.name??'').startsWith(PREFIX);
const moves=new Map(Object.entries(cinema.plantMoves));
// Plants keep their own record; only the position, and the footprint measured from it, shifts.
function movePlants(list){
  for(const item of list){
    const to=moves.get(item.id);if(!to)continue;
    if(item.footprint){item.footprint.x+=to[0]-item.x;item.footprint.y+=to[1]-item.y;}
    item.x=to[0];item.y=to[1];
  }
}
// Named obstacles sit a few units above their plant; keep that offset.
function moveObstacles(list){
  for(const o of list){
    const to=moves.get(o.name);if(!to||Math.hypot(o.x-to[0],o.y-to[1])<60)continue;
    const from=cinema.plantOrigins[o.name];
    o.x=to[0]+(o.x-from[0]);o.y=to[1]+(o.y-from[1]);
  }
}

// Art manifest: what is drawn.
const artFile='public/pixi-art/themes/pink/art.json',art=read(artFile);
art.props=[...art.props.filter(p=>!ours(p)),...props];
art.flats=[...art.flats.filter(p=>!ours(p)),floor];
movePlants(art.props);
write(artFile,art);

// World and walk maps: what is solid. Outlines come from the art itself.
for(const file of ['assets/world/themes/pink/world.json','assets/world/themes/pink/walk-world.json']){
  const world=read(file);
  world.props=[...world.props.filter(p=>!ours(p)),...props];
  movePlants(world.props);
  moveObstacles(world.obstacles);
  write(file,world);
}

// Source layouts the Rosyblossom checks compare against.
const layoutFile='scripts/bigger-pink/layout.json',layout=read(layoutFile);
movePlants(layout.props);moveObstacles(layout.obstacles);write(layoutFile,layout);
const populationFile='scripts/rosy-ground/data/population.json',population=read(populationFile);
movePlants(population.planting.props);
// The ducks that napped on this lawn now nap just outside the arena.
function moveSleepers(list){
  for(const s of list??[])for(const m of cinema.sleeperMoves)if(s.pose===m.pose&&s.x===m.from[0]&&s.y===m.from[1]){s.x=m.to[0];s.y=m.to[1];delete s.approach;}
}
moveSleepers(population.sleepers.productionResolved);
write(populationFile,population,2);
const sleepersFile='assets/world/themes/pink/sleepers.json',sleepers=read(sleepersFile);
moveSleepers(sleepers);
writeFileSync(sleepersFile,JSON.stringify(sleepers)+'\n');

// Packed scene: silhouettes and hidden-body masks for every new drawing.
const packFile='assets/world/themes/pink/scene-pack.json';
const scene=unpackHomeScene(JSON.parse(read(packFile)),'pink');
const drawn=new Set();
for(const prop of props){
  if(drawn.has(prop.src+prop.scale))continue;drawn.add(prop.src+prop.scale);
  scene.outlines[prop.src]=await outlineOf(prop.src);
  const body=await bodyOf(prop,scene.outlines[prop.src]);
  if(body)scene.bodies[body.key]=body.rings;
}
writeFileSync(packFile,JSON.stringify(JSON.stringify(packHomeScene({pink:scene})))+'\n');

// Native drawing sizes, kept in path order beside the island's other art.
const sizesFile='src/rendering/shared/art-source-sizes.json',sizes=read(sizesFile);
for(const p of [...props,floor].filter(p=>p.src.startsWith('cinema/')))sizes['/pixi-art/themes/pink/'+p.src]=[p.width,p.height];
const order=Object.keys(sizes),pink=order.filter(k=>k.startsWith('/pixi-art/themes/pink/')).sort(),first=order.findIndex(k=>k.startsWith('/pixi-art/themes/pink/'));
const rest=order.filter(k=>!k.startsWith('/pixi-art/themes/pink/'));
writeFileSync(sizesFile,JSON.stringify(Object.fromEntries([...rest.slice(0,first),...pink,...rest.slice(first)].map(k=>[k,sizes[k]])))+'\n');

console.log(`Open-air cinema arena: ${props.length} props, 1 floor, ${moves.size} plants moved`);
