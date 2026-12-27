<script lang="ts">
	/**
	 * Small squares in an ordered dither, after the landing page of oriental.sh.
	 * `hills` are violet, stand on the floor of their box and drift slowly.
	 * `dissolve` breaks whatever is behind it up into the page colour, thickest at the bottom.
	 */
	let {
		variant = 'hills',
		pitch = 5,
		middle = 0.12,
		sides = 0.6
	}: {
		variant?: 'hills' | 'dissolve';
		/** From one square to the next, in pixels. */
		pitch?: number;
		/** How high the hills are in the middle, as a share of the box. */
		middle?: number;
		/** How much higher they are at the sides. */
		sides?: number;
	} = $props();

	type Rgb = [number, number, number];

	const VIOLET: Rgb[] = [
		[96, 44, 214],
		[122, 72, 255],
		[164, 124, 255]
	];

	/** Squares move slowly, so a few frames a second are enough. */
	const FRAME_MS = 1000 / 14;

	/** How much tone each square of an 8 by 8 tile needs before it is filled (a Bayer matrix). */
	const NEEDS = Array.from({ length: 64 }, (_, i) => {
		const [x, y] = [i % 8, i >> 3];
		let need = 0;
		for (let bit = 0; bit < 3; bit++) {
			const [a, b] = [(x >> bit) & 1, (y >> bit) & 1];
			need = need * 4 + ((a ^ b) * 2 + b);
		}
		return (need + 0.5) / 64;
	});

	function violet(share: number): string {
		const at = Math.max(0, Math.min(0.999, share)) * (VIOLET.length - 1);
		const [from, to] = [VIOLET[Math.floor(at)], VIOLET[Math.floor(at) + 1]];
		return from.map((c, i) => Math.round(c + (to[i] - c) * (at % 1))).join(' ');
	}

	let canvas: HTMLCanvasElement;

	$effect(() => {
		const brush = canvas.getContext('2d');
		if (!brush) return;
		const motion = matchMedia('(prefers-reduced-motion: reduce)');
		let seen = false;
		let frame = 0;
		let last = 0;

		const draw = () => {
			const { clientWidth: width, clientHeight: height } = canvas;
			if (!width || !height) return;
			const scale = devicePixelRatio || 1;
			const size = [Math.round(width * scale), Math.round(height * scale)];
			if (canvas.width !== size[0] || canvas.height !== size[1]) {
				[canvas.width, canvas.height] = size;
			}
			brush.setTransform(scale, 0, 0, scale, 0, 0);
			brush.clearRect(0, 0, width, height);

			const columns = Math.ceil(width / pitch);
			const rows = Math.ceil(height / pitch);
			const need = (column: number, row: number) => NEEDS[((row & 7) << 3) | (column & 7)];

			if (variant === 'dissolve') {
				// Painted white and used as a mask below, so it always has the page's own colour.
				brush.fillStyle = '#fff';
				for (let row = 0; row < rows; row++) {
					const tone = ((row + 1) / rows) ** 1.6;
					for (let column = 0; column < columns; column++) {
						if (tone > need(column, row)) {
							brush.fillRect(column * pitch, row * pitch, pitch, pitch);
						}
					}
				}
				brush.globalCompositeOperation = 'source-in';
				brush.fillStyle = getComputedStyle(document.documentElement).getPropertyValue('--bg');
				brush.fillRect(0, 0, width, height);
				brush.globalCompositeOperation = 'source-over';
				return;
			}

			const time = motion.matches ? 0 : last / 1000;
			const room = Math.min(1, width / 1000);
			for (let column = 0; column < columns; column++) {
				const across = (column + 0.5) / columns;
				const side = Math.abs(across * 2 - 1) ** 1.6 * sides * room;
				const swell =
					Math.sin(across * 9 + time * 0.35) * 0.05 +
					Math.sin(across * 17 - time * 0.25 + 1) * 0.035;
				const high = middle + side + swell;
				for (let row = 0; row < rows; row++) {
					const share = (1 - (row + 0.5) / rows) / high;
					if (high <= 0 || share >= 1) continue;
					const tone = (1 - share) ** 1.15;
					if (tone <= need(column, row)) continue;
					brush.fillStyle = `rgb(${violet(tone)} / ${(0.35 + tone * 0.45).toFixed(2)})`;
					brush.fillRect(column * pitch, row * pitch, pitch - 1, pitch - 1);
				}
			}
		};

		const tick = (now: number) => {
			if (now - last >= FRAME_MS) {
				last = now;
				draw();
			}
			frame = requestAnimationFrame(tick);
		};
		const update = () => {
			cancelAnimationFrame(frame);
			if (variant === 'hills' && seen && !motion.matches) frame = requestAnimationFrame(tick);
			else draw();
		};

		const sizes = new ResizeObserver(draw);
		const watcher = new IntersectionObserver((entries) => {
			seen = entries[entries.length - 1].isIntersecting;
			update();
		});
		// The page colour changes with the class on <html>.
		const themes = new MutationObserver(draw);
		sizes.observe(canvas);
		watcher.observe(canvas);
		themes.observe(document.documentElement, { attributeFilter: ['class'] });
		motion.addEventListener('change', update);
		return () => {
			cancelAnimationFrame(frame);
			sizes.disconnect();
			watcher.disconnect();
			themes.disconnect();
			motion.removeEventListener('change', update);
		};
	});
</script>

<canvas bind:this={canvas} aria-hidden="true"></canvas>

<style>
	canvas {
		display: block;
		width: 100%;
		height: 100%;
		pointer-events: none;
	}
</style>
