import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';

const {outputFiles:[bundle]} = await build({entryPoints:['src/app/IslandMusic.jsx'],bundle:true,
  packages:'external',jsx:'automatic',format:'esm',write:false,loader:{'.css':'empty'}});
const code = ['react','react/jsx-runtime'].reduce((text,name) =>
  text.replaceAll(JSON.stringify(name),JSON.stringify(import.meta.resolve(name))),bundle.text);
const {default:IslandMusic} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('music autoplays Get Better on loop, advances other tracks and releases audio',async () => {
  const dom = new JSDOM('<div id="root"></div>');
  const keys = ['window','document','AudioContext','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'];
  const previous = Object.fromEntries(keys.map(key => [key,globalThis[key]]));
  let played=0, closed=0, stops=0, resume, sequence=0;
  const frames = new Map();
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:fn => {const id=++sequence;frames.set(id,time=>{frames.delete(id);fn(time);});return id;},
    cancelAnimationFrame:id => frames.delete(id),
    AudioContext:class {
      constructor(){this.destination={};}
      createAnalyser(){return {connect(){},frequencyBinCount:128,getByteFrequencyData(data){data.fill(128);}};}
      createMediaElementSource(){return {connect(){}};}
      resume(){return new Promise(resolve => {resume=resolve;});}
      close(){closed++;return Promise.resolve();}
    },
  });
  window.matchMedia=()=>({matches:false});
  window.HTMLMediaElement.prototype.play=function(){played++;return Promise.resolve();};
  window.HTMLMediaElement.prototype.pause=function(){};
  window.HTMLMediaElement.prototype.load=function(){};
  const root=createRoot(document.getElementById('root'));
  try {
    await act(async()=>root.render(React.createElement(React.StrictMode,null,
      React.createElement(IslandMusic,{island:{current:{stopInput(){stops++;}}}}))));
    const player=document.querySelector('audio');
    assert.match(player.src,/\/get-better\.mp3$/);
    assert.equal(player.loop,true);
    assert.match(document.querySelector('.pixi-music-list [aria-current="true"]').textContent,/Get Better/);
    assert.equal(player.volume,.35);
    assert.equal(played,0);
    await act(async()=>resume());
    assert.equal(played,1,'music starts automatically after the audio context resumes');
    await act(async()=>document.querySelector('[aria-label="Pause music"]').click());
    played=0;
    assert.equal(document.querySelectorAll('.pixi-music-list button').length,8);
    document.querySelector('section').dispatchEvent(new window.Event('pointerdown',{bubbles:true}));
    assert.equal(stops,1);
    const options=document.querySelector('details');
    assert.equal(options.open,false,'secondary controls start collapsed');
    options.open=true;
    options.querySelector('.pixi-music-list button').dispatchEvent(new window.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
    assert.equal(options.open,false,'Escape dismisses secondary controls');
    options.open=true;
    options.querySelector('.pixi-music-list button').dispatchEvent(new window.Event('pointerdown',{bubbles:true}));
    assert.equal(options.open,true,'a press inside the panel keeps it open');
    document.body.dispatchEvent(new window.Event('pointerdown',{bubbles:true}));
    assert.equal(options.open,false,'a press anywhere else closes the panel');
    const click=label=>act(async()=>document.querySelector(`[aria-label="${label}"]`).click());
    await click('Play music');
    await click('Pause music');
    await act(async()=>resume());
    assert.equal(played,0,'pause cancels playback while the audio context is resuming');
    await click('Play music');
    await act(async()=>resume());
    assert.equal(played,1);
    frames.values().next().value(100);
    assert.match(document.querySelector('.pixi-music-spectrum span').style.transform,/0\.50/);
    await act(async()=>player.dispatchEvent(new window.Event('ended')));
    assert.match(player.src,/\/get-better\.mp3$/);
    await click('Next song');
    await act(async()=>resume());
    assert.match(player.src,/\/discovery\.mp3$/);
    assert.equal(player.loop,false);
    await act(async()=>player.dispatchEvent(new window.Event('ended')));
    await act(async()=>resume());
    assert.match(player.src,/\/then\.mp3$/);
    await act(async()=>player.dispatchEvent(new window.Event('error')));
    assert.match(document.querySelector('[role="status"]').textContent,/retry/);
    assert.equal(frames.size,0);
  } finally {
    await act(async()=>root.unmount());
    assert.equal(closed,2);
    assert.equal(frames.size,0);
    dom.window.close();
    Object.assign(globalThis,previous);
  }
});

test('blocked autoplay retries on the first interaction and respects a later pause',async () => {
  const dom=new JSDOM('<div id="root"></div><button id="outside">Island</button>');
  const keys=['window','document','AudioContext','requestAnimationFrame','cancelAnimationFrame','IS_REACT_ACT_ENVIRONMENT'];
  const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  let attempts=0,played=0;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true,
    requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    AudioContext:class {
      constructor(){this.destination={};}
      createAnalyser(){return {connect(){},frequencyBinCount:128};}
      createMediaElementSource(){return {connect(){}};}
      resume(){return ++attempts===1 ? Promise.reject(new DOMException('Blocked','NotAllowedError')) : Promise.resolve();}
      close(){return Promise.resolve();}
    },
  });
  window.matchMedia=()=>({matches:false});
  window.HTMLMediaElement.prototype.play=function(){played++;return Promise.resolve();};
  window.HTMLMediaElement.prototype.pause=function(){};
  window.HTMLMediaElement.prototype.load=function(){};
  const root=createRoot(document.getElementById('root'));
  try {
    await act(async()=>root.render(React.createElement(IslandMusic,{island:{current:null}})));
    assert.equal(attempts,1);
    assert.equal(document.querySelector('[role="status"]').textContent,'');
    assert.ok(document.querySelector('[aria-label="Play music"]'));
    await act(async()=>document.getElementById('outside').click());
    assert.equal(played,1);
    await act(async()=>document.querySelector('[aria-label="Pause music"]').click());
    await act(async()=>document.dispatchEvent(new window.KeyboardEvent('keydown',{key:'ArrowRight',bubbles:true})));
    assert.equal(played,1,'subsequent interaction must not undo an intentional pause');
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    Object.assign(globalThis,previous);
  }
});

test('music shares the logo row when space permits and avoids profile controls on narrow screens',async () => {
  const dom=new JSDOM('<div id="root"></div>');
  const keys=['window','document','ResizeObserver','IS_REACT_ACT_ENVIRONMENT'];
  const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  let place;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true,
    ResizeObserver:class {constructor(callback){place=callback;}observe(){}disconnect(){}},
  });
  const root=createRoot(document.getElementById('root'));
  try {
    await act(async()=>root.render(React.createElement('main',null,
      React.createElement('div',{className:'pixi-top-left'},
        React.createElement('img',{className:'pixi-ente-logo'}),
        React.createElement('button',{className:'pixi-guide-button'})),
      React.createElement('button',{className:'pixi-profile-button'}),
      React.createElement('div',{className:'pixi-karma-counter'}),
      React.createElement(IslandMusic,{island:{current:null}}))));
    const player=document.querySelector('.pixi-music');
    const rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
    document.querySelector('.pixi-top-left').getBoundingClientRect=()=>rect(16,16,128,40);
    document.querySelector('.pixi-profile-button').getBoundingClientRect=()=>rect(window.innerWidth-72,16,56,56);
    document.querySelector('.pixi-karma-counter').getBoundingClientRect=()=>rect(window.innerWidth-170,24,86,40);
    player.getBoundingClientRect=()=>rect(window.innerWidth-(parseFloat(player.style.right)||16)-120,
      16+(parseFloat(player.style.marginTop)||0),120,40);
    window.innerWidth=800;
    place();
    let bounds=player.getBoundingClientRect();
    assert.equal(bounds.top,16);
    assert.ok(bounds.right<document.querySelector('.pixi-karma-counter').getBoundingClientRect().left);
    window.innerWidth=440;
    place();
    bounds=player.getBoundingClientRect();
    const leftDock=document.querySelector('.pixi-top-left').getBoundingClientRect();
    assert.ok(bounds.left>=leftDock.right+12 || bounds.top>=leftDock.bottom+12);
    window.innerWidth=320;
    place();
    bounds=player.getBoundingClientRect();
    assert.ok(bounds.top>72);
    assert.equal(bounds.right,304);
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    Object.assign(globalThis,previous);
  }
});

test('on phones the speaker says whether music is on and keeps to the top row',async () => {
  const dom=new JSDOM('<div id="root"></div>');
  const keys=['window','document','matchMedia','AudioContext','ResizeObserver','IS_REACT_ACT_ENVIRONMENT','requestAnimationFrame','cancelAnimationFrame'];
  const previous=Object.fromEntries(keys.map(key=>[key,globalThis[key]]));
  let place,coarse=true;
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,IS_REACT_ACT_ENVIRONMENT:true,
    matchMedia:query=>({matches:coarse&&query==='(pointer: coarse)'}),requestAnimationFrame:()=>1,cancelAnimationFrame(){},
    ResizeObserver:class {constructor(callback){place=callback;}observe(){}disconnect(){}},
    AudioContext:class {
      constructor(){this.destination={};}
      createAnalyser(){return {connect(){},frequencyBinCount:128};}
      createMediaElementSource(){return {connect(){}};}
      resume(){return Promise.resolve();}
      close(){return Promise.resolve();}
    },
  });
  window.matchMedia=matchMedia;
  window.HTMLMediaElement.prototype.play=()=>Promise.resolve();
  window.HTMLMediaElement.prototype.pause=function(){};
  window.HTMLMediaElement.prototype.load=function(){};
  const root=createRoot(document.getElementById('root'));
  const draw=()=>act(async()=>root.render(React.createElement('main',null,
    React.createElement('div',{className:'pixi-top-left'}),React.createElement('button',{className:'pixi-profile-button'}),
    React.createElement('div',{className:'pixi-karma-counter'}),React.createElement('aside',{className:'pixi-live'}),
    React.createElement(IslandMusic,{island:{current:null}}))));
  try {
    await draw();
    const summary=document.querySelector('summary'),mark=()=>summary.querySelector('.pixi-music-speaker .pixi-music-wave').getAttribute('d');
    const big=()=>act(async()=>document.querySelector('.pixi-music-big').click());
    assert.equal(summary.getAttribute('aria-label'),'Music options, music on');
    const waves=mark();
    await big();
    assert.equal(summary.getAttribute('aria-label'),'Music options, music off');
    const crossed=mark();
    assert.notEqual(crossed,waves);
    await big();
    assert.equal(mark(),waves);
    await act(async()=>document.querySelector('audio').dispatchEvent(new window.Event('error')));
    assert.equal(summary.getAttribute('aria-label'),'Music options, music off');
    assert.equal(mark(),crossed);
    assert.match(document.querySelector('[role="status"]').textContent,/Could not load/);

    const player=document.querySelector('.pixi-music'),rect=(left,top,width,height)=>({left,top,width,height,right:left+width,bottom:top+height});
    player.getBoundingClientRect=()=>rect(window.innerWidth-(parseFloat(player.style.right)||16)-44,22+(parseFloat(player.style.marginTop)||0),44,44);
    document.querySelector('.pixi-top-left').getBoundingClientRect=()=>rect(16,22,60,44);
    document.querySelector('.pixi-profile-button').getBoundingClientRect=()=>rect(window.innerWidth-72,16,56,56);
    document.querySelector('.pixi-karma-counter').getBoundingClientRect=()=>rect(window.innerWidth-169,22,89,44);   // 12345 feathers
    document.querySelector('.pixi-live').getBoundingClientRect=()=>rect(16,84,window.innerWidth-32,66);
    for(const width of [390,360,320]){
      window.innerWidth=width;
      place();
      const box=player.getBoundingClientRect();
      assert.equal(box.top,22,`one row at ${width}`);
      assert.equal(box.right,width-177);
      assert.ok(box.left>=76+8,`clear of the logo at ${width}`);
    }
    // the phone turns with the card open: the upright shift must not stay and push it over the stick
    const details=document.querySelector('details'),menu=document.querySelector('.pixi-music-menu'),stick=document.createElement('div');
    stick.className='pixi-stick';player.parentElement.append(stick);
    stick.getBoundingClientRect=()=>rect(window.innerWidth-144,window.innerWidth>600?246:700,128,128);
    Object.defineProperty(menu,'offsetWidth',{get:()=>window.innerWidth>600?460:320});
    Object.defineProperty(menu,'offsetHeight',{value:286});
    details.open=true;
    window.innerWidth=390;
    place();
    const edge=()=>player.getBoundingClientRect().right-(parseFloat(menu.style.right)||0);
    assert.equal(edge(),336,'16px from the left edge upright');
    window.innerWidth=844;
    place();
    assert.equal(edge(),667,'back under its own box, clear of the stick');
    coarse=false;
    await draw();
    assert.equal(summary.getAttribute('aria-label'),'Music options');
  } finally {
    await act(async()=>root.unmount());
    dom.window.close();
    Object.assign(globalThis,previous);
  }
});

test('on phones the music box holds one control and nothing beside it',() => {
  const css=readFileSync('src/app/island-music.css','utf8');
  const phone=css.split('@media (max-width: 600px), (pointer: coarse) {')[1].split('\n}')[0];
  const hidden=phone.match(/([^{}]*)\{ display: none; \}/)[1];
  for(const part of ['.pixi-music-play','.pixi-music-spectrum','.pixi-music-dots','.pixi-music-status > [aria-hidden]'])assert.ok(hidden.includes(part),part);
  assert.match(phone,/summary \{ margin: -2px; \}/,'the button covers the outline on every side');
  assert.match(phone,/\.pixi-music-status \{ margin: 0; \}/,'loading and errors must not widen the box');
  assert.match(phone,/\.pixi-music-speaker \{ display: block;/);
  assert.match(css,/\n\.pixi-music-speaker \{ display: none; \}/,'a mouse keeps the three dots');
});
