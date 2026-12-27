// Runs engine.wasm (the zledger C ABI) on a tiny in-memory WASI disk, and turns each call
// into an ordered list of events read back from the bytes the engine wrote.

export const SCALE = 100000000n;
export const REC = 52; // 4-byte CRC-32 + 48-byte LedgerEntry / Order
export const ENTRY = ['credit', 'debit', 'lock', 'unlock'];
export const ASSETS = ['BTC', 'USDT'];
const RC = {
	0: 'ok',
	1: 'invalid_argument',
	2: 'unknown_asset',
	3: 'insufficient_funds',
	4: 'user_not_found',
	5: 'order_not_found',
	6: 'unauthorized',
	255: 'internal'
};

/** Just enough of wasi_snapshot_preview1 for the engine's data directory. */
function memoryDisk() {
	const files = new Map(); // name -> { data: Uint8Array, len }
	const dirs = new Set(['']);
	const fds = new Map([[3, { dir: '' }]]);
	let nextFd = 4;
	let mem;
	const dv = () => new DataView(mem.buffer);
	const name = (p, n) => new TextDecoder().decode(new Uint8Array(mem.buffer, p, n));
	const at = (fd, path) => {
		const base = fds.get(fd)?.dir ?? '';
		return [...base.split('/'), ...path.split('/')].filter((s) => s && s !== '.').join('/');
	};
	const NOENT = 44;
	const EXIST = 20;
	const BADF = 8;
	const imports = {
		path_create_directory(fd, p, n) {
			const d = at(fd, name(p, n));
			if (dirs.has(d)) return EXIST;
			dirs.add(d);
			return 0;
		},
		path_filestat_get(fd, _flags, p, n, out) {
			const f = at(fd, name(p, n));
			if (!dirs.has(f) && !files.has(f)) return NOENT;
			new Uint8Array(mem.buffer, out, 64).fill(0);
			dv().setUint8(out + 16, dirs.has(f) ? 3 : 4);
			return 0;
		},
		path_open(fd, _dirflags, p, n, oflags, _rb, _ri, _fdflags, out) {
			const f = at(fd, name(p, n));
			const id = nextFd++;
			if (dirs.has(f)) fds.set(id, { dir: f });
			else {
				if (!files.has(f)) {
					if (!(oflags & 1)) return NOENT;
					files.set(f, { data: new Uint8Array(4096), len: 0 });
				} else if (oflags & 8) files.get(f).len = 0;
				fds.set(id, { file: files.get(f), pos: 0 });
			}
			dv().setUint32(out, id, true);
			return 0;
		},
		fd_close: (fd) => (fds.delete(fd) ? 0 : BADF),
		fd_seek(fd, off, whence, out) {
			const h = fds.get(fd);
			if (!h?.file) return BADF;
			h.pos = Number(off) + (whence === 0 ? 0 : whence === 1 ? h.pos : h.file.len);
			dv().setBigUint64(out, BigInt(h.pos), true);
			return 0;
		},
		fd_read(fd, iov, n, out) {
			const h = fds.get(fd);
			if (!h?.file) return BADF;
			let total = 0;
			for (let i = 0; i < n; i++) {
				const p = dv().getUint32(iov + i * 8, true);
				const len = Math.min(dv().getUint32(iov + i * 8 + 4, true), h.file.len - h.pos);
				if (len <= 0) break;
				new Uint8Array(mem.buffer, p, len).set(h.file.data.subarray(h.pos, h.pos + len));
				h.pos += len;
				total += len;
			}
			dv().setUint32(out, total, true);
			return 0;
		},
		fd_write(fd, iov, n, out) {
			const h = fds.get(fd);
			let total = 0;
			for (let i = 0; i < n; i++) {
				const p = dv().getUint32(iov + i * 8, true);
				const len = dv().getUint32(iov + i * 8 + 4, true);
				total += len;
				if (!h?.file) continue; // stderr
				const f = h.file;
				if (h.pos + len > f.data.length) {
					const grown = new Uint8Array(Math.max(f.data.length * 2, h.pos + len));
					grown.set(f.data);
					f.data = grown;
				}
				f.data.set(new Uint8Array(mem.buffer, p, len), h.pos);
				h.pos += len;
				f.len = Math.max(f.len, h.pos);
			}
			dv().setUint32(out, total, true);
			return 0;
		}
	};
	return {
		imports,
		attach: (m) => (mem = m),
		read: (f) => {
			const x = files.get(f);
			return x ? x.data.slice(0, x.len) : new Uint8Array();
		},
		write: (f, bytes) => files.set(f, { data: bytes.slice(), len: bytes.length }),
		mkdir: (d) => dirs.add(d)
	};
}

export function decodeEntry(rec) {
	const v = new DataView(rec.buffer, rec.byteOffset, rec.length);
	return {
		crc: v.getUint32(0, true),
		user: Number(v.getBigUint64(4, true)),
		asset: v.getUint8(12),
		type: v.getUint8(13),
		amount: v.getBigInt64(20, true),
		ref: Number(v.getBigUint64(28, true)),
		available: v.getBigInt64(36, true),
		locked: v.getBigInt64(44, true)
	};
}

function decodeOrder(bytes) {
	const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
	return {
		id: Number(v.getBigUint64(0, true)),
		user: Number(v.getBigUint64(8, true)),
		price: v.getBigInt64(16, true),
		qty: v.getBigInt64(24, true),
		filled: v.getBigInt64(32, true),
		side: v.getUint8(40),
		status: v.getUint8(42)
	};
}

export async function loadEngine(wasmBytes) {
	const module = await WebAssembly.compile(wasmBytes);
	return () => createEngine(module);
}

function createEngine(module) {
	const disk = memoryDisk();
	const x = new WebAssembly.Instance(module, { wasi_snapshot_preview1: disk.imports }).exports;
	disk.attach(x.memory);
	x._initialize?.();
	const base = x.zx_scratch();
	const u8 = (off, len) => new Uint8Array(x.memory.buffer, base + off, len);
	const dv = () => new DataView(x.memory.buffer, base);
	const text = (off, s) => {
		const b = new TextEncoder().encode(s);
		u8(off, b.length).set(b);
		return [base + off, b.length];
	};
	const DIR = 'data';
	const open = (dir) => x.zledger_engine_create_ex(...text(0, dir), 0, 0);
	let engine = open(DIR);
	if (!engine) throw new Error('zledger_engine_create_ex failed');
	const seen = { ledger: 4, orders: 4 };

	const orders = () => {
		const n = x.zx_orders(engine, base + 4096, 4000);
		return Array.from({ length: n }, (_, i) => decodeOrder(u8(4096 + i * 48, 48).slice()));
	};
	const balances = () => {
		const n = x.zx_balances(engine, base + 4096, 4000);
		const out = new Map();
		for (let i = 0; i < n; i++) {
			const o = 4096 + i * 24;
			out.set(Number(dv().getBigUint64(o, true)), {
				available: dv().getBigInt64(o + 8, true),
				locked: dv().getBigInt64(o + 16, true)
			});
		}
		return out;
	};
	const trades = (n) => {
		if (!n) return [];
		x.zledger_get_trades(engine, n, base + 4096, base + 2048);
		return Array.from({ length: dv().getUint32(2048, true) }, (_, i) => {
			const o = 4096 + i * 32;
			return {
				id: Number(dv().getBigUint64(o, true)),
				price: dv().getBigInt64(o + 8, true),
				qty: dv().getBigInt64(o + 16, true)
			};
		}).reverse(); // the ring hands back newest first
	};
	const fresh = (file, key) => {
		const bytes = disk.read(`${DIR}/${file}`);
		const out = [];
		for (let p = seen[key]; p < bytes.length; p += REC) out.push(bytes.slice(p, p + REC));
		seen[key] = bytes.length;
		return out;
	};

	/** Runs one scenario line and returns what happened, in the engine's own order. */
	function call(line) {
		const [kind, ...args] = line.split(' ');
		const op = { line, kind, before: { orders: orders(), balances: balances() } };
		const firstRecord = (seen.ledger - 4) / REC;
		let rc = 0;
		let matches = 0;
		if (kind === 'D' || kind === 'W') {
			const [user, asset, amount, ref] = args;
			Object.assign(op, { user: +user, asset: ASSETS.indexOf(asset), amount: BigInt(amount) });
			const fn = kind === 'D' ? x.zledger_deposit : x.zledger_withdraw;
			rc = fn(engine, BigInt(user), ...text(0, asset), op.amount, BigInt(ref), base + 1024);
		} else if (kind === 'P') {
			const [user, side, price, qty] = args;
			Object.assign(op, { user: +user, side: +side, price: BigInt(price), qty: BigInt(qty) });
			rc = x.zledger_place_order(
				engine,
				BigInt(user),
				op.side,
				0,
				op.price,
				op.qty,
				...text(0, 'BTCUSD'),
				base + 1024
			);
			if (rc === 0) {
				op.orderId = Number(dv().getBigUint64(1024, true));
				op.filled = dv().getBigInt64(1032, true);
				op.status = dv().getUint8(1024 + 34);
				matches = dv().getUint32(1024 + 36, true);
			}
		} else if (kind === 'C') {
			Object.assign(op, { user: +args[0], orderId: +args[1] });
			const live = op.before.orders.find((o) => o.id === op.orderId);
			if (live)
				Object.assign(op, { side: live.side, price: live.price, qty: live.qty - live.filled });
			rc = x.zledger_cancel_order(engine, BigInt(args[0]), BigInt(args[1]));
		} else if (kind === 'R') {
			// Drop the engine without a clean shutdown, then open the same directory again.
			engine = open(DIR);
			if (!engine) throw new Error('recovery failed');
		}
		op.rc = rc;
		op.error = rc ? RC[rc] : null;
		op.firstRecord = firstRecord;
		op.records = fresh('ledger.wal', 'ledger');
		op.orderRecords = fresh('orders.wal', 'orders').map((r) => ({
			raw: r,
			...decodeOrder(r.slice(4))
		}));
		op.after = { orders: orders(), balances: balances() };
		op.events = events(op, trades(matches));
		return op;
	}

	return {
		call,
		wal: () => disk.read(`${DIR}/ledger.wal`),
		orderWal: () => disk.read(`${DIR}/orders.wal`),
		crc(bytes) {
			u8(0, bytes.length).set(bytes);
			return x.zx_crc32(base, bytes.length) >>> 0;
		},
		hash(bytes) {
			u8(0, bytes.length).set(bytes);
			x.zx_leaf(base, bytes.length, base + 512);
			return u8(512, 32).slice();
		},
		/** merkle.root over raw 52-byte WAL records */
		root(records) {
			u8(4096, records.length).set(records);
			return x.zx_root(base + 4096, records.length / REC, base) ? u8(0, 32).slice() : null;
		},
		/** merkle.verify for a 48-byte payload */
		verify(payload, index, sibs, root) {
			u8(0, 48).set(payload);
			u8(64, 32).set(root);
			sibs.forEach((s, i) => u8(128 + i * 32, 32).set(s));
			return !!x.zx_verify(base, index, base + 128, sibs.length, base + 64);
		},
		/** Would a fresh engine accept this ledger.wal? */
		opens(wal) {
			const dir = `probe${Math.random().toString(36).slice(2)}`;
			disk.mkdir(dir);
			disk.write(`${dir}/ledger.wal`, wal);
			const probe = open(dir);
			if (probe) x.zledger_engine_destroy(probe);
			return !!probe;
		}
	};
}

/** The order below is the order of the calls inside zledger_place_order and friends. */
function events(op, fills) {
	const out = [];
	const entries = op.records.map((raw, i) => ({
		t: 'entry',
		raw,
		index: op.firstRecord + i,
		...decodeEntry(raw)
	}));
	if (op.kind === 'R') return [{ t: 'crash' }, { t: 'replay' }, { t: 'reopen' }, { t: 'check' }];
	out.push({ t: 'recv' });
	if (op.rc) {
		out.push({ t: 'reject', error: op.error });
		return out;
	}
	if (op.kind === 'P') {
		out.push({ ...entries[0], tag: 'lock' });
		fills.forEach((f, i) => {
			const resting = op.orderRecords[i];
			out.push({
				t: 'fill',
				n: i,
				restingId: resting.id,
				price: f.price,
				qty: f.qty,
				matchId: f.id
			});
		});
		if (op.status !== 2) out.push({ t: 'rest', qty: op.qty - op.filled });
		const tags = ['pay', 'receive', 'deliver', 'paid'];
		fills.forEach((f, i) => {
			for (let k = 0; k < 4; k++)
				out.push({ ...entries[1 + i * 4 + k], tag: tags[k], n: i, matchId: f.id });
		});
		const refund = entries[1 + fills.length * 4];
		if (refund) out.push({ ...refund, tag: 'refund' });
	} else if (op.kind === 'C') {
		out.push({ t: 'pull' });
		out.push({ ...entries[0], tag: 'release' });
	} else out.push({ ...entries[0], tag: op.kind === 'D' ? 'deposit' : 'withdraw' });
	out.push({ t: 'seal' });
	return out;
}
