// The numbers behind the landing's last view: the sea's colour on the way down, and the boats on Home's water.
export const DEEP_SEA = [.2, .52, .86];                      // the live globe's sea
export const HOME_SEA = [0x6E / 255, 0xC9 / 255, 0xDE / 255];   // the sea round an island in the game (#6ec9de)

// how far the camera has arrived over Home, 0 to 1, for z = the dive's own progress: nothing changes while the ball is
// still seen as a ball, and it is all done just before the camera comes to rest
export function arrivedAt(z) {
  const k = Math.min(1, Math.max(0, (z - .25) / .65));
  return k * k * (3 - 2 * k);
}
// the same blend the game's world view makes between its globe and its islands (world-view.js, `ocean`)
export const seaAt = arrived => DEEP_SEA.map((c, i) => c + (HOME_SEA[i] - c) * arrived);

// u, v: a place on Home's picture (0 to 1, from the top left), on open water. w: width as a share of the picture's.
// The west lake shows only on a wide screen; the river between its two bridges runs below the buttons on every screen.
export const BOATS = [
  {u:.278, v:.676, w:.036, sway:12},
  {u:.465, v:.683, w:.031, sway:9},
];
// the boats that are on screen, in px. spotOnScreen(u, v) gives [x, y, px per picture width]. card: the sign-in card's box;
// a boat that would sit half under it is left out (x, y is the hull, 80% of the way down a picture 7/8 as tall as wide)
export function boatsOnScreen(spotOnScreen, width, height, card = null) {
  return BOATS.flatMap(({u, v, w, sway}) => {
    const [x, y, scale] = spotOnScreen(u, v), size = w * scale;
    const half = size / 2 + sway, hidden = card && x + half > card.left && x - half < card.right && y + size * .175 > card.top && y - size * .7 < card.bottom;
    return hidden || x < size / 2 || x > width - size / 2 || y < size || y > height ? [] : [{x, y, size, sway}];
  });
}
