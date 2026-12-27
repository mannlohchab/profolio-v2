<script lang="ts">
	import LayaModel from '$lib/components/laya/LayaModel.svelte';
</script>

<svelte:head>
	<title>Inside Laya, layer by layer | Mann Lohchab</title>
	<meta
		name="description"
		content="A 3D view of every layer of the Laya decision model, replayed from recorded laya-candle runs."
	/>
</svelte:head>

<div class="laya-page">
	<a href="/blogs/laya-candle" class="back">← About laya-candle</a>
	<h1>inside laya.</h1>
	<p>
		ModernBERT-large and a two-layer decision head, recorded from laya-candle on real messages. Pick
		a message and a question, play it through, and open any layer. The page replays the recording;
		the model is not running in your browser.
	</p>
	<LayaModel />
</div>

<style>
	.laya-page {
		width: 100%;
		padding: 0 0.5rem;
		color: var(--text);
	}

	h1 {
		margin: 0.75rem 0 0.25rem;
		font-family: 'Playfair Display', 'Georgia', serif;
		font-style: italic;
		font-weight: 500;
		font-size: 2rem;
	}

	p {
		max-width: 44rem;
		margin: 0;
		color: var(--text-muted);
		font-size: 14px;
		line-height: 1.6;
	}

	.back {
		color: var(--text-muted);
		font-size: 13px;
		text-decoration: none;
	}
</style>
