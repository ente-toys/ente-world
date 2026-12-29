// Pagepond's globe is taller than a wide screen shows from the plaza, so the camera looks higher beside it.
// Zoomed in there is less to spare: your feet stay within 35% of the screen height below the middle.
export function globeLift(x, y, zoom, height) {
  const part = value => Math.max(0, Math.min(1, value));
  const lift = 240 * part((1000 - Math.hypot(x - 2412, y - 2677)) / 300) * part((zoom - .5) / .3);
  return Math.min(lift, Math.max(0, height * .35 / zoom - 90));
}

// Where a new Ducky lands: clear ground just below each island's landmark, so both are on screen on arrival.
// The camera looks straight at the map (tilt 1) and centres 90 above the Ducky's feet. At 1440x900 the arrival zoom
// is .9, which shows 590 above the feet and 800 to each side. At 390x844 it is .4: 1145 above and 487 to each side.
// Booquack is left out because it keeps its own arrival rules.
// Browser and worker both read this list. qa/arrival-spots.test.mjs checks every spot against the real map.
export const ARRIVAL_SPOTS = {
  // Fountain
  home: [[2450, 2490], [2360, 2540], [2450, 2580], [2360, 2625], [2465, 2670], [2690, 2615],
    [3100, 2640], [3100, 2725], [3250, 2610], [3270, 2520]],
  // Sunflower clock
  blossom: [[3880, 2765], [3780, 2760], [3980, 2760], [3680, 2745], [4080, 2745], [3580, 2715], [4180, 2715],
    [3480, 2670], [4280, 2670], [3770, 2665], [3990, 2665], [3670, 2640], [4090, 2640]],
  // Drum stage
  sunset: [[3950, 2930], [3860, 2905], [3770, 2900], [4080, 2900], [4170, 2910], [4270, 2860], [4360, 2840], [4350, 2930],
    [4300, 2770], [4410, 2730], [3700, 2760], [3590, 2720], [3590, 2810]],
  // Globe fountain. The basin is so wide and the globe so tall that a big screen shows only part of the globe.
  'isle-251': [[1820, 2780], [1880, 2860], [1950, 2920], [2035, 2990], [2130, 3035], [2690, 3035], [2785, 2995],
    [2860, 2930], [2940, 2860], [3000, 2790]],
  // Campfire commons. Outside the fire pit and its seats, which reach 480 from (4000, 2620).
  'isle-250': [[3535, 2890], [3595, 2955], [3680, 3040], [3575, 3140], [3810, 3115], [3905, 3140], [3890, 3230],
    [3975, 3195], [4040, 3255], [4345, 3030], [4410, 2950], [4470, 2885]],
  // Heart rink on one side, the ice palace on the other. Any further west a phone would lose the palace gate.
  'isle-55': [[7279, 5646], [7236, 5572], [7322, 5572], [7150, 5572], [7193, 5646], [7236, 5720], [7322, 5720],
    [7150, 5720], [7279, 5794], [7193, 5794]],
};
