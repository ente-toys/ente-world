import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {Container,Texture,TextureSource} from 'pixi.js';
import {createSeaLife,pirateHulls,sinkFor,nudgeFor,hullReach,toChart} from '../src/rendering/pixi/sea-life.js';
import {SEA_LIFE_ART,SEA_SPOTS,spotBox} from '../src/world/sea-life-spots.js';
import {artPlaceholder} from '../src/rendering/pixi/art/art-recovery.js';
import {FLAT_POSITIONS,SEA_WIDTH} from '../src/world/flat-layout.js';
import {mapOf} from '../src/world/island-maps.js';

const flush=()=>new Promise(setImmediate);
const local=(id,x,y)=>{const m=mapOf(id),c=FLAT_POSITIONS[id];return {x:x-c.x+m.cx,y:y-c.y+m.cy};};
function harness(options={}){
  const water=new Container(),wakes=new Container({label:'Boat wakes'}),loads=[],unloads=[];water.addChild(wakes);
  let n=11;const random=()=>(n=n*16807%2147483647)/2147483647;
  const sea=createSeaLife(water,{random,unload:src=>unloads.push(src),...options,
    load:async src=>{loads.push(src);if(options.fail?.())throw Error('offline');if(options.blank?.())return artPlaceholder();return new Texture({label:src,source:new TextureSource({width:200,height:100})});}});
  const at=(id,x,y,extra={})=>{const p=local(id,x,y),boat={id:'me',occupant:'duck',travel:570,turn:Math.PI/2,...p,...extra.boat};
    return {islandId:id,sailing:true,player:boat,boats:[boat],camera:{x:p.x,y:p.y-90},halfWidth:750,halfHeight:500,...extra};};
  const shown=()=>sea.layer.children.flatMap(g=>g.children).filter(s=>s.visible&&s.texture?.label);
  return {water,sea,loads,unloads,at,shown};
}
const rock=SEA_SPOTS.find(s=>s.kind==='rock'&&s.size===1);

test('nothing loads until sailing starts, then each texture loads once and lies under wakes and boats',async()=>{
  const {water,sea,loads,unloads,at,shown}=harness();
  assert.equal(water.children[0],sea.layer);
  sea.update();sea.update({boats:[],t:1});sea.update({...at('home',0,5000),sailing:false,t:1.1});await flush();
  assert.equal(loads.length,0);assert.equal(sea.layer.visible,false);
  for(let k=0;k<5;k++)sea.update({...at('home',rock.x-300,rock.y-350),t:2+k*.1});
  assert.deepEqual([...loads].sort(),Object.values(SEA_LIFE_ART).map(a=>a.src).sort());
  await flush();for(let t=3;t<5;t+=.05)sea.update({...at('home',rock.x-300,rock.y-350),t});
  assert.equal(loads.length,8);assert.equal(sea.layer.alpha,1);assert.ok(shown().some(s=>s.texture.label.includes('rock-islet')));
  // on the globe at once, on foot after a short fade
  sea.update({...at('home',rock.x-300,rock.y-350),globe:true,sailing:false,t:5.1});assert.equal(sea.layer.visible,false);assert.equal(sea.stats.active,0);
  for(let t=5.2;t<6.5;t+=.05)sea.update({...at('home',rock.x-300,rock.y-350),t});assert.equal(sea.layer.visible,true);
  for(let t=6.5;t<7.6;t+=.05)sea.update({...at('home',rock.x-300,rock.y-350),sailing:false,t});assert.equal(sea.layer.visible,false);
  sea.dispose();sea.dispose();assert.equal(unloads.length,8);assert.equal(water.children.length,1);assert.equal(sea.layer.destroyed,true);
  sea.update({...at('home',0,5000),t:9});
});
test('leaving during the load, or a failed load, frees what arrived and can try again',async()=>{
  const early=harness();early.sea.update({...early.at('home',0,5000),t:1});early.sea.dispose();await flush();assert.equal(early.unloads.length,8);
  let down=true;const late=harness({fail:()=>down&&late.loads.length===3});
  late.sea.update({...late.at('home',0,5000),t:1});await flush();assert.equal(late.sea.state,'idle');assert.equal(late.unloads.length,7);
  down=false;late.sea.update({...late.at('home',0,5000),t:2});assert.equal(late.sea.state,'idle');
  late.sea.update({...late.at('home',0,5000),t:12});await flush();assert.equal(late.sea.state,'ready');late.sea.dispose();
});
test('a drawing that timed out and came back blank counts as failed, so the sea fills once the connection is back',async()=>{
  let down=true;const {sea,at,unloads}=harness({blank:()=>down});
  sea.update({...at('home',0,5000),t:1});await flush();assert.equal(sea.state,'idle');assert.equal(unloads.length,8);
  down=false;sea.update({...at('home',0,5000),t:12});await flush();assert.equal(sea.state,'ready');sea.dispose();
});
test('a change of island and the map edge leave every piece exactly where it was on screen',async()=>{
  const placed=(h,args)=>{h.sea.update(args);return h.shown().map(s=>[s.texture.label,Math.round((s.x-args.camera.x)*10)/10,Math.round((s.y-args.camera.y)*10)/10,s.alpha.toFixed(3)]).sort();};
  for(const [x,y,ids]of [[rock.x-200,rock.y-380,['home','sunset','isle-55']],[39990,5700,['isle-251','sunset']],[-1500,23600,['isle-249','home']],[2400,-16100,['isle-55','home']]]){
    const h=harness();h.sea.update({...h.at(ids[0],x,y),t:1});await flush();
    let t=1;for(;t<4;t+=.05)h.sea.update({...h.at(ids[0],x,y),t});
    const before=placed(h,{...h.at(ids[0],x,y),t});assert.ok(before.length>4);
    for(const id of ids.slice(1))assert.deepEqual(placed(h,{...h.at(id,x,y),t}),before,id);
    // the same water one full lap round the world
    assert.deepEqual(placed(h,{...h.at(ids[0],x+SEA_WIDTH,y),t}),before,'lap');
    h.sea.dispose();
  }
  const p=toChart('home',39999,100,local('home',-39999,100));assert.ok(Math.abs(p.x-local('home',-40001,100).x)<1e-6);
});
test('sailing is smooth, culled and pooled: no piece appears inside the view and few sprites are ever made',async()=>{
  const h=harness(),{sea}=h;let peak=0;sea.update({...h.at('home',2000,4075),t:0});await flush();
  const known=new Set();
  for(let k=0;k<2600;k++){
    const t=1+k*.02,x=2000+k*11.4,y=4075+k*.79;sea.update({...h.at('home',x,y),t});
    peak=Math.max(peak,sea.stats.sprites);
    for(const s of h.shown())if(!s.texture.label.includes('kelp'))assert.equal(s.skew.x,0,'a sprite used for kelp before stands straight again');assert.ok(sea.stats.active<=8);
    const camera=local('home',x,y-90),now=new Set();
    for(const s of h.shown())if(/rock|sandbar|buoy|kelp|school/.test(s.texture.label)){
      now.add(s);if(k>60&&!known.has(s))assert.ok(Math.abs(s.x-camera.x)>600||Math.abs(s.y-camera.y)>420,`${s.texture.label} popped in`);
    }
    known.clear();for(const s of now)known.add(s);
  }
  // up to 15 wave lines, 11 small fish and what is in view of the placed pieces; sea-life-voyage.test.mjs holds the phone to 48
  assert.ok(peak<=34,`${peak} sprites`);sea.dispose();
});
test('a rock sinks and a buoy moves aside before a boat steered by hand can touch them',()=>{
  const box=spotBox(rock);
  for(const turn of [0,Math.PI/4,Math.PI/2,Math.PI]){
    assert.equal(sinkFor(box,{x:rock.x,y:rock.y-20,turn}),1);
    assert.equal(sinkFor(box,{x:box.x1+hullReach(turn).x,y:rock.y,turn}),1);
    assert.equal(sinkFor(box,{x:rock.x+900,y:rock.y,turn}),0);
    for(let a=0;a<6.3;a+=.3)for(const d of [0,40,90,140]){
      const boat={x:Math.cos(a)*d,y:Math.sin(a)*d,turn},n=nudgeFor({x:0,y:0},boat),r=hullReach(turn);
      assert.ok(Math.hypot((n.x-boat.x)/(r.x+69),(n.y-boat.y)/(r.y+69))>=1||Math.hypot(boat.x/(r.x+70),boat.y/(r.y+70))>=1);
    }
  }
});
test('at full speed no hull ever runs over a buoy or a rock that still stands proud',async()=>{
  const {cx,cy}=mapOf('home');
  for(const kind of ['rock','red'])for(const turn of [0,.4,.8,1.2,Math.PI/2,2.4,Math.PI])for(const off of [0,15,40,80,120]){
    const spot={id:1,kind,x:0,y:9000,size:1,flip:false},box=spotBox(spot),box0=(box.y1-box.y0)/100,h=harness({spots:[spot],open:()=>false}),r=hullReach(turn),fx=Math.sin(turn),fy=Math.cos(turn);let met=0;
    for(let k=0;k<240;k++){
      const s=-900+k*9.5,x=off*fy+fx*s,y=9000-off*fx+fy*s;h.sea.update({...h.at('home',x,y,{boat:{turn}}),t:k/60});if(k<2)await flush();
      const sprite=h.shown().find(s=>/rock|buoy/.test(s.texture.label));if(!sprite)continue;
      if(kind==='red')assert.ok(Math.hypot((sprite.x-cx-x)/r.x,(sprite.y-cy-y)/r.y)>1,`buoy under a hull, turn ${turn} off ${off}`);
      else if(Math.hypot(Math.max(0,box.x0-x,x-box.x1)/r.x,Math.max(0,box.y0-y,y-box.y1)/r.y)<=1){met++;assert.ok(sprite.alpha<.55&&sprite.scale.y<.72*box0,`rock at ${sprite.alpha} under a hull, turn ${turn} off ${off}`);}
    }
    if(kind==='rock')assert.ok(met>10);h.sea.dispose();
  }
});
test('rocks make way for a pirate ship in sight, and only for one in sight',async()=>{
  const root={x:5,y:6,visible:true};
  assert.deepEqual(pirateHulls({entries:[{root},{root:{x:1,y:1,visible:false}}]}),[{x:5,y:6,turn:Math.PI/2}]);assert.deepEqual(pirateHulls(null),[]);
  const h=harness(),args=h.at('home',rock.x-300,rock.y-350),p=local('home',rock.x,rock.y);h.sea.update({...args,t:0});await flush();
  const alpha=obstacles=>{for(let k=0;k<80;k++)h.sea.update({...args,obstacles,t:t+=.05});return h.shown().find(s=>s.texture.label.includes('rock')&&Math.abs(s.x-p.x)<1).alpha;};let t=1;
  assert.ok(alpha([])>.99);assert.ok(alpha([{...p,turn:Math.PI/2}])<.45);assert.ok(alpha([])>.99);h.sea.dispose();
});
test('a passing boat rocks a buoy, fish leap clear of the hull, and open water never stays empty',async()=>{
  const red=SEA_SPOTS.find(s=>s.kind==='red'&&s.y===5000),h=harness();h.sea.update({...h.at('home',red.x-240,red.y),t:0});await flush();
  const swing=travel=>{let most=0;for(let k=0;k<200;k++){t+=.02;h.sea.update({...h.at('home',red.x-240,red.y,{boat:{travel}}),t});const s=h.shown().find(s=>s.texture.label.includes('buoy-red'));most=Math.max(most,Math.abs(s.rotation));}return most;};
  let t=1;const calm=swing(0),busy=swing(570);assert.ok(busy>calm*1.8,`${calm} ${busy}`);h.sea.dispose();
  // far from every marked crossing
  const g=harness();g.sea.update({...g.at('home',-30000,-14000),t:0});await flush();let leaps=0,was=false,company=0;
  for(let k=0;k<3000;k++){
    const x=-30000+k*11.4,a=g.at('home',x,-14000,{boat:{turn:Math.PI/2}});g.sea.update({...a,t:1+k*.02});
    const {leaping}=g.sea.stats;if(leaping&&!was)leaps++;was=leaping;if(g.sea.stats.company.length)company++;
    if(leaping)for(const s of g.shown())if(s.texture.label.includes('fish-jump'))assert.ok(Math.hypot(s.x-a.player.x,s.y-a.player.y)>60);
  }
  assert.ok(leaps>=3&&leaps<=8,`${leaps} leaps in a minute`);assert.ok(company>1000,`${company} of 3000 frames with company`);g.sea.dispose();
});
test('wave lines are long and bright, two or three together',async()=>{
  const h=harness();h.sea.update({...h.at('home',-6000,7600),t:0});await flush();
  const art=SEA_LIFE_ART.wave;let frames=0,clear=0,lines=0;
  for(let k=1;k<1500;k++){
    const a=h.at('home',-6000,7600+k*11.4,{boat:{turn:0}});h.sea.update({...a,t:k*.02});if(k<100)continue;
    const all=h.shown().filter(s=>s.texture.label===art.src),wide=s=>Math.abs(s.scale.x)*s.texture.width,near=all.filter(s=>Math.abs(s.x-a.camera.x)<750&&Math.abs(s.y-a.camera.y)<500);
    frames++;lines=Math.max(lines,all.length);
    if(near.filter(s=>s.alpha>.8&&wide(s)>340).length>=1&&near.filter(s=>s.alpha>.7).length>=3)clear++;
    for(const s of all)assert.ok(wide(s)<art.width*2.3&&wide(s)>art.width*.6);
  }
  assert.ok(clear/frames>.85,`${clear} of ${frames} frames show a good swell`);assert.ok(lines<=15,`${lines} lines`);h.sea.dispose();
});
test('reduced motion shows the same sea standing still',async()=>{
  const h=harness(),args={...h.at('home',rock.x-300,rock.y-370),reduced:true};h.sea.update({...args,t:0});await flush();
  for(let k=0;k<20;k++)h.sea.update({...args,t:1+k*.05});
  const still=()=>h.shown().map(s=>[s.texture.label,s.x,s.y,s.rotation,s.skew.x,s.alpha,s.scale.x]);
  const before=still();assert.ok(before.length>5);
  for(let k=0;k<900;k++){h.sea.update({...args,t:3+k*.05});assert.equal(h.sea.stats.leaping,false);}
  assert.deepEqual(still(),before);h.sea.dispose();
});
test('the engine keeps the sea off the globe and out of the island copies it draws again',()=>{
  const engine=readFileSync(new URL('../src/rendering/pixi/engine.js',import.meta.url),'utf8');
  assert.match(engine,/const hide=\[[^\n]*this\.travelView\?\.sea\.layer/);
  assert.match(engine,/globe:this\.globeOpen\|\|this\.globeT>\.001/);
});
