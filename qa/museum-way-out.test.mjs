import assert from 'node:assert/strict';
import test from 'node:test';
import {Assets,Container,Texture} from 'pixi.js';

globalThis.requestAnimationFrame??=run=>setTimeout(run,0);
Assets.load=async()=>new Texture({source:Texture.WHITE.source});
const {createInterior}=await import('../src/rendering/pixi/interior.js');

const duck=()=>({root:new Container(),update(){}});
const play=(museum,keys,seconds)=>{for(let t=0;t<seconds;t+=1/60)if(museum.update(1/60,keys,1440,900,t,false))return t;return null;};

test('turning back at the museum door goes out again, however soon',async()=>{
 const museum=await createInterior();
 for(const inside of [0,.05,.2,.3,.5,1.5]){
  museum.enter(duck(),1440,900);
  assert.equal(play(museum,{x:0,y:0},inside),null,'going in never sends you out');
  const out=play(museum,{x:0,y:1},3);
  assert.ok(out!==null,`${inside} s after going in, holding down for 3 s did not lead out`);
 }
});

test('going in and standing still, or walking on, stays in',async()=>{
 const museum=await createInterior();
 museum.enter(duck(),1440,900);assert.equal(play(museum,{x:0,y:0},4),null);
 museum.enter(duck(),1440,900);assert.equal(play(museum,{x:0,y:-1},4),null);
});
