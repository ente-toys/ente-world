import {Container, Graphics} from 'pixi.js';

const LAYERS = ['fire-flame', 'campfire-logs', 'fire-flame-front'];
// Hand placed: how far from the middle each spark starts, how high it climbs, its size and its turn.
const SPARKS = [[-96, 470, 16, 0], [70, 540, 13, .23], [-34, 590, 15, .47], [112, 430, 12, .64], [16, 510, 17, .83]];
const SPARK_SECONDS = 3.4;

// The flame rises from the logs, inside the stone pit: pit, back flame, logs, front flame, sparks.
export function createCampfire(art, objects) {
  const find = id => art.props.find(p => p.id === id);
  const pit = find('campfire-pit')?.sprite, props = LAYERS.map(find), layers = props.map(p => p?.sprite);
  if (!pit || layers.some(s => !s)) return null;
  layers.forEach((s, i) => {s.zIndex = pit.zIndex + (i + 1) * .000001;});
  const flames = [props[0], props[2]].map(({sprite, anchor, height, scale}, i) => ({sprite, phase: i * 2.1, lean: i ? -.03 : .035,
    rest: {x: sprite.x, y: sprite.y, sx: sprite.scale.x, sy: sprite.scale.y},
    foot: (anchor.y - 1) * height * scale}));   // how far the flame's foot sits above its anchor
  const root = new Container(), sparks = new Container();
  root.label = 'Campfire sparks'; root.themeArt = art.id;
  root.zIndex = pit.zIndex + .000004;
  root.position.set(flames[0].rest.x, flames[0].rest.y - flames[0].foot);
  root.addChild(sparks); objects.addChild(root);
  const bits = SPARKS.map(([x, rise, r, phase], i) => {
    const g = new Graphics().poly([0, -r * 1.5, r, 0, 0, r * 1.5, -r, 0]).fill(i % 2 ? 0xffd65a : 0xf59a35);
    sparks.addChild(g);
    return {g, x, rise, phase};
  });
  let destroyed = false;
  return {root, update(t, reduced = false) {
    if (destroyed) return;
    // The stones turn see-through when they hide your Ducky; the fire goes with them.
    const alpha = pit.destroyed ? 1 : pit.alpha;
    root.alpha = alpha;
    for (const {sprite: s, rest, foot, phase, lean} of flames) {
      if (s.destroyed || !s.visible) continue;
      s.alpha = alpha;
      const breath = reduced ? 0 : Math.sin(t * 5.2 + phase) * .035 + Math.sin(t * 9.1 + phase * 1.7) * .015;
      const skew = reduced ? 0 : Math.sin(t * 2.3 + phase) * lean + Math.sin(t * 3.9 + phase) * .012;
      s.scale.set(rest.sx * (1 - breath * .55), rest.sy * (1 + breath));
      s.skew.x = skew;
      // Keep the foot on the logs while the tips move.
      s.position.set(rest.x + Math.sin(skew) * foot * (1 + breath), rest.y - foot + Math.cos(skew) * foot * (1 + breath));
    }
    sparks.visible = !reduced;
    if (reduced || !root.visible) return;
    for (const {g, x, rise, phase} of bits) {
      const u = ((t / SPARK_SECONDS + phase) % 1 + 1) % 1, size = Math.min(1, u * 6) * (1 - u) ** .6;
      g.position.set(x * (1 - u * .35) + Math.sin(u * 9 + phase * 12) * 12, -70 - rise * u);
      g.scale.set(size);
    }
  }, destroy() {
    if (destroyed) return;
    destroyed = true;
    if (!root.destroyed) root.destroy({children: true});
  }};
}
