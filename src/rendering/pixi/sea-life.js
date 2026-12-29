import {Assets,Container,Graphics,Rectangle,Sprite,Texture} from 'pixi.js';
import {canSail,near,SAIL_SPEED} from '../../gameplay/islands.js';
import {FLAT_POSITIONS,nearestSeaImage} from '../../world/flat-layout.js';
import {mapOf} from '../../world/island-maps.js';
import {seaCentreY} from '../../world/rigid.js';
import {seaPosition} from '../../world/sphere-coordinates.js';
import {SEA_LIFE_ART,SEA_SPOTS,spotBox} from '../../world/sea-life-spots.js';
import {PALETTE} from '../shared/palette.js';
import {ART_TEXTURE} from './art/art-texture.js';
import {isArtPlaceholder} from './art/art-recovery.js';
import {createBird} from './environment/birds.js';

// Pictures only. Every position here is kept on the one flat sea chart and turned into the drawn island's
// frame each frame, so neither a change of island nor the map edge can move a piece.
const PAD=140, REFRESH=300, FADE=.6;
export const DRIFT=170;
const SUNK=.42, LOW=.5, BANK=.66, KELP=.9;
const CLEAR=230, LEAP_GAP=[7,12], LEAP_TIME=1.05, LEAP_REST=.42, STAY=20, RING_TIME=.9, RINGS=12;
// Life that follows the boat. A beat is counted in seconds at full sail from the last thing that came into view.
// It runs slower when the boat rests, and slower again beside a shore, which has plenty to look at already.
// A faint sight does not start the count again, it only sets it back to HOLD of a beat.
const BEAT=[3.8,5.4], HOLD=.7, RESTING=.35, ASHORE=.55, TOGETHER=3, MARGIN=40;
// how many, how big, how fast (units a second) and how far apart, along the course and across it
export const GUESTS={
 fry:{count:[8,11],size:[.95,1.2],speed:[180,240],apart:[86,50]},
 shoal:{count:[5,7],size:[1.35,1.75],speed:[120,180],apart:[134,76]},
 pair:{count:[2,3],size:[2,2.4],speed:[90,140],apart:[190,104]},
 leapers:{count:[2,3],size:[1,1.25],speed:[230,300],apart:[130,76]},
 gulls:{count:[2,3],size:[1.5,1.75],speed:[330,400],apart:[108,116]},
};
const CAST=['shoal','gulls','leapers','fry','gulls','pair','leapers','shoal'], STILL_CAST=['shoal','pair','fry'];
// Single fish are cut out of the school picture: left, top, width and height as shares of it.
const FISH=[[0,.2,.236,.265],[.312,.565,.264,.28],[.758,.183,.242,.28],[.244,0,.24,.222]];
// A swell is a long line with shorter ones beside it: across, down, size.
const SWELLS=[[[0,0,1],[150,62,.62]],[[0,0,1],[-170,54,.66],[120,96,.46]],[[0,0,1],[-120,-58,.55]],[[0,0,1],[190,-48,.5],[-150,60,.6]]];
// How far a swell reaches from its middle at size 1, shorter lines included, and the slide it makes while it lives.
const SWELL_REACH=SWELLS.map(set=>({x:Math.max(...set.map(([x,,s])=>Math.abs(x)+SEA_LIFE_ART.wave.width/2*s)),y:Math.max(...set.map(([,y,s])=>Math.abs(y)+SEA_LIFE_ART.wave.height*.85*s))}));
const SLIDE=110, APART=[150,90];
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)), smooth=u=>u*u*(3-2*u);
const phase=id=>(id*2.399963)%(Math.PI*2);

export function toChart(islandId,x,y,reference){
 const m=mapOf(islandId),c=FLAT_POSITIONS[islandId];
 return nearestSeaImage(x-c.x+m.cx,y-c.y+m.cy,reference,seaCentreY(islandId));
}
// Half the room a boat takes up on screen, by heading: long side-on, short head-on.
export const hullReach=turn=>({x:45+80*Math.abs(Math.sin(turn??Math.PI)),y:50+30*Math.abs(Math.cos(turn??Math.PI))});
const boxAt=(spot,at)=>{const b=spotBox(spot);return {x0:at.x+b.x0-spot.x,x1:at.x+b.x1-spot.x,y0:at.y+b.y0-spot.y,y1:at.y+b.y1-spot.y};};
// A boat steered by hand can go anywhere, so a rock slips under water before a hull reaches it: 0 proud, 1 sunk.
export function sinkFor(box,boat){
 const r=hullReach(boat.turn);
 const dx=Math.max(0,box.x0-boat.x,boat.x-box.x1)/r.x,dy=Math.max(0,box.y0-boat.y,boat.y-box.y1)/r.y;
 return smooth(clamp((1.6-Math.hypot(dx,dy))/.5,0,1));
}
// Buoys float, so a hull that would touch one pushes it off to the side it is already on, never along in front.
export function nudgeFor(at,boat,was=null){
 const r=hullReach(boat.turn),rx=r.x+70,ry=r.y+70,dx=at.x-boat.x,dy=at.y-boat.y,d=Math.hypot(dx/rx,dy/ry);
 if(d>=1)return {x:0,y:0};
 let sx=Math.cos(boat.turn??Math.PI),sy=-Math.sin(boat.turn??Math.PI);
 // met dead centre, it keeps to the side it has already started for
 const across=dx*sx+dy*sy,begun=was?was.x*sx+was.y*sy:0;
 if((Math.abs(begun)>1&&Math.abs(across)<30?begun:across)<0){sx=-sx;sy=-sy;}
 // how far to slide sideways until the buoy is on the edge of the hull's oval
 const a=(sx/rx)**2+(sy/ry)**2,b=dx*sx/rx**2+dy*sy/ry**2,push=(Math.sqrt(b*b+a*(1-d*d))-b)/a;
 return {x:sx*push,y:sy*push};
}
// The wandering pirate ships are pictures too; rocks make way for the ones in sight.
export const pirateHulls=view=>(view?.entries??[]).filter(e=>e.root.visible).map(({root})=>({x:root.x,y:root.y,turn:Math.PI/2}));
export function schoolPose(id,t,reduced){
 const a=phase(id)+(reduced?0:t*.21),face=reduced?1:clamp(Math.cos(a)*8,-1,1);
 // The fish are drawn facing left. At each end of their beat they sink out of sight for a moment and come back the other way.
 return {x:Math.sin(a)*DRIFT,y:Math.sin(a*2+1)*22,face:-face||.01,depth:smooth(Math.min(1,Math.max(0,Math.abs(face)*1.5-.35)))};
}

export function createSeaLife(water,{
 load=src=>Assets.load({src,data:{resolution:2,...ART_TEXTURE}}),unload=src=>Assets.unload(src).catch(()=>{}),
 random=Math.random,open=canSail,spots=SEA_SPOTS,air=null,
}={}){
 const layer=new Container({label:'Open sea life',eventMode:'none'}),below=new Container(),surface=new Container(),above=new Container(),leaps=new Container();
 // under water, then the wave lines, then what stands out of the water, then what leaps over it
 layer.addChild(below,surface,above,leaps);layer.visible=false;layer.alpha=0;water.addChildAt(layer,0);
 const textures=new Map(),cuts=[],taken=[],free=[],active=new Map();
 const waves=[],rings=[],guests=[],birds=[],hand=[];
 let state='idle',retryAt=0,disposed=false,last=null,candidates=[],refreshed=null,camera0=null,nextLeap=0,serial=0;
 let opened=0,quiet=0,beat=BEAT[0],pace=0,next=null,tries=0,shoreAt=0,ashore=false,lastKind=null;
 const between=([a,b])=>a+random()*(b-a), whole=([a,b])=>Math.floor(a+random()*(b-a+1));

 const start=t=>{
  if(state!=='idle'||t<retryAt)return;
  state='loading';
  const kinds=Object.entries(SEA_LIFE_ART);
  Promise.allSettled(kinds.map(([,art])=>load(art.src))).then(results=>{
   results.forEach((r,i)=>{if(r.status==='fulfilled')taken.push(kinds[i][1].src);});
   const failed=results.some(r=>r.status==='rejected'||isArtPlaceholder(r.value));
   if(disposed||failed){for(const src of taken.splice(0))unload(src);state='idle';retryAt=(last??0)+10;return;}
   results.forEach((r,i)=>textures.set(kinds[i][0],r.value));
   const school=textures.get('school'),{width,height}=school;
   for(const [x,y,w,h]of FISH)cuts.push(new Texture({source:school.source,frame:new Rectangle(x*width,y*height,w*width,h*height),label:school.label?school.label+'#one':undefined}));
   state='ready';
  });
 };
 const borrow=(kind,parent)=>{
  const sprite=free.pop()??new Sprite(),art=SEA_LIFE_ART[kind];
  sprite.texture=textures.get(kind);sprite.anchor.set(art.ax,art.ay);
  sprite.rotation=0;sprite.skew.set(0);sprite.alpha=1;sprite.visible=true;sprite.label='';parent.addChild(sprite);
  return sprite;
 };
 const give=sprite=>{sprite.visible=false;sprite.removeFromParent();free.push(sprite);};
 const scaled=(sprite,kind,size=1,mirror=1,squash=1)=>{const art=SEA_LIFE_ART[kind];sprite.scale.set(art.width/sprite.texture.width*size*mirror,art.height/sprite.texture.height*size*squash);};
 const part=g=>{for(const m of g.members)if(m.bird)m.bird.root.visible=m.bird.used=false;else give(m.sprite);g.members.length=0;};
 const clear=()=>{
  for(const e of active.values())give(e.sprite);active.clear();
  for(const w of waves)w.lines.forEach(give);waves.length=0;
  guests.forEach(part);guests.length=0;
  for(const r of rings)r.node.visible=false;
  refreshed=null;camera0=null;quiet=0;pace=0;next=null;nextLeap=0;
 };
 const ring=(x,y,t,size)=>{
  let r=rings.find(r=>!r.node.visible);
  if(!r){
   if(rings.length>=RINGS)return;
   const node=new Graphics().ellipse(0,0,44,15).stroke({color:PALETTE.cream,width:5}).ellipse(0,0,24,8).stroke({color:PALETTE.cream,width:4});
   leaps.addChild(node);rings.push(r={node});
  }
  Object.assign(r,{x,y,born:t,size});r.node.visible=true;
 };

 // Company comes in from outside the view, and in a bay it cannot get out of it dives after STAY seconds. `rel` is how it moves across the screen; stepping back along that from a
 // point inside the view finds the spot just past the edge from which it is certain to pass that point.
 function invite(kind,{t,reduced,player,camera,islandId,halfWidth,halfHeight,inWater,place}){
  const {count,size,speed,apart}=GUESTS[kind],n=whole(count),bird=kind==='gulls',heading=player.turn??0;
  const under=pace>60,ahead={x:Math.sin(heading),y:Math.cos(heading)};
  let vx=0,vy=0;
  if(bird){
   const a=under?heading+(random()<.5?-1:1)*(.22+random()*.4):random()*Math.PI*2,v=between(speed)*(under?1:.7);
   vx=Math.sin(a)*v;vy=Math.cos(a)*v;
  }else if(!reduced){
   // fish are drawn from the side, so they swim mostly across, and as a rule the way the boat is going
   const keep=under&&Math.abs(ahead.x)>.3&&random()<.8,dir=keep?Math.sign(ahead.x):random()<.5?-1:1;
   const steep=kind==='leapers'?.5:.95,slope=(.06+random()*(under?.12+Math.abs(ahead.y)*steep:.36))*(under&&random()<.85?Math.sign(ahead.y)||1:random()<.5?-1:1);
   // a passing boat gets them going, so they keep it company for a while
   const v=between(speed)*(under?1.45:1);
   vx=dir*v*Math.cos(slope);vy=v*Math.sin(slope);
  }
  const rx=vx-(under?ahead.x*pace:0),ry=vy-(under?ahead.y*pace:0),r=Math.hypot(rx,ry);
  if(r<(under?240:40))return null;   // keeping pace just out of sight is no company
  const ux=rx/r,uy=ry/r,long=Math.hypot(vx,vy),dir=vx<0?-1:1,tx=long?vx/long:dir,ty=long?vy/long:0;
  // where each one keeps in the group: gulls in a loose V, fish in ragged rows behind the first
  const members=Array.from({length:n},(_,i)=>{
   const row=Math.ceil(i/2),side=i%2?1:-1,j=(random()-.5)*(bird?.5:.3),k=(random()-.5)*(bird?.6:.4);
   if(kind==='leapers')return {ox:-dir*i*apart[0]*(1+j*.5),oy:(i%2?1:-1)*apart[1]*(.5+k*.3)};
   const column=Math.ceil(i/3),lane=i?[0,1,-1][i%3]:0;
   const back=(bird?row*(1+j*.4):column+j*.8+(lane?.35:0))*apart[0],off=(bird?side*row*(1+k*.3):lane+k*.7)*apart[1];
   return {ox:-tx*back-ty*off,oy:-ty*back+tx*off};
  });
  const mx=(Math.max(...members.map(m=>m.ox))+Math.min(...members.map(m=>m.ox)))/2,my=(Math.max(...members.map(m=>m.oy))+Math.min(...members.map(m=>m.oy)))/2;
  for(const m of members){m.ox-=mx;m.oy-=my;}
  const ex=Math.max(...members.map(m=>Math.abs(m.ox)))+75,ey=Math.max(...members.map(m=>Math.abs(m.oy)))+(kind==='leapers'?150:60);
  const q={x:(random()*2-1)*halfWidth*.72,y:(random()*2-1)*halfHeight*.66};
  // gulls and leaping fish keep to one side of the boat, every one of them; fish under water may pass below it
  const room=bird?165:kind==='leapers'?225:0,bx=player.x-camera.x-q.x,by=player.y-camera.y-q.y;
  if(room&&members.some(m=>Math.abs((bx-m.ox)*uy-(by-m.oy)*ux)<room))return null;
  const upTo=(X,Y)=>Math.min(Math.abs(ux)>.01?(X+Math.sign(ux)*q.x)/Math.abs(ux):Infinity,Math.abs(uy)>.01?(Y+Math.sign(uy)*q.y)/Math.abs(uy):Infinity);
  const back=upTo(halfWidth+ex+MARGIN,halfHeight+ey+MARGIN);
  if(under&&(back-upTo(halfWidth,halfHeight))/r>1.3)return null;   // a long way round: it would be late
  const p={x:camera.x+q.x-ux*back,y:camera.y+q.y-uy*back};
  if(!bird)for(const s of [0,1.6,3.2,4.8]){
   const w={x:p.x+vx*s,y:p.y+vy*s};
   if(!inWater(w,Math.max(170,Math.min(ex,260))))return null;
   for(const spot of candidates){
    if(spot.kind==='kelp'||spot.kind==='school')continue;
    const at=place(spot.x,spot.y);if(Math.abs(at.x-w.x)<ex+230*spot.size&&Math.abs(at.y-w.y)<ey+130*spot.size)return null;
   }
  }
  return join(kind,p,{vx,vy},members,{t,islandId,size,ex,ey});
 }
 // Places and speeds are kept on the chart, like everything else here.
 function join(kind,p,v,members,{t,islandId,size,ex=0,ey=0,once=false}){
  const at=seaPosition(islandId,p),to=seaPosition(islandId,{x:p.x+v.vx*.1,y:p.y+v.vy*.1});
  let vx=(to.x-at.x)*10,vy=(to.y-at.y)*10;if(Math.hypot(vx-v.vx,vy-v.vy)>900||Math.hypot(vx,vy)>900){vx=v.vx;vy=v.vy;}
  const flip=Math.abs(vy-v.vy)>1?-1:1,label=(once?'leap-':'guest-'+kind+'-')+(++serial);
  const g={kind,label,x:at.x,y:at.y,vx,vy,tx:vx,ty:vy,ex,ey,born:t,once,seen:false,check:t+.5,face:Math.sign(v.vx)||1,members};
  members.forEach((m,i)=>{
   m.oy*=flip;m.a=random()*Math.PI*2;m.size=between(size);m.fx=m.fy=m.side=0;
   if(kind==='gulls'){
    m.bird=birds.find(b=>!b.used);
    if(!m.bird){m.bird=createBird(0);m.bird.root.eventMode='none';(air??leaps).addChild(m.bird.root);birds.push(m.bird);}
    m.bird.used=true;m.bird.root.visible=true;m.bird.root.label=label;m.bird.root.zIndex=1e6;
   }else{
    m.sprite=borrow(kind==='leapers'?'jump':'school',kind==='leapers'?leaps:below);m.sprite.label=label;
    if(kind==='leapers'){m.sprite.visible=false;m.wait=m.wait??i*.36;m.hop=-1;}
    else{m.cut=Math.floor(random()*FISH.length);m.sprite.texture=cuts[m.cut];m.sprite.anchor.set(.5);}
   }
  });
  guests.push(g);return g;
 }
 function update({boats=[],obstacles=[],t=0,reduced=false,player=null,camera=null,islandId=null,sailing=false,globe=false,halfWidth=750,halfHeight=500}={}){
  if(disposed)return;
  const dt=clamp(last===null?0:t-last,0,.1);last=t;
  const on=Boolean(sailing&&player&&camera&&islandId);
  if(on)start(t);
  if(state!=='ready'){layer.visible=false;return;}
  if(!camera||!islandId)layer.alpha=0;
  else layer.alpha=clamp(layer.alpha+(on?1:-1)*(reduced?1:dt/FADE),0,1);
  if(globe||(!layer.alpha&&!on)){
   layer.alpha=0;if(layer.visible){layer.visible=false;clear();}return;}
  if(!layer.visible){layer.visible=true;opened=t;}

  const heading=player?.turn??0,ahead={x:Math.sin(heading),y:Math.cos(heading)};
  const here=seaPosition(islandId,camera),place=(x,y)=>toChart(islandId,x,y,camera);
  const inView=(p,w,h,pad=0)=>Math.abs(p.x-camera.x)<halfWidth+w/2+pad&&Math.abs(p.y-camera.y)<halfHeight+h/2+pad;
  const inWater=(p,radius)=>open(p.x,p.y,islandId,radius);
  // in view now and still there a good second later, for a thing moving at vx, vy while the boat sails on
  const stays=(p,vx=0,vy=0)=>inView(p,0,0,-60)&&inView({x:p.x+(vx-ahead.x*pace)*1.25,y:p.y+(vy-ahead.y*pace)*1.25},0,0,-60);
  // Way made, measured on the chart so that a change of island adds nothing.
  if(camera0&&dt){
   const step=Math.hypot(here.x-camera0.x,here.y-camera0.y);
   if(step<400){
    pace+=(step/dt-pace)*(1-Math.exp(-dt*6));
    quiet+=Math.max(step/SAIL_SPEED,reduced?0:dt*RESTING)*(ashore?ASHORE:1);
   }
  }
  camera0=here;
  if(t>=shoreAt||t<shoreAt-1){shoreAt=t+.3;ashore=!inWater(camera,Math.min(halfWidth,halfHeight)*.85);}

  const reach=Math.hypot(halfWidth,halfHeight)+900;
  if(!refreshed||refreshed.reach<reach||Math.hypot(here.x-refreshed.x,here.y-refreshed.y)>REFRESH){
   refreshed={x:here.x,y:here.y,reach:reach+200};
   candidates=spots.filter(s=>{const p=place(s.x,s.y);return Math.hypot(p.x-camera.x,p.y-camera.y)<reach+REFRESH+200;});
   const ids=new Set(candidates.map(s=>s.id));
   for(const [id,e]of active)if(!ids.has(id)){give(e.sprite);active.delete(id);}
  }
  for(const spot of candidates){
   const {id,kind,size}=spot,art=SEA_LIFE_ART[kind],p=place(spot.x,spot.y),box=boxAt(spot,p);
   const cx=(box.x0+box.x1)/2,cy=(box.y0+box.y1)/2,shown=inView({x:cx,y:cy},art.width*size,art.height*size,kind==='school'?DRIFT+PAD:PAD);
   let e=active.get(id);
   if(!shown){if(e){give(e.sprite);active.delete(id);}continue;}
   if(!e){
    e={sprite:borrow(kind,kind==='rock'||kind==='red'||kind==='yellow'?above:below),sink:0,rock:0,x:0,y:0,solid:kind!=='school'&&kind!=='kelp'};
    e.sprite.label='spot-'+id;active.set(id,e);
   }
   const {sprite}=e,mirror=spot.flip?-1:1;
   // company only if it will be in view for a good second, not when it just clips a corner; kelp is a faint sight
   const drift=kind==='school'?schoolPose(id,t,reduced):{x:0,y:0,depth:1};
   if(!e.seen&&drift.depth>.5&&stays({x:cx+drift.x,y:cy+drift.y})){e.seen=true;quiet=kind==='kelp'?Math.min(quiet,beat*HOLD):0;}
   if(kind==='school'){
    sprite.position.set(p.x+drift.x,p.y+drift.y);sprite.alpha=drift.depth;scaled(sprite,kind,size,drift.face);continue;
   }
   if(kind==='kelp'){
    sprite.position.set(p.x,p.y);sprite.alpha=KELP;scaled(sprite,kind,size,mirror);
    sprite.skew.x=reduced?0:Math.sin(t*.7+phase(id))*.05;continue;
   }
   if(kind==='sandbar'){sprite.position.set(p.x,p.y);sprite.alpha=BANK;scaled(sprite,kind,size,mirror);continue;}
   if(kind==='rock'){
    let sink=0;
    for(const b of boats){
     const turn=b.turn??Math.PI;
     sink=Math.max(sink,sinkFor(box,b));
     // under way, look a moment ahead so the rock is down by the time the bow arrives
     if(b.occupant&&(b.travel??0)>1)for(const s of [.17,.34])sink=Math.max(sink,sinkFor(box,{x:b.x+Math.sin(turn)*SAIL_SPEED*s,y:b.y+Math.cos(turn)*SAIL_SPEED*s,turn}));
    }
    for(const b of obstacles)sink=Math.max(sink,sinkFor(box,b));
    e.sink=reduced?sink:e.sink+(sink-e.sink)*(1-Math.exp(-dt*(sink>e.sink?11:4)));
    // settled down flat, it reads as a low sandbank under the hull rather than a ghost of a rock
    sprite.position.set(p.x,p.y-e.sink*4);sprite.alpha=1-(1-SUNK)*e.sink;scaled(sprite,kind,size,mirror,1-(1-LOW)*e.sink);continue;
   }
   // Buoys: a slow bob, a livelier rock in a passing boat's wake, and a shove when a hull reaches them.
   let wake=0,nx=0,ny=0;
   for(const b of boats){
    const d=Math.hypot(b.x-p.x,b.y-p.y);
    if(d>520)continue;
    if(b.occupant&&(b.travel??0)>1)wake=Math.max(wake,clamp((480-d)/260,0,1));
    const n=nudgeFor(p,b,e);nx+=n.x;ny+=n.y;
   }
   const ease=1-Math.exp(-dt*(nx||ny?14:3));   // out of the way fast, back slowly
   e.x+=(nx-e.x)*(reduced?1:ease);e.y+=(ny-e.y)*(reduced?1:ease);
   e.rock+=(wake-e.rock)*(1-Math.exp(-dt*(wake>e.rock?4:.8)));
   const a=phase(id);
   sprite.position.set(p.x+e.x,p.y+e.y+(reduced?0:Math.sin(t*1.5+a)*4));scaled(sprite,kind,size);
   sprite.rotation=reduced?0:Math.sin(t*1.1+a)*.045+Math.sin(t*4.4+a)*.19*e.rock;
  }

  // The sea is never empty for long, whatever the heading: a shoal, leaping fish or a few gulls pass by.
  const scene={t,reduced,player,camera,islandId,halfWidth,halfHeight,inWater,place};
  for(let go=3;go-->0&&on&&dt&&quiet>beat&&guests.filter(g=>!g.once).length<TOGETHER&&!guests.some(g=>!g.once&&!g.seen);){
   if(!next){
    const cast=reduced?STILL_CAST:CAST;
    if(!hand.length)hand.push(...cast.map(k=>[random(),k]).sort((a,b)=>a[0]-b[0]).map(([,k])=>k));
    // a new hand never opens with what has just been
    const at=hand.findIndex(k=>k!==lastKind&&cast.includes(k));next=hand.splice(Math.max(0,at),1)[0];tries=0;
    if(!cast.includes(next))next=cast[0];
   }
   if(invite(next,scene)){lastKind=next;next=null;}
   else if(++tries>8)next=!reduced&&lastKind!=='gulls'?'gulls':null;   // no room for fish here: the air is always free
  }
  // Now and then a fish or two leaps beside your own boat, never through a hull.
  const hulls=[...boats.map(b=>({x:b.x,y:b.y,vx:b.occupant&&(b.travel??0)>1?Math.sin(b.turn??Math.PI)*b.travel:0,vy:b.occupant&&(b.travel??0)>1?Math.cos(b.turn??Math.PI)*b.travel:0})),...obstacles.map(b=>({x:b.x,y:b.y,vx:0,vy:0}))];
  // the rocks, banks and buoys around, worked out at most once a frame and only when something needs them
  let rough=null;const solids=()=>rough??=candidates.filter(s=>s.kind!=='kelp'&&s.kind!=='school').map(s=>boxAt(s,place(s.x,s.y)));
  const overPiece=(p,vx,vy)=>solids().some(b=>[0,.5,1].some(u=>{const x=p.x+vx*u*LEAP_TIME,y=p.y+vy*u*LEAP_TIME;return x>b.x0-70&&x<b.x1+70&&y>b.y0-40&&y<b.y1+60;}));
  // clear of every hull from the moment it leaves the water until it is back in
  const clearLeap=(p,vx,vy)=>[0,.25,.5,.75,1].every(u=>{const s=u*LEAP_TIME;return hulls.every(b=>!near({x:p.x+vx*s,y:p.y+vy*s},{x:b.x+b.vx*s,y:b.y+b.vy*s},205));});
  if(on&&!reduced){
   if(!nextLeap)nextLeap=t+3+random()*4;
   if(t>=nextLeap&&!guests.some(g=>g.kind==='leapers')){
    const side=random()<.5?-1:1,off=260+random()*110,under=(player.travel??0)>1,front=under?380+random()*170:random()*160-80,dir=random()<.5?-1:1,roll=random(),n=roll<.3?1:roll<.75?2:3;
    const p={x:player.x+ahead.x*front-ahead.y*side*off,y:player.y+ahead.y*front+ahead.x*side*off},v={vx:dir*110,vy:0};
    const members=Array.from({length:n},(_,i)=>({ox:-dir*i*(66+random()*30),oy:i?(i%2?1:-1)*(34+random()*26):0,wait:i*(.2+random()*.1)}));
    const room=members.every(m=>{const q={x:p.x+m.ox,y:p.y+m.oy};return clearLeap(q,v.vx,0)&&inView(q,-160,-200)&&inWater(q,170);});
    if(room&&![...active.values()].some(e=>e.solid&&near(e.sprite,p,340))){
     join('leapers',{x:p.x-dir*58,y:p.y},v,members,{t,islandId,size:[.95,1.15],once:true});nextLeap=t+between(LEAP_GAP);
    }else nextLeap=t+.8;
   }
  }
  const met=()=>{quiet=0;beat=between(BEAT);};
  for(let k=guests.length-1;k>=0;k--){
   const g=guests[k],age=t-g.born,ease=1-Math.exp(-dt*1.6);
   if(!reduced){g.vx+=(g.tx-g.vx)*ease;g.vy+=(g.ty-g.vy)*ease;g.x+=g.vx*dt;g.y+=g.vy*dt;}
   const p=place(g.x,g.y),to=place(g.x+g.vx*.1,g.y+g.vy*.1),vx=(to.x-p.x)*10,vy=(to.y-p.y)*10;
   // leaping fish stay under until the shoal is in view, so that the first leap is not missed
   if(!g.seen&&(g.kind==='leapers'?inView(p,0,0,-30):inView(p,g.ex*2,g.ey*2,-MARGIN))){g.seen=true;g.from=t;quiet=Math.min(quiet,beat*HOLD);}
   // it only counts as company once one of them is well in view and will be for a moment, not when a corner is clipped
   if(g.seen&&!g.met&&g.kind!=='leapers'&&g.members.some(m=>stays(place(g.x+m.ox,g.y+m.oy),vx,vy))){g.met=true;met();}
   const done=g.once?g.members.every(m=>age>m.wait+LEAP_TIME):!reduced&&g.seen&&g.kind!=='gulls'&&t-g.from>STAY+LEAP_TIME+LEAP_REST+1?true:reduced?!inView(p,g.ex*2,g.ey*2,g.seen?PAD*2:600):g.seen?!inView(p,g.ex*2,g.ey*2,PAD*2):age>7||!inView(p,g.ex*2,g.ey*2,900);
   // the boat has turned or stopped and this group is going to miss it: let it go, so that another can set out
   const missed=!g.seen&&!g.once&&age>.5&&!inView(p,g.ex*2,g.ey*2,MARGIN)&&(p.x-camera.x)*(vx-ahead.x*pace)+(p.y-camera.y)*(vy-ahead.y*pace)>0;
   if(done||missed||(reduced&&!STILL_CAST.includes(g.kind))){part(g);guests.splice(k,1);continue;}
   if(g.kind==='gulls'){
    const turn=Math.atan2(vx,-vy);
    g.members.forEach((m,i)=>{
     const {root,wings}=m.bird,at=place(g.x+m.ox,g.y+m.oy),glide=Math.sin(t*.9+m.a)>.35?.25:1;
     const flap=.4+.7*Math.sin(t*Math.PI*3.4+m.a)*glide,sway=Math.sin(t*.8+m.a);
     root.position.set(at.x+sway*16,at.y+Math.sin(t*1.1+m.a*1.7)*12);root.rotation=turn+sway*.09;root.scale.set(m.size);root.alpha=layer.alpha;
     wings.forEach((wing,j)=>{wing.rotation=(j?1:-1)*(flap-.4)*.45;wing.scale.y=.75+.25*Math.cos(flap*3);});
    });
    continue;
   }
   // a shore, a rock or a sandbar ahead turns them round in good time
   if(!g.once&&!reduced&&t>g.check){g.check=t+.5;const s={x:p.x+vx*1.4,y:p.y+vy*1.4},over=q=>solids().some(b=>q.x>b.x0-g.ex&&q.x<b.x1+g.ex&&q.y>b.y0-g.ey&&q.y<b.y1+g.ey);if((!inWater(s,150)||over(s)&&!over(p))&&Math.sign(g.tx)===Math.sign(g.vx)){g.tx=-g.tx;g.ty=-g.ty;}}
   const way=Math.sign(vx)||g.face;g.face=reduced?g.face:g.face+(way-g.face)*(1-Math.exp(-dt*5));
   if(g.kind==='leapers'){
    for(const m of g.members){
     const time=(g.once?age:g.seen?t-g.from:-1)-m.wait,span=LEAP_TIME+LEAP_REST,hop=time<0?-1:g.once?0:Math.floor(time/span),u=time<0?-1:(time-hop*span)/LEAP_TIME;
     const at=place(g.x+m.ox,g.y+m.oy);
     if(hop!==m.hop&&u>=0){
      m.hop=hop;m.up=!reduced&&u<.5&&(g.once||t-g.from<STAY)&&clearLeap(at,vx,vy)&&!overPiece(at,vx,vy)&&(g.once||inWater({x:at.x+vx*LEAP_TIME,y:at.y+vy*LEAP_TIME},120));m.dir=way;
      if(m.up){const c=seaPosition(islandId,at);ring(c.x,c.y,t,.7);if(!g.once&&!g.met&&stays(at,vx,vy)&&stays({x:at.x,y:at.y-112},vx,vy)){g.met=true;met();}}
     }
     const out=m.up&&u<1&&!reduced;
     if(m.up&&u>=1){m.up=false;const c=seaPosition(islandId,at);ring(c.x,c.y,t,1);}
     m.sprite.visible=Boolean(out);if(!out)continue;
     const grow=smooth(Math.min(1,u*7,(1-u)*7));
     m.sprite.position.set(at.x,at.y-24-(g.once?104:88)*4*u*(1-u));m.sprite.rotation=m.dir*(-.35+1.7*u);m.sprite.alpha=grow;scaled(m.sprite,'jump',m.size*(.6+.4*grow),m.dir);
    }
    continue;
   }
   for(const m of g.members){
    const at=place(g.x+m.ox,g.y+m.oy),{sprite}=m;
    // a hull overhead sends them off to the side they are already on (the other, if that is the shore), and they close up again behind it
    let fx=0,fy=0;
    if(!reduced)for(const b of hulls){
     const dx=at.x-b.x,dy=at.y-b.y;if(Math.hypot(dx,dy)>=CLEAR)continue;
     const wx=b.vx-vx,wy=b.vy-vy,w=Math.hypot(wx,wy)||1,sx=-wy/w,sy=wx/w,across=dx*sx+dy*sy;
     if(!m.side){m.side=Math.sign(across)||1;if(!inWater({x:at.x+sx*m.side*160,y:at.y+sy*m.side*160},40))m.side=-m.side;}
     // the nearest go furthest, but not all as far, or a shoal would end up in one heap
     const push=Math.max(0,Math.sqrt(Math.max(0,CLEAR**2-(dx*wx/w+dy*wy/w)**2))-across*m.side)*.65*m.side;
     fx+=sx*push;fy+=sy*push*.8;
    }
    if(!fx&&!fy)m.side=0;
    const quick=1-Math.exp(-dt*(fx||fy?7:1.6));m.fx+=(fx-m.fx)*quick;m.fy+=(fy-m.fy)*quick;
    const [,,w,h]=FISH[m.cut],beat=reduced?0:Math.sin(t*(9-m.size*2.4)+m.a);
    sprite.position.set(at.x+m.fx+(reduced?0:Math.sin(t*.9+m.a)*11),at.y+m.fy+(reduced?0:Math.sin(t*1.25+m.a*1.7)*8));
    sprite.alpha=reduced||!g.seen?1:smooth(clamp((g.from+STAY+2-t)/1.5,0,1));
    sprite.rotation=reduced?0:Math.atan2(vy,Math.abs(vx)+1)*.9*way+beat*.035;
    sprite.scale.set(-(Math.abs(g.face)<.02?.02:g.face)*m.size*SEA_LIFE_ART.school.width*w/sprite.texture.width*(1+beat*.04),m.size*SEA_LIFE_ART.school.height*h/sprite.texture.height);
   }
  }

  // Swells: a few long lines at a time, each with shorter ones beside it. Under way they come in from ahead at full
  // strength; at rest each rises, slides along and fades. Still ones only change out of sight.
  const moving=pace>160;
  let looks=t-opened<.05?99:2;   // all at once as the sea appears, then a couple at a time, so a narrow river costs nothing
  const wanted=clamp(Math.round(halfWidth*halfHeight*4/260000),5,9);
  while(waves.length>wanted)waves.pop().lines.forEach(give);
  while(waves.length<wanted){const set=SWELLS[waves.length%SWELLS.length];waves.push({set,lines:set.map(()=>borrow('wave',surface)),until:-1,born:0,x:0,y:0,live:false,first:true,size:1,flip:1});}
  for(const w of waves){
   let p=place(w.x,w.y);
   const reach=SWELL_REACH[SWELLS.indexOf(w.set)];
   // the whole swell, shorter lines and slide included, has to be out of view before it may move
   const outside=(q,size,pad=0)=>Math.abs(q.x-camera.x)>halfWidth+reach.x*size+pad||Math.abs(q.y-camera.y)>halfHeight+reach.y*size+pad;
   const passed=moving&&(p.x-camera.x)*ahead.x+(p.y-camera.y)*ahead.y<0;
   if(!w.live||outside(p,w.size,SLIDE+(passed?0:PAD))||(!reduced&&t>=w.until))w.live=false;
   for(let more=true,own=12;more&&!w.live&&own-->0&&looks-->0;){
    // only the swells that are there as the sea fades in start in view at full strength; with reduced motion there is no fade
    const opening=w.first&&(reduced?t===opened:t-opened<FADE);more=opening;
    if(reduced&&!opening&&!moving)break;   // with reduced motion a resting boat sees nothing change
    const enter=moving&&!opening,spread=reduced&&!opening?1.6:enter?1.15:1,size=1.6+random()*.6,flip=random()<.5?-1:1;
    const q={x:camera.x+(random()*2-1)*halfWidth*spread,y:camera.y+(random()*2-1)*halfHeight*spread};
    if(enter){
     const sx=Math.abs(ahead.x)>.01?(halfWidth+reach.x*size+MARGIN-Math.sign(ahead.x)*(q.x-camera.x))/Math.abs(ahead.x):Infinity,sy=Math.abs(ahead.y)>.01?(halfHeight+reach.y*size+MARGIN-Math.sign(ahead.y)*(q.y-camera.y))/Math.abs(ahead.y):Infinity;
     const s=Math.max(0,Math.min(sx,sy))+random()*260;q.x+=ahead.x*s;q.y+=ahead.y*s;
    }
    const rx=reach.x*size,ry=reach.y*size;
    const room=(opening||outside(q,size)||(!reduced&&!enter))&&waves.every(o=>o===w||!o.live||Math.abs(o.px-q.x)>rx+o.rx+APART[0]||Math.abs(o.py-q.y)>ry+o.ry+APART[1])
     &&!solids().some(b=>q.x+rx+SLIDE>b.x0&&q.x-rx-SLIDE<b.x1&&q.y+ry+20>b.y0&&q.y-ry-20<b.y1);
    if(room&&w.set.every(([dx,dy,s])=>inWater({x:q.x+dx*size*flip,y:q.y+dy*size},SEA_LIFE_ART.wave.width/2*size*s+20))){
     const g=seaPosition(islandId,q);
     Object.assign(w,{x:g.x,y:g.y,rx,ry,size,flip,born:t-(opening?random()*4:enter?1.4:0),until:t+(enter?9:5)+random()*3,live:true,first:false});p=q;
    }
   }
   w.px=p.x;w.py=p.y;
   const age=t-w.born,left=w.until-t,rise=reduced?.85:smooth(clamp(Math.min(age/1.2,left/1.4),0,1));
   w.lines.forEach((sprite,i)=>{
    sprite.visible=w.live;if(!w.live)return;
    const [dx,dy,size]=w.set[i];
    sprite.position.set(p.x+(dx*w.size+(reduced?0:age*(9-i*2.5)))*w.flip,p.y+dy*w.size+(reduced?0:Math.sin(age*1.4+i)*3));
    sprite.alpha=rise*(i?.88:1);scaled(sprite,'wave',w.size*size,w.flip,i?1.7:1.45);
   });
  }

  for(const r of rings){
   if(!r.node.visible)continue;
   const u=(t-r.born)/RING_TIME;
   if(u>=1||u<0||reduced){r.node.visible=false;continue;}
   const p=place(r.x,r.y);r.node.position.set(p.x,p.y);r.node.scale.set(r.size*(.45+1.1*(1-(1-u)**2)));r.node.alpha=.9*(1-u);
  }
 }
 return {
  layer,update,
  // the gulls fly over the boats, outside this layer, one node each so a copy of an island can place them
  transient:()=>birds.map(b=>b.root),
  get state(){return state;},
  get stats(){
   const fish=guests.reduce((n,g)=>n+(g.kind==='gulls'?0:g.members.length),0),lines=waves.reduce((n,w)=>n+w.lines.length,0);
   return {active:active.size,sprites:active.size+lines+free.length+fish,birds:birds.length,rings:rings.length,company:guests.filter(g=>!g.once).map(g=>g.kind),
    leaping:guests.some(g=>g.kind==='leapers'&&g.members.some(m=>m.sprite.visible)),beside:guests.some(g=>g.once)};
  },
  dispose(){
   if(disposed)return;
   disposed=true;clear();
   for(const sprite of free.splice(0))sprite.destroy();
   for(const {root}of birds.splice(0))if(!root.destroyed)root.destroy({children:true});
   if(!layer.destroyed)layer.destroy({children:true});
   for(const cut of cuts.splice(0))cut.destroy();
   for(const src of taken.splice(0))unload(src);
   textures.clear();
  },
 };
}
