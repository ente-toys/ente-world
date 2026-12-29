import {readFileSync} from 'node:fs';
import path from 'node:path';
import {prepareLakeJunctions} from './lake-junctions.mjs';
import {ICE,LIP,SNOW,doorSnowMarkup,edgeMarkup,iceMarkup,lakeMarkup,snowMarkup} from './snowfield.mjs';
const stripGroup=(text,id)=>{
 const start=text.indexOf(`<g id="${id}"`);if(start<0)return text;
 const tags=/<\/?g\b[^>]*>/g;tags.lastIndex=start;let depth=0,m;
 while((m=tags.exec(text))){depth+=m[0].startsWith('</')?-1:1;if(!depth)return text.slice(0,start)+text.slice(tags.lastIndex);}
 throw Error('Unclosed ground group '+id);
};
const round=n=>Math.round(n*100)/100;
const body=text=>text.slice(text.indexOf('>')+1,text.lastIndexOf('</svg>'));
export function groundArtwork(root,art,world,clusters,lakeFiles,feet=[]){
 let terrain=readFileSync(path.join(root,'public/pixi-art/themes/snow',art.ground.vector),'utf8');
 for(const id of ['snow-edge','snow-lip','snow-grain','door-snow','lake-landings','ice-marks'])terrain=stripGroup(terrain,id);
 terrain=terrain.replace(/(<polygon points="[^"]+" fill=")#[0-9a-f]{6}(" stroke="#d5c9f2")/,`$1${SNOW.base}$2`);
 const prepared=prepareLakeJunctions(terrain,world);terrain=prepared.terrain;
 const rink=art.flats.find(p=>p.id==='rink'),file=path.join('public/pixi-art/themes/snow',rink.src);
 const source=lakeFiles.get(file);
 const originalX=rink.x+30,originalY=rink.y+30,ice=world.iceland2.rink,pad=30;
 const decoration=source.slice(source.indexOf('<g id="lake-carving"'),source.lastIndexOf('</svg>'));
 const x=round(ice.x-pad),y=round(ice.y-pad),width=round(ice.width+pad*2),height=round(ice.height+pad*2);
 const bank=(color,out,id='')=>`<path${id} d="${prepared.unionD}" fill="${ICE.body}" stroke="${color}" stroke-width="${out*2}" stroke-linejoin="round"/>`;
 const lakeShell=`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}"><title>Frozen lake with open flared path mouths</title>${LIP.map(([color,out],i)=>bank(color,out,` id="${['shore-edge','shore-snow','shore-shadow'][i]}"`)).join('')}<path id="lake-ice" d="${prepared.unionD}" fill="${ICE.body}"/><g transform="translate(${world.iceland2.rink.heart[0]-550} ${world.iceland2.rink.heart[1]-355})">${lakeMarkup()}</g><g transform="translate(${originalX} ${originalY})">${decoration}</g></svg>\n`;
 lakeFiles.set(file,lakeShell);Object.assign(rink,{x,y,width,height});
 const paths=[...terrain.matchAll(/<path\b[^>]*stroke="#a6deec"[^>]*\/>/g)].map(m=>m[0]);
 if(paths.length!==world.iceland2.routes.length)throw Error('Expected every route without retired gate stubs');
 const widen=(p,color,extra)=>p.replace('#a6deec',color).replace(/stroke-width="([\d.]+)"/,(_,w)=>`stroke-width="${+w+extra}"`);
 const junction=(color,out=0)=>`<use data-junction-union="true" href="#lake-union" fill="${color}"${out?` stroke="${color}" stroke-width="${out*2}" stroke-linejoin="round"`:''}/>`;
 const lip=`<g id="snow-lip" data-routes="${world.iceland2.routes.map(r=>r.id).join(' ')}"><defs><path id="lake-union" d="${prepared.unionD}"/></defs>`+
  LIP.map(([color,out])=>paths.map(p=>widen(p,color,out*2)).join('')+junction(color,out)).join('')+'</g>';
 terrain=terrain.replace(paths[0],lip+paths[0]);
 terrain=terrain.replace(paths.at(-1),paths.at(-1)+`<g id="lake-landings">${junction(ICE.body)}</g>`+iceMarkup(world));
 // qa/iceland2-fix4 pins the courts' own mauve, which only looked like snow while the ground was white. Lay clean snow over it.
 const courts=[...terrain.matchAll(/<path d="M(\S+) (\S+?)Q[^"]+" data-door-court="[^"]+"[^>]*\/>/g)],last=courts.at(-1)[0];
 terrain=terrain.replace(last,last+doorSnowMarkup(courts.map(([,x,y])=>[+x,+y])));
 const coast=terrain.match(/<polygon points="([^"]+)" fill="[^"]+" stroke="#d5c9f2"/)[1];
 // qa/iceland2-fix1 pins the coast's lilac line too: the white rim goes over it.
 terrain=terrain.replace(/(<polygon points="[^"]+" fill="[^"]+" stroke="#d5c9f2"[^>]*\/>)/,(m)=>m+edgeMarkup(coast));
 const marks=()=>`<g id="snow-grain">${snowMarkup(feet)}</g>`;
 const insertion=terrain.indexOf('<g clip-path="url(#snow-coast)">')+'<g clip-path="url(#snow-coast)">'.length;
 const shell=terrain.slice(0,insertion)+'GROUND_CLUSTERS'+terrain.slice(insertion);
 const full=shell.replace('GROUND_CLUSTERS',marks([]));
 const files=new Map([[path.join('public/pixi-art/themes/snow',art.ground.vector),full]]);
 for(const t of art.ground.tiles){
  const svg=shell.replace('GROUND_CLUSTERS',marks([])).replace(/width="[^"]+" height="[^"]+" viewBox="[^"]+"/,`width="${t.width}" height="${t.height}" viewBox="${t.x} ${t.y} ${t.width} ${t.height}"`);
  files.set(path.join('public/pixi-art/themes/snow',t.src),svg);
 }
 files.set('public/pixi-art/globe/snow-ground.svg',full.replace(/width="[^"]+" height="[^"]+"/,`width="1024" height="${1024*world.height/world.width}"`));
 return {files,landings:prepared.landings,paths:paths.slice(0,world.iceland2.routes.length).map((p,i)=>({route:world.iceland2.routes[i].id,d:p.match(/\bd="([^"]+)"/)[1],width:world.iceland2.routes[i].width,sides:[-1,1],band:LIP[1][1]-LIP[2][1],shadow:LIP[2][1]}))};
}
export function streamArtwork(root,art,files){
 const cache=new Map();
 for(const p of [...art.props,...art.flats]){
  if(!p.finalKind)continue;
  const key=[p.src,p.width,p.height].join('|');
  if(!cache.has(key)){
   const source=files.get('public/pixi-art/themes/snow/'+p.src)??readFileSync(path.join(root,'public/pixi-art/themes/snow',p.src),'utf8');
   const inner=source.replace(/(<svg\b[^>]*?)\swidth="[^"]*"/,'$1').replace(/(<svg\b[^>]*?)\sheight="[^"]*"/,'$1').replace('<svg',`<svg width="${p.width}" height="${p.height}"`);
   const name=path.basename(p.src,'.svg')+'-'+p.width+'-'+p.height,tiles=[];
   for(let y=0;y<p.height;y+=128)for(let x=0;x<p.width;x+=128){
    const width=Math.min(128,p.width-x),height=Math.min(128,p.height-y),src=`final/props/crops/${name}-${x}-${y}.svg`;
    files.set('public/pixi-art/themes/snow/'+src,`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${x} ${y} ${width} ${height}">${inner}</svg>\n`);
    tiles.push({src,x,y,width,height,resolution:4,margin:16});
   }
   cache.set(key,tiles);
  }
  p.tiles=structuredClone(cache.get(key));p.resolution=p.preload?Math.min(p.resolution??4,Math.floor(4096/Math.max(p.width,p.height)*16)/16):4;
 }
}
