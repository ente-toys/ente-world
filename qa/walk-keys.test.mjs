import assert from 'node:assert/strict';
import test from 'node:test';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React,{act} from 'react';
import {createRoot} from 'react-dom/client';
import {PixiIsland} from './helpers/pixi-engine.mjs';

const {outputFiles:[bundle]}=await build({stdin:{contents:`export {default as IslandStick} from './src/app/IslandStick.jsx';export {default as IslandMusic} from './src/app/IslandMusic.jsx';`,resolveDir:process.cwd()},
 bundle:true,packages:'external',jsx:'automatic',format:'esm',write:false,loader:{'.css':'empty'}});
const code=['react','react/jsx-runtime','pixi.js'].reduce((s,n)=>s.replaceAll(JSON.stringify(n),JSON.stringify(import.meta.resolve(n))),bundle.text);
const {IslandStick,IslandMusic}=await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

// The engine's own listeners on a page with the game's buttons on it.
async function page(run){
 const dom=new JSDOM('<canvas tabindex="0"></canvas><button id="chat">Chat</button><a id="link" href="#">Sign in</a><dialog open><button id="inside">Close</button></dialog><div role="tablist"><button id="tab">Tab</button></div><input id="editor"><div id="root"></div>',{pretendToBeVisual:true});
 const names=['window','document','matchMedia','IS_REACT_ACT_ENVIRONMENT','cancelAnimationFrame','requestAnimationFrame','getComputedStyle'],old=Object.fromEntries(names.map(n=>[n,globalThis[n]]));
 Object.assign(globalThis,{window:dom.window,document:dom.window.document,matchMedia:()=>({matches:true,addEventListener(){},removeEventListener(){}}),IS_REACT_ACT_ENVIRONMENT:true,cancelAnimationFrame(){},requestAnimationFrame(){return 0;},getComputedStyle:dom.window.getComputedStyle});
 const calls=[],off=[],game=Object.assign(Object.create(PixiIsland.prototype),{canvas:document.querySelector('canvas'),keys:new Set(),touchInput:{x:0,y:0},gestures:{clear(){}},globeOpen:false,
  audio:{unlock(){},toggle(){}},globeBusy:()=>false,jump(){calls.push('jump');},travelAction(){calls.push('travel');},triggerEmote(a){calls.push(a);},
  listen(target,type,fn,options){target.addEventListener(type,fn,options);off.push(()=>target.removeEventListener(type,fn,options));}});
 game.bindInput();
 const root=createRoot(document.querySelector('#root'));
 const key=(target,type,name,more={})=>(typeof target==='string'?document.querySelector(target):target).dispatchEvent(new window.KeyboardEvent(type,{key:name,bubbles:true,cancelable:true,...more}));
 try{await run({game,calls,key,root,island:{current:game}});}
 finally{await act(async()=>root.unmount());off.forEach(fn=>fn());dom.window.close();Object.assign(globalThis,old);}
}

test('the walking keys still work after a button was clicked',()=>page(async({game,calls,key})=>{
 for(const at of ['#chat','#link']){
  key(at,'keydown','d');assert.ok(game.keys.has('d'),at);key(at,'keyup','d');assert.equal(game.keys.size,0);
  key(at,'keydown','ArrowLeft');assert.ok(game.keys.has('arrowleft'));key(at,'keyup','ArrowLeft');
  key(at,'keydown',' ');key(at,'keydown','Enter');assert.deepEqual(calls,[],'Space and Enter press the button itself');
 }
 for(const at of ['#inside','#tab','#editor']){key(at,'keydown','d');assert.equal(game.keys.size,0,`${at} keeps its keys`);}
 key('canvas','keydown',' ');key('canvas','keydown','Enter');assert.deepEqual(calls,['jump','travel']);
}));

test('after a click on a button, Space and Enter are the Ducky\'s again; after Tab they are the button\'s',()=>page(async({game,calls,key})=>{
 const chat=document.querySelector('#chat'),press=()=>{chat.dispatchEvent(new window.Event('pointerdown',{bubbles:true}));chat.focus();};
 press();key(chat,'keydown','d');assert.ok(game.keys.has('d'));assert.equal(document.activeElement,game.canvas,'the next key does not reach the button');
 key(document.activeElement,'keyup','d');assert.equal(game.keys.size,0);
 for(const [name,call] of [[' ','jump'],['Enter','travel']]){
  press();calls.length=0;assert.equal(key(chat,'keydown',name),false,'the button is not pressed');
  assert.deepEqual(calls,[call]);assert.equal(document.activeElement,game.canvas);key(game.canvas,'keyup',name);
 }
 // a panel that closes puts the focus back on its button: still the mouse's doing
 chat.focus();calls.length=0;key(chat,'keydown',' ');assert.deepEqual(calls,['jump']);key(game.canvas,'keyup',' ');
 key(game.canvas,'keydown','Tab');chat.focus();calls.length=0;
 for(const name of [' ','Enter'])assert.equal(key(chat,'keydown',name),true,'left to the button');
 key(chat,'keydown','d');assert.ok(game.keys.has('d'));assert.equal(document.activeElement,chat,'the keyboard keeps its place');assert.deepEqual(calls,[]);
}));

test('after a click on the music player, walking takes the keys back from it',()=>page(async({game,calls,key,root,island})=>{
 window.HTMLMediaElement.prototype.pause=()=>{};window.HTMLMediaElement.prototype.load=()=>{};
 await act(async()=>root.render(React.createElement(IslandMusic,{island:{current:Object.assign(island.current,{stopInput(){}})}})));
 const play=document.querySelector('.pixi-music-play');
 await act(async()=>{play.dispatchEvent(new window.Event('pointerdown',{bubbles:true}));play.focus();});
 await act(async()=>key(document.activeElement,'keydown','d'));await act(async()=>key(document.activeElement,'keydown',' '));
 assert.deepEqual(calls,['jump']);assert.equal(document.activeElement,game.canvas);
}));

test('the arrow keys scroll a panel you reached with Tab, and walk everywhere else',()=>page(async({game,key})=>{
 const list=document.createElement('div'),song=list.appendChild(document.createElement('button'));document.body.append(list);
 list.style.overflowY='auto';Object.defineProperties(list,{scrollHeight:{value:900},clientHeight:{value:300}});
 key(song,'keydown','Tab');
 for(const name of ['ArrowDown','ArrowUp','Home']){assert.equal(key(song,'keydown',name),true,`${name} scrolls`);assert.equal(game.keys.size,0);}
 key(song,'keydown','s');assert.ok(game.keys.has('s'));key(song,'keyup','s');
 assert.equal(key('#chat','keydown','ArrowDown'),false);assert.ok(game.keys.has('arrowdown'),'nothing to scroll there');key('#chat','keyup','ArrowDown');
 song.dispatchEvent(new window.Event('pointerdown',{bubbles:true}));key(song,'keydown','ArrowDown');assert.ok(game.keys.has('arrowdown'),'a clicked song does not hold the Ducky');
}));

test('the music player lets the walking keys through, but not its own',()=>page(async({game,calls,key,root,island})=>{
 window.HTMLMediaElement.prototype.pause=()=>{};window.HTMLMediaElement.prototype.load=()=>{};
 await act(async()=>root.render(React.createElement(IslandMusic,{island})));
 const play=document.querySelector('.pixi-music-play');
 await act(async()=>key(play,'keydown','d'));assert.ok(game.keys.has('d'));game.keys.clear();
 await act(async()=>key(play,'keydown',' '));
 assert.equal(game.keys.size,0);assert.deepEqual(calls,[]);
}));

test('a key let go while Cmd is down does not keep walking',()=>page(async({game,key})=>{
 key('canvas','keydown','d');key('canvas','keydown','Meta',{metaKey:true});
 // macOS sends no keyup for D here
 key('canvas','keyup','Meta');assert.equal(game.keys.size,0);
 key('canvas','keydown','d',{repeat:true});assert.ok(game.keys.has('d'),'still held: the repeat carries on');
}));

test('Cmd while running does not turn the run into a walk',()=>page(async({game,key})=>{
 key('canvas','keydown','Shift',{shiftKey:true});key('canvas','keydown','D',{shiftKey:true});key('canvas','keydown','Meta',{metaKey:true,shiftKey:true});
 key('canvas','keyup','Meta',{shiftKey:true});key('canvas','keydown','D',{shiftKey:true,repeat:true});assert.deepEqual([...game.keys].sort(),['d','shift']);
 key('canvas','keydown','Meta',{metaKey:true,shiftKey:true});key('canvas','keyup','Meta');assert.equal(game.keys.size,0,'Shift let go meanwhile is let go');
}));

test('a thumb resting on an edge of the stick does not make the Ducky twitch',()=>page(async({root})=>{
 const calls=[],island={current:{stick(...a){if(a.join()!==calls.at(-1)?.join())calls.push(a);}}};
 await act(async()=>root.render(React.createElement(IslandStick,{island,show:true})));
 const stick=document.querySelector('.pixi-stick');stick.setPointerCapture=()=>{};
 const at=(type,length,degrees)=>act(async()=>stick.dispatchEvent(Object.assign(new window.Event(type,{bubbles:true,cancelable:true}),{pointerId:1,clientX:length*Math.cos(degrees*Math.PI/180),clientY:length*Math.sin(degrees*Math.PI/180)})));
 await at('pointerdown',25,20);assert.deepEqual(calls,[[1,0,false]]);
 for(const degrees of [24,21,25,20,26,22])await at('pointermove',25,degrees);
 assert.equal(calls.length,1,'between right and down-right');
 await at('pointermove',25,35);assert.deepEqual(calls.at(-1),[1,1,false],'a real turn still turns');
 await at('pointermove',35,40);assert.deepEqual(calls.at(-1),[1,1,true]);const ran=calls.length;
 for(const length of [33,35,32,34])await at('pointermove',length,40);
 assert.equal(calls.length,ran,'between walking and running');
 await at('pointermove',28,40);assert.deepEqual(calls.at(-1),[1,1,false]);
 const walked=calls.length;for(const length of [9,11,8,10])await at('pointermove',length,40);
 assert.equal(calls.length,walked,'between walking and standing');
 await at('pointermove',4,40);assert.deepEqual(calls.at(-1),[0,0,false]);
}));

test('a tap where two boats overlap takes the free one',()=>{
 const boarded=[],game=Object.assign(Object.create(PixiIsland.prototype),{islandId:'home',globeT:0,globeBusy:()=>false,camera:{x:0,y:0,zoom:1},width:800,height:600,
  room:{player:{mode:'walking',x:0,y:0},boatPoses:()=>[{id:'theirs',x:0,y:45,occupant:'someone'},{id:'free',x:20,y:45,occupant:null}],board:id=>boarded.push(id)}});
 game.tap({x:400,y:300});assert.deepEqual(boarded,['free']);
});

test('after a dropped connection the keys still held and the camera carry on',()=>page(async({game,key})=>{
 Object.assign(game,{hadPlayer:true,follow:true,fitMode:false,birdEye:false});
 key('canvas','keydown','Shift');key('canvas','keydown','w');key('canvas','keydown','d');
 game.playerCameOrWent(null);assert.equal(game.follow,false,'nothing to follow while it is away');
 key('canvas','keyup','w');
 game.playerCameOrWent({x:0,y:0});assert.equal(game.follow,true);assert.deepEqual([...game.keys],['shift','d'],'a key let go meanwhile is let go');
 game.follow=false;game.playerCameOrWent(null);game.playerCameOrWent({x:0,y:0});assert.equal(game.follow,false,'a camera you had moved away stays there');
}));

test('a view dragged away while the connection was gone stays where you put it',()=>page(async({game})=>{
 const drag=(pointerType)=>{
  Object.assign(game,{hadPlayer:true,follow:true,refollow:false,fitMode:false,birdEye:false,globeT:0,width:800,height:600,camera:{x:0,y:0,zoom:1},target:{x:0,y:0,zoom:1},constrain(){},
   gestures:{pointers:new Map([[1,{}]]),clear(){},move:()=>({drag:true,dx:80,dy:0,before:[{x:0,y:0}],after:[{x:80,y:0}]})}});
  game.playerCameOrWent(null);
  game.canvas.dispatchEvent(Object.assign(new window.Event('pointermove',{bubbles:true}),{pointerId:1,pointerType,clientX:80,clientY:0}));
  assert.equal(game.camera.x,-80);game.playerCameOrWent({x:0,y:0});
 };
 drag('mouse');assert.equal(game.follow,false,'the camera jumped back');assert.equal(game.refollow,false);
 drag('touch');assert.equal(game.follow,false);assert.equal(game.refollow,true,'a phone has no F: it comes back on its own, as after any other drag');
}));
