// Iceland's painted ground: snow tones, wind marks, the ice paths' shine and cracks, and the slab path to the palace.
// Everything here is flat vector shape written into the ground source, so it costs no picture memory.
// Every point was chosen by eye against the island map. palace.mjs and ground.mjs read this file.
const round = n => Math.round(n * 10) / 10;

export const SNOW = {base: '#e6eef7', light: '#f6fafe', lightEdge: '#eef4fb', shade: '#d5e2f0', shadeEdge: '#dee8f4', deep: '#c7d7e9', shore: '#cfdeed', foot: '#b9cde3'};
// Bank of a path or the lake, from the outside in: [colour, how far it reaches past the ice].
export const LIP = [['#b5c9de', 22], ['#ffffff', 17], ['#82bbde', 5]];
export const ICE = {body: '#a6deec', shine: '#c6eef7', crack: '#6fb5e0', glint: '#effbfe'};

// Where the palace stands, and the walk from the loop road to its steps.
export const PALACE = {x: 7677, y: 5752, width: 530};
export const APPROACH = 'M7738 6050C7734 6000 7714 5950 7702 5900C7692 5866 7684 5826 7680 5792';
const SLABS = [
  [7713, 5950, 1, .92], [7703, 5908, 0, .92], [7694, 5866, 1, .94], [7686, 5823, 0, .96], [7680, 5782, 1, .96],
];

// A soft closed shape through the middles of the sides of a hand-placed outline.
export function pool(points) {
  const middle = i => {const a = points[i % points.length], b = points[(i + 1) % points.length]; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];};
  const pair = p => p.join(' ');
  return `M${pair(middle(0))}Q${pair(points[1])} ${pair(middle(1))}T` + points.slice(2).map((_, i) => pair(middle(i + 2))).join(' ') + ' ' + pair(middle(0)) + 'Z';
}

// The same outline, every side moved out by the same distance.
export function grow(points, out) {
  const turn = Math.sign(points.reduce((sum, [x, y], i) => {const [u, v] = points[(i + 1) % points.length]; return sum + x * v - u * y;}, 0));
  const normal = (a, b) => {const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy); return [dy / length * turn, -dx / length * turn];};
  return points.map((p, i) => {
    const a = normal(points.at(i - 1), p), b = normal(p, points[(i + 1) % points.length]), k = out / Math.max(.5, 1 + a[0] * b[0] + a[1] * b[1]);
    return [Math.round(p[0] + (a[0] + b[0]) * k), Math.round(p[1] + (a[1] + b[1]) * k)];
  });
}

// Cool hollows: under the woods, on the shaded side of the banks and behind buildings.
export const SHADE = {
  'north-west wood': [[1500, 1560], [1900, 1380], [2350, 1420], [2600, 1620], [2500, 1860], [2050, 1800], [1650, 1840], [1420, 1720]],
  'north wood': [[2520, 1480], [2900, 1300], [3400, 1330], [3700, 1480], [3560, 1700], [3100, 1740], [2700, 1760]],
  'north cape': [[3480, 1060], [3800, 930], [4300, 1040], [4640, 1240], [4420, 1440], [3950, 1400], [3600, 1320]],
  'west pines': [[1080, 2560], [1500, 2380], [1900, 2480], [1960, 2720], [1640, 2860], [1200, 2840]],
  'above the bakery': [[2200, 1980], [2700, 1840], [3150, 1980], [3420, 2250], [3180, 2480], [2700, 2420], [2300, 2300]],
  'below the sled hill': [[3980, 2560], [4450, 2380], [5050, 2440], [5300, 2650], [5050, 2860], [4500, 2800], [4120, 2760]],
  'big north wood': [[5200, 1480], [5700, 1300], [6250, 1420], [6560, 1700], [6480, 2060], [6000, 2260], [5450, 2160], [5140, 1860]],
  'north east pines': [[7050, 1700], [7400, 1480], [7800, 1560], [7760, 1900], [7480, 2220], [7100, 2300], [6900, 2040]],
  'above the lodge': [[8720, 1700], [9200, 1600], [9700, 1700], [10100, 1620], [10450, 1800], [10200, 2100], [9600, 2240], [9000, 2180]],
  'west of the lodge': [[7300, 2560], [7620, 2420], [7990, 2480], [7980, 2720], [7640, 2850], [7330, 2760]],
  'east cape': [[10500, 1580], [10950, 1640], [11250, 1980], [11350, 2350], [11000, 2480], [10750, 2150]],
  'west field': [[1050, 3250], [1500, 3060], [2050, 3180], [2350, 3450], [2150, 3720], [1600, 3780], [1150, 3640]],
  'bakery road wood': [[4180, 3120], [4650, 2980], [5250, 3050], [5480, 3350], [5250, 3680], [4700, 3700], [4250, 3440]],
  'north field': [[5850, 3350], [6350, 3180], [6800, 3300], [6860, 3640], [6500, 3900], [6000, 3860], [5700, 3620]],
  'below the lodge road': [[7500, 3280], [8000, 3130], [8650, 3180], [9100, 3400], [8900, 3680], [8300, 3720], [7700, 3600]],
  'far east wood': [[10700, 2950], [11250, 2880], [11850, 3100], [11900, 3450], [11400, 3560], [10900, 3500]],
  'east wood': [[8500, 3880], [9000, 3760], [9700, 3820], [9950, 4080], [9600, 4260], [9000, 4240], [8560, 4120]],
  'west bay': [[1500, 3980], [2000, 3900], [2450, 4050], [2500, 4400], [2100, 4560], [1600, 4500], [1350, 4250]],
  'middle wood': [[3350, 4640], [3900, 4480], [4500, 4520], [4800, 4780], [4600, 5060], [4000, 5120], [3450, 4980]],
  'west wood': [[1500, 5120], [2050, 4940], [2650, 5000], [2900, 5300], [2650, 5620], [2050, 5660], [1580, 5480]],
  'cocoa bank': [[5350, 4720], [5800, 4600], [6250, 4700], [6330, 4960], [5850, 5000], [5420, 4930]],
  'rink pines': [[7120, 4560], [7500, 4600], [7850, 4860], [7920, 5120], [7690, 5250], [7540, 5000], [7220, 4830]],
  'palace': [[7300, 5660], [7480, 5520], [7980, 5480], [8010, 5820], [7830, 5990], [7520, 6040], [7230, 5950]],
  'fort clearing': [[8180, 5230], [8600, 5040], [9060, 5160], [9180, 5500], [8960, 5800], [8480, 5880], [8160, 5640]],
  'gallery wood': [[9200, 4900], [9700, 4760], [10050, 4950], [9950, 5300], [9500, 5420], [9180, 5240]],
  'west road bank': [[5100, 5430], [5650, 5290], [6150, 5330], [6350, 5480], [6000, 5640], [5450, 5660]],
  'west road pines': [[4000, 5350], [4600, 5250], [5000, 5400], [4950, 5660], [4500, 5760], [4080, 5640]],
  'workshop pines': [[850, 5980], [1200, 5880], [1480, 6080], [1400, 6400], [1050, 6480], [780, 6280]],
  'south road wood': [[4800, 6200], [5300, 6050], [5900, 6180], [6200, 6480], [5880, 6780], [5300, 6720], [4900, 6500]],
  'south west wood': [[1000, 6980], [1450, 6820], [2000, 6950], [2250, 7250], [1950, 7520], [1350, 7480], [980, 7260]],
  'south west cape': [[1150, 7820], [1650, 7700], [2050, 7880], [2050, 8180], [1650, 8320], [1250, 8160]],
  'yard pines': [[3750, 7600], [4150, 7480], [4420, 7800], [4320, 8300], [3950, 8560], [3650, 8250]],
  'stall wood': [[4450, 7050], [4950, 6880], [5500, 6960], [5800, 7250], [5400, 7520], [4850, 7500], [4450, 7340]],
  'south camp': [[5350, 8420], [5800, 8290], [6200, 8420], [6150, 8680], [5750, 8760], [5380, 8640]],
  'south wood': [[6300, 8200], [6800, 8030], [7350, 8150], [7550, 8450], [7250, 8720], [6700, 8760], [6350, 8560]],
  'plaza pines': [[6900, 6440], [7250, 6260], [7650, 6330], [7820, 6600], [7500, 6820], [7000, 6780]],
  'harbour wood': [[8150, 6180], [8650, 6050], [9200, 6120], [9500, 6350], [9200, 6600], [8650, 6680], [8180, 6520]],
  'east point': [[10150, 6300], [10550, 6200], [10950, 6380], [11150, 6700], [10850, 6900], [10350, 6720]],
};
// The deepest part of the larger hollows.
export const DEEP = {
  'big north wood': [[5480, 1720], [5900, 1600], [6260, 1760], [6240, 2020], [5880, 2120], [5520, 2000]],
  'above the lodge': [[9150, 1860], [9560, 1780], [9980, 1840], [9980, 2020], [9560, 2110], [9180, 2050]],
  'bakery road wood': [[4560, 3280], [4950, 3180], [5240, 3340], [5160, 3560], [4760, 3580], [4520, 3440]],
  'middle wood': [[3700, 4740], [4100, 4640], [4500, 4740], [4440, 4940], [4000, 5010], [3700, 4910]],
  'west wood': [[1850, 5200], [2250, 5080], [2640, 5220], [2560, 5460], [2150, 5540], [1850, 5400]],
  'south road wood': [[5180, 6320], [5560, 6240], [5900, 6420], [5760, 6620], [5360, 6610], [5150, 6470]],
  'south wood': [[6620, 8280], [6980, 8200], [7300, 8350], [7180, 8570], [6800, 8600], [6580, 8450]],
  'harbour wood': [[8500, 6260], [8860, 6200], [9200, 6320], [9100, 6500], [8720, 6550], [8450, 6430]],
  'below the lodge road': [[7820, 3420], [8200, 3340], [8650, 3400], [8600, 3580], [8180, 3620], [7840, 3550]],
  'palace': [[7440, 5700], [7680, 5660], [7980, 5650], [7960, 5830], [7730, 5880], [7470, 5830]],
  'fort clearing': [[8260, 5330], [8420, 5200], [8640, 5210], [8560, 5400], [8400, 5600], [8250, 5520]],
};
// Open, sunny snow.
export const LIGHT = {
  'north shore': [[2300, 900], [2900, 820], [3350, 950], [3300, 1200], [2750, 1230], [2300, 1160]],
  'sled run': [[3700, 1650], [4300, 1560], [5000, 1750], [5100, 2050], [4600, 2160], [4000, 2060], [3650, 1900]],
  'west shore': [[900, 2200], [1250, 1960], [1700, 1980], [1850, 2180], [1560, 2420], [1080, 2480]],
  'north camp': [[6300, 1010], [6750, 1080], [7200, 1250], [7300, 1500], [6950, 1660], [6520, 1560], [6280, 1300]],
  'lodge north': [[7900, 1320], [8400, 1240], [8800, 1420], [8900, 1760], [8500, 1960], [8060, 1860]],
  'east camp': [[9050, 1020], [9500, 1000], [9950, 1240], [9850, 1480], [9350, 1500], [9000, 1300]],
  'lodge east': [[9950, 2300], [10350, 2200], [10700, 2400], [10620, 2650], [10200, 2680]],
  'bakery row': [[1950, 2480], [2550, 2520], [3100, 2620], [3300, 2860], [2850, 2960], [2250, 2900], [1900, 2720]],
  'bakery south': [[2500, 3500], [3000, 3400], [3700, 3420], [4100, 3560], [3900, 3780], [3300, 3840], [2700, 3760]],
  'north glade': [[5480, 2480], [6000, 2380], [6700, 2460], [6900, 2760], [6500, 3040], [5900, 3120], [5500, 2860]],
  'rink north': [[7020, 3700], [7450, 3620], [7900, 3860], [7980, 4180], [7550, 4320], [7100, 4200]],
  'lodge south': [[9300, 2980], [9900, 2900], [10500, 3020], [10600, 3300], [10100, 3440], [9500, 3400]],
  'east camp field': [[10250, 3800], [10800, 3720], [11400, 3800], [11500, 4100], [11000, 4300], [10450, 4200]],
  'east bluff': [[10420, 4640], [10830, 4520], [11240, 4640], [11290, 4850], [10860, 4980], [10470, 4870]],
  'west camp': [[2700, 4000], [3200, 3930], [3700, 4050], [3800, 4330], [3350, 4480], [2800, 4400]],
  'west beach': [[980, 4560], [1350, 4640], [1480, 4880], [1250, 5000], [950, 4860]],
  'middle camp': [[3000, 5180], [3500, 5120], [3950, 5260], [4000, 5560], [3550, 5700], [3080, 5560]],
  'cocoa west': [[4950, 4060], [5400, 3950], [5750, 4120], [5800, 4400], [5450, 4580], [5020, 4460]],
  'cocoa north': [[6250, 4180], [6650, 4080], [7000, 4250], [6950, 4520], [6500, 4600], [6200, 4420]],
  'gallery camp': [[8250, 4500], [8700, 4420], [9080, 4560], [9100, 4800], [8700, 4940], [8280, 4830]],
  'arrival': [[7030, 5380], [7320, 5390], [7400, 5500], [7330, 5700], [7180, 5800], [7030, 5740]],
  'fork field': [[6440, 5760], [6800, 5640], [6920, 5760], [6900, 6060], [6620, 6200], [6330, 6060]],
  'fort': [[8420, 5560], [8660, 5380], [8950, 5400], [9040, 5600], [8860, 5720], [8560, 5740]],
  'workshop west': [[1200, 5550], [1600, 5600], [1900, 5850], [1750, 6080], [1350, 6020], [1050, 5800]],
  'workshop row': [[2700, 6180], [3200, 6050], [3700, 6100], [3950, 6280], [3500, 6420], [2900, 6380]],
  'south field': [[3950, 6700], [4500, 6560], [5000, 6720], [5050, 6980], [4600, 7120], [4080, 7000]],
  'yard north': [[2250, 7020], [2750, 6920], [3100, 7120], [3050, 7380], [2600, 7420], [2280, 7280]],
  'yard south': [[2300, 8260], [2800, 8130], [3350, 8250], [3500, 8500], [3050, 8680], [2500, 8540]],
  'stall': [[4500, 7880], [5000, 7720], [5500, 7850], [5600, 8100], [5100, 8260], [4600, 8160]],
  'south shore': [[6580, 7600], [6950, 7480], [7350, 7600], [7450, 7850], [7100, 7980], [6680, 7900]],
  'east shore': [[9550, 5750], [9950, 5650], [10200, 5850], [10150, 6150], [9780, 6220], [9500, 6020]],
  'harbour east': [[9000, 7120], [9500, 7090], [10050, 7060], [10200, 7150], [9750, 7290], [9150, 7320]],
  'harbour front': [[7800, 7240], [8200, 7140], [8700, 7230], [8720, 7400], [8200, 7440], [7780, 7400]],
};

// Marks the wind leaves, from the drawn ridge and hollow pictures: [mark, middle x, middle y, scale, flipped].
export const WIND = [
  // the arrival, the palace and the plaza
  ['hollow', 6720, 5905, .42], ['ripple', 7860, 5250, .3], ['hollow', 8120, 6090, .3, true],
  ['ticks', 7330, 5560, 1], ['ticks', 7118, 5752, 1, true], ['ticks', 7352, 5838, .9], ['ticks', 6560, 5790, 1], ['ticks', 7560, 5300, 1, true], ['glint', 7420, 5290, .9], ['glint', 7880, 5560, .8],
  // small signs of wind on the open snow between the groups: the plaza's fields, then round the island by road
  ['ticks', 6470, 6150, 1, true], ['ticks', 6250, 5900, .9], ['ticks', 6700, 6330, 1], ['ticks', 5920, 6090, 1, true], ['glint', 6380, 5760, .9], ['ticks', 7880, 6260, 1],
  ['ticks', 8330, 5700, 1], ['ticks', 8960, 5830, .9, true], ['ticks', 8080, 5620, .9], ['glint', 8790, 5130, 1],
  ['ticks', 5960, 4860, 1], ['ticks', 5700, 5010, .9, true], ['glint', 5560, 4800, 1], ['ticks', 6540, 4830, .9], ['ticks', 5100, 4680, 1],
  ['ticks', 7230, 3560, 1], ['ticks', 7420, 3300, .9, true], ['ticks', 6780, 3420, 1, true], ['glint', 6480, 3480, 1.1], ['ticks', 6260, 3760, 1], ['ticks', 7060, 3900, 1],
  ['ticks', 8060, 3420, 1], ['glint', 8420, 3480, 1.1], ['ticks', 9260, 3180, 1, true], ['ticks', 9760, 3060, .9], ['ticks', 7560, 3080, 1],
  ['ticks', 3980, 3420, 1], ['ticks', 3560, 3420, .9, true], ['ticks', 2700, 3420, 1], ['ticks', 4420, 2560, 1], ['ticks', 3860, 2120, 1, true], ['glint', 4840, 2560, 1.1], ['ticks', 3500, 2420, .9],
  ['ticks', 4180, 6560, 1], ['ticks', 3420, 6800, 1, true], ['ticks', 5250, 5960, .9], ['ticks', 4760, 6060, 1], ['ticks', 3240, 7560, 1], ['ticks', 2960, 7560, .9, true],
  ['ticks', 5980, 7980, 1], ['ticks', 6120, 7480, .9, true], ['ticks', 5760, 8180, 1], ['ticks', 7220, 7330, 1], ['ticks', 7620, 7300, 1, true], ['ticks', 8260, 6860, .9], ['ticks', 6760, 6960, 1], ['ticks', 9400, 7230, .9],
  // the fort clearing
  ['ridge', 8690, 5800, .52], ['ripple', 8850, 5250, .5, true],
  // north of the rink
  ['ripple', 7560, 4180, .7], ['hollow', 6620, 4060, .55], ['ridge', 6350, 3560, .7], ['ripple', 7420, 3480, .6, true],
  // cocoa and the western roads
  ['hollow', 5380, 4240, .6], ['ridge', 5720, 5480, .62, true], ['ripple', 6060, 5880, .6], ['ridge', 4480, 4290, .6], ['ripple', 3560, 5480, .7, true],
  // bakery row
  ['ridge', 1500, 2110, .62], ['ripple', 2820, 2240, .8], ['hollow', 3260, 3620, .6], ['ridge', 1720, 3560, .7, true], ['ripple', 4650, 2620, .7],
  // sled hill and the north shore
  ['ridge', 2800, 1040, .7], ['ripple', 4260, 2150, .5, true], ['ridge', 6050, 2560, .75], ['hollow', 6950, 1450, .55],
  // lodge row and the east
  ['ridge', 8380, 1840, .7, true], ['ripple', 9550, 1190, .7], ['hollow', 9620, 3180, .62], ['ridge', 8620, 3560, .6], ['ripple', 10820, 3980, .8, true], ['hollow', 10290, 2480, .5],
  // workshop row, the yard and the south
  ['ridge', 3340, 6300, .5], ['ripple', 1500, 5880, .6], ['hollow', 4480, 6900, .62], ['ridge', 2700, 7180, .6, true], ['ripple', 2920, 8420, .8], ['ridge', 5060, 7860, .5],
  ['hollow', 6950, 7720, .6], ['ridge', 5760, 8540, .55, true], ['ripple', 8260, 7330, .6], ['hollow', 9880, 5960, .55], ['ridge', 10640, 6420, .6],
];
// The drawn marks, cut down to the two tones that show on this ground.
const MARKS = {
  ridge: [900, 156, [['light', 'M0 116C133 33 224 32 366 69C533 113 692 104 900 0C736 118 559 140 363 89C226 53 128 58 0 116Z'], ['deep', 'M37 141C166 71 241 75 364 106C532 149 691 127 806 84C663 155 515 161 358 121C239 91 164 91 37 141Z']]],
  ripple: [620, 124, [['light', 'M0 0C130 65 218 79 333 39C456-4 540 9 620 60C525 25 458 24 339 64C215 106 105 67 0 0Z'], ['deep', 'M54 58C151 103 241 112 350 76C453 41 512 48 578 80C498 65 457 65 356 93C231 131 143 114 54 58Z']]],
  // Three short wind ticks, the snow's answer to Home's tufts of grass.
  ticks: [132, 50, [['light', 'M2 22Q26 1 56 14Q28 9 2 22ZM44 43Q74 22 106 36Q75 31 44 43ZM88 17Q108 2 130 13Q109 9 88 17Z'], ['deep', 'M2 26Q28 8 56 19Q29 16 2 26ZM44 47Q75 29 106 41Q76 38 44 47ZM88 21Q109 8 130 18Q110 15 88 21Z']]],
  // A glint of frost: one big star and two small ones.
  glint: [84, 66, [['light', 'M28 2Q31 25 54 28Q31 31 28 54Q25 31 2 28Q25 25 28 2ZM68 34Q69.5 45 82 48Q69.5 50 68 62Q66.5 50 55 48Q66.5 45 68 34ZM62 4Q63 11 70 13Q63 14 62 21Q61 14 54 13Q61 11 62 4Z']]],
  hollow: [760, 181, [['shadeEdge', 'M0 99C14 61 79 48 157 39C232 30 261 0 345 0C446 0 466 30 542 26C624 22 679 37 723 69C764 96 772 123 736 144C685 174 604 150 534 165C442 183 382 186 284 173C204 160 138 170 86 150C40 135 11 124 0 99Z'], ['deep', 'M0 99C14 61 79 48 157 39C232 30 261 0 345 0C446 0 466 30 542 26C624 22 679 37 723 69C661 47 608 44 539 43C462 45 440 17 347 18C265 18 231 46 160 54C86 62 34 76 0 99Z']]],
};

// Ducky prints, six to a stretch: [middle x, middle y, the way they walk in degrees].
export const PRINTS = [
  // from the ice to the palace door, and up to the telescope
  [7222, 5668, 27], [7476, 5764, 12], [7262, 5880, 14],
  // up to the fort, across the fork field, from the harbour road to the pines, and off the north road
  [8330, 5850, -24], [8560, 5760, -18], [6480, 6040, -14], [7330, 7140, -20], [7170, 3700, 24],
];
const PRINT = 'M-13 0Q-10 -4 -4 -4Q4 -8 10 -14Q14 -12 12 -5Q17 -3 17 0Q17 3 12 5Q14 12 10 14Q4 8 -4 4Q-10 4 -13 0Z';
const STRIDE = [[-125, 9], [-75, -10], [-25, 10], [25, -9], [75, 10], [125, -10]];

// The shade where something stands on the snow: [x, y, half width, half depth]. palace.mjs works it out from each piece's own foot.
const footMarkup = feet => `<g fill="${SNOW.foot}">${feet.map(([x, y, rx, ry]) => `<ellipse cx="${Math.round(x)}" cy="${Math.round(y)}" rx="${Math.round(rx)}" ry="${Math.round(ry)}"/>`).join('')}</g>`;

// The rim of the island: the ice paths' white lip once more, over the terrain's older lilac line.
export const edgeMarkup = coast => `<g id="snow-edge"><defs><path id="coast-line" d="M${coast.trim().split(/\s+/).map(p => p.split(',').map(n => Math.round(n)).join(' ')).join('L')}Z"/></defs><use href="#coast-line" fill="none" stroke="#ffffff" stroke-width="24" stroke-linejoin="round"/></g>`;

export function snowMarkup(feet = []) {
  // Each pool is painted twice: a larger one in a tone halfway to the snow round it, then the pool itself. That is its soft edge.
  const paint = (shapes, fill) => `<g fill="${fill}">${shapes.map(p => `<path d="${pool(p)}"/>`).join('')}</g>`;
  const tone = (shapes, fill, edge, width) => paint(Object.values(shapes).map(p => grow(p, width)), edge) + paint(Object.values(shapes), fill);
  const defs = Object.entries(MARKS).map(([id, [, , parts]]) => `<g id="snow-${id}">${parts.map(([color, d]) => `<path fill="${SNOW[color]}" d="${d}"/>`).join('')}</g>`).join('');
  const marks = WIND.map(([id, x, y, k, flip]) => {const [w, h] = MARKS[id]; return `<use href="#snow-${id}" transform="translate(${round(flip ? x + w * k / 2 : x - w * k / 2)} ${round(y - h * k / 2)}) scale(${flip ? -k : k} ${k})"/>`;}).join('');
  const prints = `<g fill="${SNOW.deep}">${PRINTS.map(([x, y, angle]) => `<use href="#snow-prints" transform="translate(${x} ${y})rotate(${angle})"/>`).join('')}</g>`;
  return `<defs>${defs}<g id="snow-prints">${STRIDE.map(([x, y]) => `<path d="${PRINT}" transform="translate(${x} ${y})"/>`).join('')}</g></defs>` + `<use href="#coast-line" fill="none" stroke="${SNOW.shore}" stroke-width="84" stroke-linejoin="round"/>` +
    tone(SHADE, SNOW.shade, SNOW.shadeEdge, 30) + paint(Object.values(DEEP), SNOW.deep) + tone(LIGHT, SNOW.light, SNOW.lightEdge, 28) + marks + prints + footMarkup(feet);
}

// The swept snow at every front door, laid over the terrain's older mauve courts. Its corner is the court's corner.
export function doorSnowMarkup(courts) {
  return `<g id="door-snow"><defs><g id="swept-snow"><path fill="${SNOW.shadeEdge}" d="M-28 -10Q-64 84 34 136Q222 176 442 108Q504 28 446 -22Q400 -58 330 -60H90Q0 -58 -28 -10Z"/><path fill="${SNOW.light}" d="M-14 -8Q-46 78 40 123Q222 161 434 97Q486 28 434 -14Q394 -46 330 -48H90Q10 -46 -14 -8Z"/><path fill="${SNOW.deep}" d="M70 92Q104 82 142 98Q106 90 70 92ZM318 84Q356 66 396 72Q356 72 318 84ZM12 40Q24 58 52 66Q30 66 12 40Z"/></g></defs>` +
    courts.map(([x, y]) => `<use href="#swept-snow" transform="translate(${round(x)} ${round(y)})"/>`).join('') + '</g>';
}

// ---- Ice ----
// Shine lies along a path: [route, distance from its start, length, distance off its middle, width].
export const SHINE = [
  ['rink-approach', 150, 250, -26, 30], ['rink-approach', 215, 120, 6, 14],
  ['gallery-lane', 330, 300, -20, 26], ['gallery-lane', 395, 130, 8, 12], ['gallery-lane', 1120, 330, 20, 26], ['gallery-lane', 1230, 150, -8, 12],
  ['west', 420, 330, 24, 30], ['west', 500, 150, -8, 14], ['west', 1080, 380, 24, 30], ['west', 1180, 170, -8, 14], ['west', 2050, 360, 24, 30], ['west', 2140, 170, -8, 14], ['west', 3180, 400, 24, 30], ['west', 3290, 180, -8, 14],
  ['bakery', 260, 340, 24, 30], ['bakery', 340, 160, -8, 14], ['bakery', 1220, 360, 24, 30], ['bakery', 1310, 160, -8, 14], ['bakery', 2150, 380, 24, 30], ['bakery', 2260, 170, -8, 14], ['bakery', 3150, 340, 24, 30],
  ['lodge', 300, 340, -24, 30], ['lodge', 380, 160, 8, 14], ['lodge', 1150, 380, -24, 30], ['lodge', 1250, 170, 8, 14], ['lodge', 2150, 380, -24, 30], ['lodge', 2250, 170, 8, 14],
  ['square', 260, 340, -24, 30], ['square', 340, 160, 8, 14], ['square', 960, 260, -24, 30], ['arrival', 420, 380, 24, 30], ['arrival', 520, 170, -8, 14], ['arrival', 1500, 380, 24, 30], ['arrival', 1600, 170, -8, 14],
  ['sled', 420, 300, -20, 26], ['sled', 1220, 320, -20, 26], ['yard', 420, 320, 20, 26], ['yard', 1300, 280, 20, 26], ['yard', 2060, 300, 20, 26], ['stall', 420, 300, 20, 26], ['stall', 1180, 260, 20, 26],
  ['door-tool-shed', 480, 300, -20, 26], ['door-workshop-store', 520, 300, -20, 26], ['door-bakery-oven', 420, 260, -20, 26], ['door-bakery-store', 420, 260, -20, 26],
  ['door-lodge-west', 430, 260, -20, 26], ['door-lodge-east', 400, 260, -20, 26], ['door-fishing-west', 420, 300, -20, 26], ['door-fishing-east', 420, 300, -20, 26],
];
// Fewer cracks than before, each one big enough to read: [route, distance from its start, crack, flipped].
export const CRACKS = [
  ['rink-approach', 90, 0], ['gallery-lane', 760, 1], ['gallery-lane', 1660, 0, true], ['west', 900, 1], ['west', 1680, 0], ['west', 2760, 1, true], ['west', 3820, 0],
  ['bakery', 820, 0], ['bakery', 1820, 1], ['bakery', 2820, 0, true], ['lodge', 860, 1], ['lodge', 1780, 0], ['lodge', 2820, 1, true],
  ['square', 760, 1], ['arrival', 1050, 0], ['arrival', 2120, 1], ['sled', 900, 1], ['yard', 960, 0], ['yard', 1760, 1], ['stall', 860, 1], ['door-fishing-west', 860, 0], ['door-workshop-store', 240, 1],
];
// Each crack is a main split and its branches. The number after a line is its widest point.
export const CRACK_LINES = [
  [[[[-92, 10], [-58, -6], [-34, 11], [2, -13], [28, 6], [60, -14], [92, -2]], 9], [[[-34, 11], [-46, 27], [-40, 40]], 6], [[[2, -13], [10, -30], [2, -44]], 6], [[[28, 6], [44, 22], [66, 28]], 5]],
  [[[[-84, -12], [-48, 4], [-26, -10], [8, 12], [38, -4], [78, 14]], 9], [[[-48, 4], [-60, 20], [-54, 36]], 5], [[[8, 12], [6, 28], [20, 42]], 6], [[[-26, -10], [-14, -26], [-20, -40]], 5], [[[38, -4], [52, -20], [74, -24]], 5]],
];
// A split that starts and ends in a point.
function sliver(line, width, dx = 0, dy = 0) {
  const sides = [[], []];
  line.forEach((p, i) => {
    const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const half = i === 0 || i === line.length - 1 ? 0 : width / 2 * (1 - .35 * Math.abs(i / (line.length - 1) - .4));
    for (const k of [0, 1]) sides[k].push([p[0] + dx + (k ? 1 : -1) * -(b[1] - a[1]) / length * half, p[1] + dy + (k ? 1 : -1) * (b[0] - a[0]) / length * half]);
  });
  return 'M' + [...sides[0], ...sides[1].slice(1, -1).reverse()].map(p => p.map(round).join(' ')).join('L') + 'Z';
}
// A branch starts inside the main split, so give it body there instead of a point.
const branch = (line, width, dx, dy) => sliver([[line[0][0] * 2 - line[1][0], line[0][1] * 2 - line[1][1]].map((n, i) => line[0][i] + (n - line[0][i]) * .12), ...line], width, dx, dy);
export const crackShape = (i, dx = 0, dy = 0) => CRACK_LINES[i].map(([line, width], j) => (j ? branch : sliver)(line, width, dx, dy)).join('');
export const crackMarkup = i => `<path fill="${ICE.glint}" d="${crackShape(i, 2, 5)}"/><path fill="${ICE.crack}" d="${crackShape(i)}"/>`;

const walk = samples => {let at = 0; return samples.map((p, i) => [at += i ? Math.hypot(p[0] - samples[i - 1][0], p[1] - samples[i - 1][1]) : 0, p]);};
export function alongRoute(route, distance) {
  const marks = walk(route.samples), i = Math.max(1, marks.findIndex(([d]) => d >= distance)), [d0, a] = marks[i - 1], [d1, b] = marks[i], t = (distance - d0) / (d1 - d0 || 1);
  const dx = b[0] - a[0], dy = b[1] - a[1], length = Math.hypot(dx, dy) || 1;
  return {x: a[0] + dx * t, y: a[1] + dy * t, nx: -dy / length, ny: dx / length, angle: Math.atan2(dy, dx) * 180 / Math.PI};
}
export function shineOutline(route, [, from, length, off, width]) {
  const side = [[], []], steps = Math.max(4, Math.round(length / 60));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps, p = alongRoute(route, from + length * t), half = width / 2 * Math.min(1, .42 + 4 * Math.min(t, 1 - t));
    for (const k of [0, 1]) side[k].push([p.x + p.nx * (off + (k ? half : -half)), p.y + p.ny * (off + (k ? half : -half))]);
  }
  return [...side[0], ...side[1].reverse()].map(p => p.map(n => Math.round(n)));
}
// The two diagonal strokes of light painted on every wide sheet of ice.
export function iceMarkup(world) {
  const routes = new Map(world.iceland2.routes.map(r => [r.id, r]));
  const shine = SHINE.map(s => `<path d="${pool(shineOutline(routes.get(s[0]), s))}"/>`).join('');
  const cracks = CRACKS.map(([id, at, i, flip]) => {const p = alongRoute(routes.get(id), at); return `<use href="#ice-crack-${i}" transform="translate(${round(p.x)} ${round(p.y)}) rotate(${round(p.angle)}) scale(${flip ? -1 : 1} 1)"/>`;}).join('');
  const slab = i => ['M-62 -2Q-60 -19 -40 -20L38 -21Q60 -20 61 -3Q62 14 42 17L-38 18Q-61 17 -62 -2Z', 'M-58 0Q-61 -17 -42 -19L44 -18Q63 -17 60 1Q59 17 38 18L-40 17Q-57 16 -58 0Z'][i];
  const slabs = SLABS.map(([x, y, i, k]) => `<use href="#ice-slab-${i}" transform="translate(${x} ${y}) scale(${k})"/>`).join('');
  return `<g id="ice-marks"><defs>${CRACK_LINES.map((_, i) => `<g id="ice-crack-${i}">${crackMarkup(i)}</g>`).join('')}` +
    [0, 1].map(i => `<g id="ice-slab-${i}"><path fill="#8fb4cf" d="${slab(i)}" transform="translate(0 7)"/><path fill="#d6edf6" stroke="#a9cbe0" stroke-width="3" d="${slab(i)}"/><path fill="#f3fbfe" d="M-46 -8Q-44 -14 -34 -14L4 -15Q-2 -8 -14 -7L-40 -4Q-46 -4 -46 -8Z"/></g>`).join('') +
    `</defs><g fill="${ICE.shine}">${shine}</g>${cracks}${slabs}</g>`;
}

// Marks on the heart rink, in the lake picture's own units (its corner is the rink's corner). They keep clear of the
// three mouths and of the heart, where the ice has to stay plain.
export const LAKE_SHINE = [
  [[120, 330], [190, 262], [330, 218], [352, 236], [250, 290], [168, 350]], [[196, 392], [262, 330], [312, 312], [300, 336], [236, 392]],
  [[742, 566], [850, 500], [960, 400], [992, 404], [930, 500], [800, 588]], [[700, 560], [770, 510], [812, 486], [806, 506], [738, 560]],
  [[660, 96], [760, 122], [850, 168], [838, 184], [742, 146], [662, 116]],
];
export const LAKE_CRACKS = [[955, 270, 0, 24], [215, 482, 1, -14]];
export function lakeMarkup() {
  return `<g id="lake-shine" fill="${ICE.shine}">${LAKE_SHINE.map(p => `<path d="${pool(p)}"/>`).join('')}</g><g id="lake-cracks">` +
    LAKE_CRACKS.map(([x, y, i, angle]) => `<g transform="translate(${x} ${y}) rotate(${angle}) scale(1.15)">${crackMarkup(i)}</g>`).join('') + '</g>';
}
