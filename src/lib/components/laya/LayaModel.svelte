<script lang="ts">
	import trace from './trace.json';
	import { answerNames, exampleNames, questionNames, softmax, type QuestionId } from './shared';
	import {
		BINS,
		HEADS,
		PLATES,
		isFull,
		isHead,
		load,
		operations,
		plateName,
		weight,
		type Plate
	} from './model/record';
	import type { createScene, View } from './model/scene';

	/** `compact` is the small version inside a post: the model and its controls only. */
	let { compact = false }: { compact?: boolean } = $props();

	let example = $state(0);
	let question = $state<QuestionId>('department');
	let layer = $state(PLATES - 1);
	let picked = $state<number | null>(null);
	let focus = $state<number | null>(null);
	let view = $state<View>('overview');
	let playing = $state(false);
	let hover = $state<{ x: number; y: number; text: string } | null>(null);
	let cell = $state('');
	let problem = $state('');
	let recording = $state<{ name: string; plates: Plate[] } | null>(null);
	let stage = $state<ReturnType<typeof createScene> | null>(null);
	let canvas = $state<HTMLCanvasElement>();
	let matrix = $state<HTMLCanvasElement>();
	let shell = $state<HTMLDivElement>();

	const run = $derived(trace.examples[example].questions[question]);
	const name = $derived(`${trace.examples[example].id}-${question}`);
	const plates = $derived(recording?.name === name ? recording.plates : null);
	const labels = $derived(answerNames[question]);
	const temperature = $derived(trace.temperatures[question]);
	const option = $derived.by(() => {
		if (picked !== null) return picked;
		const final = run.logits[run.logits.length - 1];
		return final.indexOf(Math.max(...final));
	});
	const marker = $derived(run.markers[option]);
	const token = $derived(focus ?? marker);
	const probabilities = $derived(plates ? softmax(plates[layer].logits, temperature) : []);
	/** Each answer's probability at every plate, for the chart. */
	const journey = $derived(plates?.map((plate) => softmax(plate.logits, temperature)) ?? []);
	const word = (i: number) => run.tokens[i].trim() || '␣';
	const tokenCount = $derived(run.tokens.length);

	const attended = $derived.by(() => {
		if (!plates || layer === 0) return [];
		const n = tokenCount;
		return Array.from(plates[layer].attention.subarray(token * n, (token + 1) * n), (byte, i) => ({
			i,
			share: weight(byte)
		}))
			.sort((a, b) => b.share - a.share)
			.slice(0, 6);
	});

	const colour = (value: number) => {
		const t = Math.abs(value) ** 0.6;
		return `color-mix(in srgb, ${value < 0 ? '#2dd4bf' : '#a77bff'} ${Math.round(t * 100)}%, #15131d)`;
	};

	/** One row of 64 bytes, with its own largest value as full colour. */
	const barcode = (bytes: Int8Array, row: number) => {
		const part = bytes.subarray(row * BINS, (row + 1) * BINS);
		const top = Math.max(1, ...part.map(Math.abs));
		return Array.from(part, (byte) => ({ byte, share: byte / top }));
	};

	$effect(() => {
		const wanted = name;
		const { tokens, markers } = run;
		problem = '';
		load(wanted, tokens.length, markers.length).then(
			(loaded) => wanted === name && (recording = { name: wanted, plates: loaded }),
			() => (problem = 'The recording could not be loaded.')
		);
	});

	$effect(() => {
		if (!canvas) return;
		let gone = false;
		let made: ReturnType<typeof createScene> | null = null;
		// Three.js is large, so it is fetched only where the diagram is shown.
		import('./model/scene')
			.then(({ createScene }) => {
				if (gone || !canvas) return;
				made = createScene(canvas, {
					hover: (tip) => (hover = tip),
					pick: (plate) => ((playing = false), (layer = plate))
				});
				stage = made;
			})
			.catch(() => (problem = 'This browser could not start WebGL, which the 3D view needs.'));
		return () => {
			gone = true;
			made?.destroy();
		};
	});

	$effect(() => {
		if (!stage || !plates) return;
		stage.show(
			{ tokens: run.tokens, markers: run.markers, labels, plates },
			{ plate: layer, option, probabilities },
			view
		);
	});

	$effect(() => {
		if (!playing) return;
		const timer = setInterval(
			() => {
				if (layer < PLATES - 1) layer += 1;
				else playing = false;
			},
			view === 'layer' ? 1500 : 420
		);
		return () => clearInterval(timer);
	});

	// The attention matrix, flat, with the followed token's row marked.
	$effect(() => {
		const brush = matrix?.getContext('2d');
		if (!matrix || !brush || !plates) return;
		const n = tokenCount;
		const size = 6;
		matrix.width = matrix.height = n * size;
		for (let y = 0; y < n; y++) {
			for (let x = 0; x < n; x++) {
				const t = (plates[layer].attention[y * n + x] / 255) ** 0.8;
				brush.fillStyle = `rgb(${14 + t * 200} ${12 + t * 140} ${22 + t * 233})`;
				brush.fillRect(x * size, y * size, size, size);
			}
		}
		brush.strokeStyle = '#ffd166';
		brush.lineWidth = 1.5;
		brush.strokeRect(0, token * size, n * size, size);
	});

	function place(event: PointerEvent) {
		const box = (event.currentTarget as HTMLCanvasElement).getBoundingClientRect();
		const n = tokenCount;
		const at = (offset: number, size: number) =>
			Math.max(0, Math.min(n - 1, Math.floor((offset / size) * n)));
		return {
			row: at(event.clientY - box.top, box.height),
			column: at(event.clientX - box.left, box.width)
		};
	}

	function read(event: PointerEvent) {
		if (!plates) return;
		const { row, column } = place(event);
		const share = weight(plates[layer].attention[row * tokenCount + column]);
		cell = `${word(row)} → ${word(column)}: ${(share * 100).toFixed(2)}%`;
	}

	function restart() {
		picked = null;
		focus = null;
	}

	function play() {
		if (!playing && layer === PLATES - 1) layer = 0;
		playing = !playing;
	}

	function step(by: number) {
		playing = false;
		layer = Math.max(0, Math.min(PLATES - 1, layer + by));
	}

	function keys(event: KeyboardEvent) {
		if (event.key === 'ArrowRight') step(1);
		else if (event.key === 'ArrowLeft') step(-1);
		else return;
		event.preventDefault();
	}

	function fullscreen() {
		if (document.fullscreenElement) document.exitFullscreen();
		else shell?.requestFullscreen();
	}

	// Inside a post the model breaks out of the text column, to the full width of the window.
	$effect(() => {
		const box = shell;
		if (!compact || !box) return;
		const spread = () => {
			box.style.marginLeft = '';
			if (document.fullscreenElement) return (box.style.width = '');
			const left = box.getBoundingClientRect().left;
			box.style.marginLeft = `${8 - left}px`;
			box.style.width = `${document.documentElement.clientWidth - 16}px`;
		};
		const sizes = new ResizeObserver(spread);
		sizes.observe(document.body);
		document.addEventListener('fullscreenchange', spread);
		spread();
		return () => {
			sizes.disconnect();
			document.removeEventListener('fullscreenchange', spread);
		};
	});

	const curve = (answer: number) =>
		journey.map((p, i) => `${(i / (PLATES - 1)) * 300},${66 - p[answer] * 62}`).join(' ');
</script>

<div class="model" class:compact bind:this={shell} role="group" aria-label="The whole Laya model">
	<div class="row">
		{#each trace.examples as item, i (item.id)}
			<button type="button" aria-pressed={example === i} onclick={() => ((example = i), restart())}>
				{exampleNames[item.id]}
			</button>
		{/each}
		<span class="split"></span>
		{#each Object.entries(questionNames) as [id, title] (id)}
			<button
				type="button"
				aria-pressed={question === id}
				onclick={() => ((question = id as QuestionId), restart())}
			>
				{title}
			</button>
		{/each}
	</div>
	<p class="quote">“{trace.examples[example].message}”</p>

	<div class="view">
		<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
		<canvas
			bind:this={canvas}
			tabindex="0"
			aria-label="3D diagram of the model. Drag to turn it; the left and right arrow keys change layer."
			onkeydown={keys}
		></canvas>
		<div class="corner">
			<strong>{plateName(layer)}</strong>
			<span>
				{view === 'layer' && layer > 0
					? `following the “${labels[option]}” marker`
					: `${tokenCount} tokens × 1,024 values`}
			</span>
		</div>
		<div class="views">
			{#each [['overview', 'Whole model'], ['layer', 'Inside layer'], ['side', 'Side']] as [id, title] (id)}
				<button
					type="button"
					aria-pressed={view === id}
					onclick={() => {
						if (view === id) stage?.reset();
						view = id as View;
						if (id === 'layer' && layer === 0) layer = 1;
					}}
				>
					{title}
				</button>
			{/each}
			<button type="button" onclick={fullscreen}>Full screen</button>
		</div>
		{#if problem}
			<p class="status">{problem}</p>
		{:else if !plates || !stage}
			<p class="status">Loading the recording…</p>
		{/if}
		{#if hover}
			<span class="tip" style:left="{hover.x}px" style:top="{hover.y}px">{hover.text}</span>
		{/if}
	</div>

	<div class="row">
		<button type="button" class="play" onclick={play}>{playing ? 'Pause' : 'Play'}</button>
		<button type="button" aria-label="Previous layer" onclick={() => step(-1)}>‹</button>
		<div class="spine" role="group" aria-label="Layers">
			{#each { length: PLATES } as _, i (i)}
				<button
					type="button"
					class:full={isFull(i)}
					class:head={isHead(i)}
					class:passed={i <= layer}
					aria-pressed={layer === i}
					aria-label={plateName(i)}
					title={plateName(i)}
					onclick={() => ((playing = false), (layer = i))}
				></button>
			{/each}
		</div>
		<button type="button" aria-label="Next layer" onclick={() => step(1)}>›</button>
	</div>

	{#if compact}
		<p class="legend">
			Drag to turn. Click a plate to choose a layer, then “Inside layer” to open it up.
			<a href="/laya">Open the full explorer →</a>
		</p>
	{:else if plates}
		<div class="panels">
			<section>
				<h3>Inside this step</h3>
				<ol>
					{#each operations(layer) as [operation, detail], i (i)}
						<li><b>{operation}</b> <span>{detail}</span></li>
					{/each}
				</ol>
				{#if layer > 0}
					<p>
						Update size on “{word(token)}”: attention
						{((plates[layer].byAttention[token] / 255) * plates[layer].attn).toFixed(2)},
						feed-forward {((plates[layer].byFeed[token] / 255) * plates[layer].mlp).toFixed(2)}
					</p>
				{/if}
			</section>

			<section>
				<h3>Answers</h3>
				{#each labels as answer, i (answer)}
					<button
						type="button"
						class="bar"
						aria-pressed={option === i}
						onclick={() => ((picked = i), (focus = null))}
					>
						<span>{answer}</span>
						<span class="track"><span style:width="{probabilities[i] * 100}%"></span></span>
						<span class="number">{(probabilities[i] * 100).toFixed(1)}%</span>
					</button>
				{/each}
				<svg viewBox="0 0 300 70" role="img" aria-label="Each answer’s probability by layer">
					<line x1={(layer / 30) * 300} x2={(layer / 30) * 300} y1="0" y2="70" />
					{#each labels as answer, i (answer)}
						<polyline class:chosen={option === i} points={curve(i)}>
							<title>{answer}</title>
						</polyline>
					{/each}
				</svg>
				<p>Probability if the model stopped at each layer. Early values are only a peek.</p>
			</section>

			<section class="wide">
				<h3>Tokens <span>pick one to follow its attention and values</span></h3>
				<div class="tokens">
					{#each run.tokens as _, i (i)}
						<button
							type="button"
							class:marker={run.markers.includes(i)}
							aria-pressed={token === i}
							onclick={() => (focus = i)}
						>
							{word(i)}
						</button>
					{/each}
				</div>
			</section>

			<section>
				<h3>Attention <span>row looks at column, 16 heads averaged</span></h3>
				{#if layer > 0}
					<canvas
						class="matrix"
						bind:this={matrix}
						aria-label="Attention matrix"
						onpointermove={read}
						onpointerdown={(event) => (focus = place(event).row)}
					></canvas>
					<p>{cell || 'Point at a square to read it. Click to follow that row.'}</p>
				{:else}
					<p>The embeddings have no attention yet.</p>
				{/if}
			</section>

			<section>
				<h3>“{word(token)}” looks at</h3>
				{#each attended as item (item.i)}
					<span class="bar plain">
						<span class="word">{word(item.i)}</span>
						<span class="track"><span style:width="{item.share * 100}%"></span></span>
						<span class="number">{(item.share * 100).toFixed(1)}%</span>
					</span>
				{:else}
					<p>Nothing yet: this is the input.</p>
				{/each}
				{#if layer > 0}
					<h3>Head by head <span>the “{labels[option]}” marker</span></h3>
					<div class="heads">
						{#each { length: HEADS } as _, head (head)}
							<div>
								<span>{head + 1}</span>
								{#each run.tokens as _, i (i)}
									{@const share = weight(
										plates[layer].heads[(option * HEADS + head) * tokenCount + i]
									)}
									<i
										style:background={colour(share)}
										title="head {head + 1} → {word(i)}: {(share * 100).toFixed(1)}%"
									></i>
								{/each}
							</div>
						{/each}
					</div>
				{/if}
			</section>

			<section class="wide">
				<h3>
					“{word(token)}” as numbers <span>1,024 values in {BINS} groups, teal is negative</span>
				</h3>
				<div class="barcode">
					{#each barcode(plates[layer].states, token) as item, i (i)}
						<i
							style:background={colour(item.share)}
							title={((item.byte / 127) * plates[layer].state).toFixed(3)}
						></i>
					{/each}
				</div>
				{#if layer > 0}
					<h3>
						Feed-forward activations <span>“{labels[option]}” marker, {BINS} groups</span>
					</h3>
					<div class="barcode">
						{#each barcode(plates[layer].feed, option) as item, i (i)}
							<i
								style:background={colour(item.share)}
								title={((item.byte / 127) * plates[layer].ff).toFixed(3)}
							></i>
						{/each}
					</div>
				{/if}
			</section>
		</div>
	{/if}
</div>

<style>
	.model {
		/* The diagram glows, so it stays dark in both themes. */
		/* Over the floating menu, which would otherwise cover the controls. */
		position: relative;
		z-index: 60;
		/* Always dark, so bold text the post colours by theme stays light in here. */
		--text: #f4f4f5;
		--ink: #f4f4f5;
		--line: #26232f;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 0.6rem;
		margin: 2rem 0;
		padding: 0.9rem;
		border: 1px solid var(--line);
		border-radius: 14px;
		background: #06050a;
		font-family: 'Inter', system-ui, sans-serif;
		font-size: 12px;
		line-height: 1.5;
		color: #a5a1b3;
	}

	.model:fullscreen {
		margin: 0;
		border-radius: 0;
		overflow: auto;
		align-content: start;
	}

	.model p {
		margin: 0;
		font-size: inherit;
		line-height: inherit;
	}

	.model .quote {
		color: var(--ink);
		font-size: 14px;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.3rem;
	}

	.split {
		width: 0.6rem;
	}

	button {
		padding: 0.2rem 0.55rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: #06050a;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	button:hover {
		color: var(--ink);
	}

	button[aria-pressed='true'] {
		border-color: #a77bff;
		color: var(--ink);
	}

	button:focus-visible,
	canvas:focus-visible {
		outline: 2px solid #a77bff;
		outline-offset: 2px;
	}

	.view {
		position: relative;
		/* The window, less the rows of controls above and below. */
		height: calc(100svh - 11rem);
		min-height: 24rem;
		border-radius: 10px;
		overflow: hidden;
	}

	.model:fullscreen .view {
		height: 78vh;
		max-height: none;
	}

	.view canvas {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		cursor: grab;
		touch-action: pan-y;
	}

	.model:fullscreen .view canvas {
		touch-action: none;
	}

	.view canvas:active {
		cursor: grabbing;
	}

	.corner {
		position: absolute;
		top: 0.6rem;
		left: 0.7rem;
		display: grid;
		pointer-events: none;
	}

	.corner strong {
		font-size: 14px;
		color: var(--ink);
	}

	.views {
		position: absolute;
		right: 0.5rem;
		bottom: 0.5rem;
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.3rem;
	}

	.status {
		position: absolute;
		top: 50%;
		width: 100%;
		text-align: center;
	}

	.tip {
		position: absolute;
		transform: translate(-50%, -160%);
		max-width: 100%;
		padding: 0.15rem 0.45rem;
		border-radius: 4px;
		background: var(--ink);
		color: #06050a;
		white-space: nowrap;
		pointer-events: none;
	}

	.play {
		min-width: 3.8rem;
		color: var(--ink);
	}

	.spine {
		flex: 1;
		display: flex;
		gap: 2px;
		min-width: 12rem;
	}

	.spine button {
		flex: 1;
		height: 1.5rem;
		padding: 0;
		border: none;
		border-radius: 2px;
		background: #7f8bb0;
		opacity: 0.28;
	}

	.spine button.full {
		background: #a77bff;
	}

	.spine button.head {
		background: #ff6fb5;
		margin-left: 1px;
	}

	.spine button.passed {
		opacity: 0.7;
	}

	.spine button[aria-pressed='true'] {
		opacity: 1;
		background: #ffd166;
	}

	.legend a {
		color: #c4a5ff;
	}

	.panels {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 21rem), 1fr));
		gap: 0.6rem;
	}

	section {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		align-content: start;
		gap: 0.35rem;
		padding: 0.8rem;
		border: 1px solid var(--line);
		border-radius: 10px;
	}

	.wide {
		grid-column: 1 / -1;
	}

	h3 {
		margin: 0;
		font-size: 12px;
		font-weight: 600;
		color: var(--ink);
	}

	h3 span {
		font-weight: 400;
		color: #7d798c;
	}

	ol {
		margin: 0;
		padding-left: 1.1rem;
		list-style: decimal;
	}

	li b {
		font-weight: 500;
		color: var(--ink);
	}

	.bar {
		display: grid;
		grid-template-columns: 5.5rem 1fr 3.2rem;
		align-items: center;
		gap: 0.5rem;
		text-align: left;
	}

	.plain {
		padding: 0 0.1rem;
	}

	.word {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-family: 'Space Mono', monospace;
	}

	.track {
		height: 6px;
		border-radius: 3px;
		background: var(--line);
		overflow: hidden;
	}

	.track span {
		display: block;
		height: 100%;
		background: #a77bff;
		transition: width 0.3s ease;
	}

	.number {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	svg {
		width: 100%;
		height: auto;
		overflow: visible;
	}

	polyline {
		fill: none;
		stroke: #5b5770;
		stroke-width: 1.2;
	}

	polyline.chosen {
		stroke: #ffd166;
		stroke-width: 2;
	}

	line {
		stroke: #a77bff;
		stroke-dasharray: 3 3;
	}

	.tokens {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
	}

	.tokens button {
		padding: 0 0.3rem;
		font-family: 'Space Mono', monospace;
		font-size: 11px;
	}

	.tokens .marker {
		color: #c4a5ff;
	}

	.matrix {
		width: 100%;
		max-width: 24rem;
		aspect-ratio: 1;
		image-rendering: pixelated;
		cursor: crosshair;
	}

	.heads {
		display: grid;
		gap: 1px;
	}

	.heads div {
		display: flex;
		align-items: center;
		height: 9px;
	}

	.heads span {
		width: 1.4rem;
		font-size: 9px;
	}

	.heads i {
		flex: 1;
		height: 100%;
	}

	.barcode {
		display: flex;
		height: 2.2rem;
	}

	.barcode i {
		flex: 1;
	}
</style>
