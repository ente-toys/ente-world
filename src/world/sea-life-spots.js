// The hand-placed life of the open sea: pictures only, nothing here blocks a boat.
// Coordinates are the flat sea chart (x east, y south, Homeland's centre at 0,0; see flat-layout.js FLAT_POSITIONS),
// so a piece keeps its place whichever island's frame is being drawn and across the map edge.
// Rhythm: boats sail 570 units a second and the view is about 1500 by 1000 units, so one beat every
// 2900 to 4500 units of a crossing brings something new into view every 5 to 8 seconds.
// Away from the crossings each group is a small place of its own, about 4500 units from the next and out of sight
// of every lane; shoals, gulls and leaping fish (sea-life.js) fill the time between them.
// Past a pole the chart turns over: a piece at x, y is met again at x+40000, 40000-y. The far corners
// (x beyond 35000, y beyond 15500, any sign) are therefore Booquack and Iceland once more, so nothing goes there.
export const SEA_LIFE_ART={
 // width and height in world units; ax, ay is the point that sits on the coordinate (the waterline)
 rock:{src:'/pixi-art/sea/rock-islet.svg',width:420,height:232.71,ax:.5,ay:.77},
 sandbar:{src:'/pixi-art/sea/sandbar.svg',width:460,height:170.89,ax:.5,ay:.5},
 red:{src:'/pixi-art/sea/buoy-red.svg',width:112,height:150.5,ax:.5,ay:.88},
 yellow:{src:'/pixi-art/sea/buoy-yellow.svg',width:112,height:150.5,ax:.5,ay:.88},
 school:{src:'/pixi-art/sea/fish-school.svg',width:260,height:150.55,ax:.5,ay:.5},
 kelp:{src:'/pixi-art/sea/kelp-patch.svg',width:340,height:189.73,ax:.5,ay:.9},
 jump:{src:'/pixi-art/sea/fish-jump.svg',width:98,height:83.2,ax:.5,ay:.5},
 wave:{src:'/pixi-art/sea/wave-line.svg',width:220,height:33.23,ax:.5,ay:.5},
};
// [kind, x, y, size = 1, mirrored = 0]
const ROWS=[
 // Homeland's harbour: gates to the west, the south and the east
 ['red',-150,4200],['yellow',-150,3760],['red',1480,5000],
 ['yellow',1010,5000],['red',2950,3900],['yellow',2950,4400],
 // Sunbob's harbour: gates to the south-west and the north
 ['red',7690,-140],['yellow',7300,-520],['red',7530,-2750],
 ['yellow',8430,-2750],
 // Rosyblossom's harbour: gates to the east and the south-east
 ['red',-24300,1740],['yellow',-24300,2160],['red',-23660,3010],
 ['yellow',-24010,3380],
 // Pagepond's harbour: gates to the west, the south-west and the east
 ['red',32450,6500],['yellow',32450,6070],['red',32130,7430],
 ['yellow',31870,6960],['red',34990,6090],['yellow',34990,6710],
 // Campfire's harbour: gates to the west and the east
 ['red',-18300,2810],['yellow',-18300,2290],['red',-12900,2790],
 ['yellow',-12900,3440],
 // Booquack's harbour: gates at both sides of the cove
 ['red',-1730,23790],['yellow',-1450,23310],['red',1650,23060],
 ['yellow',1950,23530],
 // Iceland's harbour: one wide gate across the bay mouth
 ['red',2920,-16050],['yellow',2010,-16050],
 // Homeland to Campfire
 ['kelp',-4560,3320],['school',-5820,3470],['rock',-7590,2890],
 ['rock',-7240,2830,0.55,1],['sandbar',-9890,2760,1.1],['kelp',-11590,2730,0.9,1],
 // Campfire to Rosyblossom
 ['kelp',-16970,2980],['school',-19320,2300],['rock',-21280,1780,1,1],
 ['kelp',-21010,1810,0.6],['sandbar',-22450,2490,0.95,1],
 // Homeland to Sunbob
 ['kelp',3270,3890],['school',5640,2200,1,1],['sandbar',6700,1400],
 ['kelp',8000,-110,0.9,1],
 // Homeland to Iceland
 ['kelp',4880,-2360,0.9],['rock',3790,-5320],['kelp',3830,-5590,0.6],
 ['sandbar',2680,-9650],['school',2810,-12160,1,1],
 ['rock',3920,-11450,1,1],['kelp',3950,-11730,0.6,1],
 ['school',4770,-3500],['school',3570,-8980,0.9],
 // Homeland to Booquack
 ['school',1720,6240,0.9],['rock',2220,8380],['rock',2400,8570,0.55,1],
 ['kelp',2550,8320,0.6],['school',2260,11520],['sandbar',2400,14440,1.1,1],
 ['kelp',3360,15800],
 // Homeland to Pagepond
 ['sandbar',5350,4650],['school',8370,4460],['rock',11530,5070],
 ['kelp',11280,5130,0.6],['rock',11870,5160,0.5,1],['rock',14970,4650,0.65,1],
 ['kelp',14760,4690,0.8],['sandbar',18160,4870,1.1,1],['school',21220,5560,1,1],
 ['rock',24300,5970,1,1],['rock',23950,6050,0.55],['kelp',27600,6120],
 // Sunbob to Pagepond
 ['kelp',13170,2340],['rock',17300,3480],['rock',16960,3540,0.5],
 ['school',20170,3700],['sandbar',23280,4140],
 // Sunbob to Iceland
 ['school',7450,-4870],['rock',5590,-7150],['rock',5240,-7210,0.55],
 ['rock',5480,-10010,0.6],['kelp',5670,-9950,0.8,1],['sandbar',4410,-12710,1,1],
 ['school',3290,-14510],
 // Rosyblossom to Pagepond, over the map edge
 ['kelp',-37000,6480],['school',-39800,6240],['rock',38600,5940],
 ['kelp',38310,5960,0.6,1],['sandbar',36650,6860],
 // Rosyblossom to Booquack
 ['kelp',-22340,4950],['rock',-19920,6320],['rock',-19570,6250,0.55,1],
 ['kelp',-19610,6390,0.6],['school',-17830,8920],['sandbar',-15280,10730],
 ['rock',-12750,13150,0.65],['kelp',-12530,13180,0.8,1],['rock',-10500,15140,1,1],
 ['rock',-10160,15080,0.5],['school',-8260,17720,1,1],['sandbar',-5880,19570,1.1],
 // Pagepond to Booquack, the shore road
 ['sandbar',25050,7480],['school',22430,8800],['rock',19690,10290],
 ['rock',19340,10240,0.55],['rock',17330,12860,0.6,1],['kelp',17530,12910,0.85],
 ['sandbar',14310,14110,1.1,1],['school',11940,16300,1,1],['rock',9010,17710,1,1],
 ['kelp',8720,17730,0.6],['kelp',6650,19570],
 // Pagepond to Booquack, the outer road
 ['rock',29490,8040],['kelp',29210,8050,0.6],['school',26940,9850],
 ['rock',23900,10940,0.65],['kelp',23680,10960,0.8,1],['sandbar',21190,13120],
 ['school',18400,14030,1,1],['rock',15700,15990,1,1],['rock',16050,16060,0.55],
 ['rock',12640,17480,0.6],['kelp',12850,17520,0.8],['sandbar',9640,19070,1,1],
 // Campfire to Iceland
 ['kelp',-8820,-1180],['school',-7500,-3570],['rock',-5880,-6240],
 ['rock',-6230,-6300,0.55,1],['sandbar',-4020,-8590,1.1,1],['rock',-2090,-11020,0.65,1],
 ['kelp',-2310,-10980,0.85,1],['school',-120,-12910,1,1],
 // The wide water south of Homeland and Campfire
 ['school',-1180,6240,0.9],
 ['rock',-7420,6180],['rock',-7010,6290,0.55,1],['kelp',-7860,6240,0.7],
 ['sandbar',-11640,6480,1.1],['sandbar',-11130,6690,0.6,1],['kelp',-11480,6960,0.8],
 ['kelp',-4060,7160],['kelp',-3700,7330,0.7,1],['school',-3880,7560,0.9],
 ['rock',-15640,6240,0.9,1],['rock',-16010,6420,0.5],['kelp',-15240,6330,0.8,1],
 ['rock',-180,9340,0.9],['rock',-560,9470,0.5,1],['kelp',180,9420,0.7,1],
 ['kelp',-12330,9520,1.1],['kelp',-12760,9700,0.7,1],['rock',-11930,9700,0.55],
 ['rock',-8940,10120,1,1],['rock',-8490,10330,0.6],['rock',-9280,10420,0.5],['kelp',-8760,10620,0.7],
 ['sandbar',-3080,11240],['school',-3620,11520],['kelp',-2690,11380,0.6,1],
 ['school',-8720,13480,1.1],['kelp',-8300,13650,0.9],
 ['sandbar',-420,13420,0.95,1],['rock',-40,13560,0.5],
 ['rock',-5480,14260,0.7],['sandbar',-5040,14420,0.7,1],['kelp',-5760,14430,0.6],
 // The south-west, beyond the road from Rosyblossom to Booquack
 ['rock',-27380,7840],['rock',-26970,7960,0.6,1],['kelp',-27790,7930,0.7],
 ['sandbar',-33060,9460,1.1,1],['sandbar',-33610,9650,0.6],['rock',-32640,9700,0.5],
 ['kelp',-37420,10560],['kelp',-37060,10760,0.7,1],['school',-37300,10960],
 ['rock',-23980,10860,0.8,1],['rock',-23540,10980,0.5],['rock',-24380,11040,0.6],['kelp',-23900,11210,0.7,1],
 ['kelp',-29900,12440,1.1,1],['rock',-29480,12580,0.65],
 ['sandbar',-20240,13940],['kelp',-19860,14110,0.8],
 ['rock',-34780,14060],['rock',-35230,14180,0.6,1],['kelp',-34360,14170,0.8],
 ['school',-16980,14100,0.9,1],
 ['school',-26060,15380,1.1,1],['kelp',-25610,15560,0.9],
 ['rock',-15820,17080,0.9],['rock',-15420,17190,0.5,1],['kelp',-16200,17200,0.7,1],
 ['sandbar',-30640,17360,1.1],['rock',-30180,17560,0.5,1],
 ['rock',-21140,18420,1,1],['rock',-20700,18540,0.55],['kelp',-21560,18560,0.8],
 ['kelp',-11060,19680,0.9],['rock',-11420,19820,0.5],
 // The basin between Homeland, Pagepond and Booquack
 ['rock',6480,7620,0.9,1],['rock',6860,7760,0.5],['kelp',6120,7740,0.8],
 ['sandbar',10180,8840,1.1],['kelp',10620,9010,0.8,1],
 ['school',18140,7460,1.1,1],
 ['kelp',14640,8260],['kelp',15010,8420,0.7,1],['school',14780,8620],
 ['rock',5560,11340],['rock',5990,11460,0.6,1],['rock',5160,11520,0.5],['kelp',5780,11680,0.7],
 ['school',12480,10940,0.9],
 ['sandbar',9720,12380,0.9,1],['rock',10150,12540,0.55],
 ['kelp',6340,14860,1.1,1],['rock',6780,15000,0.65],
 // The south-east, beyond the outer road
 ['rock',30840,11260],['rock',30420,11390,0.55,1],['kelp',31260,11370,0.8],
 ['kelp',35560,12340],['kelp',35930,12500,0.7,1],['school',35700,12720],
 ['sandbar',26480,13440,1.1,1],['kelp',26040,13600,0.8],
 ['sandbar',31820,15340],['rock',31380,15480,0.5,1],
 ['rock',22040,16380,0.9,1],['rock',22460,16510,0.6],['rock',21690,16560,0.5],['kelp',22080,16720,0.7],
 ['school',27340,17080,1.1],['kelp',26900,17240,0.9,1],
 ['sandbar',33620,18760,1.1],['sandbar',33100,18930,0.6,1],['kelp',33400,19180,0.8],
 ['rock',17240,18980],['rock',17660,19110,0.5,1],['kelp',16820,19100,0.8,1],
 ['rock',23880,19020,0.8],['kelp',24260,19130,0.7],
 // North of Homeland, between the two roads to Iceland
 ['rock',-1240,-5980,0.9],['rock',-850,-5850,0.5,1],['kelp',-1620,-5860,0.7],
 ['sandbar',180,-8720],['kelp',-260,-8540,0.8,1],
 // The north-west
 ['sandbar',-30480,-6180,1.1],['sandbar',-29920,-5990,0.6,1],
 ['rock',-35960,-7040,0.9],['kelp',-36340,-6910,0.8,1],['rock',-35560,-6900,0.5,1],
 ['rock',-24640,-7260,1,1],['rock',-25080,-7130,0.55],['kelp',-24220,-7140,0.8,1],
 ['sandbar',-19280,-8060,1.1,1],['kelp',-18820,-7880,0.8],
 ['rock',-13360,-8240],['rock',-12930,-8110,0.6,1],['kelp',-13780,-8130,0.7],
 ['kelp',-9160,-11120,1.1],['school',-8720,-11380],
 ['rock',-16240,-11840,0.8,1],['rock',-15820,-11700,0.5],['rock',-16620,-11660,0.6],['kelp',-16200,-11480,0.7,1],
 ['school',-21760,-12120,1.1,1],['kelp',-22200,-11900,0.9],
 ['kelp',-28740,-10980],['kelp',-28360,-10800,0.7,1],['school',-28560,-10560],
 ['school',-38000,-10320],['rock',-33620,-12460],['rock',-33180,-12320,0.6],
 ['sandbar',-10920,-14640],['rock',-10480,-14480,0.55,1],
 ['sandbar',-26180,-15060,1,1],['kelp',-25740,-14880,0.7],
 ['rock',-17880,-16280],['rock',-18320,-16140,0.5,1],['kelp',-17460,-16170,0.8],
 ['sandbar',-32340,-16620,1.1],
 ['rock',-11880,-18200,0.8,1],['sandbar',-11380,-18010,0.6],
 ['rock',-22240,-18380,0.7],['kelp',-21860,-18260,0.8,1],
 // The north-east
 ['rock',9860,-8460],['rock',10280,-8330,0.55,1],['kelp',9440,-8340,0.7],
 ['sandbar',15480,-8120,1.1,1],['kelp',15940,-7930,0.8],
 ['rock',21860,-9180,1,1],['rock',21420,-9050,0.6],['rock',22280,-9040,0.5,1],['kelp',21880,-8820,0.7],
 ['school',24720,-5340,1.1],
 ['rock',29340,-6080,0.9],['rock',29740,-5950,0.5],['kelp',28920,-5950,0.8,1],
 ['sandbar',34820,-6460,1.1,1],['kelp',35300,-6280,0.8],
 ['kelp',26480,-9860],['school',26060,-9620,0.9,1],
 ['rock',37240,-9560,0.55],['kelp',37660,-9680],
 ['rock',31860,-10640],['rock',32300,-10510,0.55,1],['kelp',31440,-10520,0.7],
 ['kelp',12720,-11460,1.1],['kelp',13120,-11280,0.7,1],['school',12860,-11060],
 ['rock',8540,-13060,0.8,1],['rock',8920,-12930,0.5],['kelp',8160,-12950,0.7,1],
 ['sandbar',17980,-12640],['rock',18420,-12480,0.55],
 ['sandbar',24060,-13840,1.1],['sandbar',24600,-13660,0.6,1],
 ['sandbar',33280,-14240,1,1],
 ['rock',13960,-15840,0.9,1],['rock',13560,-15710,0.5],['kelp',14360,-15730,0.8],
 ['rock',28960,-15980,0.8],['rock',29360,-15850,0.6,1],['kelp',28580,-15870,0.7,1],
 ['kelp',19880,-16980,1.1,1],['school',20300,-17220],
 ['sandbar',8820,-17920,0.9],['rock',9240,-17760,0.5,1],
 ['rock',25040,-18620,0.7,1],['kelp',24660,-18500,0.8],
 // The straits between the islands
 ['sandbar',-23060,-3240],['kelp',-22640,-3060,0.7,1],['kelp',-23280,-480,0.9],
 ['rock',22740,-2460,0.8],['rock',23130,-2330,0.5,1],['kelp',22360,-2340,0.7],
 ['sandbar',22480,1120,0.9,1],
 ['rock',-39480,-3360,0.8,1],['kelp',-39860,-3230,0.7],
];
export const SEA_SPOTS=ROWS.map(([kind,x,y,size=1,flip=0],id)=>({id,kind,x,y,size,flip:Boolean(flip)}));
export function spotBox({kind,x,y,size=1}){
 const a=SEA_LIFE_ART[kind],w=a.width*size,h=a.height*size;
 return {x0:x-w*a.ax,y0:y-h*a.ay,x1:x+w*(1-a.ax),y1:y+h*(1-a.ay)};
}
