// Pure reconstruction: the exact book and balances after the first k events of an operation.
import { REC, decodeEntry } from './engine.js';

/** `replayed` limits how much of the log a recovery has read back so far. */
export function stateAt(op, k, walRecords, replayed = op.firstRecord) {
	const orders = new Map(op.before.orders.map((o, i) => [o.id, { ...o, seq: i }]));
	const balances = new Map([...op.before.balances].map(([key, b]) => [key, { ...b }]));
	let sealed = op.firstRecord;
	let taker = null; // the incoming order while it is off the book
	if (op.kind === 'P' && !op.rc)
		taker = {
			id: op.orderId,
			user: op.user,
			side: op.side,
			price: op.price,
			qty: op.qty,
			filled: 0n
		};
	for (let i = 0; i <= k && i < op.events.length; i++) {
		const e = op.events[i];
		if (e.t === 'entry') {
			balances.set(e.user * 256 + e.asset, { available: e.available, locked: e.locked });
			sealed = e.index + 1;
		} else if (e.t === 'fill') {
			const r = orders.get(e.restingId);
			r.filled += e.qty;
			taker.filled += e.qty;
			if (r.filled >= r.qty) orders.delete(r.id);
			if (taker.filled >= taker.qty) taker = null;
		} else if (e.t === 'rest') {
			orders.set(taker.id, { ...taker, seq: 1e6 });
			taker = null;
		} else if (e.t === 'pull') orders.delete(op.orderId);
		else if (e.t === 'crash') {
			orders.clear();
			balances.clear();
		} else if (e.t === 'replay')
			for (const rec of walRecords.slice(0, replayed)) {
				const x = decodeEntry(rec);
				balances.set(x.user * 256 + x.asset, { available: x.available, locked: x.locked });
			}
		else if (e.t === 'reopen') op.after.orders.forEach((o, seq) => orders.set(o.id, { ...o, seq }));
	}
	return { orders: [...orders.values()], balances, sealed, taker };
}

export function splitWal(bytes) {
	const out = [];
	for (let p = 4; p < bytes.length; p += REC) out.push(bytes.slice(p, p + REC));
	return out;
}

/** merkle.zig's shape: pair up, duplicate an odd last node, repeat. */
export function merkleLayers(engine, records) {
	let layer = records.map((r) => engine.hash(r.subarray(4)));
	const layers = [layer];
	const pair = new Uint8Array(64);
	while (layer.length > 1) {
		const next = [];
		for (let i = 0; i < layer.length; i += 2) {
			pair.set(layer[i], 0);
			pair.set(layer[i + 1] ?? layer[i], 32);
			next.push(engine.hash(pair));
		}
		layers.push((layer = next));
	}
	return layers;
}

export function proofOf(layers, index) {
	const out = [];
	for (let d = 0; d < layers.length - 1; d++) {
		out.push(layers[d][index ^ 1] ?? layers[d][index]);
		index >>= 1;
	}
	return out;
}

/** Same balances, same open orders, same queue at every price? */
export function recovered(op) {
	const book = ({ orders }) => {
		const lanes = {};
		for (const o of orders)
			(lanes[`${o.side}:${o.price}`] ??= []).push(`${o.id},${o.user},${o.qty},${o.filled}`);
		return Object.entries(lanes)
			.map(([k, v]) => `${k}=${v.join(';')}`)
			.sort()
			.join('|');
	};
	const money = ({ balances }) =>
		[...balances]
			.map(([k, b]) => `${k}:${b.available}:${b.locked}`)
			.sort()
			.join('|');
	return book(op.before) === book(op.after) && money(op.before) === money(op.after);
}
