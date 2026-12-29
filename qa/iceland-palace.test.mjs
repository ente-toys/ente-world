import test from 'node:test';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import {existsSync, readFileSync} from 'node:fs';
import {inPoly} from '../assets/world/island-geometry.mjs';
import {mapOf} from '../src/world/island-maps.js';
import {blocks} from '../src/world/walk-rule.js';
import {ARRIVAL_SPOTS} from '../src/gameplay/arrival-spots.js';
import {ART, PALACE, PIECES} from '../scripts/iceland-final/palace.mjs';
import {CRACKS, CRACK_LINES, ICE, LIP, SHINE, SNOW, alongRoute, shineOutline} from '../scripts/iceland-final/snowfield.mjs';

const file = name => new URL('../' + name, import.meta.url), read = name => JSON.parse(readFileSync(file(name)));
const art = read('public/pixi-art/themes/snow/art.json'), world = read('assets/world/themes/snow/world.json');
const terrain = readFileSync(file('public/pixi-art/themes/snow/v2/terrain.svg'), 'utf8');
const map = mapOf('isle-55'), nav = map.nav(), spots = ARRIVAL_SPOTS['isle-55'];
const props = map.world.props.filter(p => /^(?:ice-palace|snowscape-)/.test(p.id)), palace = props.find(p => p.id === 'ice-palace');
const roles = new Map(PIECES.map(([name, role]) => [name === 'palace' ? 'ice-palace' : 'snowscape-' + name, role])), hasFoot = p => p.id === 'ice-palace' || !!ART[roles.get(p.id)][3];

const routes = world.iceland2.routes, approach = world.paths.at(-1), widthOf = i => routes[i]?.width ?? 128;
const along = (x, y, path) => Math.min(...path.slice(1).map((b, i) => {
  const a = path[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
}));
const onPathIce = (x, y) => routes.some(r => along(x, y, r.samples) <= r.width / 2);

test('the palace is solid from roof to steps and a Ducky walks to its door from every arrival spot', () => {
  assert.deepEqual([palace.x, palace.y, palace.width], [PALACE.x, PALACE.y, PALACE.width]);
  for (const [dx, dy] of [[-.35, -.3], [0, -.4], [.35, -.3], [0, -.13]]) assert.equal(nav.walkable(palace.x + dx * palace.width, palace.y + dy * palace.width), false, `${dx},${dy}`);
  const door = [palace.x, palace.y + 60];
  assert.ok(nav.walkable(...door));
  for (const spot of spots) assert.deepEqual(nav.route(...spot, ...door).at(-1), door, `from ${spot}`);
  for (const point of approach) assert.ok(nav.walkable(...point), `approach ${point}`);
});

test('no pine grows inside the palace', () => {
  for (const p of map.world.props) if (/-tree-/.test(p.id))
    for (const dy of [0, 12]) assert.equal(inPoly(p.x, p.y - dy, palace.footprint.poly), false, p.id);
});

test('nobody can stand where a tower would be drawn over them', () => {
  // The towers end above the steps, so the strip beside the steps must stay closed until a Ducky sorts in front.
  const half = palace.width * .478;
  for (let x = palace.x - half; x <= palace.x + half; x += 8) for (let y = palace.y - palace.width * .065; y < palace.sortY; y += 4)
    assert.equal(nav.walkable(x, y), false, `${x},${y}`);
});

test('every arrival spot opens on the palace, whole on a desktop and at least its near tower and gatehouse on a phone', () => {
  const box = {left: palace.x - palace.width / 2, right: palace.x + palace.width / 2, top: palace.y - palace.height, bottom: palace.y};
  const seen = (x, y, w, h, zoom) => {
    const wide = Math.min(x + w / 2 / zoom, box.right) - Math.max(x - w / 2 / zoom, box.left), high = Math.min(y - 90 + h / 2 / zoom, box.bottom) - Math.max(y - 90 - h / 2 / zoom, box.top);
    return [Math.max(0, wide) / palace.width, Math.max(0, high) / palace.height];
  };
  for (const [x, y] of spots) {
    const desktop = seen(x, y, 1440, 900, .9), phone = seen(x, y, 390, 844, .4);
    assert.ok(desktop[0] >= .9 && desktop[1] > .999, `desktop ${x},${y}: ${desktop}`);
    assert.ok(phone[0] >= .4 && phone[1] > .999, `phone ${x},${y}: ${phone}`);
  }
  assert.ok(seen(...spots[0], 390, 844, .4)[0] >= .65, 'the first spot shows a phone the gate as well');
});

test('mounds, stones, crystals, lanterns and the fort are solid, off every path and clear of arrivals', () => {
  assert.equal(props.length, PIECES.length);
  for (const p of props.filter(hasFoot)) {
    assert.ok(blocks({prop: p.id}, p), p.id);
    assert.ok(map.walk.obstacles.some(o => o.prop === p.id), p.id + ' blocks');
    assert.equal(nav.walkable(p.x, p.y - 12), false, p.id);
    if (p.id === 'ice-palace') continue;
    // Measured along the whole path, not only at its corner points. The ice itself and its shade must stay open.
    const [, , , foot, depth] = ART[roles.get(p.id)];
    for (const [i, path] of world.paths.entries()) for (const side of [-1, 0, 1])
      assert.ok(along(p.x + side * p.width * foot, p.y - depth, path) > (i < routes.length ? widthOf(i) / 2 + LIP.at(-1)[1] : 60), `${p.id} stands on path ${i}`);
    for (const [x, y] of spots) assert.ok(Math.hypot(Math.max(Math.abs(x - p.x) - p.width * foot, 0), y - p.y) > 60, `${p.id} crowds ${x},${y}`);
  }
});

test('what a Ducky bumps into is where the picture is, turned round or not', () => {
  assert.ok(props.some(p => p.flip && hasFoot(p)), 'some mounds are turned round');
  for (const p of props.filter(hasFoot)) for (const o of map.walk.obstacles.filter(o => o.prop === p.id && o.poly)) {
    // The game keeps a wider berth round a sled than round snow and stone.
    const reach = roles.get(p.id) === 'sled' ? 80 : 30;
    for (const [x, y] of o.poly) assert.ok(Math.abs(x - p.x) <= p.width / 2 + reach && y >= p.y - p.height - 2 && y <= p.y + 2, `${p.id} blocks open snow at ${x},${y}`);
    for (const [x, y] of o.poly) assert.equal(onPathIce(x, y), false, `${p.id} narrows an ice path at ${x},${y}`);
  }
});

test('berry bushes and frost grass are plants: a Ducky walks through them, and none grows on the ice', () => {
  const soft = props.filter(p => !hasFoot(p));
  assert.ok(soft.length >= 20);
  for (const p of soft) {
    assert.equal(blocks({prop: p.id}, p), false, p.id);
    assert.ok(!map.walk.obstacles.some(o => o.prop === p.id), p.id);
    assert.equal(onPathIce(p.x, p.y - 4), false, p.id + ' grows on the ice');
  }
});

test('no snow lies on the ground without an outline', () => {
  assert.ok(![...art.props, ...art.flats].some(p => /snowbank|snow-shade|ice-crack-\d|palace\/approach/.test(p.src)), 'the old loose drifts are gone');
  for (const p of props) assert.match(readFileSync(file('public/pixi-art/themes/snow/' + p.src), 'utf8'), /(?:stroke|fill)="#39472d"/, p.src);
  for (const p of art.props.filter(p => /^(?:ice-palace|snowscape-)/.test(p.id))) for (const t of p.tiles)
    assert.ok(t.width <= 256 && t.height <= 256 && existsSync(file('public/pixi-art/themes/snow/' + t.src)), t.src);
  // The low wind drifts are ground marks: only the ground's own tones, and flat.
  const drift = readFileSync(file('public/pixi-art/themes/snow/final/props/drift-cluster.svg'), 'utf8');
  for (const [, color] of drift.matchAll(/fill="(#[0-9a-f]{6})"/g)) assert.ok(Object.values(SNOW).includes(color), color);
});

test('every crack, shine and slab lies where it should: ice marks on ice, the slab path on snow', () => {
  const byId = new Map(routes.map(r => [r.id, r]));
  for (const [id, at, shape, flip] of CRACKS) {
    const p = alongRoute(byId.get(id), at), a = p.angle * Math.PI / 180;
    for (const [line] of CRACK_LINES[shape]) for (const [u, v] of line) {
      const s = flip ? -u : u, x = p.x + s * Math.cos(a) - v * Math.sin(a), y = p.y + s * Math.sin(a) + v * Math.cos(a);
      assert.ok(onPathIce(x, y), `crack on ${id} at ${at} runs over the snow`);
    }
  }
  for (const s of SHINE) for (const [x, y] of shineOutline(byId.get(s[0]), s)) assert.ok(onPathIce(x, y), `shine on ${s[0]} at ${s[1]} spills over the snow`);
  for (const [, x, y] of terrain.matchAll(/href="#ice-slab-\d" transform="translate\((\d+) (\d+)\)/g)) {
    assert.equal(onPathIce(+x, +y), false, `slab ${x},${y} lies on the ice`);
    assert.ok(along(+x, +y, approach) < 24, `slab ${x},${y} is off the walk to the palace`);
  }
});

test('the snow is never one blank sheet: any phone or desktop screen of open land shows two tones', async () => {
  const scale = .1, [, , vw, vh] = terrain.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const {data, info} = await sharp(Buffer.from(terrain)).resize(Math.round(vw * scale), Math.round(vh * scale), {fit: 'fill'}).removeAlpha().raw().toBuffer({resolveWithObject: true});
  const tones = Object.values(SNOW).map(c => c.slice(1).match(/../g).map(h => parseInt(h, 16)));
  const tone = (x, y) => {const i = (y * info.width + x) * 3; return tones.findIndex(t => t.every((v, k) => Math.abs(v - data[i + k]) <= 2));};
  // A 390x844 phone at zoom .4 and a 1440x900 desktop at zoom .9, in world units.
  for (const [name, w, h] of [['phone', 975, 2110], ['desktop', 1600, 1000]]) {
    const W = w * scale | 0, H = h * scale | 0;
    let views = 0; const blank = [];
    for (let y = 0; y + H < info.height; y += 20) for (let x = 0; x + W < info.width; x += 20) {
      const count = tones.map(() => 0); let snow = 0;
      for (let v = 0; v < H; v += 3) for (let u = 0; u < W; u += 3) {const t = tone(x + u, y + v); if (t >= 0) {count[t]++; snow++;}}
      if (snow * 9 < W * H * .5) continue;
      views++;
      if (count.filter(n => n > snow * .06).length < 2) blank.push([(x + W / 2) / scale, (y + H / 2) / scale]);
    }
    assert.deepEqual(blank, [], `blank snow on a ${name} round these points`);
    assert.ok(views > 200, `${name}: ${views} views`);
  }
  assert.ok(terrain.includes(ICE.shine) && terrain.includes(ICE.crack));
});

test('the telescope stands clear of the palace steps', () => {
  // The lens is the telescope's furthest reach to the right; the steps are the middle 30 percent of the palace.
  const scope = map.world.props.find(p => p.id === 'iceland-telescope');
  assert.ok(Math.max(...scope.footprint.poly.map(p => p[0])) < palace.x - palace.width * .15, 'the lens covers the steps');
});

test('none of these pieces covers a sleeping Ducky', () => {
  assert.ok(map.sleepers.length > 20);
  for (const p of props) for (const bed of map.sleepers) {
    const across = Math.abs(bed.x - p.x) - p.width / 2, inFront = p.y > bed.y && p.y - p.height * .8 < bed.y;
    assert.ok(across > 20 || !inFront, `${p.id} stands in front of the sleeper at ${bed.x},${bed.y}`);
    if (hasFoot(p)) assert.ok(Math.hypot(Math.max(across, 0), bed.y - p.y) > 20, `${p.id} stands on the sleeper at ${bed.x},${bed.y}`);
  }
});

test('nothing that stands on the snow is without its shade, and no shade is left behind', () => {
  const shades = [...terrain.slice(terrain.indexOf(`<g fill="${SNOW.foot}">`)).split('</g>')[0].matchAll(/<ellipse cx="(\d+)" cy="(\d+)"/g)].map(m => [+m[1], +m[2]]);
  assert.ok(shades.length > 200, `${shades.length} shades`);
  for (const p of props) assert.ok(shades.some(([x, y]) => Math.abs(x - p.x) <= 4 && p.y - y >= 0 && p.y - y <= 32), p.id + ' has no shade');
  for (const [x, y] of shades) assert.ok(map.world.props.some(p => Math.abs(x - p.x) <= 4 && Math.abs(p.y - y) <= 32), `shade ${x},${y} has nothing on it`);
});

test('every feather and the telescope can be walked to from the first arrival spot', () => {
  const sites = read('src/gameplay/karma-sites.json').filter(s => s.region === 'isle-55');
  assert.ok(sites.length > 5);
  for (const [x, y] of [...sites.map(s => [s.x, s.y]), [7391, 5920]]) {
    assert.ok(nav.walkable(x, y), `${x},${y} is blocked`);
    assert.deepEqual(nav.route(...spots[0], x, y).at(-1), [x, y], `${x},${y} cannot be reached`);
  }
});

test('nothing we moved pinches the ice: every path beside the rink and the palace is open down its middle', () => {
  for (const id of ['gallery-lane', 'rink-approach', 'square']) {
    const {samples, width} = routes.find(r => r.id === id);
    for (const [i, b] of samples.slice(1).entries()) {
      const a = samples[i], length = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / length, ny = (b[0] - a[0]) / length;
      for (let d = 0; d <= length; d += 12) for (const side of [-.25, 0, .25]) {
        const x = a[0] + (b[0] - a[0]) * d / length + nx * width * side, y = a[1] + (b[1] - a[1]) * d / length + ny * width * side;
        assert.ok(nav.walkable(x, y), `${id} is blocked at ${Math.round(x)},${Math.round(y)}`);
      }
    }
  }
});

test('the walking file matches the world file', () =>
  assert.deepEqual(read('assets/world/themes/snow/walk-world.json'), world));
