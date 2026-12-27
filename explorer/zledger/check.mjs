// Proves the browser engine against the native recording and its own conservation rules.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { loadEngine, decodeEntry } from './src/engine.js';
import { stateAt, splitWal, merkleLayers, proofOf, recovered } from './src/state.js';
import { scenario } from './scenario.mjs';

process.chdir(new URL('.', import.meta.url).pathname);
const make = await loadEngine(fs.readFileSync('engine.wasm'));
const eng = make();
const ops = scenario().map((o) => ({ ...eng.call(o.line), note: o.note }));
const same = (a, b) => Buffer.compare(Buffer.from(a), Buffer.from(b)) === 0;

assert(same(eng.wal(), fs.readFileSync('recorded/ledger.wal')), 'ledger.wal differs from native');
assert(same(eng.orderWal(), fs.readFileSync('recorded/orders.wal')), 'orders.wal differs');
assert.equal(JSON.parse(fs.readFileSync('recorded/timing.json')).ns.length, ops.length);

const recs = splitWal(eng.wal());
const shape = (list) =>
	list.map((o) => [o.id, o.user, o.side, o.price, o.qty, o.filled].join()).sort();
const bal = (m) => [...m].map(([k, b]) => `${k}:${b.available}:${b.locked}`).sort();
const supply = [0n, 0n];
for (const [i, op] of ops.entries()) {
	const s = stateAt(op, op.events.length - 1, recs);
	assert.deepEqual(shape(s.orders), shape(op.after.orders), `book, op ${i} ${op.line}`);
	assert.deepEqual(bal(s.balances), bal(op.after.balances), `balances, op ${i} ${op.line}`);
	if (op.kind === 'R') assert(recovered(op), 'recovery lost something');
	if (op.kind === 'D') supply[op.asset] += op.amount;
	if (op.kind === 'W' && !op.rc) supply[op.asset] -= op.amount;
	const held = [0n, 0n];
	for (const [k, b] of op.after.balances) held[k & 255] += b.available + b.locked;
	assert.deepEqual(held, supply, `conservation, op ${i}`);
	// Money locked in the ledger is what the resting orders need (dust is reported below).
	op.dust = [0n, 0n];
	for (const [k, b] of op.after.balances) op.dust[k & 255] += b.locked;
	for (const o of op.after.orders) {
		const left = o.qty - o.filled;
		op.dust[o.side ? 0 : 1] -= o.side ? left : (o.price * left) / 100000000n;
	}
}
const layers = merkleLayers(eng, recs);
const root = layers.at(-1)[0];
const raw = eng.wal().slice(4);
assert(same(root, eng.root(raw)), 'tree root differs from merkle.root');
for (let i = 0; i < recs.length; i++) {
	assert.equal(eng.crc(recs[i].slice(4)), decodeEntry(recs[i]).crc);
	assert(eng.verify(recs[i].slice(4), i, proofOf(layers, i), root));
}
const bad = eng.wal();
bad[4 + 52 * 30 + 20] ^= 1;
assert(eng.opens(eng.wal()) && !eng.opens(bad), 'corruption must be refused');

if (process.argv.includes('-v'))
	ops.forEach((o, i) =>
		console.log(
			i,
			o.line,
			o.error ?? '',
			o.events.filter((e) => e.t === 'fill').length,
			o.records.length,
			o.note ?? ''
		)
	);
console.log(`ok: ${ops.length} calls, ${recs.length} ledger records, byte-identical to native`);
console.log(`locked beyond open orders at the end: ${ops.at(-1).dust} (1e-8 units, BTC,USDT)`);
