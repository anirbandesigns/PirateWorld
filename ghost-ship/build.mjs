import { build } from '/tmp/gs/node_modules/esbuild/lib/main.js';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const dir = path.dirname(fileURLToPath(import.meta.url));
const res = await build({
  entryPoints: [path.join(dir, 'src/main.js')],
  bundle: true,
  minify: process.env.NOMIN ? false : true,
  format: 'iife',
  target: 'es2020',
  write: false,
  nodePaths: ['/tmp/gs/node_modules'],
  legalComments: 'none',
  splitting: false,
});
const js = res.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const html = `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title></title>
<style>html,body{margin:0;height:100%;background:#02080c;overflow:hidden}canvas{display:block;width:100%;height:100%;touch-action:none;cursor:grab}canvas:active{cursor:grabbing}</style>
</head><body><script>${js}</script></body></html>`;
fs.writeFileSync(path.join(dir, 'ghost-ship.html'), html);
console.log('built', (html.length / 1024).toFixed(0) + ' KB');
