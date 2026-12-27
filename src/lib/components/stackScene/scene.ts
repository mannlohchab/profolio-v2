/**
 * What stands in the stack drawing: a board in the middle and, wired to it, one machine for
 * each group, which carries every tool of that group. Every machine is built round its own corner and then set down on the floor.
 */
import { stack, type GroupId } from '$lib/stack';
import {
	bend,
	box,
	circle,
	gear,
	laid,
	path,
	printBox,
	printDisks,
	project,
	raise,
	top,
	written,
	type Cog,
	type Point
} from './iso';

/** `c` is the class that paints it; a logo has an `icon`, which `at` lays down flat;
 * `cog` marks what turns, and `tool` names what it belongs to. */
export type Part = {
	d: string;
	c: string;
	icon?: string;
	at?: string;
	cog?: 'large' | 'small';
	tool?: string;
};

export type Machine = {
	id: GroupId;
	parts: Part[];
	shadow: string;
	wire: string;
	ends: Point[];
	label: string;
};

/** How the faces of a solid are toned: the machine itself, its base, or its brightest part. */
type Tone = '' | 'base' | 'high' | 'high round';

const NAMES = new Map(stack.flatMap(({ skills }) => skills.map((one) => [one.icon, one.name])));

class Bench {
	parts: Part[] = [];
	constructor(
		private x: number,
		private y: number
	) {}

	private move = (points: Point[]) => points.map(([x, y]): Point => [x + this.x, y + this.y]);

	solid(
		outline: Point[],
		z0: number,
		z1: number,
		tone: Tone = '',
		holes: Point[][] = [],
		cog?: Part['cog']
	) {
		const solid = raise(this.move(outline), z0, z1, holes.map(this.move));
		this.parts.push(
			{ d: solid.walls, c: `left ${tone}`, cog },
			{ d: solid.shade, c: `right ${tone}`, cog },
			{ d: solid.top, c: `top ${tone}`, cog }
		);
	}
	box(
		[x0, y0, x1, y1]: [number, number, number, number],
		z0: number,
		z1: number,
		tone: Tone = '',
		radius = 0
	) {
		this.solid(box(x0, y0, x1, y1, radius), z0, z1, tone);
	}
	/** Something flat on a top face. */
	flat(outline: Point[], z: number, c: string) {
		this.parts.push({ d: top(this.move(outline), z), c });
	}
	line(points: [number, number, number][], c = 'groove') {
		this.parts.push({
			d: path(points.map(([x, y, z]) => project(x + this.x, y + this.y, z))),
			c
		});
	}
	lines(all: [number, number, number][][], c = 'groove') {
		this.parts.push({
			d: all
				.map((points) => path(points.map(([x, y, z]) => project(x + this.x, y + this.y, z))))
				.join(''),
			c
		});
	}
	/** A panel on the wall that faces left, at depth `y`. */
	onLeft(y: number, x0: number, x1: number, z0: number, z1: number, c: string) {
		const corners: [number, number][] = [
			[x0, z0],
			[x1, z0],
			[x1, z1],
			[x0, z1]
		];
		this.parts.push({
			d: path(
				corners.map(([x, z]) => project(x + this.x, y + this.y, z)),
				true
			),
			c
		});
	}
	/** A panel on the wall that faces right, at depth `x`. */
	onRight(x: number, y0: number, y1: number, z0: number, z1: number, c: string) {
		const corners: [number, number][] = [
			[y0, z0],
			[y1, z0],
			[y1, z1],
			[y0, z1]
		];
		this.parts.push({
			d: path(
				corners.map(([y, z]) => project(x + this.x, y + this.y, z)),
				true
			),
			c
		});
	}
	logo(name: string, x: number, y: number, z: number, size: number, cog?: Part['cog']) {
		this.parts.push({
			d: '',
			c: 'logo',
			icon: `/icons/${name}.svg`,
			at: laid(x + this.x, y + this.y, z, size, 24),
			cog
		});
	}
	screws(x0: number, y0: number, x1: number, y1: number, z: number) {
		for (const [x, y] of box(x0, y0, x1, y1)) {
			this.flat(circle(x, y, 2.6, 16), z, 'screw');
			this.flat(circle(x, y, 1, 10), z, 'ink');
		}
	}
	/** Marks what `draw` adds as one tool, so that pointing at it shows its name. */
	private named(icon: string, draw: () => void) {
		const from = this.parts.length;
		draw();
		const tool = NAMES.get(icon);
		if (!tool) throw new Error(`${icon} is not in the stack`);
		for (const part of this.parts.slice(from)) part.tool = tool;
	}
	/** A tool as a block, printed in squares or plain. */
	block(
		icon: string,
		x: number,
		y: number,
		z: number,
		height: number,
		{ dither = false, size = [32, 32] as Point, logo = 23 } = {}
	) {
		const [x1, y1, high] = [x + size[0], y + size[1], z + height];
		this.named(icon, () => {
			this.solid(box(x, y, x1, y1, dither ? 0 : 3), z, high, dither ? 'base' : 'high');
			if (dither) {
				const [ox, oy] = [this.x, this.y];
				this.parts.push({
					d: printBox(x + ox, y + oy, x1 + ox, y1 + oy, z, high),
					c: 'print'
				});
			}
			this.flat(box(x, y, x1, y1, dither ? 0 : 3), high, 'cap');
			this.logo(icon, (x + x1) / 2, (y + y1) / 2, high, logo);
		});
	}
	/** A tool as a pile of disks, printed in squares or plain. */
	drum(icon: string, x: number, y: number, r: number, z: number, disks: number, dither: boolean) {
		const layer = 12;
		const high = z + disks * layer;
		this.named(icon, () => {
			if (dither) {
				this.solid(circle(x, y, r), z, high, 'base');
				this.parts.push({
					d: printDisks(x + this.x, y + this.y, r, z, disks, layer),
					c: 'print'
				});
				this.flat(circle(x, y, r * 0.88), high, 'cap');
			} else {
				for (let i = 0; i < disks; i++) {
					this.solid(circle(x, y, r), z + i * layer, z + (i + 1) * layer, 'high round');
				}
				this.flat(circle(x, y, r * 0.88), high, 'cap');
			}
			this.logo(icon, x, y, high, 23);
		});
	}
	/** Something else that stands for a tool. */
	as(icon: string, draw: () => void) {
		this.named(icon, draw);
	}
	base(width: number, depth: number) {
		this.box([0, 0, width, depth], 0, 7, 'base', 6);
		this.flat(box(3, 3, width - 3, depth - 3, 4), 7, 'groove');
	}
}

/** A processor in its socket, with the other chips round two sides of it. */
function ai(b: Bench) {
	b.base(138, 138);
	b.block('uv', 10, 9, 7, 16);
	b.block('pytorch', 53, 9, 7, 16, { dither: true });
	b.block('numpy', 97, 9, 7, 16);
	b.box([9, 54, 83, 128], 7, 12, 'base', 3);
	const pins: [number, number, number][][] = [];
	for (let at = 14; at <= 78; at += 5) {
		pins.push([
			[at, 128, 9],
			[at, 132, 7]
		]);
		pins.push([
			[83, at + 45, 9],
			[87, at + 45, 7]
		]);
	}
	b.lines(pins, 'pin');
	b.block('python', 15, 60, 12, 12, { size: [62, 62], logo: 42 });
	b.flat(box(18, 63, 74, 119, 3), 24, 'groove');
	b.block('candle', 97, 53, 7, 12, { dither: true });
	b.block('fastapi', 97, 97, 7, 12);
}

/** A rack of servers, with smaller ones round two sides of it. */
function backend(b: Bench) {
	b.base(138, 138);
	b.as('nodejs', () => {
		for (let i = 0; i < 4; i++) {
			const z = 7 + i * 14;
			b.box([10, 10, 74, 74], z, z + 12, i === 3 ? 'high' : '', 3);
			b.onLeft(74, 15, 33, z + 3, z + 9, 'dark');
			b.lines(
				[18, 22, 26, 30].map((x): [number, number, number][] => [
					[x, 74, z + 4],
					[x, 74, z + 8]
				]),
				'pin'
			);
			b.onLeft(74, 39, 52, z + 4.5, z + 7.5, 'dark');
			b.onLeft(74, 58, 61, z + 4.5, z + 7.5, 'led');
			b.onLeft(74, 65, 68, z + 4.5, z + 7.5, i % 2 ? 'led' : 'dark');
			b.lines(
				[18, 26, 34, 42, 50, 58, 66].map((y): [number, number, number][] => [
					[74, y - 3, z + 6],
					[74, y + 3, z + 6]
				])
			);
		}
		b.flat(box(14, 14, 70, 70, 3), 61, 'cap');
		b.logo('nodejs', 42, 42, 61, 38);
	});
	b.block('hono', 97, 5, 7, 24, { dither: true });
	b.block('express', 97, 39, 7, 20);
	b.block('axum', 97, 73, 7, 16, { dither: true, size: [32, 30] });
	b.block('flask', 8, 97, 7, 20);
	b.block('java', 52, 97, 7, 16, { dither: true });
	b.block('bun', 97, 107, 7, 11, { size: [32, 28], logo: 21 });
}

/** A browser window lying down, with its components standing up from the page. */
function frontend(b: Bench) {
	const width = 160;
	// Pages read up and to the right: across runs against y, down along x.
	const area = (across: number, down: number, wide: number, deep: number, r = 0) =>
		box(down, width - across - wide, down + deep, width - across, r);
	b.box([0, 0, 112, width], 0, 7, 'base', 5);
	b.flat(area(4, 17, 152, 91, 3), 7, 'dark');
	for (const across of [10, 18, 26]) b.flat(circle(9, width - across, 2.6, 16), 7, 'led');
	b.flat(area(38, 5, 114, 8, 3), 7, 'dark');
	b.flat(area(43, 7.8, 38, 2.4), 7, 'pale');
	// The menu, where an eighth component would be.
	b.flat(area(11, 26, 16, 4), 7, 'pale');
	for (const down of [35, 41, 47, 53]) b.flat(area(11, down, 24, 2.6), 7, 'faint');
	const tile = (icon: string, column: number, row: number, height: number, dither: boolean) =>
		b.block(icon, 24 + row * 43, width - 10 - column * 36.5 - 32, 7, height, { dither });
	tile('react', 3, 0, 20, true);
	tile('typescript', 2, 0, 17, false);
	tile('javascript', 1, 0, 14, true);
	tile('svelte', 3, 1, 16, false);
	tile('tanstack', 2, 1, 13, true);
	tile('pnpm', 1, 1, 10, false);
	tile('yarn', 0, 1, 8, true);
}

/** Nine databases, the tallest at the back. */
function data(b: Bench) {
	b.base(138, 138);
	const rows: string[][] = [
		['postgresql', 'mysql', 'supabase'],
		['mongodb', 'sqlite', 'convex'],
		['redis', 'turso', 'appwrite']
	];
	rows.forEach((row, i) =>
		row.forEach((icon, j) =>
			b.drum(icon, 25 + i * 44, 25 + j * 44, 19, 7, 5 - i - j, (i + j) % 2 === 0)
		)
	);
}

/** Containers in rows, the highest piles at the back. */
function infra(b: Bench) {
	for (const y of [4, 62, 120]) b.box([0, y, 142, y + 12], 0, 4, 'base');
	b.box([-2, -2, 144, 138], 4, 8, 'base', 2);
	const pile = (icon: string, column: number, row: number, levels: number, dither = false) => {
		const [x, y, height] = [4 + column * 69, 3 + row * 33.5, 18];
		const [x1, y1] = [x + 65, y + 30];
		b.as(icon, () => {
			for (let i = 0; i < levels - 1; i++) ribbed(x, y, x1, y1, 8 + i * height, height, '');
			const z = 8 + (levels - 1) * height;
			if (dither) {
				b.block(icon, x, y, z, height, { dither, size: [65, 30] });
			} else {
				ribbed(x, y, x1, y1, z, height, 'high');
				b.flat(box(x + 2.5, y + 2.5, x1 - 2.5, y1 - 2.5), z + height, 'cap');
				b.logo(icon, (x + x1) / 2, (y + y1) / 2, z + height, 23);
			}
		});
	};
	const ribbed = (
		x: number,
		y: number,
		x1: number,
		y1: number,
		z: number,
		height: number,
		tone: Tone
	) => {
		const high = z + height;
		b.box([x, y, x1, y1], z, high, tone);
		const ribs: [number, number, number][][] = [];
		for (let at = x + 5; at < x1 - 2; at += 5.5) {
			ribs.push([
				[at, y1, z + 2.5],
				[at, y1, high - 2.5]
			]);
		}
		ribs.push(
			[
				[x, y1, z + 2.5],
				[x1, y1, z + 2.5]
			],
			[
				[x, y1, high - 2.5],
				[x1, y1, high - 2.5]
			]
		);
		// The doors, and the bars that lock them.
		for (const at of [8, 15, 22]) {
			ribs.push([
				[x1, y + at, z],
				[x1, y + at, high]
			]);
		}
		b.lines(ribs);
		b.onRight(x1, y + 10, y + 13, z + 7, z + 10, 'pale');
		b.onRight(x1, y + 17, y + 20, z + 7, z + 10, 'pale');
	};
	pile('docker', 0, 0, 3);
	pile('kubernetes', 1, 0, 3, true);
	pile('aws', 0, 1, 2, true);
	pile('cloudflare', 1, 1, 2);
	pile('github', 0, 2, 2);
	pile('nginx', 1, 2, 1, true);
	pile('traefik', 0, 3, 1);
	// Room for one more.
	b.flat(box(75, 105, 136, 131, 2), 8, 'groove');
}

/** The two gears of `systems`, as they lie on its bench. They mesh: 16 teeth turn 8. */
const LARGE: Cog = { x: 45, y: 46, radius: 35, teeth: 16, start: 0 };
const SMALL: Cog = { x: 98, y: 46, radius: 17.5, teeth: 8, start: Math.PI / 8 };
const COG_Z = [12, 24] as const;

function systems(b: Bench) {
	b.base(140, 134);
	for (const cog of [LARGE, SMALL]) b.solid(circle(cog.x, cog.y, cog.radius * 0.5), 7, 12, 'base');
	b.as('rust', () => {
		b.solid(gear(LARGE), ...COG_Z, 'high', [], 'large');
		b.flat(circle(LARGE.x, LARGE.y, 28), COG_Z[1], 'cap');
		b.logo('rust', LARGE.x, LARGE.y, COG_Z[1], 44, 'large');
	});
	b.solid(gear(SMALL), ...COG_Z, 'high', [], 'small');
	b.flat(circle(SMALL.x, SMALL.y, 6, 20), COG_Z[1], 'dark');
	// Lower towards the viewer, so that none hides the logo behind it.
	b.block('bash', 5, 95, 7, 24, { size: [31, 32] });
	b.block('qemu', 38, 95, 7, 20, { dither: true, size: [31, 32] });
	b.block('firecracker', 71, 95, 7, 15, { size: [31, 32] });
	b.block('zig', 104, 95, 7, 11, { dither: true, size: [31, 32] });
}

/** Where a machine's middle is on the page, and what joins it to the board. */
const PLACES: {
	id: GroupId;
	build: (b: Bench) => void;
	middle: Point;
	/** How far it reaches along x and y. */
	size: Point;
	wire: Point[];
}[] = [
	{
		id: 'ai',
		build: ai,
		middle: [130, -186],
		size: [138, 138],
		wire: [
			[-62, -190],
			[-62, -120],
			[-24, -120],
			[-24, -56]
		]
	},
	{
		id: 'data',
		build: data,
		middle: [-130, -186],
		size: [138, 138],
		wire: [
			[-190, -112],
			[-120, -112],
			[-120, -24],
			[-56, -24]
		]
	},
	{
		id: 'backend',
		build: backend,
		middle: [218, 6],
		size: [138, 138],
		wire: [
			[62, -90],
			[24, -90],
			[24, -56]
		]
	},
	{
		id: 'systems',
		build: systems,
		middle: [-218, 6],
		size: [140, 134],
		wire: [
			[-90, 62],
			[-90, 24],
			[-56, 24]
		]
	},
	{
		id: 'frontend',
		build: frontend,
		middle: [128, 196],
		size: [112, 160],
		wire: [
			[214, 84],
			[130, 84],
			[130, 24],
			[56, 24]
		]
	},
	{
		id: 'infra',
		build: infra,
		middle: [-128, 196],
		size: [142, 136],
		wire: [
			[84, 204],
			[84, 130],
			[24, 130],
			[24, 56]
		]
	}
];

/** The back corner on the floor of something this large whose middle is there on the page. */
function cornerOf([across, down]: Point, [width, depth]: Point): Point {
	const apart = across / Math.sqrt(3);
	return [Math.round(down + apart - width / 2), Math.round(down - apart - depth / 2)];
}

/** The picture in the frame on the board: its lower left corner, on the wall that faces left. */
const PORTRAIT = { x: -31, y: 12, z: 39, size: 62 };

/** Stands a picture of 100 by 100 up in that frame. */
export const portrait = (() => {
	const { x, y, z, size } = PORTRAIT;
	const [left, high] = project(x, y, z + size);
	const scale = size / 100;
	const across = project(1, 0, 0).map((value) => (value * scale).toFixed(4));
	return `matrix(${across.join(' ')} 0 ${scale} ${left.toFixed(2)} ${high.toFixed(2)})`;
})();

/** The board they are all wired to: three plates on posts, and the portrait they carry. */
function board(b: Bench) {
	const plate = (reach: number, z0: number, z1: number, tone: Tone) =>
		b.box([-reach, -reach, reach, reach], z0, z1, tone, 7);
	const posts = (z0: number, z1: number) => {
		for (const [x, y] of box(-46, -46, 46, 46)) b.solid(circle(x, y, 2.6, 16), z0, z1, 'high');
	};
	plate(56, 0, 7, 'base');
	posts(7, 13);
	plate(54, 13, 18, 'base');
	posts(18, 24);
	plate(54, 24, 31, '');
	b.flat(box(-50, -50, 50, 50, 5), 31, 'groove');
	b.screws(-44, -44, 44, 44, 31);
	const { x, y, z, size } = PORTRAIT;
	const rim = 4;
	b.box([x - 8, y - 22, x + size + 8, y + 7], 31, 35, 'base', 4);
	b.box([x - rim, y - 14, x + size + rim, y], 35, z + size + rim, 'high');
	b.onLeft(y, x - 1, x + size + 1, z - 1, z + size + 1, 'dark');
	for (const at of [-20, -13, -6]) b.flat(box(at, 32, at + 3.5, 44, 1.7), 31, 'dark');
	for (const at of [8, 16, 24]) b.flat(circle(at, 38, 2.2, 14), 31, 'dark');
}

const centre = new Bench(0, 0);
board(centre);

export const boardParts = centre.parts;
export const boardShadow = shadowOf([-56, -56], [112, 112], 10);

function shadowOf([x, y]: Point, [width, depth]: Point, by = 8) {
	return top(box(x + by, y + by, x + width + by, y + depth + by, 8), 0);
}

export const machines: Machine[] = PLACES.map(({ id, build, middle, size, wire }) => {
	const at = cornerOf(middle, size);
	const bench = new Bench(...at);
	build(bench);
	return {
		id,
		parts: bench.parts,
		shadow: shadowOf(at, size),
		wire: bend(wire),
		ends: [wire[0], wire[wire.length - 1]].map(([x, y]) => project(x, y, 0)),
		label: written(at[0] + size[0] + 16, at[1] + size[1] - 2, 0)
	};
});

/** Behind the board, or in front of it. */
export const isBehind = ({ id }: Machine) => id === 'ai' || id === 'data' || id === 'backend';

/** The gears after some turn, as the paths and the logo that `systems` drew at rest. */
export function turned(turn: number) {
	const { middle, size } = PLACES.find(({ id }) => id === 'systems')!;
	const [x, y] = cornerOf(middle, size);
	const set = (cog: Cog): Cog => ({ ...cog, x: cog.x + x, y: cog.y + y });
	const [large, small] = [set(LARGE), set(SMALL)];
	return {
		large: raise(gear(large, turn), ...COG_Z),
		small: raise(gear(small, turn * -2), ...COG_Z),
		logo: laid(large.x, large.y, COG_Z[1], 44, 24, turn)
	};
}

export const floor = Array.from({ length: 19 }, (_, i) => (i - 9) * 40)
	.map(
		(at) =>
			path([project(at, -360, 0), project(at, 360, 0)]) +
			path([project(-360, at, 0), project(360, at, 0)])
	)
	.join('');
