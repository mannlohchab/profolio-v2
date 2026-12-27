// The recorded session. Synthetic traders, real engine: every line is one call into its C ABI.
//   D user ASSET amount ref | W user ASSET amount ref | P user side price qty | C user order | R
// Amounts are fixed point, 1e8 = 1.0. side: 0 buy, 1 sell.
export const TRADERS = ['', 'ada', 'bo', 'cy', 'dee', 'eli', 'fay', 'gus', 'hal'];
export const MID = 64000;
export const TICK = 50;
const S = 1e8;
const fx = (n) => Math.round(n * S);

export function scenario() {
	const ops = [];
	const id = (name) => TRADERS.indexOf(name);
	let ref = 9000;
	let nextOrder = 1;
	const push = (line, note) => ops.push({ line, note });
	const deposit = (who, asset, n, note) => push(`D ${id(who)} ${asset} ${fx(n)} ${++ref}`, note);
	const withdraw = (who, asset, n, note) => push(`W ${id(who)} ${asset} ${fx(n)} ${++ref}`, note);
	const order = (who, side, ticks, qty, note) => {
		push(`P ${id(who)} ${side} ${fx(MID + ticks * TICK)} ${fx(qty)}`, note);
		return nextOrder++; // the engine burns an id even when the lock is refused
	};
	const buy = (who, t, q, note) => order(who, 0, t, q, note);
	const sell = (who, t, q, note) => order(who, 1, t, q, note);
	const cancel = (who, oid, note) => push(`C ${id(who)} ${oid}`, note);

	deposit('ada', 'BTC', 4, 'deposit');
	deposit('bo', 'BTC', 3.5);
	deposit('cy', 'BTC', 3);
	deposit('dee', 'USDT', 180000);
	deposit('eli', 'USDT', 150000);
	deposit('fay', 'USDT', 120000);
	deposit('gus', 'USDT', 400000);
	deposit('hal', 'BTC', 5);
	deposit('ada', 'USDT', 40000);

	buy('dee', -1, 0.3, 'rest');
	sell('ada', 1, 0.2);
	sell('bo', 1, 0.35);
	buy('eli', -1, 0.25);
	sell('cy', 2, 0.4);
	buy('fay', -2, 0.45);
	buy('dee', -2, 0.2);
	sell('ada', 2, 0.15);
	sell('bo', 3, 0.5);
	const stale = buy('eli', -3, 0.5);
	buy('fay', -4, 0.3);
	sell('cy', 1, 0.25);
	sell('ada', 4, 0.6);
	buy('dee', -5, 0.55);
	sell('bo', 5, 0.45);
	buy('fay', -1, 0.15);
	sell('cy', 3, 0.2);
	buy('eli', -4, 0.35);
	sell('ada', 5, 0.3);
	buy('dee', -3, 0.25);
	sell('bo', 6, 0.7);
	buy('eli', -6, 0.6);
	sell('cy', 7, 0.55);
	buy('fay', -7, 0.4);

	buy('gus', 1, 0.2, 'fill');
	buy('gus', 1, 0.15, 'partial');
	sell('hal', -1, 0.4, 'sellhit');
	buy('dee', -1, 0.35);
	sell('ada', 1, 0.3);
	sell('hal', 4, 0.25);
	buy('fay', 0, 0.1);
	buy('gus', 6, 2.6, 'sweep');
	sell('cy', 2, 0.35);
	sell('bo', 1, 0.2);
	buy('eli', 0, 0.2);
	sell('hal', -2, 1.9, 'restrem');
	buy('gus', -1, 0.3);
	const theirs = sell('ada', 3, 0.45);
	cancel('eli', stale, 'cancel');
	cancel('bo', theirs, 'thief');
	buy('fay', 2, 5, 'broke');
	sell('bo', 4, 0.4);
	buy('dee', -2, 0.3);
	buy('fay', -3, 0.35);
	sell('cy', 5, 0.5);
	sell('hal', 6, 0.65);
	buy('eli', -4, 0.4);
	sell('hal', -3, 0.7);
	withdraw('hal', 'USDT', 50000, 'withdraw');
	buy('ada', -1, 0.25);
	buy('gus', 3, 0.9);
	push('R', 'crash');
	sell('bo', 1, 0.3, 'after');
	buy('dee', 1, 0.1);
	return ops;
}
