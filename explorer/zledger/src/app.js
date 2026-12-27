import { loadEngine, decodeEntry, ENTRY, ASSETS } from './engine.js';
import { merkleLayers, proofOf, recovered } from './state.js';
import { scenario, TRADERS, MID, TICK } from '../scenario.mjs';
import { Stage, VIEWS, LANES } from './stage.js';

/* global WASM_BASE64, TIMING */
const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = matchMedia('(max-width: 860px)');
const STEPS = scenario();

// ── formatting ───────────────────────────────────────────────────────────
function amount(b, digits = 8) {
	const neg = b < 0n;
	if (neg) b = -b;
	const frac = (b % 100000000n).toString().padStart(8, '0').slice(0, digits).replace(/0+$/, '');
	return `${neg ? '-' : ''}${(b / 100000000n).toLocaleString('en-US')}${frac ? `.${frac}` : ''}`;
}
const money = (b, asset) => `${amount(b, asset ? 2 : 4)} ${ASSETS[asset]}`;
const micro = (ns) => (ns < 1000 ? `${ns} ns` : `${(ns / 1000).toFixed(ns < 10000 ? 1 : 0)} µs`);
const hex = (bytes) => [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const who = (u) => TRADERS[u] ?? `user ${u}`;
const el = (tag, cls, html) => {
	const n = document.createElement(tag);
	if (cls) n.className = cls;
	if (html !== undefined) n.innerHTML = html;
	return n;
};

// ── session: the recording, optionally branched by the visitor ───────────
let make;
let stage;
let session;
const view = {
	i: 0,
	k: 0,
	p: 1,
	playing: false,
	speed: 1,
	name: 'all',
	pinned: null,
	tamper: null,
	picked: null
};
const now = () => session.ops[view.i];
const event = () => now().events[view.k];

function run(lines) {
	const engine = make();
	const ops = lines.map((s) => ({ ...engine.call(s.line), note: s.note, live: s.live }));
	const records = ops.flatMap((o) => o.records);
	return { engine, ops, lines, records, layers: new Map() };
}
function layersFor(count) {
	const c = session.layers;
	if (!c.has(count))
		c.set(count, count ? merkleLayers(session.engine, session.records.slice(0, count)) : []);
	return c.get(count);
}
function branch(line) {
	const keep = session.lines.slice(0, view.i + 1);
	session = run([...keep, { line, live: true }]);
	buildTape();
	go(session.ops.length - 1, true);
}

// ── words ────────────────────────────────────────────────────────────────
function title(op) {
	const u = who(op.user);
	if (op.kind === 'D') return `${u} deposits ${money(op.amount, op.asset)}`;
	if (op.kind === 'W') return `${u} withdraws ${money(op.amount, op.asset)}`;
	if (op.kind === 'P')
		return `${u} ${op.side ? 'sells' : 'buys'} ${money(op.qty, 0)} at ${amount(op.price)} or better`;
	if (op.kind === 'C') return `${u} cancels order #${op.orderId}`;
	return 'The process dies and restarts';
}
const REASON = {
	insufficient_funds:
		'The lock failed: not enough available balance. Nothing was matched and nothing was logged.',
	unauthorized: 'That order belongs to someone else. The book is unchanged.',
	order_not_found: 'No open order has that id.'
};
/** [headline, explanation, engine function] */
function words(op, e) {
	const n = op.events.filter((x) => x.t === 'fill').length;
	if (e.t === 'recv')
		return op.kind === 'P'
			? [
					`${who(op.user)}'s order arrives`,
					'Prices and amounts are 64-bit integers scaled by 100,000,000. There are no floats anywhere in the engine.',
					'zledger_place_order'
				]
			: op.kind === 'C'
				? [
						'A cancel arrives',
						'The engine looks for the order and checks who owns it.',
						'zledger_cancel_order'
					]
				: [
						op.kind === 'D' ? 'A deposit arrives' : 'A withdrawal arrives',
						'One mutex guards the engine, so calls are handled one at a time.',
						op.kind === 'D' ? 'zledger_deposit' : 'zledger_withdraw'
					];
	if (e.t === 'reject')
		return [
			'Refused',
			REASON[e.error] ?? e.error,
			op.kind === 'C' ? 'matching.cancelOrder' : 'Ledger.lock'
		];
	if (e.t === 'fill')
		return [
			`Fill ${e.n + 1} of ${n}: ${amount(e.qty)} BTC at ${amount(e.price)}`,
			`Order #${e.restingId} is the oldest at the best price, so it trades first. The price is the resting order's price.`,
			'matching.matchLevel'
		];
	if (e.t === 'rest')
		return [
			`${amount(e.qty)} BTC joins the book`,
			`It waits at ${amount(op.price)}, behind any older order at that price.`,
			'matching.addToBook'
		];
	if (e.t === 'pull')
		return [
			'The order leaves the book',
			'Its neighbours in the queue are linked to each other. Nobody loses their place.',
			'matching.cancelOrder'
		];
	if (e.t === 'seal')
		return [
			'Call complete',
			op.records.length > 1
				? `${op.records.length} balance changes, each one in the log. The tree above it now has a new root.`
				: 'One balance change, one log record. The tree above the log now has a new root.',
			'merkle.root'
		];
	if (e.t === 'crash')
		return [
			'Memory is gone',
			`No clean shutdown. All that survives is ${op.firstRecord} ledger records and the order log on disk.`,
			''
		];
	if (e.t === 'replay')
		return [
			'Balances are rebuilt from the log',
			'Each record carries the balance after the change, so replay sets values instead of redoing arithmetic. Its checksum is verified before it is applied.',
			'persist.replayFile'
		];
	if (e.t === 'reopen')
		return [
			'The book is rebuilt from the order log',
			'The last record for each order wins. Open ones go back in id order, which restores the queue at each price.',
			'persist.replayOrders'
		];
	if (e.t === 'check')
		return recovered(op)
			? [
					'Nothing was lost',
					'Compared just now: every balance and every open order matches the moment before the crash.',
					'zledger_engine_create_ex'
				]
			: [
					'The state differs',
					'The recovered state does not match the moment before the crash.',
					'zledger_engine_create_ex'
				];
	const u = who(e.user);
	const sum = money(e.amount, e.asset);
	const step = e.n !== undefined ? `Settling fill ${e.n + 1} of ${n}. ` : '';
	return {
		deposit: [
			`${u} is credited ${sum}`,
			'The new balance is written to the log before the call returns.',
			'Ledger.credit'
		],
		withdraw: [
			`${u} is debited ${sum}`,
			'Only available money can leave. Locked money cannot.',
			'Ledger.debit'
		],
		lock: [
			`${sum} is locked`,
			'The money is set aside before the order touches the book, so a match can always be paid for.',
			'Ledger.lock'
		],
		pay: [
			`${u} pays ${sum}`,
			`${step}It comes out of the money locked for the order.`,
			'Ledger.settleMatch'
		],
		receive: [`${u} receives ${sum}`, `${step}The buyer gets the coins.`, 'Ledger.settleMatch'],
		deliver: [
			`${u} hands over ${sum}`,
			`${step}The same coins leave the seller's locked balance.`,
			'Ledger.settleMatch'
		],
		paid: [
			`${u} is paid ${sum}`,
			`${step}Four entries, and the totals have not moved.`,
			'Ledger.settleMatch'
		],
		refund: [
			`${sum} is unlocked`,
			`${u} locked enough for the limit price but traded at better ones. The difference goes back.`,
			'Ledger.unlock'
		],
		release: [
			`${sum} is unlocked`,
			`The rest of the order will never trade, so ${u} gets the money back.`,
			'Ledger.unlock'
		]
	}[e.tag];
}

// ── inspector ────────────────────────────────────────────────────────────
const FIELDS = [
	[
		0,
		4,
		'crc32',
		'#b67cff',
		(r) => hex(r.slice(0, 4).reverse()),
		'checksum of the 48 bytes after it'
	],
	[4, 12, 'user_id', '#ece8f5', (_, e) => `${e.user} (${who(e.user)})`],
	[12, 13, 'asset_idx', '#ff9466', (_, e) => `${e.asset} (${ASSETS[e.asset] ?? '?'})`],
	[13, 14, 'entry_type', '#ff9466', (_, e) => `${e.type} (${ENTRY[e.type] ?? '?'})`],
	[14, 20, 'padding', '#77728a', () => 'zeros, to align the next field'],
	[20, 28, 'amount', '#4fd1b5', (_, e) => amount(e.amount)],
	[
		28,
		36,
		'reference_id',
		'#a9a4b8',
		(_, e) => `${e.ref}`,
		'the order, match or deposit behind it'
	],
	[36, 44, 'balance_after', '#ece8f5', (_, e) => amount(e.available)],
	[44, 52, 'locked_after', '#b67cff', (_, e) => amount(e.locked)]
];
const parts = {};
function buildSide() {
	const side = $('side');
	const add = (id, head) => {
		const s = el('section', '', head ? `<h2>${head}</h2>` : '');
		parts[id] = el('div');
		s.append(parts[id]);
		side.append(s);
		return s;
	};
	add('call');
	add('spine', 'Inside this call <small id="count"></small>');
	parts.spine.id = 'spine';
	parts.spine.tabIndex = 0;
	parts.spine.setAttribute('role', 'slider');
	parts.spine.setAttribute('aria-label', 'Event inside this call');
	parts.fn = el('p', 'fn');
	parts.spine.after(parts.fn);
	add('depth', 'Order book <small>BTC waiting at each price</small>');
	add(
		'accounts',
		'Accounts <small>white available, <span class="hot">violet locked</span></small>'
	);
	add(
		'record',
		'Log record <small class="pager"><button id="recPrev" aria-label="Previous record">&#8592;</button><span id="recNo"></span><button id="recNext" aria-label="Next record">&#8594;</button></small>'
	);
	add('timing', 'Time per call <small id="tnow"></small>');

	const scrub = (ev) => {
		const r = parts.spine.getBoundingClientRect();
		seek(Math.floor(((ev.clientX - r.left) / r.width) * now().events.length));
	};
	parts.spine.addEventListener('pointerdown', (ev) => {
		parts.spine.setPointerCapture(ev.pointerId);
		scrub(ev);
	});
	parts.spine.addEventListener('pointermove', (ev) => ev.buttons && scrub(ev));
	parts.spine.addEventListener('keydown', (ev) => {
		const d = { ArrowLeft: -1, ArrowRight: 1 }[ev.key];
		if (d) {
			ev.preventDefault();
			ev.stopPropagation();
			seek(view.k + d);
		}
	});
	$('recPrev').onclick = () => pin(focusRecord() - 1);
	$('recNext').onclick = () => pin(focusRecord() + 1);
}

/** The record under inspection: the visitor's choice, else the one being written. */
function focusRecord() {
	if (view.pinned !== null) return view.pinned;
	const e = event();
	if (e.t === 'entry') return e.index;
	return Math.max(
		0,
		now().firstRecord +
			(view.k && !['recv', 'fill', 'rest', 'reject', 'pull'].includes(e.t)
				? now().records.length
				: 0) -
			1
	);
}
function pin(i) {
	const max = stageState.sealed - 1;
	view.pinned = Math.max(0, Math.min(max, i));
	view.tamper = null;
	view.playing = false;
	refresh();
}
function tamper(byte) {
	const i = focusRecord();
	if (view.tamper?.index === i && view.tamper.byte === byte) view.tamper = null;
	else {
		const bytes = session.records[i].slice();
		bytes[byte] ^= 1;
		view.tamper = { index: i, byte, bytes };
	}
	view.pinned = i;
	view.playing = false;
	refresh();
}

let stageState = null;
let lastCall = -1;
function drawSide() {
	const op = now();
	const e = event();
	const s = stageState;
	const ns = view.i < TIMING.ns.length && !op.live ? TIMING.ns[view.i] : null;
	const status = op.rc
		? '<b class="bad">refused</b>'
		: op.kind === 'P'
			? `<b>${op.status === 2 ? 'filled' : op.status === 1 ? 'partly filled, rest is open' : 'open'}</b>`
			: '<b>done</b>';
	if (lastCall !== op) {
		lastCall = op;
		parts.call.innerHTML = `<p class="call">${title(op)}</p><p class="facts"><span>${status}</span>${
			op.orderId ? `<span>order <b class="m">#${op.orderId}</b></span>` : ''
		}<span>${op.live ? '<b class="hot">your call, run in this browser</b>' : `call <b>${view.i + 1}</b> of ${STEPS.length}`}</span></p>`;
		parts.spine.innerHTML = op.events.map((x) => `<s class="${x.t}"></s>`).join('');
		parts.spine.style.setProperty('--c', op.side ? 'var(--ask)' : 'var(--bid)');
		drawTiming(ns);
	}
	[...parts.spine.children].forEach((n, i) => {
		n.classList.toggle('on', i === view.k);
		n.classList.toggle('past', i < view.k);
	});
	const [head, body, fn] = words(op, e);
	parts.spine.setAttribute('aria-valuemin', 1);
	parts.spine.setAttribute('aria-valuemax', op.events.length);
	parts.spine.setAttribute('aria-valuenow', view.k + 1);
	parts.spine.setAttribute('aria-valuetext', head);
	$('count').textContent = `${view.k + 1} / ${op.events.length}`;
	parts.fn.textContent = fn || 'no engine running';
	$('caption').firstChild.textContent = head;
	$('caption').lastChild.textContent = body;

	// Depth
	const levels = [new Map(), new Map()];
	for (const o of s.orders)
		levels[o.side].set(o.price, (levels[o.side].get(o.price) ?? 0n) + o.qty - o.filled);
	const sorted = levels.map((m, side) =>
		[...m].sort((a, b) => Number(side ? a[0] - b[0] : b[0] - a[0])).slice(0, 6)
	);
	const most = Math.max(1, ...sorted.flat().map((x) => Number(x[1])));
	let html = '';
	for (let r = 0; r < 6; r++)
		for (const side of [0, 1]) {
			const l = sorted[side][r];
			const w = l ? (Number(l[1]) / most) * 100 : 0;
			const a = l ? `<span>${amount(l[0])}</span>` : '';
			const b = l ? `<em>${amount(l[1])}</em>` : '';
			html += `<div class="${side ? 'ask' : 'bid'}" style="--w:${w}%">${side ? a + b : b + a}</div>`;
		}
	parts.depth.className = 'depth';
	parts.depth.innerHTML = html;

	// Accounts
	const max = [5e8, 4e13];
	const total = [0n, 0n];
	const cell = (u, a) => {
		const b = s.balances.get(u * 256 + a);
		if (!b) return '<td class="mute">0</td>';
		total[a] += b.available + b.locked;
		return `<td>${amount(b.available + b.locked, a ? 0 : 3)}<div class="bar"><u style="width:${(Number(b.available) / max[a]) * 100}%"></u><u style="width:${(Number(b.locked) / max[a]) * 100}%"></u></div></td>`;
	};
	const rows = TRADERS.slice(1).map((n, i) => {
		const on = e.t === 'entry' && e.user === i + 1;
		return `<tr class="${on ? 'on' : ''}"><td>${n}</td>${cell(i + 1, 0)}<td></td>${cell(i + 1, 1)}</tr>`;
	});
	const mid = e.t === 'entry' && ['pay', 'deliver'].includes(e.tag);
	const rebuilding = e.t === 'crash' || (e.t === 'replay' && view.p < 1);
	parts.accounts.innerHTML = `<table><tr><th></th><th style="width:38%">BTC</th><th style="width:14px"></th><th style="width:38%">USDT</th></tr>${rows.join('')}
		<tr><td class="mute">total</td><td>${amount(total[0])}</td><td></td><td>${amount(total[1])}</td></tr></table>
		<p class="note">${rebuilding ? 'Totals are incomplete until the whole log has been read back.' : mid ? 'Half-way through a transfer: the matching credit is a later entry of the same call.' : 'Trades move money between rows. Only deposits and withdrawals change the totals.'}</p>`;
	drawRecord();
}

function drawRecord() {
	const i = focusRecord();
	const has = stageState.sealed > 0 && session.records[i];
	$('recNo').textContent = has ? `${i + 1} of ${stageState.sealed}` : 'empty';
	if (!has) {
		parts.record.innerHTML = '<p class="note">Nothing has been written yet.</p>';
		return;
	}
	const t = view.tamper;
	const bytes = t ? t.bytes : session.records[i];
	const entry = decodeEntry(bytes);
	const { engine } = session;
	const fieldOf = (b) => FIELDS.find((f) => b >= f[0] && b < f[1]);
	const layers = layersFor(stageState.sealed);
	const root = layers.at(-1)[0];
	const proof = proofOf(layers, i);
	const crcOk = engine.crc(bytes.slice(4)) === entry.crc;
	const proofOk = engine.verify(bytes.slice(4), i, proof, root);
	let opens = true;
	if (t) {
		const wal = engine.wal();
		wal.set(bytes, 4 + i * 52);
		opens = engine.opens(wal);
	}
	parts.record.innerHTML = `<div class="hex">${[...bytes]
		.map((b, n) => {
			const f = fieldOf(n);
			return `<button data-b="${n}" class="${t?.byte === n ? 'flip' : ''}" style="--f:${f[3]}" aria-label="${f[2]} byte ${b.toString(16)}, flip a bit">${b.toString(16).padStart(2, '0')}</button>`;
		})
		.join('')}</div><p class="decode"></p><ul class="checks">
		<li class="${crcOk ? '' : 'no'}">${crcOk ? 'CRC-32 matches' : 'CRC-32 does not match the bytes'}</li>
		<li class="${opens ? '' : 'no'}">${opens ? 'The engine opens this log' : 'The engine refuses to open this log'}</li>
		<li class="${proofOk ? '' : 'no'}">${proofOk ? `Proven by ${proof.length} hashes up to root <span class="m">${hex(root).slice(0, 10)}</span>` : 'The Merkle proof no longer reaches the root'}</li></ul>
		<p class="note">${t ? `${t.byte < 4 ? 'You changed the stored checksum. The entry itself is intact, so its proof still holds.' : 'You changed one bit.'} Click the red byte to undo.` : 'Click any byte to flip one bit and see what notices. The Merkle module is separate: this page runs it over the log, and the engine does not call it while trading.'}</p>`;
	const decode = parts.record.querySelector('.decode');
	const tell = (b) => {
		const f = fieldOf(b);
		decode.innerHTML = `<span class="m" style="color:${f[3]}">${f[2]}</span> ${f[4](bytes, entry)}${f[5] ? `<br><span class="mute">${f[5]}</span>` : ''}`;
	};
	const idle = () =>
		t
			? tell(t.byte)
			: (decode.innerHTML = `${who(entry.user)}: ${ENTRY[entry.type]} ${money(entry.amount, entry.asset)}<br><span class="mute">leaves ${amount(entry.available, 2)} available, ${amount(entry.locked, 2)} locked</span>`);
	idle();
	parts.record.querySelectorAll('[data-b]').forEach((b) => {
		b.onpointerenter = b.onfocus = () => tell(+b.dataset.b);
		b.onpointerleave = b.onblur = idle;
		b.onclick = () => tamper(+b.dataset.b);
	});
}

function drawTiming(ns) {
	const top = Math.log(Math.max(...TIMING.ns) / 60);
	$('tnow').textContent = ns === null ? 'recorded calls only' : micro(ns);
	parts.timing.innerHTML = `<div class="lat">${TIMING.ns
		.map(
			(n, i) =>
				`<button data-i="${i}" class="${i === view.i && ns !== null ? 'on' : ''}" aria-label="Call ${i + 1}: ${micro(n)}" title="${micro(n)}"><span style="height:${Math.max(4, (Math.log(n / 60) / top) * 100)}%"></span></button>`
		)
		.join(
			''
		)}</div><p class="note">Log scale. Median of ${TIMING.runs} native runs on an ${TIMING.cpu.replace(/ with .*/, '')}, including the write to the log but no fsync.</p>`;
	parts.timing
		.querySelectorAll('[data-i]')
		.forEach((b) => (b.onclick = () => (reset(), go(+b.dataset.i, true))));
}

// ── tape, chapters ───────────────────────────────────────────────────────
const CHAPTERS = {
	deposit: 'Deposit',
	rest: 'Lock',
	fill: 'One fill',
	sweep: 'Sweep',
	restrem: 'Partial fill',
	cancel: 'Cancel',
	broke: 'Refusal',
	crash: 'Crash'
};
function chip(op) {
	const u = who(op.user);
	const q = op.qty !== undefined ? amount(op.qty) : '';
	if (op.kind === 'D') return `${u} +${amount(op.amount, 0)} ${ASSETS[op.asset]}`;
	if (op.kind === 'W') return `${u} -${amount(op.amount, 0)} ${ASSETS[op.asset]}`;
	if (op.kind === 'P')
		return `<b class="${op.rc ? 'bad' : op.side ? 'ask' : 'bid'}">${op.side ? 'sell' : 'buy'}</b> ${q} at ${amount(op.price)}`;
	if (op.kind === 'C') return `<b class="${op.rc ? 'bad' : ''}">cancel</b> #${op.orderId}`;
	return '<b class="hot">crash</b>';
}
function reset() {
	if (!session.ops.some((o) => o.live)) return;
	session = run(STEPS);
	buildTape();
}
function buildTape() {
	const tape = $('tape');
	tape.replaceChildren(
		...session.ops.map((op, i) => {
			const b = el('button', op.live ? 'live' : '', chip(op));
			b.setAttribute('role', 'option');
			b.tabIndex = -1;
			b.onclick = () => go(i, true);
			return b;
		})
	);
	if (session.ops.some((o) => o.live)) {
		const b = el('button', 'back', 'Back to the recording');
		b.onclick = () => {
			const i = session.ops.findIndex((o) => o.live) - 1;
			reset();
			go(i, false);
		};
		tape.append(b);
	}
}
function buildBar() {
	for (const [note, name] of Object.entries(CHAPTERS)) {
		const b = el('button', '', name);
		b.dataset.note = note;
		b.onclick = () => {
			reset();
			go(
				STEPS.findIndex((s) => s.note === note),
				true
			);
		};
		$('chapters').append(b);
	}
	for (const [name, v] of Object.entries(VIEWS)) {
		const b = el('button', '', v.name);
		b.dataset.view = name;
		b.onclick = () => look(name);
		$('views').append(b);
	}
	$('play').onclick = toggle;
	$('prev').onclick = () => go(view.i - 1, false);
	$('next').onclick = () => go(view.i + 1, true);
	$('speed').onclick = () => {
		view.speed = { 0.5: 1, 1: 2, 2: 4, 4: 0.5 }[view.speed];
		$('speed').textContent = `${view.speed}×`;
	};
}

// ── ticket ───────────────────────────────────────────────────────────────
function buildTicket() {
	const f = $('ticket');
	f.user.innerHTML = TRADERS.slice(1)
		.map((n, i) => `<option value="${i + 1}">${n}</option>`)
		.join('');
	f.user.value = 7;
	const values = () => ({
		user: +f.user.value,
		side: +f.side.value,
		px: MID + f.px.value * TICK,
		qty: Math.round(f.qty.value * 1e8)
	});
	const show = () => {
		const v = values();
		$('pxOut').textContent = v.px.toLocaleString('en-US');
		$('qtyOut').textContent = `${amount(BigInt(v.qty))} BTC`;
		const a = v.side ? 0 : 1;
		const have = now().after.balances.get(v.user * 256 + a)?.available ?? 0n;
		const need = v.side ? BigInt(v.qty) : (BigInt(v.px) * 100000000n * BigInt(v.qty)) / 100000000n;
		$('funds').innerHTML =
			`Locks ${money(need, a)}. ${who(v.user)} has ${money(have, a)} available${need > have ? ', so <span class="bad">the engine will refuse it</span>.' : '.'}`;
	};
	f.oninput = show;
	const open = (yes) => {
		f.hidden = !yes;
		$('compose').setAttribute('aria-expanded', yes);
		if (yes) {
			view.playing = false;
			finish();
			show();
			f.user.focus();
		} else $('compose').focus();
	};
	$('compose').onclick = () => open(f.hidden);
	$('closeTicket').onclick = () => open(false);
	f.onkeydown = (e) => {
		e.stopPropagation();
		if (e.key === 'Escape') open(false);
	};
	f.onsubmit = (e) => {
		e.preventDefault();
		const v = values();
		f.hidden = true;
		$('compose').setAttribute('aria-expanded', false);
		branch(`P ${v.user} ${v.side} ${v.px * 1e8} ${v.qty}`);
	};
	return { open };
}

// ── playback ─────────────────────────────────────────────────────────────
function duration(op, e) {
	if (e.t === 'replay') return 3.2;
	if (e.t === 'crash' || e.t === 'reopen') return 1.8;
	if (e.t === 'seal' || e.t === 'check') return 1.5;
	const n = op.events.length;
	const squeeze = n > 14 ? Math.max(0.42, 14 / n) : 1;
	return (
		(e.t === 'fill' ? 1.25 : e.t === 'entry' ? 0.95 : 1.1) *
		Math.max(squeeze, e.t === 'fill' ? 0.62 : 0)
	);
}
function go(i, play) {
	view.i = Math.max(0, Math.min(session.ops.length - 1, i));
	view.playing = play && !calm.matches;
	view.k = view.playing ? 0 : now().events.length - 1;
	view.p = view.playing ? 0 : 1;
	unpin();
	const url = new URL(location);
	if (now().live) url.searchParams.delete('call');
	else url.searchParams.set('call', view.i + 1);
	history.replaceState(null, '', url);
	refresh();
	const chips = $('tape').children;
	[...chips].forEach((c, n) => c.setAttribute('aria-selected', n === view.i));
	const c = chips[view.i];
	$('tape').scrollTo({
		left: c.offsetLeft - $('tape').offsetLeft - $('tape').clientWidth / 2 + c.offsetWidth / 2,
		behavior: calm.matches ? 'auto' : 'smooth'
	});
	document
		.querySelectorAll('#chapters button')
		.forEach((b) => b.setAttribute('aria-pressed', !now().live && b.dataset.note === now().note));
}
function unpin() {
	view.pinned = view.tamper = view.picked = null;
	$('card').hidden = true;
}
function seek(k) {
	view.k = Math.max(0, Math.min(now().events.length - 1, k));
	view.p = calm.matches ? 1 : 0;
	view.playing = false;
	unpin();
	refresh();
}
function finish() {
	view.k = now().events.length - 1;
	view.p = 1;
	unpin();
	refresh();
}
function toggle() {
	const end = view.k === now().events.length - 1 && view.p >= 1;
	if (!view.playing && end) {
		if (view.i === session.ops.length - 1) go(0, true);
		else go(view.i + 1, true);
		view.playing = true;
	} else view.playing = !view.playing;
	if (view.playing) unpin();
	refresh();
}

let dirty = true;
let settle = 0;
function refresh() {
	compose();
	drawSide();
	$('play').textContent = view.playing ? 'Pause' : 'Play';
	$('play').setAttribute('aria-label', view.playing ? 'Pause' : 'Play');
	dirty = true;
}
function compose() {
	const r = stage.compose({
		op: now(),
		k: view.k,
		p: view.p,
		records: session.records,
		layersFor,
		focus: view.pinned ?? focusRecord(),
		tamper: view.tamper,
		picked: view.picked,
		zone: view.name
	});
	stageState = r.state;
	anchors = r.anchors;
}

// ── labels ───────────────────────────────────────────────────────────────
let anchors = {};
const tags = {};
function label(key, text, at, cls = '', lift = 20, below = false) {
	let n = tags[key];
	if (!n) {
		n = tags[key] = el('div', `lb ${cls}`, '<span></span><i></i>');
		$('labels').append(n);
	}
	n.used = true;
	if (n.firstChild.textContent !== text) n.firstChild.textContent = text;
	const [x, y] = stage.camera.project(at, stage.size);
	n.style.transform = `translate(${x.toFixed(1)}px,${(y - lift).toFixed(1)}px) translate(-50%,${below ? 0 : -100}%)`;
}
function drawLabels() {
	for (const n of Object.values(tags)) n.used = false;
	const a = anchors;
	const op = now();
	const all = view.name === 'all';
	const small = narrow.matches;
	if (all) {
		label('ledger', 'Ledger', a.ledger);
		label('book', 'Order book', a.book);
		label('log', 'Write-ahead log', a.log, 'under', 0, true);
	}
	const near = (...names) => all || names.includes(view.name);
	if (a.root && near('proof')) label('root', all ? 'Merkle root' : 'root', a.root);
	if (view.name === 'log' && !small) {
		const n = stage.solid.now(`r${view.pinned ?? focusRecord()}`);
		if (n)
			for (const [b, text] of [
				[1.5, 'crc32'],
				[23.5, 'amount'],
				[39.5, 'balance_after'],
				[47.5, 'locked_after']
			])
				label(`f${b}`, text, stage.byteAt(b, n), 'field', 6);
	}
	if (a.taker && near('book', 'ledger')) {
		const t = stageState.taker;
		const left = t ? t.qty - t.filled : event().t === 'fill' ? 0n : op.qty;
		label(
			'taker',
			`${op.side ? 'sell' : 'buy'} ${amount(left)}`,
			a.taker,
			`tag ${op.side ? 'ask' : 'bid'}`,
			10
		);
		tags.taker.className = `lb tag ${op.side ? 'ask' : 'bid'}`;
	} else if (near('book') && !(all && small)) {
		if (a.bid) label('bid', `bid ${amount(a.bid.price)}`, a.bid.at, 'tag bid', 10);
		const tight = a.bid && a.ask && Number(a.ask.price - a.bid.price) / 1e8 < (all ? 201 : 101);
		if (a.ask) label('ask', `ask ${amount(a.ask.price)}`, a.ask.at, 'tag ask', tight ? 40 : 10);
	}
	for (const n of Object.values(tags)) n.hidden = !n.used;
}

// ── camera and pointer ───────────────────────────────────────────────────
function frameRect() {
	const { w, h } = stage.size;
	return narrow.matches
		? { x: 12, y: 104, w: w - 24, h: h - 196 }
		: { x: 34, y: 118, w: w - 68, h: h - 218 };
}
function look(name) {
	const changed = view.name !== name;
	view.name = name;
	stage.view(name, frameRect());
	if (changed && session && stageState) compose();
	document
		.querySelectorAll('#views button')
		.forEach((b) => b.setAttribute('aria-pressed', b.dataset.view === name));
	dirty = true;
}
function buildPointer() {
	const cv = $('gl');
	const at = new Map();
	let moved = 0;
	let gap = 0;
	const free = () =>
		document
			.querySelectorAll('#views button')
			.forEach((b) => b.setAttribute('aria-pressed', false));
	cv.addEventListener('contextmenu', (e) => e.preventDefault());
	cv.addEventListener('pointerdown', (e) => {
		cv.setPointerCapture(e.pointerId);
		at.set(e.pointerId, [e.offsetX, e.offsetY]);
		moved = at.size > 1 ? 99 : 0;
		gap = 0;
		cv.classList.add('drag');
	});
	cv.addEventListener('pointermove', (e) => {
		const old = at.get(e.pointerId);
		if (!old) return;
		const d = [e.offsetX - old[0], e.offsetY - old[1]];
		at.set(e.pointerId, [e.offsetX, e.offsetY]);
		moved += Math.hypot(...d);
		if (moved < 4) return;
		$('card').hidden = true;
		free();
		const c = stage.camera;
		if (at.size === 2) {
			const [a, b] = [...at.values()];
			const g = Math.hypot(a[0] - b[0], a[1] - b[1]);
			if (gap) c.zoom(g / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, stage.size);
			gap = g;
			c.pan(d[0] / 2, d[1] / 2);
		} else if (e.shiftKey || e.buttons & 6) c.pan(...d);
		else {
			c.to.az -= d[0] * 0.006;
			c.to.el = Math.max(0.12, Math.min(1.45, c.to.el + d[1] * 0.006));
		}
		dirty = true;
	});
	const up = (e) => {
		if (!at.delete(e.pointerId)) return;
		gap = 0;
		if (!at.size) cv.classList.remove('drag');
		if (moved < 4 && e.type === 'pointerup') choose(e.offsetX, e.offsetY);
	};
	cv.addEventListener('pointerup', up);
	cv.addEventListener('pointercancel', up);
	cv.addEventListener(
		'wheel',
		(e) => {
			e.preventDefault();
			free();
			$('card').hidden = true;
			stage.camera.zoom(
				Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0014)),
				e.offsetX,
				e.offsetY,
				stage.size
			);
			dirty = true;
		},
		{ passive: false }
	);
}
function choose(x, y) {
	const hit = stage.pick(x, y);
	const card = $('card');
	card.hidden = true;
	view.picked = null;
	if (hit?.record !== undefined) return pin(hit.record);
	if (hit?.order || hit?.balance !== undefined) {
		view.playing = false;
		if (hit.order) {
			const o = hit.order;
			const live = now().after.orders.some((z) => z.id === o.id);
			view.picked = o.id;
			card.innerHTML = `<strong class="${o.side ? 'ask' : 'bid'}">${o.side ? 'Sell' : 'Buy'} order #${o.id}</strong><p>${who(o.user)}, ${amount(o.price)} USDT</p><p>${amount(o.qty - o.filled)} of ${amount(o.qty)} BTC left</p><p>${hit.q ? `${hit.q} ahead of it at this price` : 'next to trade at this price'}</p>${live ? `<button>Cancel it as ${who(o.user)}</button>` : ''}`;
			const b = card.querySelector('button');
			if (b) b.onclick = () => branch(`C ${o.user} ${o.id}`);
		} else {
			const b = stageState.balances.get(hit.balance);
			const a = hit.balance & 255;
			card.innerHTML = `<strong>${who(hit.balance >> 8)}, ${ASSETS[a]}</strong><p>${amount(b.available)} available</p><p class="hot">${amount(b.locked)} locked</p>`;
		}
		card.hidden = false;
		card.style.left = `${Math.max(8, Math.min(stage.size.w - card.offsetWidth - 8, x + 14))}px`;
		card.style.top = `${Math.max(8, Math.min(stage.size.h - card.offsetHeight - 8, y - 20))}px`;
	}
	refresh();
}

// ── main loop ────────────────────────────────────────────────────────────
function loop() {
	let last = performance.now();
	const box = $('stage');
	new ResizeObserver(() => {
		stage.resize(box.clientWidth, box.clientHeight);
		look(view.name);
	}).observe(box);
	const frame = (t) => {
		requestAnimationFrame(frame);
		const dt = Math.min(0.05, (t - last) / 1000);
		last = t;
		const op = now();
		const e = event();
		const animating = view.p < 1;
		if (view.playing || animating) {
			view.p += (dt * (view.playing ? view.speed : 1)) / duration(op, e);
			if (view.p >= 1) {
				if (view.playing && view.k < op.events.length - 1) {
					view.k++;
					view.p = 0;
					refresh();
				} else {
					view.p = 1;
					if (view.playing) {
						view.playing = false;
						refresh();
					} else compose();
				}
			} else {
				compose();
				if (e.t === 'replay') drawSide();
			}
			dirty = true;
		}
		if (!dirty && settle <= 0) return;
		const moving = stage.render(dt, calm.matches);
		drawLabels();
		settle = moving || dirty ? 4 : settle - 1;
		dirty = false;
	};
	requestAnimationFrame(frame);
}

async function start() {
	const bytes = Uint8Array.from(atob(WASM_BASE64), (c) => c.charCodeAt(0));
	make = await loadEngine(bytes);
	session = run(STEPS);
	$('sub').textContent =
		'An exchange engine written in Zig. The real one, compiled to WebAssembly and running on this page.';
	await Promise.race([
		document.fonts?.load('500 44px "Space Mono"'),
		new Promise((r) => setTimeout(r, 1200))
	]);
	stage = new Stage($('gl'));
	buildSide();
	buildBar();
	const ticket = buildTicket();
	buildTape();
	buildPointer();
	stage.resize($('stage').clientWidth, $('stage').clientHeight);
	const q = new URLSearchParams(location.search);
	look(VIEWS[q.get('view')] ? q.get('view') : narrow.matches ? 'book' : 'all');
	const asked = parseInt(q.get('call'), 10);
	if (asked >= 1 && asked <= STEPS.length) go(asked - 1, q.has('play'));
	else
		go(
			STEPS.findIndex((s) => s.note === 'sweep'),
			true
		);
	stage.camera.now = { ...stage.camera.to };
	window.addEventListener('keydown', (e) => {
		if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))
			return;
		const names = Object.keys(VIEWS);
		if (e.key === ' ' && e.target.tagName !== 'BUTTON') toggle();
		else if (e.key === 'ArrowRight') go(view.i + 1, false);
		else if (e.key === 'ArrowLeft') go(view.i - 1, false);
		else if (e.key === '.') seek(view.k + 1);
		else if (e.key === ',') seek(view.k - 1);
		else if (e.key === 'n') ticket.open(true);
		else if (names[e.key - 1]) look(names[e.key - 1]);
		else return;
		e.preventDefault();
	});
	loop();
	window.__zledger = { view, session: () => session, stage, look, go, seek, LANES };
}
start().catch((err) => {
	console.error(err);
	$('stage').append(
		el('p', '', 'This page needs WebGL and WebAssembly, and one of them is not available here.')
	);
	$('stage').lastChild.id = 'fail';
});
