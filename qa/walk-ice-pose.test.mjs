import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {Assets,Texture} from 'pixi.js';
import {build} from 'esbuild';
const {outputFiles:[bundle]}=await build({entryPoints:[fileURLToPath(new URL('../src/rendering/pixi/duck.js',import.meta.url))],bundle:true,packages:'external',format:'esm',write:false});
const {createDuck,disposeDuckAssets}=await import('data:text/javascript;base64,'+Buffer.from(bundle.text.replaceAll('"pixi.js"',JSON.stringify(import.meta.resolve('pixi.js')))).toString('base64'));

test('on ice a Ducky glides with a light sway, and plays its emotes only while it stands on its own feet',async()=>{
  const originals={fetch:globalThis.fetch,load:Assets.load,get:Assets.get,unload:Assets.unload};
  globalThis.fetch=async()=>({ok:true,json:async()=>JSON.parse(readFileSync('public/pixi-duck/manifest.json'))});
  Assets.load=async()=>Texture.EMPTY;Assets.get=()=>Texture.EMPTY;Assets.unload=async()=>{};
  let rig;
  try {
    rig=await createDuck({outfit:{},seed:3});const art=rig.root.children.find(c=>c.label==='Original SVG rig');
    const standing=()=>art.children.filter(c=>c.label?.startsWith('Direction ')&&c.visible).length;
    const play=(ice,action,speed,reducedMotion=false)=>{let sway=0;for(let t=0;t<2;t+=1/60){rig.update(1/60,{action,ice,speed,turn:0,time:t,reducedMotion,emoteVersion:action});sway=Math.max(sway,Math.abs(art.rotation));}return sway;};
    const feet={phase:'done',elapsed:0},gliding={phase:'glide',elapsed:0};
    const sway=play(feet,1,245);assert.ok(sway>.02&&sway<.1,`sways ${sway.toFixed(3)}`);assert.equal(play(feet,1,245,true),0,'not in reduced motion');
    play(feet,0,0);assert.equal(standing(),1);
    play(feet,7,0);assert.equal(standing(),0,'naps on the ice');
    play(gliding,7,300);assert.equal(standing(),1,'but not in a slide');
  } finally {
    rig?.dispose();await disposeDuckAssets();
    globalThis.fetch=originals.fetch;Assets.load=originals.load;Assets.get=originals.get;Assets.unload=originals.unload;
  }
});
