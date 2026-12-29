import test from 'node:test';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {JSDOM} from 'jsdom';
import React, {act} from 'react';
import {createRoot} from 'react-dom/client';
import {RoomClient} from '../src/multiplayer/room-client.js';

const {outputFiles:[bundle]} = await build({
  entryPoints:[fileURLToPath(new URL('../src/app/IslandFriends.jsx',import.meta.url))],
  bundle:true,packages:'external',jsx:'automatic',format:'esm',write:false,loader:{'.css':'empty'},
});
const code = ['react','react/jsx-runtime','react-dom'].reduce((text,name) =>
  text.replaceAll(JSON.stringify(name),JSON.stringify(import.meta.resolve(name))),bundle.text);
const {default:IslandFriends} = await import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

async function setup(api) {
  const dom = new JSDOM('<div id="root"></div><div id="notifications"></div>');
  const originals = {window:globalThis.window,document:globalThis.document,fetch:globalThis.fetch,
    IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};
  Object.assign(globalThis,{window:dom.window,document:dom.window.document,fetch:api,IS_REACT_ACT_ENVIRONMENT:true});
  const room = new RoomClient(()=>{});
  room.id='self';
  room.friendPlayers=[
    {id:'self',accountId:'1',login:'aswin',x:0,y:0,islandId:'home'},
    {id:'peer',accountId:'2',login:'prag-design',x:100,y:0,islandId:'home'},
  ];
  let requests=0;
  const props={room:{current:room},status:'playing',indoors:false,visible:false,
    notificationHost:document.getElementById('notifications'),onRequests(count){requests=count;}};
  const root = createRoot(document.getElementById('root'));
  const render = overrides => act(async () => root.render(React.createElement(IslandFriends,Object.assign(props,overrides))));
  const click = text => {
    const button=[...document.querySelectorAll('button')].find(button => button.textContent === text);
    assert.ok(button,`Missing button: ${text}`);
    return act(async()=>button.click());
  };
  await render();
  return {room,render,click,open:()=>render({visible:true}),shut:()=>render({visible:false}),get requests(){return requests;},async close(){
    await act(async()=>root.unmount());
    dom.window.close(); Object.assign(globalThis,originals);
  }};
}

const stand=(ms=900)=>act(()=>new Promise(resolve=>setTimeout(resolve,ms)));

test('friend UI sends requests, shows pending state and requires acceptance before listing a friend', async()=>{
  let friends=[],incoming=[],outgoing=[],failSave=true,releaseSave;
  const state=()=>({friends,incoming,outgoing});
  const person={accountId:'2',login:'prag-design',createdAt:1};
  const api=async (url,options={})=>{
    assert.equal(url,'/api/friends');
    if (options.method==='POST') {
      assert.deepEqual(JSON.parse(options.body),{playerId:'peer'});
      if (failSave) return Response.json({error:'That player moved away.'},{status:409});
      await new Promise(resolve=>{releaseSave=resolve;});
      outgoing=[person];
    }
    if (options.method==='PATCH') {
      const {action}=JSON.parse(options.body);
      if(action==='cancel') outgoing=[];
      if(action==='accept') {incoming=[];friends=[person];}
      if(action==='decline') incoming=[];
    }
    if (options.method==='DELETE') friends=[];
    return Response.json(state());
  };
  const ui=await setup(api);
  try {
    assert.equal(document.querySelector('.pixi-friend-chip'),null,'nothing pops up just for walking past');
    await stand();
    assert.equal(document.querySelector('.pixi-friend-prompt'),null);
    await ui.click('Add @prag-design');
    assert.match(document.querySelector('[role="alert"]').textContent,/moved away/);
    failSave=false; await ui.click('Add @prag-design');
    assert.equal([...document.querySelectorAll('button')].find(button=>button.textContent==='Sending…').disabled,true);
    assert.deepEqual(friends,[]);
    await act(async()=>releaseSave());
    assert.match(document.body.textContent,/Friend request sent/);
    assert.equal(document.querySelector('.pixi-friend-add'),null);
    await ui.open();
    assert.ok(document.querySelector('.pixi-friends-inline'));
    assert.match(document.querySelector('[aria-label="Sent requests"]').textContent,/@prag-design/);
    assert.match(document.querySelector('.pixi-friends-empty').textContent,/No friends yet/);
    await ui.click('Cancel');
    assert.equal(document.querySelector('[aria-label="Sent requests"]'),null);
    await ui.shut();
    assert.equal(document.querySelector('.pixi-friends-inline'),null);
    assert.equal(document.querySelector('.pixi-friend-prompt'),null);
    incoming=[person];
    await act(async()=>ui.room.onFriendsChanged());
    assert.match(document.querySelector('.pixi-friend-prompt').textContent,/sent you a friend request/);
    assert.equal(ui.requests,1,'request count reaches the profile badge');
    await ui.open();
    assert.match(document.querySelector('[aria-label="Friend requests"]').textContent,/@prag-design/);
    await ui.click('Accept');
    assert.equal(document.querySelector('[aria-label="Friend requests"]'),null);
    assert.match(document.querySelector('.pixi-friends-list').textContent,/@prag-design/);
    await ui.click('Remove');
    assert.match(document.querySelector('.pixi-friends-empty').textContent,/No friends yet/);
    await ui.shut();
    incoming=[person];await act(async()=>ui.room.onFriendsChanged());
    await ui.click('Decline');
    assert.equal(incoming.length,0);
    friends=[{accountId:'3',login:'offline-friend',createdAt:2}];
    await act(async()=>ui.room.onFriendsChanged());await ui.open();
    assert.match(document.querySelector('li').textContent,/@offline-friend/);
  } finally {await ui.close();}
});

test('friend loading failures have a retry and responses from an unmounted session are ignored', async()=>{
  let fail=true,release;
  const ui=await setup(async()=>{
    if (fail) return Response.json({error:'Friends are unavailable.'},{status:503});
    await new Promise(resolve=>{release=resolve;});
    return Response.json({friends:[{accountId:'2',login:'private-friend',createdAt:1}]});
  });
  await ui.open();
  assert.match(document.querySelector('[role="alert"]').textContent,/unavailable/);
  assert.equal(document.querySelector('.pixi-friend-prompt'),null);
  fail=false;
  await ui.click('Try again');
  assert.match(document.querySelector('[role="status"]').textContent,/Loading/);
  await ui.close();
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(ui.room.friends,null);
});

test('the Add chip waits until you stand still, stays away once dismissed, and a tap on the Ducky brings it back', async()=>{
  const ui=await setup(async()=>Response.json({friends:[],incoming:[],outgoing:[]}));
  const chip=()=>document.querySelector('.pixi-friend-chip');
  const skip=()=>act(async()=>document.querySelector('[aria-label="Not now"]').click());
  try {
    ui.room.player={travel:200};
    await stand();
    assert.equal(chip(),null,'still walking');
    ui.room.player={travel:0};
    await stand(400);
    assert.match(chip().textContent,/^Add @prag-design$/);
    await skip();
    assert.equal(chip(),null);
    await act(async()=>ui.room.updateNearby());await stand();
    assert.equal(chip(),null,'not asked twice about the same person');
    await act(async()=>ui.room.onTapPlayer({id:'peer'}));
    assert.match(chip().textContent,/^Add @prag-design$/);
    ui.room.friendPlayers[1].x=900;
    await stand(500);
    assert.equal(chip(),null,'gone once they walk off');
    await act(async()=>ui.room.onTapPlayer({id:'peer'}));
    assert.equal(chip(),null,'too far away to add');
    ui.room.friendPlayers[1].x=100;
    ui.room.friends=new Set(['2']);
    await act(async()=>ui.room.onTapPlayer({id:'peer'}));
    assert.equal(chip(),null,'already a friend');
  } finally {await ui.close();}
  assert.equal(ui.room.onTapPlayer,undefined);
});
