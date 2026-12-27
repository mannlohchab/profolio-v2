<script lang="ts">
	import { stack, type GroupId } from '$lib/stack';
	import portraitLight from '$lib/assets/image-light.webp';
	import portraitDark from '$lib/assets/image.webp';
	import {
		boardParts,
		boardShadow,
		floor,
		isBehind,
		machines,
		portrait,
		turned,
		type Machine,
		type Part
	} from './scene';

	let active = $state<GroupId>('ai');
	const behind = machines.filter(isBehind);
	const before = machines.filter((machine) => !isBehind(machine));
	const group = (id: GroupId) => stack.find((one) => one.id === id)!;

	/** How far the gears have come round. They run while their group is selected. */
	let turn = $state(0);
	const gears = $derived(turned(turn));

	$effect(() => {
		if (active !== 'systems') return;
		if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		let last = performance.now();
		let frame = requestAnimationFrame(function step(now) {
			turn += Math.min(50, now - last) * 0.0006;
			last = now;
			frame = requestAnimationFrame(step);
		});
		return () => cancelAnimationFrame(frame);
	});

	function shape(part: Part): string {
		if (!part.cog) return part.d;
		const solid = gears[part.cog];
		return part.c.startsWith('left')
			? solid.walls
			: part.c.startsWith('right')
				? solid.shade
				: solid.top;
	}
</script>

{#snippet drawn(parts: Part[])}
	{#each parts as part, i (i)}
		{#if part.icon}
			<image href={part.icon} width="24" height="24" transform={part.cog ? gears.logo : part.at}>
				<title>{part.tool}</title>
			</image>
		{:else}
			<path d={shape(part)} class={part.c}>
				{#if part.tool}<title>{part.tool}</title>{/if}
			</path>
		{/if}
	{/each}
{/snippet}

{#snippet standing(machine: Machine)}
	<!-- The buttons beside the drawing do the same for a keyboard. -->
	<g
		class="machine"
		class:active={active === machine.id}
		data-group={machine.id}
		role="presentation"
		style:--c={group(machine.id).colour}
		onpointerenter={() => (active = machine.id)}
		onclick={() => (active = machine.id)}
	>
		<path class="shadow" d={machine.shadow} />
		{@render drawn(machine.parts)}
		<text class="label" transform={machine.label}>{group(machine.id).name}</text>
	</g>
{/snippet}

<div class="stack-scene">
	<div class="inner">
		<div class="groups" role="group" aria-label="Tech stack groups">
			{#each stack as { id, name, colour, skills } (id)}
				<div class="group" class:active={active === id} style:--c={colour}>
					<button
						type="button"
						aria-expanded={active === id}
						aria-controls="stack-{id}"
						onclick={() => (active = id)}
						onpointerenter={(event) => event.pointerType === 'mouse' && (active = id)}
						onfocus={() => (active = id)}
					>
						<span class="square" aria-hidden="true"></span>{name}
					</button>
					<ul id="stack-{id}" hidden={active !== id}>
						{#each skills as skill (skill.name)}
							<li>
								<img
									src={skill.src}
									alt=""
									width="14"
									height="14"
									class:invert-dark={skill.invertDark}
								/>{skill.name}
							</li>
						{/each}
					</ul>
				</div>
			{/each}
		</div>

		<svg viewBox="-342 -312 684 604" stroke-linejoin="round" aria-hidden="true">
			<defs>
				<radialGradient id="stack-fade">
					<stop offset="0.4" stop-color="#fff" />
					<stop offset="1" stop-color="#000" />
				</radialGradient>
				<mask
					id="stack-floor"
					maskUnits="userSpaceOnUse"
					x="-352"
					y="-282"
					width="716"
					height="580"
				>
					<ellipse cx="0" cy="10" rx="342" ry="300" fill="url(#stack-fade)" />
				</mask>
			</defs>
			<path class="floor" d={floor} mask="url(#stack-floor)" />
			{#each machines as machine (machine.id)}
				<g
					class="wire"
					class:active={active === machine.id}
					style:--c={group(machine.id).colour}
					fill="none"
				>
					<path class="bed" d={machine.wire} />
					<path class="run" d={machine.wire} />
					<path class="pulse" d={machine.wire} pathLength="100" />
					{#each machine.ends as [cx, cy], i (i)}
						<ellipse class="end" {cx} {cy} rx="3.6" ry="2.1" />
					{/each}
				</g>
			{/each}
			{#each behind as machine (machine.id)}{@render standing(machine)}{/each}
			<g class="machine board">
				<path class="shadow" d={boardShadow} />
				{@render drawn(boardParts)}
				{#each [['light', portraitLight], ['dark', portraitDark]] as [look, href] (look)}
					<image
						class="portrait-{look}"
						{href}
						width="100"
						height="100"
						preserveAspectRatio="xMidYMid slice"
						transform={portrait}
					/>
				{/each}
			</g>
			{#each before as machine (machine.id)}{@render standing(machine)}{/each}
		</svg>
	</div>
</div>

<style>
	.stack-scene {
		--edge: #77746f;
		--top: #efeeec;
		--left: #d3d1cd;
		--right: #b7b4af;
		--high-top: #ffffff;
		--high-left: #dddbd7;
		--high-right: #c2bfba;
		--base-top: #dcdad6;
		--base-left: #bdbab5;
		--base-right: #a29f99;
		--dark: #6b6863;
		--ink: #1b1a18;
		--cap: #ffffff;
		--pale: #ffffff;
		--floor: rgba(0, 0, 0, 0.07);
		--shadow: rgba(0, 0, 0, 0.09);
		padding-top: 1rem;
	}

	:global(.dark) .stack-scene {
		--edge: #161615;
		--top: #5d5b58;
		--left: #42403e;
		--right: #302f2d;
		--high-top: #7a7773;
		--high-left: #54524f;
		--high-right: #3d3b39;
		--base-top: #3a3937;
		--base-left: #2b2a29;
		--base-right: #20201f;
		--dark: #1b1a19;
		--ink: #f4f3f0;
		--cap: #eceae6;
		--pale: #b1aea7;
		--floor: rgba(255, 255, 255, 0.07);
		--shadow: rgba(255, 255, 255, 0.035);
	}

	.inner {
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
	}

	svg {
		width: 100%;
		height: auto;
		overflow: visible;
	}

	.floor {
		fill: none;
		stroke: var(--floor);
	}

	.shadow {
		fill: var(--shadow);
	}

	.machine:not(.board) {
		cursor: pointer;
	}

	/* The colour of a machine, darker on the sides that the light misses. */
	.machine.active {
		--edge: color-mix(in srgb, var(--c) 28%, #000);
		--top: color-mix(in srgb, var(--c) 86%, #000);
		--left: color-mix(in srgb, var(--c) 66%, #000);
		--right: color-mix(in srgb, var(--c) 50%, #000);
		--high-top: var(--c);
		--high-left: color-mix(in srgb, var(--c) 74%, #000);
		--high-right: color-mix(in srgb, var(--c) 58%, #000);
		--base-top: color-mix(in srgb, var(--c) 46%, #000);
		--base-left: color-mix(in srgb, var(--c) 36%, #000);
		--base-right: color-mix(in srgb, var(--c) 26%, #000);
		--dark: color-mix(in srgb, var(--c) 18%, #000);
		--ink: #0c0b0f;
		--pale: color-mix(in srgb, var(--c) 40%, #fff);
	}

	.machine path {
		transition:
			fill 0.35s ease,
			stroke 0.35s ease;
	}

	.top,
	.left,
	.right {
		stroke: var(--edge);
		stroke-width: 0.8;
	}

	.top {
		fill: var(--top);
		fill-rule: evenodd;
	}
	.left {
		fill: var(--left);
	}
	.right {
		fill: var(--right);
	}
	.top.high {
		fill: var(--high-top);
	}
	.left.high {
		fill: var(--high-left);
	}
	.right.high {
		fill: var(--high-right);
	}
	/* One even wall, with no change of tone where it turns. */
	.right.round {
		fill: none;
		stroke: none;
	}
	.top.base {
		fill: var(--base-top);
	}
	.left.base {
		fill: var(--base-left);
	}
	.right.base {
		fill: var(--base-right);
	}

	.groove,
	.pin,
	.chalk {
		fill: none;
		stroke: var(--edge);
		stroke-width: 0.9;
		stroke-linecap: round;
	}

	.pin,
	.chalk {
		stroke: var(--pale);
		stroke-width: 1.2;
	}

	.portrait-dark,
	:global(.dark) .portrait-light {
		display: none;
	}

	:global(.dark) .portrait-dark {
		display: inline;
	}

	.dark {
		fill: var(--dark);
	}
	.ink {
		fill: var(--ink);
	}
	.pale,
	.screw {
		fill: var(--pale);
	}
	.print {
		fill: var(--high-top);
	}
	/* Light in both themes and also when selected, as the logos keep their own colours. */
	.cap {
		fill: var(--cap);
		stroke: var(--edge);
		stroke-width: 0.8;
	}
	.faint {
		fill: var(--top);
	}
	.led {
		fill: var(--pale);
	}
	.board .screw + .ink {
		fill: var(--dark);
	}

	.active .led {
		animation: blink 1.6s steps(2, jump-none) infinite;
	}

	@keyframes blink {
		50% {
			opacity: 0.35;
		}
	}

	.label {
		fill: var(--text-muted);
		font-family: 'Inter', system-ui, sans-serif;
		font-size: 16px;
		font-weight: 500;
		transition: fill 0.35s ease;
	}

	.machine.active .label {
		fill: var(--text);
	}

	.bed {
		stroke: var(--bg);
		stroke-width: 5;
	}

	.run {
		stroke: var(--text-muted);
		stroke-width: 1.1;
		opacity: 0.7;
		transition: stroke 0.35s ease;
	}

	.wire.active .run,
	.wire.active .end {
		stroke: var(--c);
		opacity: 1;
	}

	.end {
		fill: var(--bg);
		stroke: var(--text-muted);
		stroke-width: 1.2;
	}

	.pulse {
		stroke: var(--c);
		stroke-width: 3.4;
		stroke-linecap: round;
		stroke-dasharray: 14 200;
		stroke-dashoffset: 14;
		opacity: 0;
	}

	.wire.active .pulse {
		opacity: 1;
		animation: pulse 1.8s cubic-bezier(0.45, 0, 0.4, 1) infinite;
	}

	@keyframes pulse {
		0% {
			stroke-dashoffset: 14;
		}
		70%,
		100% {
			stroke-dashoffset: -101;
		}
	}

	.groups {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	/* The names stand in rows, and the tools of the open one under them all. */
	.group {
		display: contents;
	}

	.group button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.5rem 0.55rem;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: none;
		color: var(--text-muted);
		font: inherit;
		font-size: 13px;
		font-weight: 500;
		text-align: left;
		cursor: pointer;
		transition: color 0.2s ease;
	}

	.group button:focus-visible {
		outline: 2px solid var(--accent);
		outline-offset: 2px;
	}

	.group.active button {
		color: var(--text);
		border-color: color-mix(in srgb, var(--c) 60%, transparent);
	}

	.square {
		width: 7px;
		height: 7px;
		background: currentColor;
		opacity: 0.45;
	}

	.group.active .square {
		background: var(--c);
		opacity: 1;
	}

	ul {
		order: 1;
		flex-basis: 100%;
		display: flex;
		flex-wrap: wrap;
		align-content: flex-start;
		gap: 0.35rem 0.9rem;
		min-height: 3.4rem;
		margin: 0.4rem 0 0;
		padding: 0;
		list-style: none;
		font-size: 13px;
		color: var(--text-muted);
	}

	ul[hidden] {
		display: none;
	}

	li {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
	}

	li img {
		width: 14px;
		height: 14px;
		object-fit: contain;
	}

	:global(.dark) .invert-dark {
		filter: invert(1);
	}

	@media (max-width: 640px) {
		ul {
			min-height: 4.9rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.active .led,
		.wire.active .pulse {
			animation: none;
		}

		.wire.active .pulse {
			opacity: 0;
		}

		.machine path {
			transition: none;
		}
	}
</style>
