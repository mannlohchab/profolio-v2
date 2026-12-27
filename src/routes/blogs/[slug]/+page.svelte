<script lang="ts">
	import BlogFrame from '$lib/components/blog/BlogFrame.svelte';
	import LayaExplorer from '$lib/components/laya/LayaExplorer.svelte';
	import LayaModel from '$lib/components/laya/LayaModel.svelte';

	export let data: {
		slug: string;
		minutes: number;
		newer: { slug: string; title: string } | null;
		older: { slug: string; title: string } | null;
		content: string;
		headings: { id: string; text: string }[];
		metadata: {
			title: string;
			description: string;
			date: string;
			cover: string | null;
			author: string;
		};
	};

	/** A post asks for a diagram with an empty `<div data-demo="…"></div>`. */
	// Splitting on a captured name leaves text at even places and names at odd ones.
	$: parts = data.content.split(/<div data-demo="(laya|laya-model)"><\/div>/);

	let scrolled = 0;
	let read = 0;
	let here = '';
	let article: HTMLElement;

	/** How far through the post the reader is, and which heading they are under. */
	function follow() {
		if (!article) return;
		const { top, height } = article.getBoundingClientRect();
		read = Math.max(0, Math.min(1, -top / Math.max(1, height - innerHeight)));
		here =
			data.headings.findLast(
				(heading) => (document.getElementById(heading.id)?.getBoundingClientRect().top ?? 1e9) < 140
			)?.id ?? '';
	}

	$: if (scrolled >= 0 && data.slug) follow();
</script>

<svelte:window bind:scrollY={scrolled} on:resize={follow} />

<svelte:head>
	<title>{data.metadata.title} | Mann Lohchab</title>
	<meta name="description" content={data.metadata.description} />
	{#if data.metadata.cover}
		<meta property="og:image" content={data.metadata.cover} />
	{/if}
</svelte:head>

<div class="progress" style:transform="scaleX({read})" aria-hidden="true"></div>

<BlogFrame>
	<article bind:this={article}>
		<div class="bar">
			<a href="/blogs">← blogs</a>
			<span>{data.metadata.date} · {data.minutes} min read</span>
		</div>

		<header>
			<h1>{data.metadata.title}</h1>
			{#if data.metadata.description}
				<p>{data.metadata.description}</p>
			{/if}
			<span class="author">
				<span class="avatar" aria-hidden="true">{data.metadata.author.slice(0, 1)}</span>
				{data.metadata.author}
			</span>
		</header>

		{#if data.metadata.cover}
			<img class="cover" src={data.metadata.cover} alt="" width="2000" height="1125" />
		{/if}

		{#if data.headings.length > 1}
			<nav class="toc" aria-label="Table of contents">
				<p>On this page</p>
				{#each data.headings as heading}
					<a href={`#${heading.id}`} class:here={here === heading.id}>{heading.text}</a>
				{/each}
			</nav>
		{/if}

		<div class="content">
			{#key data.slug}
				{#each parts as part, i}
					{#if i % 2 === 0}
						{@html part}
					{:else if part === 'laya-model'}
						<LayaModel compact />
					{:else}
						<LayaExplorer />
					{/if}
				{/each}
			{/key}
		</div>
	</article>

	{#if data.older || data.newer}
		<nav class="more" aria-label="More posts">
			{#if data.older}
				<a href={`/blogs/${data.older.slug}`}>
					<span>← Older</span>
					{data.older.title}
				</a>
			{/if}
			{#if data.newer}
				<a class="next" href={`/blogs/${data.newer.slug}`}>
					<span>Newer →</span>
					{data.newer.title}
				</a>
			{/if}
		</nav>
	{/if}
</BlogFrame>

<style>
	.progress {
		position: fixed;
		inset: 0 0 auto;
		z-index: 70;
		height: 2px;
		background: var(--accent);
		transform-origin: left;
	}

	a {
		color: inherit;
		text-decoration: none;
	}

	.bar,
	.toc p,
	.more span {
		font-family: 'Space Mono', monospace;
		font-size: 0.72rem;
		color: var(--text-muted);
	}

	.bar {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding-bottom: 0.9rem;
		border-bottom: 1px dashed var(--border);
	}

	.bar a:hover {
		color: var(--text);
	}

	header {
		padding: 2.5rem 0 1.75rem;
	}

	h1 {
		margin: 0 0 1rem;
		font-family: 'Playfair Display', 'Georgia', serif;
		font-weight: 600;
		font-size: clamp(1.9rem, 5vw, 2.6rem);
		line-height: 1.18;
		letter-spacing: -0.02em;
		text-wrap: balance;
		color: var(--text);
	}

	header p {
		margin: 0 0 1.25rem;
		color: var(--text-muted);
		font-size: 1.05rem;
		line-height: 1.7;
	}

	.author {
		display: inline-flex;
		align-items: center;
		gap: 0.6rem;
		font-size: 0.88rem;
		color: var(--text);
	}

	.avatar {
		display: inline-grid;
		place-items: center;
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: color-mix(in srgb, var(--accent) 25%, transparent);
		font-size: 0.72rem;
		font-weight: 700;
	}

	.cover {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 16 / 8;
		object-fit: cover;
		border: 1px solid var(--border);
		border-radius: 14px;
	}

	.toc {
		display: grid;
		gap: 0.45rem;
		margin: 1.75rem 0 0;
		padding: 1rem 1.2rem;
		border: 1px dashed var(--border);
		border-radius: 12px;
	}

	.toc p {
		margin: 0 0 0.2rem;
	}

	.toc a {
		font-size: 0.85rem;
		line-height: 1.45;
		color: var(--text-muted);
		transition: color 0.15s ease;
	}

	.toc a:hover,
	.toc a.here {
		color: var(--text);
	}

	/* With room beside the column, the contents stay there and follow the reading. */
	@media (min-width: 1240px) {
		.toc {
			position: fixed;
			top: 7rem;
			left: calc(50% + 25rem);
			width: min(14rem, 50% - 26rem);
			margin: 0;
			padding: 0;
			border: none;
		}

		.toc a {
			padding-left: 0.75rem;
			border-left: 1px solid var(--border);
		}

		.toc a.here {
			border-color: var(--accent);
		}
	}

	.content {
		padding-top: 1rem;
		color: var(--text);
		font-size: 1.02rem;
		overflow-wrap: anywhere;
	}

	.content :global(h2) {
		margin-top: 2.4rem;
		margin-bottom: 0.85rem;
		scroll-margin-top: 5rem;
		font-family: 'Playfair Display', 'Georgia', 'Times New Roman', serif;
		font-size: clamp(1.25rem, 3vw, 1.55rem);
		font-weight: 600;
		letter-spacing: -0.01em;
		color: var(--text);
	}

	.content :global(h3) {
		margin-top: 1.8rem;
		margin-bottom: 0.55rem;
		font-size: 1.1rem;
		color: var(--text);
	}

	.content :global(p) {
		margin: 1rem 0;
		line-height: 1.8;
		color: color-mix(in srgb, var(--text) 88%, var(--text-muted));
	}

	.content :global(a) {
		color: var(--text);
		text-decoration: underline;
		text-underline-offset: 0.15em;
	}

	.content :global(ul),
	.content :global(ol) {
		margin: 1rem 0 1rem 1.25rem;
		padding: 0;
		color: color-mix(in srgb, var(--text) 88%, var(--text-muted));
	}

	.content :global(li) {
		margin: 0.35rem 0;
		line-height: 1.7;
	}

	.content :global(strong) {
		color: var(--text);
		font-weight: 650;
	}

	.content :global(pre) {
		padding: 1.15rem 1.2rem;
		border-radius: 10px;
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
		font-size: clamp(0.78rem, 2.4vw, 0.88rem);
		margin: 1.4rem 0;
		border: 1px solid color-mix(in srgb, var(--text) 10%, transparent);
		background: #0f1115;
	}

	.content :global(p > code),
	.content :global(li > code),
	.content :global(h2 > code),
	.content :global(h3 > code) {
		background: color-mix(in srgb, var(--text) 8%, transparent);
		color: var(--text);
		padding: 0.12rem 0.35rem;
		border-radius: 4px;
		font-size: 0.9em;
	}

	.content :global(blockquote) {
		border-left: 2px solid color-mix(in srgb, var(--text) 25%, transparent);
		padding-left: 1.1rem;
		color: var(--text-muted);
		font-style: italic;
		margin: 1.6rem 0;
	}

	.content :global(table) {
		width: 100%;
		border-collapse: collapse;
		margin: 1.5rem 0;
		font-size: 0.92rem;
		overflow-x: auto;
		display: block;
	}

	.content :global(thead) {
		border-bottom: 1px solid color-mix(in srgb, var(--text) 18%, transparent);
	}

	.content :global(th),
	.content :global(td) {
		padding: 0.65rem 0.85rem;
		text-align: left;
		line-height: 1.45;
		white-space: nowrap;
	}

	.content :global(th) {
		color: var(--text);
		font-weight: 600;
		font-size: 0.78rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.content :global(td) {
		color: color-mix(in srgb, var(--text) 88%, var(--text-muted));
		border-bottom: 1px solid color-mix(in srgb, var(--text) 8%, transparent);
		font-variant-numeric: tabular-nums;
	}

	.content :global(tbody tr:last-child td) {
		border-bottom: none;
	}

	.content :global(h2)::before {
		content: '';
		display: block;
		width: 2rem;
		margin-bottom: 1rem;
		border-top: 2px solid var(--accent);
	}

	.content :global(pre) {
		box-shadow: 0 10px 30px rgba(0, 0, 0, 0.18);
	}

	.more {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(14rem, 1fr));
		gap: 0.75rem;
		margin-top: 3.5rem;
		padding-top: 1.75rem;
		border-top: 1px dashed var(--border);
	}

	.more a {
		display: grid;
		gap: 0.35rem;
		align-content: start;
		padding: 1rem 1.1rem;
		border: 1px solid var(--border);
		border-radius: 12px;
		font-size: 0.92rem;
		line-height: 1.45;
		color: var(--text);
		transition: border-color 0.2s ease;
	}

	.more a:hover {
		border-color: color-mix(in srgb, var(--accent) 60%, transparent);
	}

	.more .next {
		text-align: right;
	}
</style>
