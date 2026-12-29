import test from 'node:test';
import assert from 'node:assert/strict';
import {Container, Sprite, Texture} from 'pixi.js';
import {pickNameTags, tagBox, bubbleBox} from '../src/rendering/pixi/name-tags.js';
import {createPropFade, covers, SEE_THROUGH} from '../src/rendering/pixi/prop-fade.js';
import {cameraGame} from './helpers/pixi-engine.mjs';

const tag = (id, x, y, extra = {}) => ({id, box:tagBox(id, x, y), distance:Math.hypot(x, y), ...extra});

test('a crowd shows your tag, your friends and only the nearest names that do not overlap', () => {
  const crowd = Array.from({length:120}, (_, i) => tag(`ducky-${i}`, (i % 12) * 40, Math.floor(i / 12) * 12));
  const self = tag('me', 0, 0, {pinned:true}), friend = tag('pal', 4, 0, {pinned:true});
  const picked = pickNameTags([...crowd, self, friend], {limit:8});
  assert.ok(picked.has('me') && picked.has('pal'), 'yours and your friends always show');
  assert.equal(picked.size, 10);
  const boxes = crowd.filter(({id}) => picked.has(id)).map(({box}) => box);
  for (const a of boxes) for (const b of boxes) if (a !== b)
    assert.ok(a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1, 'no two names overlap');
});

test('the shown name holds while two Duckies trade places, and a chat bubble takes the space', () => {
  const pick = (a, b, shown, taken) => [...pickNameTags([tag('mallard', a, 0), tag('gadwall', b, 0)], {shown, taken})];
  assert.deepEqual(pick(50, 60, new Set()), ['mallard']);
  assert.deepEqual(pick(60, 50, new Set(['mallard'])), ['mallard'], 'slightly farther now, but it stays');
  assert.deepEqual(pick(90, 50, new Set(['mallard'])), ['gadwall'], 'clearly farther gives way');
  assert.deepEqual(pick(50, 400, new Set(['mallard']), [bubbleBox('hello', 50, -10, 1000)]), ['gadwall']);
});

const prop = (extra, layer) => {
  const sprite = new Sprite(Texture.EMPTY);
  sprite.zIndex = extra.z ?? extra.y ?? 100;
  layer.addChild(sprite);
  return {name:'tree', width:300, height:400, scale:1, anchor:{x:.5, y:1}, x:0, y:100, sprite, ...extra};
};

test('only tall props in front of your Ducky go see-through, and they come back', () => {
  const layer = new Container(), decks = new Container();
  const tree = prop({}, layer), house = prop({name:'cottage', x:40}, layer), behind = prop({name:'cottage', y:-60, z:-60}, layer);
  const bush = prop({name:'bush', height:90, width:120}, layer), bridge = prop({name:'bridge-1'}, decks), far = prop({x:900}, layer);
  const moving = prop({name:'cottage', centrePiece:{animate:{kind:'flow'}}}, layer);
  const bench = prop({name:'Curved timber bench', height:200, width:240}, layer), ropes = prop({name:'North Ropes', height:208, width:900}, layer);
  const cliff = prop({name:'amphitheatre', height:1100, width:1700}, layer), hall = prop({name:'quill-post-hall'}, layer);
  const props = [tree, house, behind, bush, bridge, far, moving, bench, ropes, cliff], fade = createPropFade();
  let now = 0;
  const run = (ducky, frames = 60, reduced = false) => {for (let i = 0; i < frames; i++) fade.update(props, ducky, layer, now += 16, .016, reduced);};
  const alphas = () => props.map(({sprite}) => Number(sprite.alpha.toFixed(2)));
  run({x:0, y:-80, z:-80}, 3);
  assert.ok(tree.sprite.alpha < 1 && tree.sprite.alpha > SEE_THROUGH, 'eases instead of jumping');
  run({x:0, y:-80, z:-80});
  assert.deepEqual(alphas().slice(0, 2), [.45, .45]);
  assert.deepEqual(alphas().slice(3), [1, 1, 1, 1, 1, 1, 1], 'low, flat, far, moving, thin and land-sized props stay solid');
  run({x:0, y:150, z:150});
  assert.deepEqual(alphas(), props.map(() => 1), 'in front of everything');
  assert.equal(fade.size, 0);
  run({x:0, y:-80, z:-80}, 10, true);
  assert.equal(tree.sprite.alpha, SEE_THROUGH, 'reduced motion changes at once');
  fade.reset();
  assert.deepEqual(alphas(), props.map(() => 1));
  run({x:0, y:-80, z:-80});
  fade.update([], null, layer, now, .016);
  assert.equal(tree.sprite.alpha, 1, 'another island restores the last one');
  run({x:0, y:-80, z:-80}, 60);
  fade.update([hall], {x:0, y:-80, z:-80}, layer, now += 100, .016, true);
  assert.equal(hall.sprite.alpha, SEE_THROUGH, 'a hall with post in its name is still a building');
  run({x:0, y:-80, z:-80});
  tree.sprite.destroy();
  assert.doesNotThrow(() => run(null));
  assert.equal(house.sprite.alpha, 1);
});

test('a tree hides you behind its crown, not beside its trunk', () => {
  const tree = {tree:true, prop:{x:0, y:0, width:300, height:400}};
  assert.equal(covers(tree, 0, -250), true);
  assert.equal(covers(tree, 110, -45), false);
  assert.equal(covers({prop:tree.prop}, 110, -45), true);
});

test('the engine puts everything back for the globe and hides crowded-out tags after their fade', t => {
  const prior = globalThis.document;
  globalThis.document = {createElement:() => ({style:{}})};
  t.after(() => {globalThis.document = prior;});
  const me = {id:'me', x:0, y:-80, mode:'walking', player:true, login:'me', emoteVersion:0};
  const game = cameraGame(me), layer = new Container(), tree = prop({}, layer);
  Object.assign(game, {objects:layer, props:[tree], chatBubbles:new Map(), sim:{player:me}, localDucks:[{player:true}],
    rigs:[{root:Object.assign(new Container(), {zIndex:-80})}]});
  for (let i = 0; i < 60; i++) game.fadeCovering(me, i * 16, .016, false);
  assert.ok(Math.abs(tree.sprite.alpha - SEE_THROUGH) < .01);
  game.globeT = .1;
  game.fadeCovering(me, 1000, .016, false);
  assert.equal(tree.sprite.alpha, 1);
  game.globeT = 0;

  const plates = [];
  game.nameLayer = {appendChild:plate => plates.push(plate)};
  const near = {id:'near', x:300, y:0, mode:'walking', login:'near', emoteVersion:0};
  const other = {id:'other', x:600, y:0, mode:'walking', login:'other', emoteVersion:0};
  for (const {id, player} of [me, near, other]) game.liveRigs.set(id, {isPlayer:Boolean(player), emoteVersion:0});
  const draw = now => game.renderLiveDucks([me, near, other], 0, 0, false, () => false, now);
  draw(0);
  assert.deepEqual(plates.map(plate => plate.hidden), [false, false, false]);
  other.x = 310;
  draw(50);
  assert.equal(plates[2].hidden, false, 'the choice is not remade every frame');
  draw(200);
  assert.deepEqual([plates[2].hidden, plates[2].style.opacity], [false, '0']);
  draw(400);
  assert.equal(plates[2].hidden, true);
  other.x = 600;
  draw(600);
  assert.deepEqual([plates[2].hidden, plates[2].style.opacity], [false, '']);
  other.x = 310;
  game.pendingPhoto = {};
  draw(800);
  assert.equal(plates[2].hidden, true, 'a photo never catches a tag halfway out');
});

test('in a crowd a tap waves at the Ducky nearest the finger, and your own Ducky wins', () => {
  const me = {id:'me', x:900, y:0, mode:'walking', player:true}, emotes = [], tapped = [];
  const far = {id:'far', accountId:'1', x:40, y:0}, near = {id:'near', accountId:'2', x:5, y:0};
  const game = cameraGame(me);
  Object.assign(game, {localDucks:[], sleepersShown:() => [], triggerEmote:emote => emotes.push(emote),
    room:{player:me, poses:() => [me, far, near], boatPoses:() => [], onTapPlayer:duck => tapped.push(duck.id)}});
  const at = {x:game.width / 2, y:game.height / 2 - 50 * game.camera.zoom};
  game.tap(at);
  assert.deepEqual([tapped, emotes], [['near'], [6]]);
  me.x = 20;
  game.tap(at);
  assert.deepEqual([tapped, emotes], [['near'], [6, 2]]);
});
