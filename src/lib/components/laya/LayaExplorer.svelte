<script lang="ts">
	import trace from './trace.json';
	import { answerNames, exampleNames, questionNames, softmax, type QuestionId } from './shared';

	const steps = [
		{ name: 'Input', note: 'A message, one question about it, and the allowed answers.' },
		{
			name: 'Tokens',
			note: 'All of it becomes one row of tokens. A [MASK] marker stands in front of each answer.'
		},
		{
			name: 'Encoder',
			note: 'ModernBERT-large turns every token into 1,024 numbers, over 28 layers. Every third layer can look any distance, the others 64 tokens each way, which covers all of a message this short.'
		},
		{
			name: 'Head layer 1',
			note: 'The arcs show where the chosen marker looks, averaged over the attention heads. Scroll the row sideways to see the rest. The bars show the scores if the model stopped here.'
		},
		{
			name: 'Head layer 2',
			note: 'The second and last decision layer. Pick another answer below to see where its marker looks.'
		},
		{
			name: 'Answer',
			note: 'The scores are divided by a temperature, then turned into probabilities. Drag it to see how sure the model sounds.'
		}
	];

	let example = $state(0);
	let question = $state<QuestionId>('department');
	let step = $state(0);
	let playing = $state(false);
	let picked = $state<number | null>(null);
	let heat = $state<number | null>(null);

	const current = $derived(trace.examples[example]);
	const run = $derived(current.questions[question]);
	const labels = $derived(answerNames[question]);
	const final = $derived(run.logits[run.logits.length - 1]);
	const winner = $derived(final.indexOf(Math.max(...final)));
	const option = $derived(picked ?? winner);
	const temperature = $derived(heat ?? trace.temperatures[question]);

	/** Which layer of the decision head the bars are read from: 0 is straight after the encoder. */
	const depth = $derived(step === 3 ? 1 : 2);
	const probabilities = $derived(softmax(run.logits[depth], temperature));

	const SLOT = 17;
	const BASE = 130;

	const tokens = $derived.by(() => {
		const lastMarker = run.markers[run.markers.length - 1];
		const optionsEnd = run.tokens.indexOf('[SEP]', lastMarker);
		return run.tokens.map((text, i) => ({
			text: text.trim() || '␣',
			part: i < run.markers[0] ? 'question' : i <= optionsEnd ? 'answers' : 'message',
			marker: run.markers.includes(i)
		}));
	});

	const arcs = $derived.by(() => {
		if (step !== 3 && step !== 4) return [];
		const weights = run.attention[step - 3][option];
		const from = run.markers[option];
		const most = Math.max(...weights.filter((_, i) => i !== from));
		return weights
			.map((weight, i) => {
				const [a, b] = [from * SLOT + SLOT / 2, i * SLOT + SLOT / 2];
				const rise = Math.min(BASE - 6, 14 + Math.abs(i - from) * 3.2);
				return {
					i,
					weight,
					share: weight / most,
					d: `M${a} ${BASE} C${a} ${BASE - rise} ${b} ${BASE - rise} ${b} ${BASE}`
				};
			})
			.filter((arc) => arc.i !== from && arc.share > 0.08);
	});

	let tape = $state<HTMLDivElement>();

	// Keep the chosen marker in view when the row is wider than the page.
	$effect(() => {
		if (step < 3 || !tape) return;
		tape.scrollTo({ left: run.markers[option] * SLOT - tape.clientWidth / 2 });
	});

	$effect(() => {
		if (!playing) return;
		const timer = setInterval(() => {
			if (step < steps.length - 1) step += 1;
			else playing = false;
		}, 2600);
		return () => clearInterval(timer);
	});

	function go(to: number) {
		playing = false;
		step = to;
	}

	function play() {
		if (!playing && step === steps.length - 1) step = 0;
		playing = !playing;
	}

	function choose(nextExample: number, nextQuestion: QuestionId) {
		example = nextExample;
		question = nextQuestion;
		picked = null;
		heat = null;
	}
</script>

<div class="laya" role="group" aria-label="Laya inference, step by step">
	<div class="row">
		{#each trace.examples as item, i (item.id)}
			<button type="button" aria-pressed={example === i} onclick={() => choose(i, question)}>
				{exampleNames[item.id]}
			</button>
		{/each}
	</div>
	<div class="row">
		{#each Object.keys(questionNames) as id (id)}
			<button
				type="button"
				aria-pressed={question === id}
				onclick={() => choose(example, id as QuestionId)}
			>
				{questionNames[id as QuestionId]}
			</button>
		{/each}
	</div>

	<div class="row steps">
		<button type="button" class="play" onclick={play}>{playing ? 'Pause' : 'Play'}</button>
		{#each steps as item, i (item.name)}
			<button type="button" aria-current={step === i ? 'step' : undefined} onclick={() => go(i)}>
				{i + 1}. {item.name}
			</button>
		{/each}
	</div>

	<p class="note" aria-live="polite">{steps[step].note}</p>

	<div class="stage">
		{#if step === 0}
			<p class="quote">“{current.message}”</p>
			<p class="ask">{trace.questions[question].instructions}</p>
			<div class="row">
				{#each labels as label (label)}<span class="chip">{label}</span>{/each}
			</div>
		{:else if step === 1}
			<div class="chips">
				{#each tokens as token, i (i)}
					<span class="token {token.part}" class:marker={token.marker} title="id {run.ids[i]}">
						{token.text}
					</span>
				{/each}
			</div>
			<p class="key">
				<span class="question">question</span> <span class="answers">answers</span>
				<span class="message-key">message</span> · {tokens.length} tokens
			</p>
		{:else if step === 2}
			<div class="layers" aria-label="28 encoder layers">
				{#each { length: 28 } as _, i (i)}
					<span class:full={i % 3 === 0} style:--i={i}></span>
				{/each}
			</div>
			<p class="key">
				<span class="full-key">sees every token</span> <span>sees nearby tokens</span>
			</p>
		{:else if step < 5}
			<div class="tape" bind:this={tape}>
				<svg width={tokens.length * SLOT} height={BASE + 86} aria-hidden="true">
					{#each arcs as arc (arc.i)}
						<path
							d={arc.d}
							pathLength="1"
							stroke-width={0.5 + arc.share * 3}
							opacity={0.15 + arc.share * 0.85}
						>
							<title>{tokens[arc.i].text}: {(arc.weight * 100).toFixed(1)}%</title>
						</path>
					{/each}
					{#each tokens as token, i (i)}
						<text
							class={token.part}
							class:marker={i === run.markers[option]}
							transform="translate({i * SLOT + SLOT / 2 - 4} {BASE + 6}) rotate(90)"
						>
							{token.text}
						</text>
					{/each}
				</svg>
			</div>
		{/if}

		{#if step >= 3}
			<div class="bars">
				{#each labels as label, i (label)}
					<button
						type="button"
						class="bar"
						aria-pressed={option === i}
						onclick={() => (picked = i)}
					>
						<span>{label}</span>
						<span class="track"><span style:width="{probabilities[i] * 100}%"></span></span>
						<span class="number">{(probabilities[i] * 100).toFixed(1)}%</span>
						<span class="number logit" title="raw score">{run.logits[depth][i].toFixed(2)}</span>
					</button>
				{/each}
			</div>
		{/if}

		{#if step === 5}
			<label class="temperature">
				Temperature {temperature.toFixed(2)}
				<input
					type="range"
					min="0.5"
					max="5"
					step="0.01"
					value={temperature}
					oninput={(event) => (heat = +event.currentTarget.value)}
				/>
				{#if heat !== null}
					<button type="button" onclick={() => (heat = null)}>Reset to the model’s own</button>
				{/if}
			</label>
		{/if}
	</div>
</div>

<style>
	.laya {
		display: grid;
		gap: 0.6rem;
		margin: 2rem 0;
		padding: 1rem;
		border: 1px solid var(--border);
		border-radius: 12px;
		font-family: 'Inter', system-ui, sans-serif;
		font-size: 13px;
		line-height: 1.5;
		color: var(--text-muted);
	}

	.laya p {
		margin: 0;
		font-size: inherit;
		line-height: inherit;
	}

	.row {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	button,
	.chip {
		padding: 0.25rem 0.6rem;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: none;
		color: var(--text-muted);
		font: inherit;
	}

	button {
		cursor: pointer;
	}

	button[aria-pressed='true'],
	button[aria-current='step'] {
		border-color: var(--accent);
		color: var(--text);
	}

	button:focus-visible,
	input:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.steps {
		padding-top: 0.6rem;
		border-top: 1px dashed var(--border);
	}

	.play {
		min-width: 4rem;
		color: var(--text);
	}

	.note {
		min-height: 4.5em;
	}

	.stage {
		display: grid;
		align-content: start;
		gap: 0.9rem;
		min-height: 19rem;
		min-width: 0;
	}

	.laya .quote {
		color: var(--text);
		font-size: 16px;
	}

	.ask {
		font-weight: 600;
		color: var(--text);
	}

	.chips {
		display: flex;
		flex-wrap: wrap;
		gap: 3px;
	}

	.token {
		padding: 0 0.3rem;
		border-radius: 3px;
		background: color-mix(in srgb, currentColor 10%, transparent);
		font-family: 'Space Mono', monospace;
		font-size: 11px;
	}

	.question {
		color: var(--text-muted);
	}

	.answers {
		color: var(--accent);
	}

	.message-key,
	.token.message {
		color: var(--text);
	}

	.token.marker {
		background: var(--accent);
		color: var(--bg);
	}

	.key {
		display: flex;
		flex-wrap: wrap;
		gap: 0.9rem;
	}

	.layers {
		display: grid;
		grid-template-columns: repeat(28, 1fr);
		gap: 3px;
		height: 9rem;
	}

	.layers span {
		border-radius: 2px;
		background: color-mix(in srgb, var(--accent) 30%, transparent);
		animation: wave 2.4s ease-in-out infinite;
		animation-delay: calc(var(--i) * 60ms);
	}

	.layers span.full {
		background: var(--accent);
	}

	@keyframes wave {
		0%,
		40%,
		100% {
			opacity: 0.35;
		}
		15% {
			opacity: 1;
		}
	}

	.full-key::before,
	.full-key + span::before {
		content: '■ ';
		color: var(--accent);
	}

	.full-key + span::before {
		opacity: 0.3;
	}

	.tape {
		overflow-x: auto;
	}

	svg {
		display: block;
		max-width: none;
	}

	path {
		fill: none;
		stroke: var(--accent);
		stroke-dasharray: 1;
		animation: draw 0.7s ease-out;
	}

	@keyframes draw {
		from {
			stroke-dashoffset: 1;
		}
	}

	text {
		fill: var(--text-muted);
		font-family: 'Space Mono', monospace;
		font-size: 11px;
	}

	text.answers {
		fill: var(--accent);
	}

	text.message {
		fill: var(--text);
	}

	text.marker {
		fill: var(--accent);
		font-weight: 700;
	}

	.bars {
		display: grid;
		gap: 0.3rem;
	}

	.bar {
		display: grid;
		grid-template-columns: 5.5rem 1fr 3.5rem 2.75rem;
		align-items: center;
		gap: 0.6rem;
		text-align: left;
	}

	.track {
		height: 8px;
		border-radius: 4px;
		background: color-mix(in srgb, currentColor 15%, transparent);
		overflow: hidden;
	}

	.track span {
		display: block;
		height: 100%;
		background: var(--accent);
		transition: width 0.4s ease;
	}

	.number {
		text-align: right;
		font-variant-numeric: tabular-nums;
	}

	.logit {
		opacity: 0.6;
	}

	.temperature {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}

	input {
		accent-color: var(--accent);
	}

	@media (prefers-reduced-motion: reduce) {
		.layers span,
		path {
			animation: none;
		}

		.track span {
			transition: none;
		}
	}
</style>
