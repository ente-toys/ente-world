import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';

const {outputFiles:[bundle]}=await build({stdin:{contents:`export {default as IslandStick} from './src/app/IslandStick.jsx';export {default as IslandGuide} from './src/app/IslandGuide.jsx';export {default as IslandCamera} from './src/app/IslandCamera.jsx';`,resolveDir:process.cwd()},
 bundle:true,packages:'external',jsx:'automatic',format:'esm',write:false});
const code=['react','react/jsx-runtime','pixi.js'].reduce((s,n)=>s.replaceAll(JSON.stringify(n),JSON.stringify(import.meta.resolve(n))),bundle.text);
const {IslandStick,IslandGuide,IslandCamera}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

async function page(run,{coarse=true}={}){
 const dom=new JSDOM('<div id="root"></div>');
 const names=['window','document','matchMedia','IS_REACT_ACT_ENVIRONMENT'],old=Object.fromEntries(names.map(n=>[n,globalThis[n]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,matchMedia:()=>({matches:coarse}),IS_REACT_ACT_ENVIRONMENT:true});
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const calls=[],island={current:{stopInput(){},stick(...a){calls.push(a);}}};
 const root=createRoot(document.querySelector('#root'));
 const render=(Component,props)=>act(async()=>root.render(React.createElement(Component,{island,...props})));
 try{await run({calls,render});}
 finally{await act(async()=>root.unmount());dom.window.close();Object.assign(globalThis,old);}
}
const $=selector=>document.querySelector(selector);
const fire=async(node,type,props={})=>{
 const event=Object.assign(new window.Event(type,{bubbles:true,cancelable:true}),props);
 await act(async()=>node.dispatchEvent(event));
};
const read=file=>readFileSync(new URL(`../src/app/${file}`,import.meta.url),'utf8');

test('a second finger that lands on the stick does not take it from the first',()=>page(async({calls,render})=>{
 await render(IslandStick,{show:true});
 const stick=$('.pixi-stick'),held=new Set();
 stick.setPointerCapture=id=>held.add(id);stick.hasPointerCapture=id=>held.has(id);
 const at=(type,pointerId,clientX)=>fire(stick,type,{pointerId,clientX,clientY:0});
 await at('pointerdown',1,40);assert.deepEqual(calls.at(-1),[1,0,true]);
 await at('pointerdown',2,-40);await at('pointerup',2,-40);
 assert.equal(calls.length,1,'the first finger still walks');
 await at('pointermove',1,-20);assert.deepEqual(calls.at(-1),[-1,0,false]);
 held.delete(1);await at('pointerup',1,-20);assert.deepEqual(calls.at(-1),[0,0,false]);
 const stops=calls.length;await at('lostpointercapture',1,0);assert.equal(calls.length,stops);
 await at('pointerdown',3,40);assert.deepEqual(calls.at(-1),[1,0,true],'a new touch works afterwards');
}));

test('a phone gets the stick alone: no help button, no Jump, no Emotes',()=>page(async({render})=>{
 await render(IslandStick,{show:true});assert.ok($('.pixi-stick'));assert.equal($('button'),null);
 await render(IslandGuide);assert.equal($('#root').innerHTML,'');
 for(const file of readdirSync(new URL('../src/app',import.meta.url)).filter(name=>name.endsWith('.jsx')))
  assert.doesNotMatch(read(file),/>Jump<|aria-label="Emotes"/,file);
}));

test('Camera is an icon with a spoken name, and phones hide who is online',()=>page(async({render})=>{
 await render(IslandCamera,{ready:true});
 const camera=$('.pixi-camera > button');
 assert.equal(camera.textContent,'');assert.ok(camera.querySelector('svg'));assert.equal(camera.getAttribute('aria-label'),'Camera: take photo');
 assert.match(read('pixi.css'),/@media \(max-width: 600px\), \(pointer: coarse\) \{\s*\.pixi-presence-dock \{ display: contents; \}\s*\.pixi-online \{ display: none; \}/);
}));

test('a mouse gets no stick, and the help button with its keys',()=>page(async({render})=>{
 await render(IslandStick,{show:true});assert.equal($('.pixi-stick'),null);
 await render(IslandGuide);await fire($('.pixi-guide-button'),'click');
 const panel=$('[role=tabpanel]');
 assert.match(panel.textContent,/arrow keys/);assert.match(panel.textContent,/5 shortcuts/);
 assert.equal(panel.querySelectorAll('.pixi-guide-emote kbd').length,9);assert.ok(panel.querySelectorAll('kbd').length>20);
},{coarse:false}));

test('the stick shows on foot, goes under the telescope and the teleporter sheet, and stays for the paint fight',()=>{
 const css=read('pixi.css');
 assert.match(read('PixiPage.jsx'),/<IslandStick island=\{island\} show=\{onFoot\}\/>/);
 assert.match(css,/\.pixi-page:has\([^)]*\.pixi-stargaze\[open\][^)]*\) \.pixi-stick \{ display: none; \}/);
 assert.match(css,/\.pixi-page:has\(\.pixi-teleporter\) \.pixi-stick \{ display: none; \}/);
 assert.doesNotMatch(css,/:has\([^)]*\.bog-hud[^)]*\) \.pixi-stick/);
});

test('the telescope takes taps on every phone',()=>{
 assert.match(read('pixi.css'),/\.pixi-stargaze \{ pointer-events: auto;/);   // its parent lets taps through to the island
});
