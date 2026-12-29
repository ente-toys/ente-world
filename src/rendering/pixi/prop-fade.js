import {isFlatProp} from '../shared/flat-props.js';

export const SEE_THROUGH = .45;
const TALL = 160, WIDE = 90;        // smaller props never hide a whole Ducky
const HUGE = 1400;                  // cliffs, terraces and the like are part of the land
const SCAN_MS = 90, EASE = .09;
const STAY = 18;                    // extra reach before a faded prop comes back, so its edge does not flicker
const BODY = [45, 105];             // heights on the Ducky that must be in the clear
const TREE = /(?:^|[^s])tree(?!house)|\boak|birch|\bpine|willow|wisteria|umbrella|parasol/i;   // but not "street"
// Ground and water pieces, and thin things you can already see past
const NEVER = new RegExp('bridge|deck|jetty|fountain|string.?lights?|lantern-line|bunting|banner|garland|flag|kite|sails\\b' +
  '|bench|\\btable\\b|blanket|cliff|reeds\\b|cattails|\\bropes?\\b|\\brack\\b|maypole|snowman-(?:east|west|front)|(?:lamp|floodlight)\\b|(?:lantern|corner|sign).?post', 'i');
const tall = new WeakMap();

function tallProps(props) {
  let saved = tall.get(props);
  if (!saved || saved.length !== props.length) {
    saved = {length:props.length, list:props.filter(prop => {
      const scale = prop.scale ?? 1, name = `${prop.asset ?? ''} ${prop.name ?? ''} ${String(prop.src ?? '').split('/').pop()}`;
      // moving centre pieces set their own opacity every frame
      return prop.height * scale >= TALL && prop.width * scale >= WIDE && prop.width * scale <= HUGE && !prop.deck && !prop.centrePiece?.animate &&
        !NEVER.test(name) && !isFlatProp(prop);
    }).map(prop => ({prop, tree:TREE.test(`${prop.asset ?? ''} ${prop.name ?? ''} ${prop.src ?? ''}`)}))};
    tall.set(props, saved);
  }
  return saved.list;
}

// Trees only hide what is behind the crown; everything else is its box, less a little empty edge.
export function covers({prop, tree}, x, y, grow = 0) {
  const scale = prop.scale ?? 1, w = prop.width * scale, h = prop.height * scale, anchor = prop.anchor ?? {x:.5, y:1};
  const u = x - (prop.x - (prop.flip ? 1 - anchor.x : anchor.x) * w), v = y - (prop.y - anchor.y * h);
  if (tree) return ((u - w * .5) / (w * .44 + grow)) ** 2 + ((v - h * .37) / (h * .37 + grow)) ** 2 < 1;
  return u > w * .1 - grow && u < w * .9 + grow && v > h * .08 - grow && v < h + grow;
}

// Eases the props standing in front of your own Ducky to see-through, and back once it is out.
export function createPropFade() {
  const held = new Map();
  let scope = null, scanned = -Infinity;
  const restore = item => {
    const {sprite} = item;
    // something else may have changed the opacity since; then it is no longer ours to undo
    if (!sprite.destroyed && sprite.alpha === item.wrote) sprite.alpha = item.base;
  };
  function reset() {
    for (const item of held.values()) restore(item);
    held.clear(); scope = null; scanned = -Infinity;
  }
  return {
    reset,
    get size() {return held.size;},
    // ducky: {x, y, z} on foot, or null when nothing should be faded. layer: where the standing props are drawn.
    update(props, ducky, layer, now, dt, reduced = false) {
      if (scope !== props) {reset(); scope = props;}
      if (!ducky) {for (const item of held.values()) item.over = false;}
      else if (now - scanned >= SCAN_MS || now < scanned) {
        scanned = now;
        for (const entry of tallProps(props)) {
          const {prop} = entry, {sprite} = prop, item = held.get(prop);
          const over = Boolean(sprite && !sprite.destroyed && sprite.visible && sprite.parent === layer && sprite.zIndex > ducky.z &&
            BODY.some(up => covers(entry, ducky.x, ducky.y - up, item?.over ? STAY : 0)));
          if (item) item.over = over;
          else if (over) held.set(prop, {sprite, over, base:sprite.alpha, wrote:sprite.alpha, k:1});
        }
      }
      for (const [prop, item] of held) {
        const {sprite} = item, goal = item.over ? SEE_THROUGH : 1;
        if (sprite.destroyed) {held.delete(prop); continue;}
        if (sprite.alpha !== item.wrote) item.base = sprite.alpha;
        item.k = reduced || Math.abs(goal - item.k) < .01 ? goal : item.k + (goal - item.k) * (1 - Math.exp(-dt / EASE));
        sprite.alpha = item.base * item.k;
        item.wrote = sprite.alpha;
        if (!item.over && item.k === 1) held.delete(prop);
      }
    },
  };
}
