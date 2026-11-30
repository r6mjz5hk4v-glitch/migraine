import { build } from 'esbuild';
import fs from 'fs';
const r = await build({
  entryPoints: ['src/main.jsx'], bundle: true, minify: true, write: false, format: 'iife', target: ['safari15', 'chrome100'],
  define: { 'process.env.NODE_ENV': '"production"' }, jsx: 'automatic', loader: { '.js': 'jsx' },
  external: ['html2canvas', 'dompurify', 'canvg'], legalComments: 'none',
});
const js = r.outputFiles[0].text.replace(/<\/script/gi, '<\\/script');
const css = fs.readFileSync('src/styles.css', 'utf8');
const html = fs.readFileSync('src/index.template.html', 'utf8').replace('/*CSS*/', () => css).replace('/*JS*/', () => js);
fs.mkdirSync('dist', { recursive: true });
fs.writeFileSync('dist/index.html', html);
for (const f of fs.readdirSync('public')) fs.copyFileSync(`public/${f}`, `dist/${f}`);
// Bump the service-worker cache name each build so phones pick up updates.
const sw = fs.readFileSync('dist/sw.js', 'utf8').replace('__BUILD__', Date.now().toString(36));
fs.writeFileSync('dist/sw.js', sw);
console.log('index.html', (html.length / 1024).toFixed(0) + ' KB');
