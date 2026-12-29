// Sunbob, Rosyblossom and Pagepond swapped Home's benches, lamps and some trees for their own.
// qa/own-look/<theme>.json lists every swap with the values it replaced, so the older layout checks
// can still compare each untouched prop and obstacle, value for value, with the composition they pin.
import fs from 'node:fs';
import sharp from 'sharp';
const root=new URL('../../',import.meta.url),read=p=>JSON.parse(fs.readFileSync(new URL(p,root)));
export const OWN_LOOK=['sunflower','pink','library'];
export const ownLook=theme=>read(`qa/own-look/${theme}.json`);
export const ownArt=theme=>read(`public/pixi-art/themes/${theme}/art.json`);
export const ownWorld=theme=>read(`assets/world/themes/${theme}/world.json`);
export const ownWalk=theme=>read(`assets/world/themes/${theme}/walk-world.json`);

function obstaclesBefore(list,blocks,file){
  const out=structuredClone(list),gone=[];
  for(const [id,at] of Object.entries(blocks)){
    const old=at[file],i=out.findIndex(o=>o.name===id);
    if(i<0)gone.push(old);else out[i]=structuredClone(old.before);
  }
  for(const old of gone.sort((a,b)=>a.at-b.at))out.splice(old.at,0,structuredClone(old.before));
  return out;
}
export function layoutBeforeOwnLook(theme){
  const look=ownLook(theme);
  const props=ownArt(theme).props.map(p=>{
    const old=look.changed[p.id];if(!old)return p;
    const q={...p};
    for(const [k,v] of Object.entries(old))if(v===null)delete q[k];else q[k]=v;
    return q;
  });
  for(const {at,prop} of Object.values(look.removed).sort((a,b)=>a.at-b.at))props.splice(at,0,prop);
  return {props,world:obstaclesBefore(ownWorld(theme).obstacles,look.blocks,'world'),walk:obstaclesBefore(ownWalk(theme).obstacles,look.blocks,'walk')};
}

const depth=p=>p.sortY??p.z??p.y;
const box=p=>{const s=p.scale??1,a=p.anchor??{x:.5,y:1},w=p.width*s,h=p.height*s;return {l:p.x-(p.flip?1-a.x:a.x)*w,t:p.y-a.y*h,w,h};};
const masks=new Map();
// The drawn pixels of a prop at a quarter or full size.
async function mask(theme,p,step){
  const b=box(p),w=Math.max(1,Math.round(b.w/step)),h=Math.max(1,Math.round(b.h/step)),file=new URL('public'+(p.src.startsWith('/')?p.src:`/pixi-art/themes/${theme}/${p.src}`),root).pathname,key=[file,w,h,Boolean(p.flip)].join();
  if(!masks.has(key)){const art=sharp(file).resize(w,h,{fit:'fill'}).ensureAlpha();masks.set(key,await (p.flip?art.flop():art).extractChannel(3).raw().toBuffer());}
  return {b,w,h,on:masks.get(key)};
}
// Mark every pixel of the area {l,t,w,h} that a prop's drawing covers.
function cover(n,area,step,covered){
  const dx=Math.round((area.l-n.b.l)/step),dy=Math.round((area.t-n.b.t)/step);let hits=0;
  for(let y=0;y<area.h;y++)for(let x=0;x<area.w;x++){const X=x+dx,Y=y+dy;if(X<0||Y<0||X>=n.w||Y>=n.h||n.on[Y*n.w+X]<129||area.on&&area.on[y*area.w+x]<129)continue;covered[y*area.w+x]=1;hits++;}
  return hits;
}
const apart=(c,l,t,w,h)=>c.l>l+w||c.l+c.w<l||c.t>t+h||c.t+c.h<t;
const sum=a=>a.reduce((n,v)=>n+v,0);

// How much of each chosen prop's drawing is covered by props that are drawn in front of it.
export async function hiddenShare(theme,props,choose){
  const found=new Map();
  for(const [i,p] of props.entries()){
    if(!choose(p))continue;
    const m=await mask(theme,p,4),area={l:m.b.l,t:m.b.t,w:m.w,h:m.h,on:m.on},covered=new Uint8Array(m.w*m.h),by=[];
    for(const [j,q] of props.entries()){
      if(q===p||depth(q)<depth(p)||depth(q)===depth(p)&&j<i||apart(box(q),m.b.l,m.b.t,m.b.w,m.b.h))continue;
      if(cover(await mask(theme,q,4),area,4,covered))by.push(q.id);
    }
    found.set(p.id,{share:sum(covered)/m.on.reduce((n,v)=>n+(v>128),0),by});
  }
  return found;
}

// The same for sleeping Duckies, each taken as 72 wide and 66 high on its spot.
export async function hiddenDuckies(theme,props,sleepers){
  const shares=[];
  for(const s of sleepers){
    const area={l:s.x-36,t:s.y-60,w:72,h:66},covered=new Uint8Array(72*66);
    for(const p of props)if(depth(p)>s.y&&!apart(box(p),area.l,area.t,72,66))cover(await mask(theme,p,1),area,1,covered);
    shares.push(sum(covered)/covered.length);
  }
  return shares;
}
