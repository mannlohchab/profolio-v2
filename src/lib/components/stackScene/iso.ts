/**
 * The geometry under the stack drawing, after the one on oriental.sh: a true isometric
 * projection, and solids made by raising a flat outline. x runs down to the right, y down to
 * the left, z straight up.
 */
export type Point = [number, number];

const COS = Math.sqrt(3) / 2;

export function project(x: number, y: number, z: number): Point {
	return [(x - y) * COS, (x + y) / 2 - z];
}

export function path(points: Point[], close = false): string {
	const line = points.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`);
	return line.join('') + (close ? 'Z' : '');
}

export function top(outline: Point[], z: number): string {
	return path(
		outline.map(([x, y]) => project(x, y, z)),
		true
	);
}

/** A rectangle, its corners replaced by arcs if there is a radius. */
export function box(x0: number, y0: number, x1: number, y1: number, radius = 0): Point[] {
	if (!radius) {
		return [
			[x0, y0],
			[x1, y0],
			[x1, y1],
			[x0, y1]
		];
	}
	const corners: [number, number, number][] = [
		[x0 + radius, y0 + radius, 180],
		[x1 - radius, y0 + radius, 270],
		[x1 - radius, y1 - radius, 0],
		[x0 + radius, y1 - radius, 90]
	];
	return corners.flatMap(([cx, cy, from]) =>
		Array.from({ length: 7 }, (_, step): Point => {
			const turn = ((from + step * 15) * Math.PI) / 180;
			return [cx + Math.cos(turn) * radius, cy + Math.sin(turn) * radius];
		})
	);
}

export function circle(cx: number, cy: number, radius: number, sides = 48): Point[] {
	return Array.from({ length: sides }, (_, i): Point => {
		const turn = (i / sides) * Math.PI * 2;
		return [cx + Math.cos(turn) * radius, cy + Math.sin(turn) * radius];
	});
}

export type Cog = { x: number; y: number; radius: number; teeth: number; start: number };

export function gear({ x, y, radius, teeth, start }: Cog, turn = 0): Point[] {
	const pitch = (Math.PI * 2) / teeth;
	// Where each tooth starts and stops, as a share of the pitch: root, tip, tip, root.
	const profile: Point[] = [
		[-0.29, -1],
		[-0.15, 1],
		[0.15, 1],
		[0.29, -1]
	];
	return Array.from({ length: teeth }, (_, i) =>
		profile.map(([share, side]): Point => {
			const angle = start + turn + (i + share) * pitch;
			const reach = radius + side * 2.8;
			return [x + Math.cos(angle) * reach, y + Math.sin(angle) * reach];
		})
	).flat();
}

export type Solid = {
	/** Every wall that faces the viewer. */
	walls: string;
	/** Of those, the walls facing right, which are the darker ones. */
	shade: string;
	/** The top face, holes included. Fill it with the even-odd rule. */
	top: string;
};

export function raise(outline: Point[], z0: number, z1: number, holes: Point[][] = []): Solid {
	const rings = [outline, ...holes];
	const walls = (onlyRight: boolean) =>
		rings
			.flatMap((ring, i) => facing(ring, i > 0, onlyRight))
			.map((run) =>
				path(
					[
						...run.map(([x, y]) => project(x, y, z1)),
						...[...run].reverse().map(([x, y]) => project(x, y, z0))
					],
					true
				)
			)
			.join('');
	return { walls: walls(false), shade: walls(true), top: rings.map((r) => top(r, z1)).join('') };
}

/** The unbroken runs of an outline whose walls face the viewer. */
function facing(ring: Point[], hole: boolean, onlyRight: boolean): Point[][] {
	const count = ring.length;
	const area = ring.reduce((sum, [x, y], i) => {
		const [nextX, nextY] = ring[(i + 1) % count];
		return sum + x * nextY - nextX * y;
	}, 0);
	const sign = area > 0 === hole ? -1 : 1;
	const visible = ring.map(([x, y], i) => {
		const [nextX, nextY] = ring[(i + 1) % count];
		const outX = (nextY - y) * sign;
		const outY = (x - nextX) * sign;
		return outX + outY > 1e-6 && (!onlyRight || outX > outY);
	});
	const runs: Point[][] = [];
	for (let start = 0; start < count; start++) {
		if (!visible[start] || visible[(start + count - 1) % count]) continue;
		const run = [ring[start]];
		for (let i = start; visible[i % count] && i < start + count; i++) {
			run.push(ring[(i + 1) % count]);
		}
		runs.push(run);
	}
	return runs;
}

/** Lays a flat picture down with its middle at x, y. It reads up and to the right. */
export function laid(x: number, y: number, z: number, size: number, sheet: number, turn = 0) {
	const scale = size / sheet;
	const [ox, oy] = project(x, y, z);
	const [ax, ay] = [COS * scale, -0.5 * scale];
	const [dx, dy] = [COS * scale, 0.5 * scale];
	const matrix = [ax, ay, dx, dy, ox, oy].map((value) => +value.toFixed(3)).join(' ');
	const spin = turn ? `rotate(${((turn * 180) / Math.PI).toFixed(1)})` : '';
	return `matrix(${matrix})${spin}translate(${-sheet / 2} ${-sheet / 2})`;
}

/** Lays words down that start at x, y and read up and to the right. */
export function written(x: number, y: number, z: number) {
	const [ox, oy] = project(x, y, z);
	return `matrix(${COS.toFixed(3)} -0.5 ${COS.toFixed(3)} 0.5 ${ox.toFixed(1)} ${oy.toFixed(1)})`;
}

/** A floor path with its turns eased. */
export function bend(points: Point[], radius = 8): string {
	const at = ([x, y]: Point) =>
		project(x, y, 0)
			.map((value) => value.toFixed(1))
			.join(' ');
	return points
		.map((point, i) => {
			if (i === 0) return `M${at(point)}`;
			if (i === points.length - 1) return `L${at(point)}`;
			const ease = (to: Point): Point => {
				const length = Math.hypot(to[0] - point[0], to[1] - point[1]);
				const share = Math.min(radius, length / 2) / length;
				return [point[0] + (to[0] - point[0]) * share, point[1] + (to[1] - point[1]) * share];
			};
			return `L${at(ease(points[i - 1]))}Q${at(point)} ${at(ease(points[i + 1]))}`;
		})
		.join('');
}

/** For ordered dither: how much light each square of an 8 by 8 tile needs. */
const NEEDS = Array.from({ length: 64 }, (_, i) => {
	const [x, y] = [i % 8, i >> 3];
	let need = 0;
	for (let bit = 0; bit < 3; bit++) {
		const [a, b] = [(x >> bit) & 1, (y >> bit) & 1];
		need = need * 4 + ((a ^ b) * 2 + b);
	}
	return (need + 0.5) / 64;
});

/** Disks, one on the other, printed in squares: the path of the lit ones. */
export function printDisks(
	cx: number,
	cy: number,
	r: number,
	floor: number,
	disks: number,
	layer: number,
	pitch = 2.8
): string {
	const high = floor + disks * layer;
	const side = pitch * 0.8;
	const [mx, my] = project(cx, cy, 0);
	const wide = r * Math.SQRT2 * COS;
	const deep = r * Math.SQRT1_2;
	let lit = '';
	for (let row = Math.floor((my - high - deep) / pitch); row * pitch < my - floor + deep; row++) {
		for (let column = Math.floor((mx - wide) / pitch); column * pitch < mx + wide; column++) {
			const [across, down] = [(column + 0.5) * pitch, (row + 0.5) * pitch];
			const share = (across - mx) / wide;
			if (Math.abs(share) > 1) continue;
			const reach = deep * Math.sqrt(1 - share * share);
			const lip = my - high + reach;
			let light: number;
			if (down < lip) {
				if (down < my - high - reach) continue;
				light = 1;
			} else {
				if (down > lip + high - floor) continue;
				// The light comes from the left. Each disk is dark at its foot and light on its lip.
				const wall = 0.36 - share * 0.38;
				const below = (down - lip) % layer;
				light = below > layer - pitch ? 0 : below < pitch ? 0.36 + wall : wall;
			}
			if (light > NEEDS[((row & 7) << 3) | (column & 7)]) {
				lit += `M${(column * pitch).toFixed(1)} ${(row * pitch).toFixed(1)}h${side.toFixed(2)}v${side.toFixed(2)}h-${side.toFixed(2)}z`;
			}
		}
	}
	return lit;
}

/** The two walls of a box, printed in squares: the path of the lit ones. */
export function printBox(
	x0: number,
	y0: number,
	x1: number,
	y1: number,
	z0: number,
	z1: number,
	pitch = 2.8
): string {
	const side = pitch * 0.8;
	const [west, east] = [project(x0, y1, 0)[0], project(x1, y0, 0)[0]];
	const [high, low] = [
		Math.min(project(x0, y1, z1)[1], project(x1, y0, z1)[1]),
		project(x1, y1, z0)[1]
	];
	let lit = '';
	for (let row = Math.floor(high / pitch); row * pitch < low; row++) {
		for (let column = Math.floor(west / pitch); column * pitch < east; column++) {
			const [across, down] = [((column + 0.5) * pitch) / COS, (row + 0.5) * pitch];
			// The wall that faces left, or beyond the corner the one that faces right.
			const left = across < x1 - y1;
			const [x, y] = left ? [across + y1, y1] : [x1, x1 - across];
			const up = ((x + y) / 2 - down - z0) / (z1 - z0);
			if (up < 0 || up > 1 || x < x0 || y < y0) continue;
			const light = (left ? 0.62 : 0.3) * (0.35 + up);
			if (light > NEEDS[((row & 7) << 3) | (column & 7)]) {
				lit += `M${(column * pitch).toFixed(1)} ${(row * pitch).toFixed(1)}h${side.toFixed(2)}v${side.toFixed(2)}h-${side.toFixed(2)}z`;
			}
		}
	}
	return lit;
}
