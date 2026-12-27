// node explorer/zledger/build.mjs  ->  static/zledger.html (one self-contained file)
import fs from 'node:fs';
import { build } from 'esbuild';

process.chdir(new URL('.', import.meta.url).pathname);
const read = (f) => fs.readFileSync(f, 'utf8');
const { outputFiles } = await build({
	absWorkingDir: process.cwd(),
	entryPoints: ['src/app.js'],
	bundle: true,
	minify: true,
	write: false,
	format: 'iife',
	target: 'es2022',
	define: {
		WASM_BASE64: JSON.stringify(fs.readFileSync('engine.wasm').toString('base64')),
		TIMING: read('recorded/timing.json').trim()
	}
});
const safe = (js) => js.replace(/<\/script/gi, '<\\/script');
const parts = {
	'/*CSS*/': read('src/style.css'),
	'/*THREE*/': safe(`${read('src/three.vendor.js')}\nwindow.THREE = THREE;`),
	'/*APP*/': safe(outputFiles[0].text)
};
let html = read('src/page.html');
for (const [k, v] of Object.entries(parts)) html = html.replace(k, () => v);
fs.writeFileSync('../../static/zledger.html', html);
console.log(`static/zledger.html ${(html.length / 1024).toFixed(0)} KB`);
