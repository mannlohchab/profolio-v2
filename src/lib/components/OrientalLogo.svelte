<script lang="ts">
	/**
	 * The oriental.sh logo, cut from something thick. A click turns it round once, as on its own
	 * site: the turn is drawn on a canvas, then the flat picture takes over again.
	 */
	import { onDestroy } from 'svelte';

	type Point = [number, number];
	type Rgb = [number, number, number];
	type Part = 'ring' | 'blocks';
	/** One side of the logo: a strip as deep as the logo is thick, facing (nx, ny). */
	type Wall = { from: Point; to: Point; nx: number; ny: number; part: Part };

	/** Half the thickness, where the logo is 100 wide. */
	const HALF = 12;
	/** The canvas is this much larger than the picture, as a turning corner reaches past it. */
	const ROOM = 1.2;
	/** Where the light comes from: the left, above and in front. */
	const LIGHT = [-0.45, -0.55, 0.7];
	const TURN_MS = 1800;

	/** The outlines in static/projects/oriental-mark.svg, from its middle. Change them together. */
	const RING: Point[] = [
		...arc(44, -90, -360),
		[44, -4],
		[21, -4],
		...arc(21, 0, 270),
		[4, -21],
		[4, -44]
	];
	const BLOCKS: Point[][] = [
		[
			[10, -44],
			[30, -44],
			[30, -30],
			[44, -30],
			[44, -10],
			[10, -10]
		],
		[
			[36, -50],
			[50, -50],
			[50, -36],
			[36, -36]
		]
	];
	const WALLS: Wall[] = [...walls(RING, 'ring'), ...BLOCKS.flatMap((o) => walls(o, 'blocks'))];

	/** The front, and what the sides go towards in full light and in none. */
	const COLOURS: Record<'dark' | 'light', Record<Part, { face: Rgb; lit: Rgb; dim: Rgb }>> = {
		dark: {
			ring: { face: [255, 255, 255], lit: [205, 205, 212], dim: [92, 92, 102] },
			blocks: { face: [160, 139, 255], lit: [128, 106, 232], dim: [62, 46, 140] }
		},
		light: {
			ring: { face: [23, 23, 23], lit: [150, 150, 150], dim: [70, 70, 70] },
			blocks: { face: [109, 75, 224], lit: [164, 140, 250], dim: [74, 46, 168] }
		}
	};

	let canvas: HTMLCanvasElement;
	let turning = $state(false);
	let frame = 0;

	function turn() {
		// One under way is left to finish, or it would jump back to the front.
		if (turning || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		const brush = canvas.getContext('2d');
		if (!brush) return;
		const start = performance.now();
		const step = (now: number) => {
			const share = Math.max(0, Math.min(1, (now - start) / TURN_MS));
			if (share === 1) {
				turning = false;
				return;
			}
			const eased = share < 0.5 ? 4 * share ** 3 : 1 - (2 - 2 * share) ** 3 / 2;
			draw(brush, eased * Math.PI * 2);
			frame = requestAnimationFrame(step);
		};
		draw(brush, 0);
		turning = true;
		frame = requestAnimationFrame(step);
	}

	onDestroy(() => {
		if (frame) cancelAnimationFrame(frame);
	});

	function draw(brush: CanvasRenderingContext2D, angle: number) {
		const side = Math.round(canvas.clientWidth * (devicePixelRatio || 1));
		if (!side) return;
		const colours = COLOURS[document.documentElement.classList.contains('dark') ? 'dark' : 'light'];
		// Setting the size also wipes the canvas.
		canvas.width = canvas.height = side;
		const scale = side / (100 * ROOM);
		brush.setTransform(scale, 0, 0, scale, side / 2, side / 2);
		brush.lineJoin = 'round';
		const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
		const at = ([x, y]: Point, z: number): Point => [x * cos + z * sin, y];

		// The far sides go first, so that nearer ones cover them.
		const seen = WALLS.filter(({ nx }) => -nx * sin > 1e-6).sort(
			(a, b) => (b.from[0] + b.to[0] - a.from[0] - a.to[0]) * sin
		);
		const strip = ({ from, to }: Wall) =>
			trace(brush, [at(from, -HALF), at(to, -HALF), at(to, HALF), at(from, HALF)]);
		// All of them in one go first, or the page would shine through between two strips.
		for (const part of ['ring', 'blocks'] as const) {
			brush.beginPath();
			seen.filter((wall) => wall.part === part).forEach(strip);
			brush.fillStyle = `rgb(${colours[part].dim.join(' ')})`;
			brush.fill();
		}
		for (const wall of seen) {
			const { nx, ny, part } = wall;
			const { lit, dim } = colours[part];
			const light = Math.max(0, nx * cos * LIGHT[0] + ny * LIGHT[1] - nx * sin * LIGHT[2]);
			const colour = dim.map((d, i) => Math.round(d + (lit[i] - d) * light)).join(' ');
			brush.beginPath();
			strip(wall);
			brush.fillStyle = brush.strokeStyle = `rgb(${colour})`;
			// Wide enough to run a little into the strips beside it.
			brush.lineWidth = 0.8;
			brush.fill();
			brush.stroke();
		}

		// The front, or the back once it has come round. Nothing is ever before it.
		const near = cos >= 0 ? HALF : -HALF;
		for (const [part, outlines] of [
			['ring', [RING]],
			['blocks', BLOCKS]
		] as const) {
			brush.beginPath();
			for (const outline of outlines) {
				trace(
					brush,
					outline.map((point) => at(point, near))
				);
			}
			brush.fillStyle = `rgb(${colours[part].face.join(' ')})`;
			brush.fill();
		}
	}

	function trace(brush: CanvasRenderingContext2D, points: Point[]) {
		points.forEach(([x, y], i) => (i === 0 ? brush.moveTo(x, y) : brush.lineTo(x, y)));
		brush.closePath();
	}

	/** Points along a circle round the middle, in degrees clockwise from the right. */
	function arc(radius: number, from: number, to: number): Point[] {
		const steps = Math.ceil(Math.abs(to - from) / 2);
		return Array.from({ length: steps + 1 }, (_, i): Point => {
			const angle = ((from + ((to - from) * i) / steps) * Math.PI) / 180;
			return [radius * Math.cos(angle), radius * Math.sin(angle)];
		});
	}

	/** The sides of an outline, each facing away from what it encloses. */
	function walls(outline: Point[], part: Part): Wall[] {
		const pairs = outline.map((from, i) => [from, outline[(i + 1) % outline.length]] as const);
		const area = pairs.reduce((sum, [a, b]) => sum + a[0] * b[1] - b[0] * a[1], 0);
		const out = Math.sign(area);
		return pairs.map(([from, to]) => {
			const [x, y] = [to[0] - from[0], to[1] - from[1]];
			const long = Math.hypot(x, y) || 1;
			return { from, to, nx: (out * y) / long, ny: (-out * x) / long, part };
		});
	}
</script>

<button
	type="button"
	class="logo"
	class:turning
	onclick={turn}
	aria-label="Spin the oriental.sh logo"
>
	<img src="/projects/oriental-mark.svg" alt="" class="mark-light" width="100" height="100" />
	<img src="/projects/oriental-mark-dark.svg" alt="" class="mark-dark" width="100" height="100" />
	<canvas bind:this={canvas} aria-hidden="true"></canvas>
	<span class="tooltip" aria-hidden="true">oriental.sh</span>
</button>

<style>
	.logo {
		position: relative;
		display: block;
		flex-shrink: 0;
		width: 22px;
		height: 22px;
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}

	/* A larger target for a finger. */
	.logo::before {
		content: '';
		position: absolute;
		inset: -10px;
	}

	.logo:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 4px;
		border-radius: 2px;
	}

	img {
		width: 100%;
		height: 100%;
	}

	.mark-dark,
	:global(.dark) .mark-light {
		display: none;
	}

	:global(.dark) .mark-dark {
		display: block;
	}

	/* 1.2 times the picture; see ROOM. */
	canvas {
		position: absolute;
		top: -10%;
		left: -10%;
		width: 120%;
		max-width: none;
		height: 120%;
		visibility: hidden;
		pointer-events: none;
	}

	.turning canvas {
		visibility: visible;
	}

	.turning img {
		visibility: hidden;
	}

	.tooltip {
		position: absolute;
		bottom: 130%;
		left: 50%;
		transform: translateX(-50%);
		background: rgba(0, 0, 0, 0.8);
		color: #fff;
		padding: 4px 8px;
		border-radius: 4px;
		font-family: 'Inter', system-ui, sans-serif;
		font-size: 0.7rem;
		font-weight: 400;
		font-style: normal;
		white-space: nowrap;
		opacity: 0;
		transition: opacity 0.2s ease;
		pointer-events: none;
		z-index: 10;
	}

	:global(.dark) .tooltip {
		background: rgba(255, 255, 255, 0.9);
		color: #000;
	}

	.logo:hover .tooltip,
	.logo:focus-visible .tooltip {
		opacity: 1;
	}
</style>
