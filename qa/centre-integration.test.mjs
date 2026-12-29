import {readyTexture} from './ready-texture.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Sprite,Texture,Container,DOMAdapter} from 'pixi.js';
import {animatePieces,attachCentreMotion} from '../src/rendering/pixi/environment/centre-motion.js';
import {createGroundPool} from '../src/rendering/pixi/art/ground-stream.js';
import {loadThemeArt} from '../src/rendering/pixi/art/theme-art.js';
import {createCampfire} from '../src/rendering/pixi/environment/centre-motion/community.js';
import {mapFor,readyThemes,THEME_OF} from '../src/world/island-maps.js';
const json=p=>JSON.parse(readFileSync(p));

test('all six theme manifests load, release textures and resolve their authored animation pieces', async t=>{
 const adapter=DOMAdapter.get();
 DOMAdapter.set({...adapter,createCanvas:()=>({getContext:()=>null})});
 t.after(()=>DOMAdapter.set(adapter));
 const original=globalThis.fetch;
 globalThis.fetch=async url=>({ok:true,json:async()=>json('public'+url)});
 try {
  const animated={sunflower:2,pink:2,library:4,community:2};
  assert.equal(readyThemes().length,6);assert.equal(THEME_OF.size,6);
  for(const theme of readyThemes()) {
   let acquired=0,released=0;
   const groundPool=createGroundPool({acquire:async()=>readyTexture(),release:()=>{}});
   const art=await loadThemeArt(mapFor(theme),{groundPool,acquire:async()=>{acquired++;return readyTexture();},release:()=>released++});
   const records=art.props.filter(p=>p.centrePiece?.animate);
   assert.equal(records.length,animated[theme]??0,theme+' animated layers');
   assert.ok(art.props.every(p=>!p.centrePiece||!p.wind),theme+' centre layers have no wind');
   const objects=new Container();
   await attachCentreMotion(art,objects);
   art.updateCentre(.3,false);art.updateCentre(1,true);
   art.destroy();groundPool.destroy();assert.equal(objects.children.length,0,theme+' removes motion objects');
   objects.destroy();assert.equal(released,acquired,theme+' releases all texture references');
  }
 } finally {globalThis.fetch=original;}
});

test('centre motion keeps authored pivots fixed and restores a stable reduced-motion pose',()=>{
 for(const kind of ['rotate','spin','wind','jet','flow','ripple','foam']) {
  const piece={x:0,y:0,width:100,height:160,anchor:{x:.25,y:.8},animate:{kind,period:3,travel:20}};
  const sprite=new Sprite(Texture.EMPTY);sprite.anchor.set(.5,1.3);sprite.position.set(120,300);sprite.width=100;sprite.height=160/.78;
  const record={piece,sprite},rest=[sprite.x,sprite.y,sprite.scale.x,sprite.scale.y,0,1];
  const state=()=>[sprite.x,sprite.y,sprite.scale.x,sprite.scale.y,sprite.rotation,sprite.alpha];
  const pivot=()=>{const dx=(piece.anchor.x-sprite.anchor.x)*sprite.texture.width*sprite.scale.x,dy=(piece.anchor.y-sprite.anchor.y)*sprite.texture.height*sprite.scale.y;return [sprite.x+dx*Math.cos(sprite.rotation)-dy*Math.sin(sprite.rotation),sprite.y+dx*Math.sin(sprite.rotation)+dy*Math.cos(sprite.rotation)];};
  const before=pivot();animatePieces([record],.7);assert.notDeepEqual(state(),rest,kind+' moves');
  if(['rotate','wind','jet','ripple'].includes(kind)) pivot().forEach((x,i)=>assert.ok(Math.abs(x-before[i])<1e-7,kind+' pivot stays attached'));
  animatePieces([record],4,true);assert.deepEqual(state(),rest,kind+' resets');
  animatePieces([record],40,true);assert.deepEqual(state(),rest,kind+' remains still');sprite.destroy();
 }
});

test('Campfire flame moves from a fixed foot, stays still under reduced motion and cleans up',()=>{
 const props=[['campfire-pit',760,650,.75,{x:.5,y:1}],['fire-flame',420,560,.75,{x:.5,y:1.39}],['campfire-logs',760,650,.75,{x:.5,y:1}],['fire-flame-front',420,560,.4,{x:.5,y:1.68}]].map(([id,width,height,scale,anchor])=>{
  const sprite=new Sprite(Texture.EMPTY);sprite.anchor.set(anchor.x,anchor.y);sprite.position.set(4000,2803);sprite.width=width*scale;sprite.height=height*scale;sprite.zIndex=id==='campfire-pit'?2803:2600;
  return {id,width,height,scale,anchor,sprite};
 });
 const objects=new Container(),fire=createCampfire({id:'community',props},objects),flame=props[1].sprite;
 const z=props.map(p=>p.sprite.zIndex);assert.deepEqual([...z].sort((a,b)=>a-b),z,'pit, back flame, logs, front flame');assert(fire.root.zIndex>z[3]&&fire.root.zIndex<2803.001,'a Ducky in front of the pit still draws over the fire');
 const state=()=>[flame.x,flame.y,flame.scale.x,flame.scale.y,flame.skew.x],rest=state();
 const foot=()=>{flame.updateLocalTransform();const p=flame.localTransform.apply({x:0,y:(1-flame.anchor.y)*flame.texture.height});return [p.x,p.y];},still=foot();
 for(const t of [.3,1.1,2.7,40]){
  fire.update(t,false);assert.notDeepEqual(state(),rest);foot().forEach((v,i)=>assert.ok(Math.abs(v-still[i])<1e-6,'foot stays on the logs'));
  assert.ok(Math.abs(flame.scale.y/rest[3]-1)<=.051&&Math.abs(flame.skew.x)<=.05,'gentle');assert.equal(fire.root.children[0].visible,true);
 }
 fire.update(3,true);state().forEach((v,i)=>assert.ok(Math.abs(v-rest[i])<1e-9,'still under reduced motion'));assert.equal(fire.root.children[0].visible,false,'no sparks');
 for(const alpha of [.45,1]){props[0].sprite.alpha=alpha;fire.update(4,true);assert.deepEqual([flame.alpha,props[3].sprite.alpha,fire.root.alpha],[alpha,alpha,alpha],'the fire fades with its stones');}
 fire.destroy();fire.destroy();fire.update(5);assert.equal(objects.children.length,0);
 assert.equal(createCampfire({id:'community',props:props.slice(1)},objects),null,'no pit, no fire');
});
