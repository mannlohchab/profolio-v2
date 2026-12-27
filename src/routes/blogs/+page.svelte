<script lang="ts">
	import BlogFrame from '$lib/components/blog/BlogFrame.svelte';
	import Dither from '$lib/components/Dither.svelte';

	type Post = {
		slug: string;
		title: string;
		description: string;
		date: string;
		day: string;
		year: number;
		minutes: number;
	};

	export let data: { posts: Post[] };

	// The newest post leads; the rest are listed under the year they were written.
	$: [latest, ...older] = data.posts;
	$: years = [...new Set(older.map((post) => post.year))].map((year) => ({
		year,
		posts: older.filter((post) => post.year === year)
	}));
</script>

<svelte:head>
	<title>blogs. | Mann Lohchab</title>
	<meta name="description" content="Blog posts about development and tech" />
</svelte:head>

<BlogFrame>
	<div class="bar">
		<a href="/">← home</a>
		<span>{data.posts.length} {data.posts.length === 1 ? 'post' : 'posts'}</span>
	</div>

	<header>
		<h1>blogs.</h1>
		<p>
			I write about tech and my experiences. I am not a professional writer, so if you spot any
			inaccuracies, please feel free to reach out.
		</p>
	</header>

	{#if latest}
		<a class="latest" href={`/blogs/${latest.slug}`}>
			<span class="art" aria-hidden="true"><Dither pitch={4} middle={0.35} sides={0.5} /></span>
			<span class="meta">Latest · {latest.date} · {latest.minutes} min read</span>
			<h2>{latest.title}</h2>
			<p>{latest.description}</p>
			<span class="go">Read the post <span aria-hidden="true">→</span></span>
		</a>
	{:else}
		<p class="empty">No posts yet.</p>
	{/if}

	{#each years as group (group.year)}
		<section>
			<h3>{group.year}</h3>
			<ul>
				{#each group.posts as post (post.slug)}
					<li>
						<a href={`/blogs/${post.slug}`}>
							<time>{post.day}</time>
							<span class="words">
								<span class="title">{post.title}</span>
								<span class="about">{post.description}</span>
							</span>
							<span class="length">{post.minutes} min</span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{/each}
</BlogFrame>

<style>
	.bar,
	.meta,
	h3,
	time,
	.length {
		font-family: 'Space Mono', monospace;
		font-size: 0.72rem;
		color: var(--text-muted);
	}

	.bar {
		display: flex;
		justify-content: space-between;
		padding-bottom: 0.9rem;
		border-bottom: 1px dashed var(--border);
	}

	a {
		color: inherit;
		text-decoration: none;
	}

	.bar a:hover {
		color: var(--text);
	}

	header {
		padding: 2.5rem 0 2rem;
	}

	h1 {
		margin: 0 0 0.75rem;
		font-family: 'Playfair Display', 'Georgia', serif;
		font-style: italic;
		font-weight: 500;
		font-size: 2.75rem;
		line-height: 1.1;
		letter-spacing: -0.02em;
		color: var(--text);
	}

	header p,
	.empty {
		max-width: 32rem;
		margin: 0;
		color: var(--text-muted);
		line-height: 1.7;
	}

	.latest {
		position: relative;
		display: grid;
		gap: 0.6rem;
		overflow: hidden;
		padding: 1.5rem 1.5rem 1.4rem;
		border: 1px solid var(--border);
		border-radius: 14px;
		transition:
			border-color 0.2s ease,
			transform 0.2s ease;
	}

	.latest:hover,
	.latest:focus-visible {
		border-color: color-mix(in srgb, var(--accent) 60%, transparent);
		transform: translateY(-2px);
	}

	.latest > :not(.art) {
		position: relative;
	}

	.art {
		position: absolute;
		inset: 0 0 0 auto;
		width: 55%;
		opacity: 0.5;
		mask-image: linear-gradient(to right, transparent, #000);
	}

	.latest h2 {
		max-width: 28rem;
		margin: 0;
		font-family: 'Playfair Display', 'Georgia', serif;
		font-weight: 600;
		font-size: 1.6rem;
		line-height: 1.25;
		color: var(--text);
	}

	.latest p {
		max-width: 28rem;
		margin: 0;
		color: var(--text-muted);
		font-size: 0.95rem;
		line-height: 1.65;
	}

	.go {
		margin-top: 0.4rem;
		font-size: 0.85rem;
		font-weight: 500;
		color: var(--accent);
	}

	section {
		margin-top: 2.5rem;
	}

	h3 {
		display: flex;
		align-items: center;
		gap: 0.75rem;
		margin: 0 0 0.5rem;
		font-weight: 400;
	}

	h3::after {
		content: '';
		flex: 1;
		border-top: 1px dashed var(--border);
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li a {
		display: grid;
		grid-template-columns: 4.5rem 1fr auto;
		gap: 1rem;
		align-items: baseline;
		margin-inline: -0.75rem;
		padding: 0.9rem 0.75rem;
		border-radius: 10px;
		transition: background 0.2s ease;
	}

	li a:hover,
	li a:focus-visible {
		background: color-mix(in srgb, var(--text) 5%, transparent);
	}

	.words {
		display: grid;
		gap: 0.3rem;
	}

	.title {
		font-weight: 500;
		line-height: 1.4;
		color: var(--text);
		transition: color 0.2s ease;
	}

	li a:hover .title {
		color: var(--accent);
	}

	.about {
		font-size: 0.85rem;
		line-height: 1.55;
		color: var(--text-muted);
	}

	@media (max-width: 640px) {
		li a {
			grid-template-columns: 1fr auto;
			gap: 0.35rem 1rem;
		}

		.words {
			grid-column: 1 / -1;
			grid-row: 2;
		}

		.length {
			grid-row: 1;
			grid-column: 2;
		}
	}
</style>
