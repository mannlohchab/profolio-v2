// node explorer/zledger/shot.mjs <out-dir>  renders the page in Chromium and fails on console errors
import { chromium } from 'playwright';
const out = process.argv[2];
const url = `file://${new URL('../../static/zledger.html', import.meta.url).pathname}`;
const shots = [
	['sweep', 1440, 900, '?call=41', (z) => z.seek(4)],
	['settle', 1440, 900, '?call=41', (z) => z.seek(14)],
	['book', 1440, 900, '?call=41&view=book', (z) => z.seek(5)],
	['ledger', 1440, 900, '?call=45&view=ledger', (z) => z.seek(12)],
	['log', 1440, 900, '?call=41&view=log', null],
	['proof', 1440, 900, '?call=41&view=proof', null],
	['crash', 1440, 900, '?call=61', (z) => z.seek(1)],
	['reject', 1440, 900, '?call=50', (z) => z.seek(1)],
	['phoneall', 390, 844, '?call=41&view=all', (z) => z.seek(12)],
	['tablet', 1024, 720, '?call=45&view=book', (z) => z.seek(9)],
	['phone', 390, 844, '?call=41', (z) => z.seek(4)]
];
const executablePath = process.env.CHROMIUM || undefined;
const browser = await chromium.launch({
	executablePath,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
let bad = 0;
await Promise.all(
	shots.map(async ([name, width, height, q, act]) => {
		const page = await browser.newPage({ viewport: { width, height } });
		page.on(
			'console',
			(m) =>
				m.type() === 'error' &&
				!/ERR_|Failed to load/.test(m.text()) &&
				(bad++, console.log(name, m.text()))
		);
		page.on('pageerror', (e) => (bad++, console.log(name, e.stack)));
		await page.goto(url + q);
		await page.waitForFunction(() => window.__zledger, null, { timeout: 20000 });
		if (act) await page.evaluate(`(${act})(window.__zledger)`);
		await page.waitForTimeout(2500);
		if (act) {
			await page.evaluate(() => (window.__zledger.view.p = 0.45));
			await page.waitForTimeout(120);
		}
		await page.screenshot({ path: `${out}/${name}.png` });
	})
);
await browser.close();
process.exit(bad ? 1 : 0);
