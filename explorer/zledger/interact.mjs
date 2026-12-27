// node explorer/zledger/interact.mjs  drives the built page the way a visitor would
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
const url =
	process.env.URL ?? `file://${new URL('../../static/zledger.html', import.meta.url).pathname}`;
const browser = await chromium.launch({
	executablePath: process.env.CHROMIUM || undefined,
	args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist']
});
const open = async (q, opts = {}) => {
	const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, ...opts });
	page.errors = [];
	page.on('pageerror', (e) => page.errors.push(e.stack));
	await page.goto(url + q);
	await page.waitForFunction(() => window.__zledger);
	return page;
};
const text = (page, sel) => page.locator(sel).innerText();
const cases = {
	async order() {
		const p = await open('?call=41');
		await p.click('#compose');
		await p.selectOption('select[name=user]', '8');
		await p.locator('.sides span').nth(1).click();
		await p.locator('input[name=px]').fill('-2');
		assert.match(await text(p, '#funds'), /hal has/);
		await p.screenshot({ path: `${process.env.OUT ?? '/tmp'}/ticket.png` });
		await p.click('#speed');
		await p.click('#speed'); // 4x, so the full playback stays short
		await p.click('.go');
		assert.match(await text(p, '.call'), /hal sells 0.8 BTC at 63,900/);
		assert.equal(await p.locator('#tape .live').count(), 1);
		await p.waitForFunction(() => !window.__zledger.view.playing, null, { timeout: 40000 });
		assert.match(await text(p, '#caption'), /Call complete/);
		await p.click('#tape .back');
		assert.equal(await p.locator('#tape .live').count(), 0);
		return p;
	},
	async tamper() {
		const p = await open('?call=41&view=log');
		await p.locator('.hex [data-b="22"]').click();
		assert.equal(await p.locator('.checks .no').count(), 3);
		await p.locator('.hex [data-b="22"]').scrollIntoViewIfNeeded();
		await p.waitForTimeout(900);
		await p.screenshot({ path: `${process.env.OUT ?? '/tmp'}/tamper.png` });
		await p.locator('.hex [data-b="22"]').click();
		assert.equal(await p.locator('.checks .no').count(), 0);
		await p.locator('.hex [data-b="1"]').click();
		assert.equal(await p.locator('.checks .no').count(), 2);
		return p;
	},
	async pick() {
		const p = await open('?call=40&view=book');
		await p.waitForTimeout(1500);
		const at = await p.evaluate(() => {
			const { stage } = window.__zledger;
			const n = stage.solid.now([...stage.solid.items.keys()].find((k) => /^o\d/.test(k)));
			return stage.camera.project([n[0], n[1] + n[4], n[2]], stage.size);
		});
		await p.mouse.click(...at);
		await p.waitForSelector('#card:not([hidden])');
		await p.click('#card button');
		assert.match(await text(p, '.call'), /cancels order #/);
		return p;
	},
	async keys() {
		const p = await open('?call=10');
		await p.keyboard.press('ArrowRight');
		assert.match(await text(p, '.facts'), /call 11 of 63/);
		await p.keyboard.press(',');
		await p.keyboard.press('3');
		assert.equal(await text(p, '#views [aria-pressed=true]'), 'Order book');
		await p.mouse.move(500, 450);
		await p.mouse.down();
		await p.mouse.move(620, 420, { steps: 5 });
		await p.mouse.up();
		await p.mouse.wheel(0, -400);
		assert.equal(await p.locator('#views [aria-pressed=true]').count(), 0);
		return p;
	},
	async everyCall() {
		const p = await open('?call=1');
		await p.evaluate(async () => {
			const z = window.__zledger;
			for (let i = 0; i < z.session().ops.length; i++) {
				z.go(i, false);
				for (let k = 0; k < z.session().ops[i].events.length; k++) z.seek(k);
			}
			z.go(60, false);
		});
		assert.match(await text(p, '#caption'), /Nothing was lost/);
		return p;
	},
	async calm() {
		const p = await open('', { reducedMotion: 'reduce' });
		assert.match(await text(p, '#caption'), /Call complete/);
		return p;
	},
	async phone() {
		const p = await open('?call=41', { viewport: { width: 390, height: 844 } });
		assert(
			await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
			'sideways scroll'
		);
		await p.evaluate(() => scrollTo(0, 1200));
		await p.waitForTimeout(300);
		await p.screenshot({ path: `${process.env.OUT ?? '/tmp'}/phone-scrolled.png` });
		return p;
	}
};
const done = await Promise.allSettled(
	Object.entries(cases).map(async ([name, fn]) => {
		const p = await fn();
		assert.deepEqual(p.errors, [], name);
	})
);
await browser.close();
done.forEach((r, i) =>
	console.log(
		r.status === 'fulfilled' ? 'pass' : 'FAIL',
		Object.keys(cases)[i],
		r.reason?.stack ?? ''
	)
);
process.exit(done.some((r) => r.status === 'rejected') ? 1 : 0);
