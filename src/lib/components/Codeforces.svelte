<script lang="ts">
	import { onMount } from 'svelte';

	let { handle }: { handle: string } = $props();

	type Contest = {
		contestId: number;
		contestName: string;
		newRating: number;
		ratingUpdateTimeSeconds: number;
	};
	type Submission = {
		verdict?: string;
		problem: { contestId?: number; index: string; name: string };
	};

	let contests = $state<Contest[] | null>(null);
	let solved = $state<number | null>(null);
	let failed = $state(false);

	const current = $derived(contests?.at(-1)?.newRating);
	const peak = $derived(contests?.length ? Math.max(...contests.map((c) => c.newRating)) : 0);

	const ranks: [number, string][] = [
		[3000, 'legendary grandmaster'],
		[2600, 'international grandmaster'],
		[2400, 'grandmaster'],
		[2300, 'international master'],
		[2100, 'master'],
		[1900, 'candidate master'],
		[1600, 'expert'],
		[1400, 'specialist'],
		[1200, 'pupil'],
		[0, 'newbie']
	];
	const rank = (rating: number) => ranks.find(([floor]) => rating >= floor)?.[1] ?? 'newbie';

	/** Rating floor and background of each band, as on a Codeforces profile. */
	const bands: [number, string][] = [
		[0, '#cccccc'],
		[1200, '#77ff77'],
		[1400, '#77ddbb'],
		[1600, '#aaaaff'],
		[1900, '#ff88ff'],
		[2100, '#ffcc88'],
		[2300, '#ffbb55'],
		[2400, '#ff7777'],
		[2600, '#ff3333'],
		[3000, '#aa0000']
	];

	const DAY = 86400;
	const height = 260;
	const plot = { left: 38, top: 8, bottom: height - 38 };
	let width = $state(600);
	const right = $derived(width - 8);

	/** Bands, date ticks and points in pixels. Time runs along x, rating along y. */
	const chart = $derived.by(() => {
		if (!contests?.length) return null;
		const ratings = contests.map((c) => c.newRating);
		const low = Math.min(...ratings) - 100;
		const high = Math.max(...ratings) + 550;
		const times = contests.map((c) => c.ratingUpdateTimeSeconds);
		const pad = times.length > 1 ? 0 : 7 * DAY;
		const start = times[0] - pad;
		const end = times[times.length - 1] + pad;

		const x = (time: number) => plot.left + ((time - start) / (end - start)) * (right - plot.left);
		const y = (rating: number) =>
			plot.bottom - ((rating - low) / (high - low)) * (plot.bottom - plot.top);

		const visibleBands = bands
			.map(([floor, color], i) => ({
				floor,
				color,
				from: i === 0 ? low : Math.max(floor, low),
				to: Math.min(bands[i + 1]?.[0] ?? high, high)
			}))
			.filter((b) => b.to > b.from)
			.map((b) => ({ ...b, y: y(b.to), height: y(b.from) - y(b.to), line: b.floor > low }));

		// Whole days apart, with at least 76px for each label.
		const slots = Math.max(1, Math.floor((right - plot.left) / 76));
		const step = Math.max(1, Math.ceil((end - start) / DAY / slots));
		const ticks: { x: number; day: string; year: number }[] = [];
		const first = new Date(start * 1000);
		for (let i = 1; ; i += step) {
			// Local midnight, so a tick stays on its day across clock changes.
			const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
			const time = date.getTime() / 1000;
			if (time >= end) break;
			const at = x(time);
			if (at < plot.left + 18 || at > right - 14) continue;
			ticks.push({
				x: at,
				day: date.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' }),
				year: date.getFullYear()
			});
		}

		return {
			bands: visibleBands,
			ticks,
			points: contests.map((c) => ({
				...c,
				x: x(c.ratingUpdateTimeSeconds),
				y: y(c.newRating)
			}))
		};
	});

	async function api<T>(path: string): Promise<T> {
		const response = await fetch(`https://codeforces.com/api/${path}`);
		const body = await response.json();
		if (body.status !== 'OK') throw new Error(body.comment);
		return body.result;
	}

	onMount(async () => {
		try {
			contests = await api<Contest[]>(`user.rating?handle=${handle}`);
			// Codeforces allows one request every two seconds.
			await new Promise((resolve) => setTimeout(resolve, 2100));
			const submissions = await api<Submission[]>(`user.status?handle=${handle}`);
			solved = new Set(
				submissions
					.filter((s) => s.verdict === 'OK')
					.map((s) => `${s.problem.contestId}-${s.problem.index}-${s.problem.name}`)
			).size;
		} catch {
			failed = true;
		}
	});
</script>

<div class="codeforces">
	{#if contests && current !== undefined}
		<dl>
			<div>
				<dt>Rating</dt>
				<dd>{current} <span>{rank(current)}</span></dd>
			</div>
			<div>
				<dt>Peak</dt>
				<dd>{peak}</dd>
			</div>
			<div>
				<dt>Contests</dt>
				<dd>{contests.length}</dd>
			</div>
			{#if solved !== null}
				<div>
					<dt>Solved</dt>
					<dd>{solved}</dd>
				</div>
			{/if}
		</dl>

		{#if chart}
			<div class="graph" bind:clientWidth={width}>
				<svg {width} {height} role="img" aria-label="Codeforces rating after each contest">
					{#each chart.bands as band (band.floor)}
						<rect
							x={plot.left}
							y={band.y}
							width={right - plot.left}
							height={band.height}
							fill={band.color}
						/>
					{/each}
					{#each chart.bands.filter((b) => b.line) as band (band.floor)}
						{@const y = band.y + band.height}
						<line class="grid" x1={plot.left} x2={right} y1={y} y2={y} />
						<text x={plot.left - 6} {y} dy="0.35em" text-anchor="end">{band.floor}</text>
					{/each}
					{#each chart.ticks as tick (tick.x)}
						<line class="grid" x1={tick.x} x2={tick.x} y1={plot.top} y2={plot.bottom} />
						<text x={tick.x} y={plot.bottom + 16} text-anchor="middle">{tick.day}</text>
						<text x={tick.x} y={plot.bottom + 30} text-anchor="middle">{tick.year}</text>
					{/each}
					<rect
						class="frame"
						x={plot.left}
						y={plot.top}
						width={right - plot.left}
						height={plot.bottom - plot.top}
					/>
					<polyline points={chart.points.map((p) => `${p.x},${p.y}`).join(' ')} />
					{#each chart.points as point (point.contestId)}
						<circle class:peak={point.newRating === peak} cx={point.x} cy={point.y} r="4">
							<title>{point.contestName}: {point.newRating}</title>
						</circle>
					{/each}
				</svg>
				<span class="legend">{handle}</span>
			</div>
		{/if}
	{:else if contests}
		<p>No rated contests yet.</p>
	{:else if failed}
		<p>Could not load Codeforces stats.</p>
	{:else}
		<p>Loading…</p>
	{/if}

	<a href={`https://codeforces.com/profile/${handle}`} target="_blank" rel="noopener noreferrer">
		codeforces.com/profile/{handle}
	</a>
</div>

<style>
	.codeforces {
		display: grid;
		gap: 0.9rem;
		padding: 1.25rem 0 0.25rem;
		font-size: 13px;
		color: var(--text-muted);
	}

	dl {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem 1rem;
		margin: 0;
	}

	dd {
		margin: 0;
		font-size: 20px;
		font-weight: 600;
		color: var(--text);
	}

	dd span {
		font-size: 13px;
		font-weight: 400;
		color: var(--text-muted);
	}

	/* The plot keeps Codeforces' own colors in both themes. */
	.graph {
		--line: #7e22ce;
		position: relative;
		min-width: 0;
	}

	svg {
		display: block;
		max-width: 100%;
	}

	text {
		font-size: 11px;
		fill: var(--text-muted);
	}

	.grid {
		stroke: rgba(0, 0, 0, 0.15);
	}

	.frame {
		fill: none;
		stroke: #545454;
		stroke-width: 2;
	}

	polyline {
		fill: none;
		stroke: var(--line);
		stroke-width: 2;
		filter: drop-shadow(0 2px 1px rgba(0, 0, 0, 0.3));
	}

	circle {
		fill: #ffffff;
		stroke: var(--line);
		stroke-width: 2;
	}

	circle.peak {
		stroke: #ff0000;
	}

	.legend {
		position: absolute;
		top: 14px;
		right: 14px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 1px 4px 1px 2px;
		font-size: 11px;
		color: #545454;
		background: rgba(255, 255, 255, 0.85);
	}

	.legend::before {
		content: '';
		width: 14px;
		height: 10px;
		background: var(--line);
	}

	p {
		margin: 0;
	}

	a {
		justify-self: start;
		overflow-wrap: anywhere;
		color: var(--text-muted);
	}

	a:hover {
		color: var(--text);
	}
</style>
