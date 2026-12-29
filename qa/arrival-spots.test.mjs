import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {build} from 'esbuild';
import {geometry} from '../assets/world/island-geometry.mjs';
import {ARRIVAL_SPOTS, globeLift} from '../src/gameplay/arrival-spots.js';
import {atMuseumDoor, DUCK_RADIUS} from '../src/gameplay/player-motion.js';
import {onIce} from '../src/gameplay/rink-slide.js';
import {pickWorldSpawn} from '../src/gameplay/world-spawn.js';
import {walkingZoom} from '../src/rendering/pixi/art/texture-footprint.js';
import {TILT} from '../src/rendering/shared/camera.js';
import {sleepHalfWidths} from '../src/world/home/sleep-spots.js';
import {mapOf, prepareIslandMap, themeOfIsland} from '../src/world/island-maps.js';
import {blockerFilter, blocks} from '../src/world/walk-rule.js';
import {seeded} from './room-harness.mjs';

const DUCKY = DUCK_RADIUS * 2;
// The part of each landmark a player knows it by: left, top, right, bottom. Campfire uses the fire pit planned there.
const LANDMARKS = {
  home: [2700, 2090, 2940, 2559],          // statue and basin
  blossom: [3747, 2183, 4013, 2480],       // sunflower head
  sunset: [3780, 2338, 4220, 2865],        // dancer and drum
  'isle-251': [2215, 2030, 2600, 2690],    // globe and its stand
  'isle-250': [3680, 2400, 4320, 2860],    // fire pit
  'isle-55': [6738, 5025, 7242, 5340],     // heart drawn on the ice
};
// Pagepond's basin keeps a Ducky so far below its tall globe that a 1440x900 screen cannot show all of it.
const LEAST = {'isle-251': {desktop: .2, phone: .2}}, LEAST_SHOWN = {desktop: .4, phone: .45};
// Arrival camera in engine.js: tilt 1, centred 90 above the feet, never further out than .4 (MIN_GAMEPLAY_ZOOM).
const LOOK_ABOVE = 90, MIN_ZOOM = .4;

// Home's sleeping Duckies and scenery are laid out in the browser only, so build that layout here.
const bundle = await build({stdin: {resolveDir: process.cwd(), contents: `export {createPlacements,walkWorld,trimWorld,sleepSpots} from './src/world/home/placements.js';`}, bundle: true, platform: 'node', format: 'esm', write: false});
const P = await import('data:text/javascript;base64,' + Buffer.from(bundle.outputFiles[0].text).toString('base64'));
const props = P.createPlacements();
const homeWorld = P.walkWorld(P.trimWorld(JSON.parse(readFileSync('assets/world/world.json'))), props);
const homeBeds = P.sleepSpots(homeWorld, props, geometry(homeWorld).walkable, sleepHalfWidths());
const browserHome = geometry({...homeWorld, obstacles: homeWorld.obstacles.filter(blockerFilter(props))}).walkable;

// Pots, trees and bushes can be walked through, so the map alone does not keep a spot off them: measure their drawn feet.
// Pagepond's basin is drawn in loose pieces but blocks as one shape, which the open ground check covers.
function softProps(id) {
  const drawn = id === 'home' ? props : JSON.parse(readFileSync(`public/pixi-art/themes/${themeOfIsland(id)}/art.json`)).props;
  return drawn.filter(p => p.width && !/^Globe fountain/.test(p.name) && !blocks({id: p.id}, p)).map(p => {
    const scale = p.scale ?? 1, width = p.width * scale, height = p.height * scale;
    const left = p.x - (p.anchor?.x ?? .5) * width, bottom = p.y + (1 - (p.anchor?.y ?? 1)) * height;
    return {name: p.name, left, right: left + width, top: bottom - Math.min(60, height * .2), bottom};
  });
}

function shownShare([x, y], [left, top, right, bottom], width, height) {
  const zoom = Math.max(MIN_ZOOM, walkingZoom(width, height)), halfW = width / 2 / zoom, halfH = height / 2 / zoom;
  const across = Math.min(x + halfW, right) - Math.max(x - halfW, left);
  const down = Math.min(y - LOOK_ABOVE + halfH, bottom) - Math.max(y - LOOK_ABOVE - halfH, top);
  return Math.max(0, across) * Math.max(0, down) / ((right - left) * (bottom - top));
}

test('arrival zoom at the two reference screens', () => {
  assert.equal(TILT, 1);
  assert.equal(walkingZoom(1440, 900), .9);
  assert.equal(Math.max(MIN_ZOOM, walkingZoom(390, 844)), .4);
});

for (const [id, landmark] of Object.entries(LANDMARKS)) {
  test(`${id} arrival spots are clear and show the landmark`, async () => {
    await prepareIslandMap(id);
    const map = mapOf(id), nav = map.nav(), beds = id === 'home' ? homeBeds : map.sleepers, spots = ARRIVAL_SPOTS[id], soft = softProps(id);
    assert.ok(soft.length > 20, `${id} has plants to check`);
    const open = (x, y) => nav.walkable(x, y) && !onIce(nav, x, y) && (id !== 'home' || browserHome(x, y) && !atMuseumDoor(x, y));
    const dock = nav.nearest(map.HARBOR.land.x, map.HARBOR.land.y, 180);
    assert.ok(spots.length >= 10 && spots.length <= 16);
    for (const [i, [x, y]] of spots.entries()) {
      const at = `${id} ${x},${y}`;
      for (let r = 0; r <= DUCKY * 1.5; r += 11) for (let k = 0; k < 24; k++) {
        const a = k * Math.PI / 12;
        assert.ok(open(x + Math.cos(a) * r, y + Math.sin(a) * r), `${at} has a Ducky and a half of open ground`);
      }
      for (const bed of beds) assert.ok(Math.hypot(bed.x - x, bed.y - y) - bed.r >= DUCKY * 1.5, `${at} clears the sleeper at ${bed.x},${bed.y}`);
      for (const p of soft) assert.ok(Math.hypot(Math.max(p.left - x, 0, x - p.right), Math.max(p.top - y, 0, y - p.bottom)) >= DUCKY * 1.5, `${at} clears ${p.name}`);
      for (const [a, b] of spots.slice(i + 1)) assert.ok(Math.hypot(a - x, b - y) >= 85, `${at} is apart from ${a},${b}`);
      assert.deepEqual(nav.route(x, y, ...dock).at(-1), dock, `${at} reaches the harbour`);
      assert.ok(y > (landmark[1] + landmark[3]) / 2, `${at} is below the landmark`);
      const least = LEAST[id] ?? LEAST_SHOWN;
      assert.ok(shownShare([x, y], landmark, 1440, 900) >= least.desktop, `${at} shows the landmark on a desktop`);
      assert.ok(shownShare([x, y], landmark, 390, 844) >= least.phone, `${at} shows the landmark on a phone`);
    }
  });
}

test('Campfire spots stay outside the fire pit seats', () => {
  for (const [x, y] of ARRIVAL_SPOTS['isle-250']) assert.ok(Math.hypot(x - 4000, y - 2620) >= 480 + DUCKY);
  const {spawn} = mapOf('isle-250');
  assert.ok(Math.hypot(spawn.x - 4000, spawn.y - 2620) >= 480 + DUCKY);
});

test('arrivals fill the free spots first, then spread out over the island', () => {
  const random = seeded(4);
  for (const [id, spots] of Object.entries(ARRIVAL_SPOTS)) {
    const occupied = [], listed = new Set(spots.map(String));
    for (let i = 0; i < spots.length + 6; i++) {
      const at = pickWorldSpawn({hasRoom: island => island === id, occupied, random});
      assert.equal(listed.has(`${at.x},${at.y}`), i < spots.length, `${id} arrival ${i}`);
      for (const p of occupied) assert.ok(Math.hypot(p.x - at.x, p.y - at.y) >= DUCKY);
      occupied.push(at);
    }
  }
});

test('a Ducky who left keeps no arrival spot, one who is here does', () => {
  const random = seeded(9);
  for (const [id, spots] of Object.entries(ARRIVAL_SPOTS)) {
    const left = spots.map(([x, y]) => ({islandId: id, x, y})), here = left.slice(0, -1), listed = new Set(spots.map(String));
    const only = {hasRoom: island => island === id, random};
    for (let i = 0; i < 5; i++) {
      const at = pickWorldSpawn({...only, occupied: left, present: []});
      assert.ok(listed.has(`${at.x},${at.y}`), id);
    }
    const last = pickWorldSpawn({...only, occupied: left, present: here});
    assert.deepEqual([last.x, last.y], spots.at(-1), id);
  }
});

test('looking up at the globe keeps your own Ducky on screen at every zoom', () => {
  for (const [x, y] of ARRIVAL_SPOTS['isle-251']) {
    assert.equal(globeLift(x, y, .9, 900), 240, 'the full look up on arrival at 1440x900');
    for (const height of [390, 740, 768, 844, 900, 1440]) for (let zoom = .3; zoom <= 1.8; zoom += .02) {
      const lift = globeLift(x, y, zoom, height), feet = (90 + lift) * zoom;
      assert.ok(lift >= 0 && (lift === 0 || feet <= height * .35 + 1e-6), `${height} high at ${zoom.toFixed(2)}: feet ${feet}`);
    }
  }
  assert.equal(globeLift(2412, 4000, .9, 900), 0, 'no look up away from the globe');
});

test('Booquack keeps its own arrival rules', () => {
  assert.equal(ARRIVAL_SPOTS['isle-249'], undefined);
  assert.equal(pickWorldSpawn({hasRoom: id => id === 'isle-249'}), null);
  assert.equal(pickWorldSpawn({karma: 5, hasRoom: id => id === 'isle-249'}).islandId, 'isle-249');
});

test('the browser prepares an island before using its spots', async () => {
  const prepared = [];
  const at = await pickWorldSpawn({hasRoom: id => id === 'sunset', prepareIsland: id => {prepared.push(id); return prepareIslandMap(id);}});
  assert.deepEqual(prepared, ['sunset']);
  assert.ok(ARRIVAL_SPOTS.sunset.some(([x, y]) => x === at.x && y === at.y));
});
