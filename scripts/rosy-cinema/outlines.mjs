// Collision outlines for Rosyblossom props, in the form the packed scene stores them.
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {alphaContours} from '../lib/alpha-contour.mjs';
import {frontBodyMask} from '../lib/front-body-mask.mjs';
import {createPropOutlines,bodyMaskKey} from '../../src/world/prop-outlines/geometry.js';
import {propBodyPadding,propOutlineKind} from '../../src/world/home/prop-outline-rules.js';

const SIZE=256, ART='public/pixi-art/themes/pink/';
export const artFile=src=>src.startsWith('/')?'public'+src:ART+src;
const rasters=new Map();
async function raster(src){
  if(!rasters.has(src)){
    const {data}=await sharp(readFileSync(artFile(src))).resize(SIZE,SIZE,{fit:'fill'}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
    rasters.set(src,data);
  }
  return rasters.get(src);
}
// Opaque silhouette rings on the 256 grid.
export async function outlineOf(src){
  return alphaContours(await raster(src),SIZE).map(ring=>ring.map(([u,v])=>[u*SIZE,v*SIZE]));
}
// The area in front of the prop where a Ducky's body would be hidden behind it.
export async function bodyOf(prop,outline){
  if(propOutlineKind(prop)!=='solid')return null;
  const p={...prop,scale:prop.scale??1,anchor:prop.anchor??{x:.5,y:1},wind:false};
  const rule=createPropOutlines({[p.src]:outline.map(r=>r.map(([x,y])=>[x/SIZE,y/SIZE]))},{});
  const {sortY}=rule.solidBuilding(p);
  const w=p.width*p.scale,h=p.height*p.scale,ax=p.anchor.x,ay=p.anchor.y;
  const rings=frontBodyMask(await raster(p.src),p,sortY,SIZE,propBodyPadding(p));
  return {key:bodyMaskKey(p),rings:rings.map(r=>r.map(([x,y])=>[(x/w-(p.flip?ax:-ax))*SIZE,(y/h+ay)*SIZE]))};
}
