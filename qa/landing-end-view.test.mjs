import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DEEP_SEA, HOME_SEA, BOATS, arrivedAt, seaAt, boatsOnScreen} from '../src/landing/end-view.js';
import {PALETTE} from '../src/rendering/shared/palette.js';

const read = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const css = read('src/landing/landing.css'), globe = read('src/landing/globe-intro.js'), page = read('src/landing/Landing.jsx');

test('the sea is the globe\'s until the dive, then the game\'s island water, with no step on the way', () => {
  const water = PALETTE.water;
  assert.deepEqual(HOME_SEA.map(c => Math.round(c * 255)), [water >> 16, water >> 8 & 255, water & 255]);
  assert.match(read('src/rendering/pixi/world-view.js'), /mix\(uSea,vec3\(\.2,\.52,\.86\),ball\)/);
  for (const z of [-1, 0, .1, .25]) assert.deepEqual(seaAt(arrivedAt(z)), DEEP_SEA);
  for (const z of [.9, 1]) seaAt(arrivedAt(z)).forEach((c, i) => assert.ok(Math.abs(c - HOME_SEA[i]) < 1e-9));
  for (let z = 0; z < 1; z += .01) {
    const a = seaAt(arrivedAt(z)), b = seaAt(arrivedAt(z + .01));
    a.forEach((c, i) => {assert.ok(b[i] >= c - 1e-9); assert.ok(b[i] - c < .012);});
  }
  assert.match(globe, /world\.material\.color\.setRGB\(\.\.\.seaAt\(arrived\)/);
});

test('boats show only where they fit on the screen, sized with the map', () => {
  // where the end screen puts Home's picture: its middle 43% of the way down, half of it across (or half of it down)
  const boats = (W, H) => {const wide = Math.max(W * 2, H * 2 * 4 / 3); return boatsOnScreen((u, v) => [W / 2 + (u - .5) * wide, H * .43 + (v - .5) * wide * .75, wide], W, H);};
  assert.deepEqual(boats(1440, 900).map(b => b.sway), BOATS.map(b => b.sway));   // the west lake and the river
  for (const [W, H] of [[375, 812], [390, 844], [412, 915]]) assert.deepEqual(boats(W, H).map(b => b.sway), [BOATS[1].sway]);   // the river only
  assert.equal(boats(1440, 900)[0].size, BOATS[0].w * 2880);
});

test('a boat that would sit half under the sign-in card is left out', () => {
  const spot = (u, v) => [u * 1000, v * 1000, 1000], [lake, river] = BOATS;
  const card = {left:river.u * 1000 - 50, right:river.u * 1000 + 50, top:300, bottom:river.v * 1000 - 5};
  assert.deepEqual(boatsOnScreen(spot, 1000, 1000, card).map(b => b.sway), [lake.sway]);
  assert.equal(boatsOnScreen(spot, 1000, 1000, {...card, bottom:river.v * 1000 - 40}).length, 2);   // just clear of its mast
  assert.equal(boatsOnScreen(spot, 1000, 1000).length, 2);
});

test('the end screen has no dark layer, and the guest button reads on its card', () => {
  assert.match(css, /\.landing \.guest-panel\[data-plain\] \{ background: none; \}/);
  const watch = css.match(/\.guest-panel\[data-plain\] \.guest-watch \{([^}]+)\}/)[1];
  const lum = hex => {const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255).map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4); return .2126 * r + .7152 * g + .0722 * b;};
  const text = lum(watch.match(/[; ]color: (#\w{6})/)[1]), back = lum(watch.match(/background: (#\w{6})/)[1]);
  assert.ok((back + .05) / (text + .05) >= 4.5);
});

test('the end screen\'s life stays still for reduced motion and never restarts the globe\'s loop', () => {
  assert.match(css, /prefers-reduced-motion: reduce\) \{\s*\.ld-life, \.ld-boat, \.ld-boat img \{ animation: none; \}\s*\.ld-drift \{ animation-play-state: paused; \}/);
  assert.match(page, /globe\?\.still\(\); placeBoats\(\);/);
});
