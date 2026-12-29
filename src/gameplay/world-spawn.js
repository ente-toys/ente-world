import {inPoly} from '../../assets/world/island-geometry.mjs';
import {BOG_ISLAND, bogLandingNotice} from '../features/bog-combat/entry.js';
import {mapOf} from '../world/island-maps.js';
import {placeIslet} from '../world/islet-placement.js';
import {ISLETS} from '../world/islets.js';
import {isletWalk} from '../world/islet-walk.js';
import {WORLD_ISLANDS} from '../world/world-map.js';
import {ARRIVAL_SPOTS} from './arrival-spots.js';
import {atMuseumDoor, DUCK_RADIUS} from './player-motion.js';
import {onIce} from './rink-slide.js';

const overflowIslands = WORLD_ISLANDS.filter(({id}) => id !== 'home' && id !== BOG_ISLAND);

export function pickSpawnIsland(onlinePlayers, random = Math.random) {
  return onlinePlayers >= 15 ? overflowIslands[Math.floor(random() * overflowIslands.length)].id : 'home';
}

// About one drawn Ducky, so two arrivals never overlap.
const SPOT_GAP = 80;

const clearance = Array.from({length:8}, (_, i) => {
  const angle = i * Math.PI / 4;
  return [Math.cos(angle) * DUCK_RADIUS, Math.sin(angle) * DUCK_RADIUS];
});

function findPoint({nav, bounds, coast, exit, spots, fallback, home}, occupied, present, random) {
  const safe = (x, y, others = occupied) => {
    const clear = (a, b) => nav.walkable(a, b) && inPoly(a, b, coast) &&
      !onIce(nav, a, b) && !(home && atMuseumDoor(a, b));
    if (!clear(x, y) || !clearance.every(([dx, dy]) => clear(x + dx, y + dy))) return false;
    if (others.some(p => Math.hypot(p.x - x, p.y - y) < DUCK_RADIUS * 2)) return false;
    const path = nav.route(x, y, ...exit);
    const end = path.at(-1);
    return end && Math.hypot(end[0] - exit[0], end[1] - exit[1]) < 1;
  };
  // Land by the landmark while a spot is free. When all are taken, the search below spreads the crowd out.
  // Only Duckies who are here now take a spot: the place of one who left is kept for good.
  const free = spots.filter(([x, y]) => !present.some(p => Math.hypot(p.x - x, p.y - y) < SPOT_GAP));
  while (free.length) {
    const [[x, y]] = free.splice(Math.floor(random() * free.length), 1);
    if (safe(x, y, present)) return {x, y};
  }
  for (let i = 0; i < 64; i++) {
    const x = Math.round(bounds.origin.x + random() * bounds.width);
    const y = Math.round(bounds.origin.y + random() * bounds.height);
    if (safe(x, y)) return {x, y};
  }
  for (const p of fallback) {
    if (safe(p.x, p.y)) return {x:p.x, y:p.y};
  }
  return null;
}

export function pickWorldSpawn({
  karma = 0, hasRoom = () => true, occupied = [], present = occupied, boats = [], random = Math.random, homeNav, prepareIsland,
} = {}) {
  const smallCrowd = occupied.length + 1 < 10;
  const regions = [];
  for (const island of WORLD_ISLANDS) {
    if (!hasRoom(island.id) || bogLandingNotice(island.id, karma)) continue;
    regions.push({island});
    if (smallCrowd) continue;
    // A detached islet is only an arrival option when its dock has a boat to leave in.
    for (const islet of ISLETS) {
      if (islet.home !== island.id || !boats.length) continue;
      const water = placeIslet(island.id, islet, islet.jetty.water);
      if (boats.some(boat => boat.islandId === island.id && !boat.occupant && !boat.owner &&
        Math.hypot(boat.x - water.x, boat.y - water.y) < 149)) regions.push({island, islet});
    }
  }
  if (smallCrowd) {
    const population = id => occupied.filter(p => p.islandId === id).length;
    regions.sort((a, b) => population(b.island.id) - population(a.island.id));
  }
  const choose=()=>{
    if(!regions.length)return null;
    const [{island, islet}] = regions.splice(smallCrowd ? 0 : Math.floor(random() * regions.length), 1);
    const find=()=>{
      const walk = islet ? isletWalk(islet.id) : null;
      const map = mapOf(island.id);
      if (map.id !== (island.theme ?? 'home')) return choose();
      const nav = walk?.nav ?? (map.home && homeNav ? homeNav : map.nav());
      const dock = walk?.land ?? map.HARBOR.land;
      const exit = nav.nearest(dock.x, dock.y, 180);
      if (!exit) return choose();
      const point = findPoint({
        nav, exit, home:map.home && !walk, bounds:walk?.world ?? map,
        coast:walk?.world.coast ?? map.walk.coast,
        spots:walk ? [] : ARRIVAL_SPOTS[island.id] ?? [],
        fallback:walk ? [walk.foot] : [map.spawn, map.JETTY.foot],
      }, ...[occupied, present].map(all => all.filter(p => p.islandId === island.id)), random);
      if (point) return {islandId:island.id, ...point, name:walk ? `an islet near ${island.name}` : island.name};
      return choose();
    };
    // Browser arrivals prepare only the randomly chosen island before asking for navigation.
    return prepareIsland?Promise.resolve(prepareIsland(island.id)).then(find):find();
  };
  return choose();
}
