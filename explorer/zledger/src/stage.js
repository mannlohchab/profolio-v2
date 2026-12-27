// The 3D machine: ledger bed, order book, write-ahead log, Merkle tree.
import { C, Boxes, Glows, Lines, Arcs, Camera, seg, floorText } from './gfx.js';
import { MID, TICK, TRADERS } from '../scenario.mjs';
import { decodeEntry } from './engine.js';
import { stateAt } from './state.js';

const T = window.THREE;
const num = (b) => Number(b) / 1e8;
export const LANES = 8;
const laneX = (price) => (num(price) - MID) / TICK;
const RAIL = 4.6;
const QH = 3.1; // block height per BTC
const LED = { btc: -14.4, usdt: -12.5, z: (u) => -4.2 + (u - 1) * 1.2 };
const LOG = { x: 11.4, gap: 0.42, n: 26, h: 3, w: 6.2, z: 1.2 };
const TREE = { x0: 11.4, x1: 23, z: -4.2, y0: 1.2, dy: 1.02 };
const PORT = [-10.1, 0.2, 7.3];
const FIELD = [
	[0, 4, C.hot],
	[4, 12, C.pale],
	[12, 13, C.ask],
	[13, 14, C.ask],
	[14, 20, C.slab],
	[20, 28, C.bid],
	[28, 36, C.dim],
	[36, 44, C.pale],
	[44, 52, C.hot]
];
export const VIEWS = {
	all: {
		box: [
			[-17, 0, -4.6],
			[22.6, 7.2, 6.4]
		],
		az: -0.5,
		el: 0.58,
		name: 'Whole engine'
	},
	ledger: {
		box: [
			[-17, 0, -5],
			[-10.4, 4, 6.4]
		],
		az: -0.62,
		el: 0.62,
		name: 'Ledger'
	},
	book: {
		box: [
			[-8.6, 0, -4],
			[8.6, 3, 6.6]
		],
		az: -0.34,
		el: 0.72,
		name: 'Order book'
	},
	log: {
		box: [
			[10.8, 0, -2.4],
			[22.4, 3.4, 4.8]
		],
		az: -0.98,
		el: 0.4,
		name: 'Log'
	},
	proof: {
		box: [
			[10.8, 0, -4.6],
			[23.2, 9.6, 1]
		],
		az: -0.16,
		el: 0.24,
		name: 'Merkle proof'
	}
};

export class Stage {
	constructor(canvas) {
		this.canvas = canvas;
		this.gl = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
		this.gl.setClearColor(0x000000, 0);
		this.scene = new T.Scene();
		this.camera = new Camera();
		this.lines = new Lines(this.scene, 1200);
		this.treeLines = new Lines(this.scene, 4000);
		this.solid = new Boxes(this.scene, 700);
		this.ghost = new Boxes(this.scene, 300, { ghost: true });
		this.arcs = new Arcs(this.scene);
		this.treeDots = new Glows(this.scene, 1200, true);
		this.glow = new Glows(this.scene, 300);
		this.size = { w: 1, h: 1 };
		this.fixed();
	}
	fixed() {
		const v = [];
		for (let x = -26; x <= 32; x += 2) seg(v, [x, -0.32, -12], [x, -0.32, 14], C.dim, 0.05, 0.1);
		for (let z = -12; z <= 14; z += 2) seg(v, [-26, -0.32, z], [32, -0.32, z], C.dim, 0.1, 0.05);
		for (let i = -LANES; i <= LANES; i++) {
			const c = i < 0 ? C.bid : i > 0 ? C.ask : C.pale;
			for (const s of [-0.43, 0.43]) seg(v, [i + s, 0.02, 3.9], [i + s, 0.02, -4], c, 0.4, 0.04);
			if (i % 2 === 0)
				floorText(this.scene, (MID + i * TICK).toLocaleString('en-US'), i, 6.1, 0.6, {
					align: 'center',
					color: i < 0 ? '#79c9b8' : i > 0 ? '#e2a384' : '#cfcad9'
				});
		}
		seg(v, [-8.5, 0.03, RAIL], [8.5, 0.03, RAIL], C.pale, 0.5);
		seg(v, [-8.5, 0.03, RAIL + 0.08], [8.5, 0.03, RAIL + 0.08], C.pale, 0.2);
		for (let u = 1; u < TRADERS.length; u++)
			floorText(this.scene, TRADERS[u], -15.7, LED.z(u), 0.8, { align: 'right', color: '#a9a4b8' });
		floorText(this.scene, 'BTC', LED.btc, 6.2, 0.62, { align: 'center' });
		floorText(this.scene, 'USDT', LED.usdt, 6.2, 0.62, { align: 'center' });
		this.lines.set(v);
	}
	resize(w, h) {
		if (w === this.size.w && h === this.size.h) return;
		this.size = { w, h };
		this.gl.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
		this.gl.setSize(w, h, false);
	}
	view(name, rect) {
		const v = VIEWS[name];
		this.camera.fit(v.box, rect, this.size, { az: v.az, el: v.el });
	}
	cell(user, asset) {
		return [asset ? LED.usdt : LED.btc, 0, LED.z(user)];
	}

	/** Lay out everything for (operation, event, progress). Returns label anchors. */
	compose({ op, k, p, records, layersFor, focus, tamper, picked, zone }) {
		const e = op.events[k];
		const replayAll = splitCount(op, k, p);
		const s = stateAt(op, k, records, replayAll);
		const { ghost, glow, arcs } = this;
		// In a close-up the other stations step back.
		const near = (z) => zone === 'all' || z.includes(zone);
		const lit = {
			ledger: near('ledger') ? 1 : 0.22,
			book: near('book') ? 1 : 0.22,
			log: near('log proof') ? 1 : 0.22
		};
		let level = 1;
		const solid = {
			begin: () => this.solid.begin(),
			end: () => this.solid.end(),
			put: (key, pos, size, c, [f, e2, a = 1, h = 0], opt) =>
				this.solid.put(key, pos, size, c, [f, e2, a * level, h], opt)
		};
		solid.begin();
		ghost.begin();
		glow.begin();
		arcs.begin();
		const anchors = {};

		// Beds
		level = lit.ledger;
		solid.put('bedL', [-13.45, -0.3, 0], [4.1, 0.28, 10.4], C.slab, [0.12, 0.55]);
		level = lit.book;
		solid.put('bedB', [0, -0.3, 0.3], [17.6, 0.28, 9.8], C.slab, [0.12, 0.55]);
		level = lit.log;
		solid.put('bedW', [16.6, -0.3, LOG.z], [11.6, 0.28, 7.2], C.slab, [0.12, 0.55]);
		level = 1;
		solid.put('port', [PORT[0], -0.3, PORT[2]], [1.3, 0.3, 1.3], C.slab, [0.3, 0.8]);

		// Ledger: height is balance, locked money sits on top of available money.
		level = lit.ledger;
		const touched = e.t === 'entry' ? e.user * 256 + e.asset : -1;
		for (let u = 1; u < TRADERS.length; u++)
			for (const a of [0, 1]) {
				const key = u * 256 + a;
				const [x, , z] = this.cell(u, a);
				const b = s.balances.get(key);
				const unit = a ? 4 / 400000 : 4 / 5;
				const free = b ? num(b.available) * unit : 0;
				const held = b ? num(b.locked) * unit : 0;
				const on = key === touched;
				solid.put(`cell${key}`, [x, 0, z], [1.3, 0.05, 0.9], C.slab, [0.25, b ? 0.7 : 0.35]);
				if (free > 0)
					solid.put(
						`free${key}`,
						[x, 0.05, z],
						[0.95, Math.max(0.03, free), 0.62],
						C.pale,
						[on ? 0.75 : 0.42, on ? 1.3 : 0.75],
						{ data: { balance: key } }
					);
				if (held > 0)
					solid.put(
						`held${key}`,
						[x, 0.07 + free, z],
						[0.95, Math.max(0.03, held), 0.62],
						C.hot,
						[on ? 1 : 0.62, on ? 1.4 : 0.9, 1, 1],
						{ data: { balance: key } }
					);
				if (on) glow.add(x, 0.3 + free + held, z, 2.2, C.hot, 0.5 * (1 - p * 0.6));
			}

		// Book: one lane per price, oldest order at the rail.
		level = lit.book;
		const queue = new Map();
		const where = new Map();
		for (const o of s.orders.sort((a, b) => a.seq - b.seq)) {
			const q = queue.get(o.price) ?? 0;
			queue.set(o.price, q + 1);
			const x = laneX(o.price);
			const z = 3.35 - q * 1.02;
			where.set(o.id, [x, z, q]);
			const c = o.side ? C.ask : C.bid;
			const left = num(o.qty - o.filled) * QH;
			const hot = (e.t === 'fill' && e.restingId === o.id) || picked === o.id;
			const born = o.id === op.orderId && e.t === 'rest';
			solid.put(
				`o${o.id}`,
				[x, 0, z],
				[0.8, Math.max(0.08, left), 0.8],
				c,
				[hot || born ? 0.95 : q ? 0.4 : 0.58, hot || born ? 1.4 : 0.85],
				{
					data: { order: o, q },
					from: born ? [x, 0, RAIL + 0.9] : undefined,
					rate: 8
				}
			);
			if (o.filled > 0n)
				ghost.put(`g${o.id}`, [x, 0, z], [0.8, num(o.qty) * QH, 0.8], c, [0, 0.7, 0.55]);
		}

		// The incoming order walks the rail from the best price outwards.
		if (op.kind === 'P') {
			const c = op.side ? C.ask : C.bid;
			const fills = op.events.filter((x) => x.t === 'fill');
			const at = e.t === 'fill' ? e : (fills[0] ?? null);
			const early = e.t === 'recv' || e.t === 'reject';
			const live = s.taker || early || e.t === 'fill';
			if (live) {
				const left = s.taker ? s.taker.qty - s.taker.filled : e.t === 'fill' ? 0n : op.qty;
				const x = early ? PORT[0] : laneX(at ? at.price : op.price);
				const z = early ? PORT[2] : RAIL + 0.9;
				const h = Math.max(0.06, Math.min(9, num(left) * QH));
				const col = e.t === 'reject' ? C.bad : c;
				solid.put('taker', [x, 0.02, z], [0.8, h, 0.8], col, [0.9, 1.5], {
					from: [PORT[0], 0, PORT[2]],
					rate: 11
				});
				if (left < op.qty)
					ghost.put(
						'takerG',
						[x, 0.02, z],
						[0.8, Math.min(9, num(op.qty) * QH), 0.8],
						c,
						[0, 0.8, 0.5],
						{ rate: 11 }
					);
				glow.add(x, 0.1, z, 3.4, col, 0.35);
				anchors.taker = [x, h + 0.3, z];
			}
			if (e.t === 'fill') {
				const x = laneX(e.price);
				const kk = Math.sin(Math.min(1, p * 1.6) * Math.PI);
				glow.add(x, 0.5, RAIL - 0.35, 4.5 * kk + 0.01, C.pale, 0.9 * kk);
				for (let i = 0; i < 14; i++) {
					const a = i * 2.399 + e.n;
					const r = p * (1.1 + ((i * 7) % 5) * 0.25);
					glow.add(
						x + Math.cos(a) * r,
						0.5 + p * 2.2 * (0.4 + ((i * 3) % 7) / 7) - p * p * 1.4,
						RAIL - 0.3 + Math.sin(a) * r,
						0.42,
						i % 2 ? c : C.pale,
						1 - p
					);
				}
			}
		}
		for (const side of [0, 1]) {
			const ps = s.orders.filter((o) => o.side === side).map((o) => o.price);
			if (!ps.length) continue;
			const best = ps.reduce((a, b) => ((side ? b < a : b > a) ? b : a));
			const tall = Math.max(
				...s.orders.filter((o) => o.price === best).map((o) => num(o.qty - o.filled) * QH)
			);
			anchors[side ? 'ask' : 'bid'] = { at: [laneX(best), tall, 3.35], price: best };
		}

		// Money and log arcs
		const top = (key) => {
			const u = key >> 8;
			const a = key & 255;
			const b = s.balances.get(key);
			const [x, , z] = this.cell(u, a);
			return [x, b ? 0.1 + num(b.available + b.locked) * (a ? 4 / 400000 : 4 / 5) : 0.1, z];
		};
		const front = [LOG.x, LOG.h * 0.55, LOG.z];
		if (e.t === 'recv' && op.kind !== 'C')
			arcs.draw(
				'in',
				[PORT[0], 0.6, PORT[2]],
				[
					LED[op.kind === 'P' && op.side === 0 ? 'usdt' : op.asset ? 'usdt' : 'btc'],
					0.2,
					LED.z(op.user)
				],
				C.pale,
				p * 1.35,
				{ lift: 1.6 }
			);
		if (e.t === 'reject')
			arcs.draw(
				'no',
				top(op.user * 256 + (op.kind === 'P' && !op.side ? 1 : 0)),
				[PORT[0], 0.6, PORT[2]],
				C.bad,
				p * 1.35,
				{ lift: 1.6, keep: 0.5 }
			);
		if (e.t === 'recv' && op.kind === 'C' && where.has(op.orderId)) {
			const [x, z] = where.get(op.orderId);
			arcs.draw('cx', [PORT[0], 0.6, PORT[2]], [x, 0.6, z], C.pale, p * 1.35, { lift: 2.4 });
		}
		if (e.t === 'entry') {
			arcs.draw(`w${e.index}`, top(touched), front, C.hot, p * 1.35, { lift: 4.2, keep: 0.3 });
			// A settlement credit is the other half of the debit written just before it.
			const prev = op.events[k - 1];
			if (e.tag === 'paid' || e.tag === 'receive') {
				const fromUser = op.events.find(
					(x) => x.matchId === e.matchId && x.tag === (e.tag === 'paid' ? 'pay' : 'deliver')
				);
				arcs.draw(
					`m${e.index}`,
					top(fromUser.user * 256 + fromUser.asset),
					top(touched),
					e.tag === 'paid' ? C.pale : C.ask,
					p * 1.35,
					{ lift: 1.2, keep: 0.6, r: 0.06 }
				);
			} else if (e.tag === 'lock' && prev)
				arcs.draw('go', top(touched), [laneX(op.price), 0.4, RAIL + 0.9], C.pale, p * 1.35, {
					lift: 2
				});
		}
		if (e.t === 'replay')
			for (let j = 0; j < 5; j++) {
				const i = replayAll - 1 - j;
				if (i < 0) continue;
				const x = decodeEntry(records[i]);
				arcs.draw(`r${i}`, front, top(x.user * 256 + x.asset), C.hot, 0.3 + j * 0.24, {
					lift: 4,
					keep: 0.1
				});
			}
		if (e.t === 'reopen')
			s.orders.forEach((o, i) => {
				if (i % 2) return;
				const [x, z] = where.get(o.id);
				arcs.draw(
					`b${o.id}`,
					front,
					[x, 0.4, z],
					o.side ? C.ask : C.bid,
					p * 1.5 - (i / s.orders.length) * 0.3,
					{ lift: 3, keep: 0.05 }
				);
			});
		arcs.end();

		// Log: newest record at the front, face towards the reader.
		const last = s.sealed - 1;
		const hold = focus <= last - LOG.n + 2 ? focus + 1 : last; // keep an older selection in view
		level = lit.log;
		this.plates = [];
		for (let i = Math.min(last, hold); i > Math.min(last, hold) - LOG.n && i >= 0; i--) {
			const depth = Math.min(last, hold) - i;
			const x = LOG.x + depth * LOG.gap;
			const on = i === focus;
			const broken = tamper && tamper.index === i;
			const c = broken ? C.bad : on ? C.hot : C.dim;
			const swept = e.t === 'replay' && Math.abs(i - replayAll) < 3;
			solid.put(
				`r${i}`,
				[x, on ? 0.45 : 0, LOG.z],
				[0.12, LOG.h, LOG.w],
				c,
				[on ? 0.5 : swept ? 0.7 : 0.16, on || swept ? 1.4 : 0.75 * (1 - depth / LOG.n) + 0.12],
				{ data: { record: i }, from: i === last ? [LOG.x - 2.2, 0.4, LOG.z] : undefined }
			);
			this.plates.push(i);
		}
		this.byteSource = { focus, records, tamper, last, level: lit.log };

		// Merkle tree over every record written so far
		const done = op.events.findIndex((x) => x.t === 'seal');
		const count =
			op.kind === 'R'
				? op.firstRecord
				: done >= 0 && k >= done
					? op.firstRecord + op.records.length
					: op.firstRecord;
		this.tree(
			count,
			layersFor(count),
			focus,
			e.t === 'seal' ? p : 1,
			tamper,
			zone === 'log' ? 0.35 : lit.log
		);
		if (count) anchors.root = this.rootAt;
		anchors.log = [LOG.x + 5.5, -0.3, LOG.z + 4.6];
		anchors.ledger = [-13.45, 4.4, -4.6];
		anchors.book = [0, 1.2, -4.4];
		this.s = s;

		solid.end();
		ghost.end();
		return { anchors, state: s };
	}

	tree(count, layers, focus, p, tamper, level) {
		const key = `${count}|${focus}|${p.toFixed(2)}|${tamper ? 1 : 0}|${level}`;
		if (key === this.treeKey) return;
		this.treeKey = key;
		const v = [];
		const dots = this.treeDots;
		dots.begin();
		if (!count) {
			this.treeLines.set(v);
			dots.end(this.camera.now.k);
			return;
		}
		const at = [];
		const n = layers[0].length;
		layers.forEach((layer, d) => {
			at[d] = layer.map((_, i) => {
				const x = d
					? (at[d - 1][i * 2][0] + (at[d - 1][i * 2 + 1] ?? at[d - 1][i * 2])[0]) / 2
					: TREE.x1 - ((i + 0.5) / n) * (TREE.x1 - TREE.x0);
				return [x, TREE.y0 + d * TREE.dy, TREE.z];
			});
		});
		const onPath = focus >= 0 && focus < n;
		const up = p * layers.length;
		let j = focus;
		layers.forEach((layer, d) => {
			const mine = onPath ? j : -1;
			const sib = onPath && d < layers.length - 1 ? (layer[j ^ 1] ? j ^ 1 : j) : -1;
			layer.forEach((_, i) => {
				const a = at[d][i];
				const path = i === mine;
				const c = path ? (tamper ? C.bad : C.hot) : i === sib ? C.ask : C.pale;
				if (d < layers.length - 1) {
					const lit = path && d < up;
					seg(
						v,
						a,
						at[d + 1][i >> 1],
						lit ? c : i === sib ? C.ask : C.dim,
						(lit ? 1 : i === sib ? 0.8 : 0.3) * level
					);
				}
				const big = path || i === sib;
				dots.add(...a, big ? 0.34 : Math.min(0.24, 0.1 + d * 0.03), c, (big ? 1 : 0.55) * level);
			});
			j >>= 1;
		});
		dots.end(this.camera.now.k);
		this.treeLines.set(v);
		this.rootAt = at.at(-1)[0];
		this.focusLeaf = onPath ? at[0][focus] : null;
	}

	/** Where byte b of a record sits on its plate: 13 columns, 4 rows. */
	byteAt(b, n) {
		return [
			n[0],
			n[1] + LOG.h - 0.45 - Math.floor(b / 13) * 0.7,
			LOG.z - LOG.w / 2 + 0.4 + (b % 13) * 0.45
		];
	}
	byteDots() {
		const { focus, records, tamper, last, level } = this.byteSource ?? {};
		if (!records) return;
		// Bytes are drawn on the front plate and on the selected one: 13 columns, 4 rows.
		for (const i of new Set([this.plates[0], focus])) {
			const n = this.solid.now(`r${i}`);
			if (!n || i > last || !records[i]) continue;
			const rec = tamper?.index === i ? tamper.bytes : records[i];
			for (let b = 0; b < 52; b++) {
				const f = FIELD.find(([, end]) => b < end)[2];
				const [, y, z] = this.byteAt(b, n);
				const bad = tamper?.index === i && tamper.byte === b;
				this.glow.add(
					n[0] - 0.08,
					y,
					z,
					bad ? 1.2 : 0.62,
					bad ? C.bad : f,
					(0.24 + (rec[b] / 255) * 0.76) * level * (i === focus ? 1 : 0.5)
				);
			}
		}
		if (this.rootAt && last >= 0)
			this.glow.add(...this.rootAt, 2.4, tamper ? C.bad : C.hot, 0.7 * level);
	}

	render(dt, snap) {
		const cam = this.camera.step(dt, this.size, snap);
		const a = this.solid.step(dt, snap);
		const b = this.ghost.step(dt, snap);
		const mark = this.glow.n;
		this.byteDots();
		this.glow.end(this.camera.now.k * this.gl.getPixelRatio());
		this.glow.n = mark;
		this.treeDots.mat.uniforms.uK.value = this.camera.now.k * this.gl.getPixelRatio();
		this.gl.render(this.scene, this.camera.cam);
		return cam || a || b;
	}

	pick(px, py) {
		const v = new T.Vector2((px / this.size.w) * 2 - 1, 1 - (py / this.size.h) * 2);
		const ray = (this.ray ??= new T.Raycaster());
		ray.setFromCamera(v, this.camera.cam);
		this.solid.mesh.boundingSphere = null; // boxes move, so never trust a cached bound
		const hit = ray.intersectObject(this.solid.mesh)[0];
		return hit ? (this.solid.items.get(this.solid.keys[hit.instanceId])?.data ?? null) : null;
	}
}

function splitCount(op, k, p) {
	if (op.kind !== 'R') return 0;
	const t = op.events[k].t;
	return t === 'crash'
		? 0
		: t === 'replay'
			? Math.floor(Math.min(1, p * 1.05) * op.firstRecord)
			: op.firstRecord;
}
