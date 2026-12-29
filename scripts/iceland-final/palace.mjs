// The ice palace beside the rink, the snow fort clearing and the hand-placed snow around Iceland's paths and buildings.
// Run: node scripts/iceland-final/palace.mjs   (safe to run again; it replaces only its own pieces)
//      add --draft to leave the 1446 ground tiles alone while trying out positions
// Every position below was chosen by eye. Change a number here, run it, then look at the island.
import {existsSync, readFileSync, writeFileSync, mkdirSync, rmSync, readdirSync} from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import sharp from 'sharp';
import {inPoly} from '../../assets/world/island-geometry.mjs';
import {pathSamples} from './lake-junctions.mjs';
import {HAND_TRAILS} from './quality3.mjs';
import {composeLake} from './lake.mjs';
import {groundArtwork, streamArtwork} from './ground.mjs';
import {APPROACH, PALACE} from './snowfield.mjs';
import {alphaContours} from '../lib/alpha-contour.mjs';
import {frontBodyMask} from '../lib/front-body-mask.mjs';
import {packHomeScene, unpackHomeScene} from '../../src/world/home/scene-pack.js';
import {propBodyPadding} from '../../src/world/home/prop-outline-rules.js';
import {createPropOutlines, bodyMaskKey} from '../../src/world/prop-outlines/geometry.js';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const THEME = path.join(ROOT, 'public/pixi-art/themes/snow'), WORLD = path.join(ROOT, 'assets/world/themes/snow');
const round = n => Math.round(n * 100) / 100;

// Sizes are fixed per picture so repeated pieces share one texture. The last two numbers are the solid foot: half its
// width as a share of the picture, and half its depth. No foot means a Ducky walks through it, like any other plant.
export {PALACE};
const S = 'final/snowfield/';
export const ART = {
  palace: ['final/palace/ice-palace-towers', PALACE.width, round(PALACE.width * .83)],
  boulder: ['final/palace/ice-boulder-rock', 130, 107.25, .44, 20], stone: ['final/palace/ice-boulder-rock', 96, 79.2, .44, 20],
  // The word block in the mounds' file names is what makes the walking code treat them as solid.
  moundL: [S + 'snow-mound-block-1', 300, 135.71, .46, 22], moundM: [S + 'snow-mound-block-2', 210, 102.9, .46, 18], moundS: [S + 'snow-mound-block-3', 140, 70, .46, 14],
  moundLog: [S + 'snow-mound-block-4', 280, 103.16, .46, 20],
  crystals: [S + 'ice-crystals', 176, 164.27, .42, 18], fort: [S + 'snow-fort-wall', 440, 234.92, .48, 40], lantern: [S + 'snow-lantern', 104, 132.23, .4, 14],
  bush: [S + 'berry-bush', 150, 118.22], grassA: [S + 'frost-grass-1', 88, 79.93], grassB: [S + 'frost-grass-2', 88, 68.93],
  // From the island's own kit: the colour on the way from the rink to the palace. Sled and snowman keep the size they have elsewhere.
  rack: ['final/props/skate-rack', 190, 177.57, .44, 16], sign: ['final/props/signpost', 130, 149.01, .2, 12],
  sled: ['final/props/sled-1', 130, 93.54, .42, 16], snowman: ['final/props/mini-snowman', 118, 142],
};

// x and y are the middle of the feet. A true at the end turns the picture round. Pieces come in small groups with open snow between the groups.
// Frost grass lies flat under everything, so it stands clear of a mound's outline or its snow foot pokes out below.
// Keep words like house, shop, lodge, hall or bakery out of these names: the walking code would treat the piece as a house.
export const PIECES = [
  ['palace', 'palace', PALACE.x, PALACE.y],
  // rink mouth: two lanterns mark the way onto the ice, skates hang ready on the west bank, crystals grow on the east bank
  ['rink-lantern-east', 'lantern', 7122, 5478], ['rink-lantern-west', 'lantern', 6838, 5462],
  ['rink-crystals', 'crystals', 7280, 5440], ['rink-rack', 'rack', 6672, 5476],
  // beside the palace steps, and a lantern where its slab path leaves the loop road
  ['gate-lantern', 'lantern', 7816, 5906], ['palace-grass', 'grassA', 7922, 5806],
  // plaza corner: the sign, a snowman to greet whoever lands, and a drift with a log in it
  ['plaza-sign', 'sign', 7138, 6028], ['plaza-snowman', 'snowman', 7248, 6050],
  ['plaza-mound', 'moundLog', 7382, 6028],
  ['fork-field-mound', 'moundL', 6640, 5990], ['fork-field-bush', 'bush', 6772, 6008], ['fork-field-sled', 'sled', 6744, 5812],
  // rink pines
  ['pine-north-mound', 'moundM', 7178, 4656], ['pine-north-grass', 'grassA', 7330, 4654],
  ['pine-mid-mound', 'moundS', 7440, 4842], ['pine-east-mound', 'moundM', 7628, 4952, true], ['pine-east-grass', 'grassB', 7462, 4950],
  ['west-pine-mound', 'moundL', 5822, 5470], ['west-pine-bush', 'bush', 5960, 5482],
  // the snow fort clearing, east of the loop road
  ['fort', 'fort', 8640, 5610], ['fort-ammo', 'moundS', 8890, 5650, true],
  ['fort-mound-west', 'moundL', 8310, 5400, true], ['fort-bush-west', 'bush', 8170, 5418],
  ['fort-crystals', 'crystals', 9010, 5330], ['fort-crystals-front', 'crystals', 9108, 5430], ['fort-crystals-grass', 'grassB', 8900, 5352],
  ['forecourt-stone-east', 'boulder', 9165, 5668], ['forecourt-mound-east', 'moundM', 9050, 5700],
  ['approach-stone', 'boulder', 8205, 5982], ['approach-stone-small', 'stone', 8112, 6004], ['approach-grass', 'grassA', 8310, 5996],
  // south of the plaza
  ['fork-stone', 'stone', 7300, 6322], ['fork-mound', 'moundM', 7190, 6332, true], ['fork-grass', 'grassB', 7396, 6330],
  // the two western roads
  ['west-road-mound', 'moundLog', 5480, 5648, true], ['west-road-bush', 'bush', 5318, 5652], ['west-road-far-mound', 'moundM', 5070, 5636], ['west-road-far-grass', 'grassA', 5226, 5664],
  ['cocoa-stone', 'boulder', 5640, 4650], ['cocoa-mound', 'moundM', 5768, 4630], ['cocoa-grass', 'grassB', 5530, 4662],
  ['cocoa-pine-mound', 'moundL', 5440, 4446, true], ['cocoa-pine-bush', 'bush', 5290, 4458],
  ['cocoa-field-mound', 'moundS', 5846, 4896, true], ['cocoa-field-grass', 'grassA', 5742, 4910],
  ['north-road-stone', 'boulder', 6620, 3560], ['north-road-stone-small', 'stone', 6526, 3594], ['north-road-grass', 'grassB', 6740, 3574],
  ['north-pine-mound', 'moundM', 6590, 4370], ['north-pine-grass', 'grassA', 6440, 4372],
  // bakery row and its road
  ['west-row-mound', 'moundL', 4150, 3100], ['west-row-stone', 'boulder', 4320, 3062], ['west-row-stone-small', 'stone', 4300, 3146], ['west-row-bush', 'bush', 4452, 3100],
  ['west-end-mound', 'moundLog', 1845, 3076], ['west-end-bush', 'bush', 1690, 3092],
  ['road-pine-mound', 'moundL', 5030, 3912, true], ['road-pine-grass', 'grassA', 5230, 3918], ['road-pine-low', 'moundM', 4730, 3680], ['road-pine-low-bush', 'bush', 4860, 3696],
  ['bend-pine-mound', 'moundM', 3790, 4276, true], ['bend-pine-grass', 'grassB', 3950, 4280],
  // the northern row
  ['north-row-crystals', 'crystals', 8196, 3250], ['north-row-mound', 'moundLog', 8360, 3282, true], ['north-row-stone', 'stone', 8530, 3320], ['north-row-grass', 'grassA', 8076, 3262],
  ['north-wood-mound', 'moundL', 7985, 3745, true], ['north-wood-bush', 'bush', 8130, 3756], ['north-row-east-mound', 'moundM', 10255, 2796], ['north-row-east-grass', 'grassB', 10412, 2800],
  // the sled makers' row
  ['sled-row-stone', 'stone', 3410, 6366], ['sled-row-mound', 'moundLog', 3552, 6396], ['sled-row-grass', 'grassA', 3330, 6410],
  ['west-bend-pine-mound', 'moundL', 4850, 5668, true], ['west-bend-pine-bush', 'bush', 4560, 5690], ['west-bend-stone', 'boulder', 5050, 6078], ['west-bend-mound', 'moundM', 5170, 6096],
  // the southern roads, with a sign where the harbour road turns up to the plaza
  ['south-sign', 'sign', 6640, 7076],
  ['stall-pine-mound', 'moundL', 5800, 7712, true], ['stall-pine-bush', 'bush', 5650, 7724], ['stall-stone', 'stone', 6190, 7760], ['stall-mound', 'moundS', 6090, 7786],
  ['harbour-pine-mound', 'moundLog', 6900, 6870], ['harbour-pine-bush', 'bush', 7060, 6880], ['harbour-stone', 'boulder', 7640, 6845], ['harbour-mound', 'moundM', 7515, 6876],
];
// The steps reach further forward than the towers. These two low walls stop a Ducky standing in the strip
// beside the steps, where the towers would be drawn over it. They are shares of the palace's width from its middle.
const wall = (a, b) => [[a, -.0761], [b, -.0761], [b, -.013], [a, -.013]].map(([x, y]) => [round(PALACE.x + x * PALACE.width), round(PALACE.y + y * PALACE.width)]);
// Ducks do not walk through the skate rack: its two posts and the ground between them are one closed strip.
const RACK = PIECES.find(([, role]) => role === 'rack'), rackHalf = round(ART.rack[1] * ART.rack[3]);
const WALLS = [['snowscape-rink-rack-strip', [[RACK[2] - rackHalf, RACK[3] - 32], [RACK[2] + rackHalf, RACK[3] - 32], [RACK[2] + rackHalf, RACK[3]], [RACK[2] - rackHalf, RACK[3]]]],
  ['ice-palace-wall-west', wall(-.491, -.196)], ['ice-palace-wall-east', wall(.196, .491)]];

// Pines that stood on the palace's first site stepped back into the same wood. The skates' bench sits on the rink's
// east bank, left of the gallery lane so its wide berth leaves the ice open, its lantern by the bench on the west bank, and the gallery's bench looks at the fort. lake.mjs holds the same two rink positions.
const MOVES = {
  'feedback-grove-extra-13-tree-13-3': [8175, 6432], 'feedback-grove-extra-13-tree-13-0': [9120, 6060],
  'final-grove-extra-13-tree-1': [9505, 5990], 'final-grove-14-tree-0': [9345, 5965],
  'final-grove-14-tree-3': [9285, 6085], 'final-grove-14-tree-4': [9425, 6105],
  'final-grove-13-tree-0': [9440, 5205], 'final-grove-13-tree-3': [9262, 5530], 'feedback-grove-13-tree-1-0': [9455, 5370], 'feedback-grove-13-tree-1-2': [9345, 5410],
  'feedback-grove-13-tree-1-1': [9330, 5255], 'feedback-grove-13-tree-9-3': [9345, 5120],
  'ice-duck-gallery-yard-bench-5': [8260, 5175],
  'ice-duck-gallery-yard-woodpile-3': [8182, 4990],
  'lake-bench-skates': [7664, 5252], 'lake-lantern-post': [6130, 5366], 'lake-rock-7420': [6478, 5492], 'lake-rock-6640': [6516, 5448],
};

const read = file => JSON.parse(readFileSync(file, 'utf8'));
const svgOf = src => readFileSync(src.startsWith('/') ? path.join(ROOT, 'public', src) : path.join(THEME, src), 'utf8');
function crops(src, width, height) {
  const inner = svgOf(src).trim().replace(/(<svg\b[^>]*?)\swidth="[^"]*"/, '$1').replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, '$1').replace('<svg', `<svg width="${width}" height="${height}"`);
  const tiles = [], name = path.basename(src, '.svg') + '-' + width + '-' + height;
  for (let y = 0; y < height; y += 256) for (let x = 0; x < width; x += 256) {
    const w = round(Math.min(256, width - x)), h = round(Math.min(256, height - y)), file = `final/palace/crops/${name}-${x}-${y}.svg`;
    writeFileSync(path.join(THEME, file), `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="${x} ${y} ${w} ${h}">${inner}</svg>\n`);
    tiles.push({src: file, x, y, width: w, height: h, resolution: 4, margin: 16});
  }
  return tiles;
}
const OWN = /^(?:ice-palace|snowscape)(?:-|$)/;

function layTrail(art) {
  const camp = 'camp-12', points = HAND_TRAILS[camp], id = camp + '-trail', trail = art.icelandFinal.trails.find(t => t.id === id), prints = [];
  let carry = 0;
  for (let j = 1; j < points.length; j++) {
    const [a, b] = [points[j - 1], points[j]], dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy);
    let d = carry;
    for (; d < length; d += 20) {const side = prints.length % 2 ? 1 : -1; prints.push({x: a[0] + dx * d / length - dy / length * side * 5, y: a[1] + dy * d / length + dx / length * side * 5, angle: Math.atan2(dy, dx) * 180 / Math.PI - 90});}
    carry = d - length;
  }
  const at = art.flats.findIndex(p => p.group === id), template = art.flats[at], clusters = art.icelandFinal.ground.clusters, spot = clusters.findIndex(c => c.group === id), cluster = clusters[spot];
  for (const file of readdirSync(path.join(THEME, 'final/props/trails'))) if (file.startsWith(id + '-')) rmSync(path.join(THEME, 'final/props/trails', file));
  for (const file of readdirSync(path.join(THEME, 'final/props/crops'))) if (file.startsWith(id + '-')) rmSync(path.join(THEME, 'final/props/crops', file));
  const flats = [];
  for (let j = 0; j < prints.length; j += 4) {
    const chunk = prints.slice(j, j + 4), xs = chunk.map(p => p.x), ys = chunk.map(p => p.y), x0 = Math.floor(Math.min(...xs) - 15), y0 = Math.floor(Math.min(...ys) - 15);
    const width = Math.ceil(Math.max(...xs) + 15 - x0), height = Math.ceil(Math.max(...ys) + 15 - y0), src = `final/props/trails/${id}-${j}.svg`;
    writeFileSync(path.join(THEME, src), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><g fill="#bdcbd8" opacity=".65">${chunk.map(p => `<ellipse cx="${round(p.x - x0)}" cy="${round(p.y - y0)}" rx="3.3" ry="6" transform="rotate(${round(p.angle)} ${round(p.x - x0)} ${round(p.y - y0)})"/>`).join('')}</g></svg>`);
    const inner = svgOf(src).replace(/(<svg\b[^>]*?)\swidth="[^"]*"/, '$1').replace(/(<svg\b[^>]*?)\sheight="[^"]*"/, '$1').replace('<svg', `<svg width="${width}" height="${height}"`), crop = `final/props/crops/${id}-${j}-${width}-${height}-0-0.svg`;
    writeFileSync(path.join(THEME, crop), `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${inner}</svg>\n`);
    flats.push({...template, id: `${id}-${j}`, src, x: x0 + width / 2, y: y0 + height, width, height, tiles: [{src: crop, x: 0, y: 0, width, height, resolution: 4, margin: 16}]});
  }
  art.flats = art.flats.filter(p => p.group !== id); art.flats.splice(at, 0, ...flats);
  const {tiles: _, ...plain} = template;
  art.icelandFinal.ground.clusters = clusters.filter(c => c.group !== id);
  art.icelandFinal.ground.clusters.splice(spot, 0, ...flats.map(({tiles, ...f}) => ({...plain, ...f, role: cluster.role, motifCount: cluster.motifCount})));
  art.icelandFinal.ground.count = art.icelandFinal.ground.clusters.length;
  Object.assign(trail, {points, gaps: prints.slice(1).map((p, i) => Math.hypot(p.x - prints[i].x, p.y - prints[i].y)), members: flats.map(f => f.id)});
}

// Frost, drift and pebbles under a front pine travel with it.
const FOLLOW = {'final-grove-13-tree-0': 'grove-13-composition-0', 'final-grove-13-tree-3': 'grove-13-composition-1'};

// Where every piece meets the snow, for the shade under it: its own solid foot, or a share of its width when it has none.
// Pines are left to the drifts and hollows drawn round their woods, and fences and smoke touch nothing.
function feetOf(art, world) {
  const solid = new Map(world.obstacles.filter(o => o.rx).map(o => [o.prop, o.rx])), spot = (x, y, half) => [x + 3, y - 3, half + 9, Math.max(7, Math.min(20, half * .15 + 5))];
  const theirs = art.props.filter(p => !/^pine-|^smoke|fence|jetty/.test(p.finalRole ?? '') && !/smoke|snowman-(?:west|east|front)-\d|pine|jetty|telescope/.test(p.id) && p.finalKind !== 'tree')
    .map(p => /bench-view/.test(p.src) ? [p.x, p.y - 20, p.width * .4, 11] : spot(p.x, p.y, /cottage|lodge|workshop|bakery|hut|gallery|cabin/.test(p.finalRole ?? '') ? p.width * .47 : Math.max(solid.get(p.id) ?? 0, p.width * .36)));
  const ours = PIECES.map(([, role, x, y]) => {const [, width, , foot] = ART[role]; return role === 'palace' ? [x, y - 30, 272, 24] : spot(x, y, width * (foot ?? .42));});
  return [...theirs, ...ours];
}

// Paw prints dent the snow, but on the ice they are only a scuff: a print over a path takes the ice's own darker blue.
function printsOf(p, world) {
  const near = (x, y, line) => Math.min(...line.slice(1).map((b, i) => {
    const a = line[i], dx = b[0] - a[0], dy = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t);
  }));
  const icy = (x, y) => world.iceland2.routes.some(r => near(x, y, r.samples) < r.width / 2 + 6) || inPoly(x, y, world.iceland2.rink.poly);
  const marks = [...svgOf(p.src).matchAll(/<ellipse cx="([\d.]+)" cy="([\d.]+)"[^>]*?transform="([^"]+)"[^>]*\/>/g)].map(([, x, y, turn]) =>
    `<ellipse cx="${x}" cy="${y}" rx="3.3" ry="6" transform="${turn}"${icy(p.x - p.width / 2 + +x, p.y - p.height + +y) ? ' fill="#93d3e7"' : ''}/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${p.width}" height="${p.height}" viewBox="0 0 ${p.width} ${p.height}"><g fill="#bccde1">${marks.join('')}</g></svg>`;
}

// Redraw the ground and the lake from ground.mjs and snowfield.mjs, writing only the files that changed.
function paintGround(art, world, tiles) {
  const next = structuredClone(art), copy = structuredClone(world), files = composeLake(ROOT, next, copy, next.icelandFinal), ground = groundArtwork(ROOT, next, copy, [], files, feetOf(art, world));
  const lake = next.flats.find(p => p.id === 'rink');
  for (const file of [...files.keys()]) if (file.endsWith('/ice-decal.svg')) files.delete(file);   // it is drawn inside lake.svg
  // The rink, and one of each size of the small marks: tussocks, stones, wind drifts and the camps' trodden snow.
  const small = [...new Map(art.flats.filter(p => /^final\/props\/(?:(?:drift|frost|pebbles)-cluster|camp-snow|sled-hill)\.svg$/.test(p.src)).map(p => [p.src + p.width, p])).values()];
  const trails = structuredClone(art.flats.filter(p => p.src.startsWith('final/props/trails/')));
  for (const p of trails) files.set('public/pixi-art/themes/snow/' + p.src, printsOf(p, copy));
  streamArtwork(ROOT, {props: [], flats: [lake, ...structuredClone(small), ...trails]}, files);
  let written = 0;
  for (const [file, text] of [...files, ...ground.files]) {
    if (!tiles && /\/v2\/ground-/.test(file)) continue;
    const disk = path.join(ROOT, file);
    if (!existsSync(disk) || readFileSync(disk, 'utf8') !== text) {writeFileSync(disk, text); written++;}
  }
  Object.assign(art.flats.find(p => p.id === 'rink'), {x: lake.x, y: lake.y, width: lake.width, height: lake.height, tiles: lake.tiles});
  art.icelandFinal.pathEdges = ground.paths;
  return written;
}

export async function build({tiles = true} = {}) {
  const art = read(path.join(THEME, 'art.json')), world = read(path.join(WORLD, 'world.json'));
  rmSync(path.join(THEME, 'final/palace/crops'), {recursive: true, force: true}); mkdirSync(path.join(THEME, 'final/palace/crops'), {recursive: true});
  art.props = art.props.filter(p => !OWN.test(p.id)); art.flats = art.flats.filter(p => !OWN.test(p.id));
  world.obstacles = world.obstacles.filter(o => !OWN.test(o.prop) && !OWN.test(o.name));

  for (const [id, [x, y]] of Object.entries(MOVES)) {
    const p = art.props.find(p => p.id === id), dx = x - p.x, dy = y - p.y;
    p.x = x; p.y = y;
    if (FOLLOW[id]) for (const f of [...art.flats, ...art.icelandFinal.ground.clusters]) if (f.group === FOLLOW[id]) {f.x = round(f.x + dx); f.y = round(f.y + dy);}
    for (const o of world.obstacles.filter(o => o.prop === id)) {o.x = round(o.x + dx); o.y = round(o.y + dy);}
  }
  layTrail(art);
  const painted = paintGround(art, world, tiles);

  const cache = new Map();
  for (const [name, role, x, y, flip] of PIECES) {
    const id = name === 'palace' ? 'ice-palace' : 'snowscape-' + name, [file, width, height, foot, depth] = ART[role], src = file + '.svg', key = src + width;
    if (!cache.has(key)) cache.set(key, crops(src, width, height));
    art.props.push({id, name: id, src, x, y, width, height, resolution: 4, shadow: false, wind: false, ...(flip && {flip}), tiles: structuredClone(cache.get(key))});
    if (role === 'palace') world.obstacles.push({prop: id, x, y: round(y - width * .0435), rx: round(width * .478), ry: round(width * .0435)});
    else if (foot) world.obstacles.push({prop: id, x, y: y - depth, rx: round(width * foot), ry: depth});
  }
  for (const [name, poly] of WALLS) world.obstacles.push({name, poly});

  world.paths = [...world.paths.slice(0, world.iceland2.routes.length), pathSamples(APPROACH, 0)];
  world.props = structuredClone(art.props);
  writeFileSync(path.join(THEME, 'art.json'), JSON.stringify(art, null, 1) + '\n');
  for (const name of ['world.json', 'walk-world.json']) writeFileSync(path.join(WORLD, name), JSON.stringify(world, null, 1) + '\n');
  await packScene(world);
  return {art, world, painted};
}

// Trace the outline and the front body mask of any picture or size the scene pack does not hold yet.
export async function packScene(world) {
  const file = path.join(WORLD, 'scene-pack.json'), scene = unpackHomeScene(JSON.parse(read(file)), 'snow');
  const outlines = {}, bodies = {};
  for (const prop of world.props) {
    const p = {...prop, scale: prop.scale ?? 1, anchor: prop.anchor ?? {x: .5, y: 1}, wind: false}, key = bodyMaskKey(p);
    const keep = !OWN.test(p.id) && scene.outlines[p.src];
    if (keep) {outlines[p.src] ??= scene.outlines[p.src]; if (scene.bodies[key]) bodies[key] ??= scene.bodies[key];}
    if (outlines[p.src] && bodies[key]) continue;
    const {data} = await sharp(Buffer.from(svgOf(p.src))).resize(256, 256, {fit: 'fill'}).ensureAlpha().raw().toBuffer({resolveWithObject: true});
    outlines[p.src] ??= alphaContours(data, 256).map(r => r.map(q => q.map(v => Math.round(v * 256))));
    const rule = createPropOutlines({[p.src]: outlines[p.src].map(r => r.map(([x, y]) => [x / 256, y / 256]))}, {}), {sortY, outlineKind} = rule.solidBuilding(p);
    if (outlineKind !== 'solid') continue;
    // A flipped picture's mask is stored to the left of its middle: that is where geometry.js looks for it.
    bodies[key] ??= frontBodyMask(data, p, sortY, 256, propBodyPadding(p)).map(r => r.map(([x, y]) => [Math.round((x / (p.width * p.scale) + (p.flip ? -p.anchor.x : p.anchor.x)) * 256), Math.round((y / (p.height * p.scale) + p.anchor.y) * 256)]));
  }
  writeFileSync(file, JSON.stringify(JSON.stringify(packHomeScene({snow: {outlines, bodies}}))) + '\n');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const {art, painted} = await build({tiles: !process.argv.includes('--draft')});
  console.log(`Placed ${art.props.filter(p => OWN.test(p.id)).length} pieces, redrew ${painted} ground files`);
}
