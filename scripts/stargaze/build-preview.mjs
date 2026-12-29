import {build} from 'esbuild';
import {fileURLToPath} from 'node:url';
import {readFile,writeFile,mkdir} from 'node:fs/promises';
const root = new URL('../../',import.meta.url);
const result = await build({
  absWorkingDir:fileURLToPath(root),entryPoints:['scripts/stargaze/preview.jsx'],bundle:true,write:false,
  minify:true,format:'iife',jsx:'automatic',define:{'process.env.NODE_ENV':'"production"'},
});
const css = (await Promise.all(['src/app/ui.css','src/app/pixi.css'].map(file => readFile(new URL(file,root),'utf8')))).join('\n');
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><title>Duckyland · Telescope preview</title><style>html,body{margin:0;height:100%;background:#0c1412}#root{height:100%;display:grid;place-items:center}${css}</style><div id="root"></div><script>${result.outputFiles[0].text.replaceAll('</script','<\\/script')}</script></html>`;
await mkdir(new URL('review/stargaze/',root),{recursive:true});
await writeFile(new URL('review/stargaze/telescope-preview.html',root),html);
console.log('Built review/stargaze/telescope-preview.html (offline fixture: 30,088 stars, 2 online).');
