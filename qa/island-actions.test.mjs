import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';

const {outputFiles:[bundle]}=await build({stdin:{contents:`export {default as IslandActions} from './src/app/IslandActions.jsx';export {default as IslandStick} from './src/app/IslandStick.jsx';export {default as IslandGuide,EMOTES} from './src/app/IslandGuide.jsx';`,resolveDir:process.cwd()},
 bundle:true,packages:'external',jsx:'automatic',format:'esm',write:false,loader:{'.css':'empty'}});
const code=['react','react/jsx-runtime','pixi.js'].reduce((s,n)=>s.replaceAll(JSON.stringify(n),JSON.stringify(import.meta.resolve(n))),bundle.text);
const {IslandActions,IslandStick,IslandGuide,EMOTES}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

async function page(run,{coarse=true}={}){
 const dom=new JSDOM('<canvas tabindex="0"></canvas><div id="root"></div>');
 const names=['window','document','getComputedStyle','matchMedia','IS_REACT_ACT_ENVIRONMENT'],old=Object.fromEntries(names.map(n=>[n,globalThis[n]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,getComputedStyle:dom.window.getComputedStyle.bind(dom.window),matchMedia:()=>({matches:coarse}),IS_REACT_ACT_ENVIRONMENT:true});
 dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};
 const calls=[],island={current:{busy:false,canvas:document.querySelector('canvas'),stopInput(){},globeBusy(){return this.busy;},jump(){calls.push('jump');},triggerEmote(a){calls.push(a);},stick(...a){calls.push(a);}}};
 const root=createRoot(document.querySelector('#root'));
 const render=(Component,props)=>act(async()=>root.render(React.createElement(Component,{island,...props})));
 try{await run({calls,island,render});}
 finally{await act(async()=>root.unmount());dom.window.close();Object.assign(globalThis,old);}
}
const $=selector=>document.querySelector(selector);
const fire=async(node,type,props={})=>{
 const event=Object.assign(new window.Event(type,{bubbles:true,cancelable:true}),props);
 await act(async()=>node.dispatchEvent(event));return event;
};
const land=node=>fire(node,'pointerdown',{pointerType:'touch',pointerId:2});
const lift=(node,x=0,y=0)=>fire(node,'touchend',{changedTouches:[{clientX:x,clientY:y}]});
const click=(node,detail)=>act(async()=>node.dispatchEvent(new window.MouseEvent('click',{bubbles:true,detail})));

test('Jump acts as a second finger lands, once, and also works from a keyboard',()=>page(async({calls,island,render})=>{
 await render(IslandActions,{show:true});
 const jump=$('.pixi-action-jump');
 await land(jump);assert.deepEqual(calls,['jump']);
 assert.equal((await lift(jump)).defaultPrevented,true,'no late click');
 await click(jump,1);assert.deepEqual(calls,['jump'],'a click that still follows a touch is ignored');
 await click(jump,0);assert.deepEqual(calls,['jump','jump']);
 island.current.busy=true;await land(jump);assert.equal(calls.length,2,'nothing happens under the globe');
}));

test('Emotes opens the eight emotes; a tap plays one and closes',()=>page(async({calls,render})=>{
 await render(IslandActions,{show:true});
 for(const [i,[name,,action]] of EMOTES.entries()){
  await land($('.pixi-action-emotes'));await lift($('.pixi-action-emotes'));
  const buttons=[...document.querySelectorAll('.pixi-emote-grid button')];
  assert.equal(buttons.length,8);assert.equal(buttons[i].textContent,name);
  await land(buttons[i]);assert.ok($('.pixi-emote-grid'),'waits for the finger to lift');
  await lift(buttons[i],500,500);assert.equal(calls.length,i,'sliding off cancels');
  await lift(buttons[i]);assert.equal(calls.at(-1),action);assert.equal($('.pixi-emote-grid'),null);
 }
 assert.deepEqual(calls,[2,3,4,5,6,7,8,9]);
}));

test('the emote grid closes on Escape, an outside tap and when the stick goes, and looks after focus',()=>page(async({calls,render})=>{
 await render(IslandActions,{show:true});
 const trigger=$('.pixi-action-emotes');
 await click(trigger,0);
 assert.equal(trigger.getAttribute('aria-expanded'),'true');assert.equal(document.activeElement.textContent,'Quack');
 await fire(document.activeElement,'keydown',{key:'Escape'});
 assert.equal($('.pixi-emote-grid'),null);assert.equal(document.activeElement,trigger);
 await click(trigger,0);await click($('.pixi-emote-grid button'),0);
 assert.deepEqual(calls,[2]);assert.equal(document.activeElement,trigger);
 await land(trigger);await land($('canvas'));assert.equal($('.pixi-emote-grid'),null);
 await land(trigger);assert.ok($('.pixi-emote-grid'));
 await land(trigger);assert.equal($('.pixi-emote-grid'),null,'the button closes it too');
 await land(trigger);await render(IslandActions,{show:false});assert.equal($('.pixi-actions'),null);
 await render(IslandActions,{show:true});assert.equal($('.pixi-emote-grid'),null,'it does not come back open');
}));

test('Escape is left to whatever covers the hidden buttons',()=>page(async({render})=>{
 await render(IslandActions,{show:true});await land($('.pixi-action-emotes'));
 $('.pixi-actions').style.display='none';
 assert.equal((await fire(document.body,'keydown',{key:'Escape'})).defaultPrevented,false);
 assert.equal($('.pixi-emote-grid'),null);
}));

test('playing an emote by touch leaves an open chat focused',()=>page(async({calls,render})=>{
 await render(IslandActions,{show:true});
 const chat=document.body.appendChild(document.createElement('input'));chat.focus();
 await land($('.pixi-action-emotes'));await lift($('.pixi-emote-grid button'));
 assert.deepEqual(calls,[2]);assert.equal(document.activeElement,chat);
}));

test('a late plain click still works long after a touch',()=>page(async({calls,render})=>{
 await render(IslandActions,{show:true});
 const jump=$('.pixi-action-jump'),now=performance.now;
 await land(jump);await lift(jump);
 try{const later=now.call(performance)+1000;performance.now=()=>later;await click(jump,1);}finally{performance.now=now;}
 assert.deepEqual(calls,['jump','jump']);
}));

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

test('a mouse gets no phone buttons, and the guide keeps its keys',()=>page(async({render})=>{
 await render(IslandActions,{show:true});assert.equal($('.pixi-actions'),null);
 await render(IslandGuide);await click($('.pixi-guide-button'),1);
 const text=$('[role=tabpanel]').textContent;
 assert.match(text,/arrow keys/);assert.match(text,/5 shortcuts/);assert.ok(document.querySelectorAll('[role=tabpanel] kbd').length>8);
},{coarse:false}));

test('the guide teaches touch on a phone, with no keys in Controls',()=>page(async({render})=>{
 await render(IslandGuide);await click($('.pixi-guide-button'),1);
 const panel=$('[role=tabpanel]');
 assert.equal(panel.querySelectorAll('kbd').length,0);assert.equal(panel.querySelectorAll('.pixi-guide-emote').length,8);
 assert.match(panel.textContent,/Push the stick to the edge/);assert.match(panel.querySelector('dl').textContent,/Tap Jump.*Tap Emotes/);assert.match(panel.textContent,/Pinch/);
 assert.match(panel.textContent,/Hold the arrows/);assert.match(panel.textContent,/button above your Ducky/);
}));

test('the paint fight keeps the stick and drops Jump and Emotes, and the telescope takes taps on every phone',()=>{
 const css=file=>readFileSync(new URL(`../src/app/${file}`,import.meta.url),'utf8');
 assert.match(css('island-actions.css'),/\.pixi-page:has\(\.bog-hud\) \.pixi-actions \{ display: none; \}/);
 assert.doesNotMatch(css('pixi.css'),/:has\([^)]*\.bog-hud[^)]*\) \.pixi-stick/);
 assert.match(css('pixi.css'),/\.pixi-stargaze \{ pointer-events: auto;/);   // its parent lets taps through to the island
});

test('the buttons hide in the same places as the stick',()=>{
 const rule=(file,name)=>readFileSync(new URL(`../src/app/${file}`,import.meta.url),'utf8').match(new RegExp(`\\.pixi-page:has\\(([^)]*)\\) \\.${name} \\{ display: none; \\}`))?.[1];
 assert.ok(rule('pixi.css','pixi-stick'));
 assert.equal(rule('island-actions.css','pixi-actions'),rule('pixi.css','pixi-stick'));
 const page=readFileSync(new URL('../src/app/PixiPage.jsx',import.meta.url),'utf8');
 for(const name of ['IslandActions','IslandStick'])assert.match(page,new RegExp(`<${name} island=\\{island\\} show=\\{onFoot\\}/>`));
 assert.match(readFileSync(new URL('../src/app/island-actions.css',import.meta.url),'utf8'),/:has\(\.pixi-teleporter\) :is\(\.pixi-actions, \.pixi-stick\) \{ display: none; \}/);
});
