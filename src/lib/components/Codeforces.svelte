<script lang="ts">
	import { onMount } from 'svelte';

	let { handle }: { handle: string } = $props();

	type Contest = { contestId: number; contestName: string; newRating: number };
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

	/** One point per contest, scaled into a 600 by 90 box. */
	const points = $derived.by(() => {
		if (!contests?.length) return [];
		const ratings = contests.map((c) => c.newRating);
		const low = Math.min(...ratings);
		const range = Math.max(...ratings) - low || 1;
		const step = contests.length > 1 ? 588 / (contests.length - 1) : 0;
		return contests.map((c, i) => ({
			...c,
			x: contests!.length > 1 ? 6 + i * step : 300,
			y: 84 - ((c.newRating - low) / range) * 78
		}));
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

		<svg viewBox="0 0 600 90" role="img" aria-label="Codeforces rating after each contest">
			<polyline points={points.map((p) => `${p.x},${p.y}`).join(' ')} />
			{#each points as point (point.contestId)}
				<circle cx={point.x} cy={point.y} r="4">
					<title>{point.contestName}: {point.newRating}</title>
				</circle>
			{/each}
		</svg>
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

	svg {
		width: 100%;
		height: auto;
	}

	polyline {
		fill: none;
		stroke: var(--accent);
		stroke-width: 2;
	}

	circle {
		fill: var(--bg);
		stroke: var(--accent);
		stroke-width: 2;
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
