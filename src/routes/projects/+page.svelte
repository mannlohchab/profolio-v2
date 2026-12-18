<script lang="ts">
	import folder from '$lib/assets/icons/folder.svg';

	const modules = import.meta.glob('$lib/projects/*.{md,mdx}', { eager: true });
	const projects = Object.entries(modules)
		.map(([path, module]) => {
			const m = module as any;
			return {
				path,
				metadata: m.metadata,
				component: m.default
			};
		})
		.sort((a, b) => a.metadata.order - b.metadata.order);

	const iconMap: Record<string, string> = {
		'Node.js': 'nodedotjs',
		React: 'react',
		Express: 'express',
		MongoDB: 'mongodb',
		Python: 'python',
		'scikit-learn': 'scikitlearn',
		Pandas: 'pandas',
		Svelte: 'svelte',
		CSS: 'css3',
		Nginx: 'nginx',
		PostgreSQL: 'postgresql',
		C: 'c',
		Linux: 'linux',
		TypeScript: 'typescript',
		Bun: 'bun',
		Rust: 'rust',
		Zig: 'zig',
		PyTorch: 'pytorch',
		Docker: 'docker',
		Deno: 'deno',
		Candle: 'huggingface'
	};

	/** Near-black marks that disappear on the dark background. */
	const darkMarks = new Set(['Deno']);

	function getIconUrl(tech: string) {
		const iconName = iconMap[tech];
		return iconName ? `https://cdn.simpleicons.org/${iconName}` : null;
	}
</script>

<svelte:head>
	<title>Projects | Mann Lohchab</title>
</svelte:head>

<section class="fade-in-up">
	<div class="page-header">
		<a href="/" class="back-link">← Back to Home</a>
		<div class="title-wrapper">
			<img src={folder} alt="Projects" class="section-icon" />
			<h1 class="page-title">projects.</h1>
		</div>
		<p class="subtitle">A selection of my recent work and experiments.</p>
	</div>

	<div class="projects-list">
		{#each projects as project}
			<article class="editorial-project">
				<div class="project-meta">
					<span class="project-year">{project.metadata.year}</span>
					{#if project.metadata.stack}
						<div class="project-stack">
							{#each project.metadata.stack as tech}
								<span class="tech-dot">
									{#if getIconUrl(tech)}
										<img
											src={getIconUrl(tech)}
											class="tech-icon"
											class:invert-dark={darkMarks.has(tech)}
											alt={tech}
											loading="lazy"
										/>
									{/if}
									{tech}
								</span>
							{/each}
						</div>
					{/if}
				</div>

				<div class="project-content">
					<h2 class="project-name">
						{#if project.metadata.mark}
							<span class="project-mark" aria-hidden="true">
								<img
									src={project.metadata.mark}
									alt=""
									class:mark-light={project.metadata.markDark}
								/>
								{#if project.metadata.markDark}
									<img src={project.metadata.markDark} alt="" class="mark-dark" />
								{/if}
							</span>
						{/if}
						{project.metadata.title}
					</h2>
					{#if project.metadata.site}
						<a
							href={project.metadata.site}
							class="project-site"
							target="_blank"
							rel="noopener noreferrer"
						>
							{project.metadata.site.replace(/^https?:\/\//, '')}
						</a>
					{/if}
					{#if project.metadata.preview}
						<a
							href={project.metadata.site || undefined}
							class="project-preview"
							target={project.metadata.site ? '_blank' : undefined}
							rel={project.metadata.site ? 'noopener noreferrer' : undefined}
						>
							<img
								src={project.metadata.preview}
								alt={project.metadata.previewAlt || project.metadata.title}
								width="1200"
								height="630"
								loading="lazy"
								decoding="async"
							/>
						</a>
					{/if}
					<div class="project-description">
						<svelte:component this={project.component} />
					</div>
				</div>
			</article>
		{/each}
	</div>
</section>

<style>
	section {
		padding: 4rem 1rem;
		max-width: 860px;
		margin: 0 auto;
	}

	.fade-in-up {
		animation: fadeInUp 0.8s cubic-bezier(0.16, 1, 0.3, 1) forwards;
	}

	@keyframes fadeInUp {
		from {
			opacity: 0;
			transform: translateY(20px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.page-header {
		margin-bottom: 4rem;
	}

	.back-link {
		display: inline-block;
		margin-bottom: 2rem;
		color: var(--text-muted);
		text-decoration: none;
		font-size: 0.95rem;
		transition:
			color 0.2s ease,
			transform 0.2s ease;
	}

	.back-link:hover {
		color: var(--text);
		transform: translateX(-4px);
	}

	.title-wrapper {
		display: flex;
		align-items: center;
		gap: 16px;
		margin-bottom: 1rem;
	}

	.section-icon {
		width: 28px;
		height: 28px;
		opacity: 0.8;
	}

	:global(.dark) .section-icon {
		filter: invert(1);
	}

	.page-title {
		margin: 0;
		font-family: 'Playfair Display', 'Georgia', 'Times New Roman', serif;
		font-style: italic;
		font-weight: 500;
		font-size: 2rem;
		color: var(--text);
		letter-spacing: -0.02em;
	}

	.subtitle {
		margin: 0;
		color: var(--text-muted);
		font-size: 1.1rem;
	}

	.projects-list {
		display: flex;
		flex-direction: column;
		gap: 3.5rem;
	}

	.editorial-project {
		display: grid;
		grid-template-columns: 220px 1fr;
		gap: 3rem;
		padding-bottom: 3.5rem;
		border-bottom: 1px solid var(--border);
	}

	.editorial-project:last-child {
		border-bottom: none;
		padding-bottom: 0;
	}

	.project-meta {
		display: flex;
		flex-direction: column;
		gap: 1.5rem;
	}

	.project-year {
		font-family: 'Playfair Display', 'Georgia', serif;
		font-style: italic;
		color: var(--text-muted);
		font-size: 1.2rem;
	}

	.project-stack {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.tech-dot {
		font-size: 0.9rem;
		color: var(--text-muted);
		display: flex;
		align-items: center;
		gap: 10px;
	}

	.tech-icon {
		width: 14px;
		height: 14px;
	}

	:global(.dark) .tech-icon.invert-dark {
		filter: invert(1);
	}

	.tech-dot::before {
		content: '';
		width: 4px;
		height: 4px;
		background-color: var(--border);
		border-radius: 50%;
	}

	.project-content {
		display: flex;
		flex-direction: column;
		gap: 1rem;
	}

	.project-name {
		margin: 0;
		font-size: 1.6rem;
		font-weight: 500;
		color: var(--text);
		letter-spacing: -0.01em;
	}

	.project-name {
		display: flex;
		align-items: center;
		gap: 0.6rem;
	}

	.project-mark {
		display: inline-flex;
		flex-shrink: 0;
		width: 1.4rem;
		height: 1.4rem;
	}

	.project-mark img {
		width: 100%;
		height: 100%;
		object-fit: contain;
	}

	.project-mark .mark-dark,
	:global(.dark) .project-mark .mark-light {
		display: none;
	}

	:global(.dark) .project-mark .mark-dark {
		display: block;
	}

	.project-preview {
		display: block;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: 12px;
		aspect-ratio: 1200 / 630;
		background: var(--card-bg);
	}

	.project-preview img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		transition: transform 0.6s cubic-bezier(0.16, 1, 0.3, 1);
	}

	:global(.dark) .project-preview img {
		filter: brightness(0.88);
	}

	.project-preview:hover img {
		transform: scale(1.015);
	}

	.project-description :global(.agent-log) {
		display: grid;
		gap: 0.15rem;
		margin: 0 0 1rem;
		padding: 0.9rem 1rem;
		list-style: none;
		border: 1px solid var(--border);
		border-radius: 10px;
		background: var(--card-bg);
		font-family: 'Space Mono', ui-monospace, monospace;
		font-size: 0.78rem;
		line-height: 1.7;
	}

	.project-description :global(.agent-log li) {
		display: grid;
		grid-template-columns: 3.5rem 1fr auto;
		gap: 0.75rem;
	}

	.project-description :global(.agent-log .who) {
		color: var(--text-muted);
		opacity: 0.7;
	}

	.project-description :global(.agent-log .who.you) {
		color: var(--accent);
		opacity: 1;
	}

	.project-description :global(.agent-log .act) {
		color: var(--text);
		overflow-wrap: anywhere;
	}

	.project-description :global(.agent-log .res::before) {
		margin-right: 0.4rem;
	}

	.project-description :global(.agent-log .res.ok::before) {
		content: '✓';
		color: #37c978;
	}

	.project-description :global(.agent-log .res.bad) {
		color: #ff5a36;
	}

	.project-description :global(.agent-log .res.bad::before) {
		content: '✗';
	}

	@media (prefers-reduced-motion: reduce) {
		.project-preview img {
			transition: none;
		}

		.project-preview:hover img {
			transform: none;
		}
	}

	.project-site {
		align-self: flex-start;
		margin-top: -0.35rem;
		color: var(--text-muted);
		font-family: 'Playfair Display', 'Georgia', serif;
		font-style: italic;
		font-size: 0.95rem;
		text-decoration: none;
		border-bottom: 1px solid transparent;
		transition:
			color 0.2s ease,
			border-color 0.2s ease;
	}

	.project-site:hover {
		color: var(--text);
		border-bottom-color: var(--border);
	}

	.project-description {
		margin: 0;
		color: var(--text-muted);
		line-height: 1.8;
		font-size: 1.05rem;
	}

	.project-description :global(p) {
		margin: 0 0 1rem 0;
	}

	.project-description :global(p:last-child) {
		margin: 0;
	}

	@media (max-width: 768px) {
		.editorial-project {
			grid-template-columns: 1fr;
			gap: 1.5rem;
			padding-bottom: 2.5rem;
		}

		.projects-list {
			gap: 2.5rem;
		}

		.project-meta {
			flex-direction: row;
			justify-content: space-between;
			align-items: flex-start;
			border-bottom: 1px solid var(--border);
			padding-bottom: 1rem;
			gap: 1rem;
		}

		.project-stack {
			flex-direction: row;
			flex-wrap: wrap;
			justify-content: flex-end;
		}

		.tech-dot::before {
			display: none;
		}

		.project-description :global(.agent-log li) {
			grid-template-columns: 3rem 1fr;
		}

		.project-description :global(.agent-log .res) {
			grid-column: 2;
			margin-top: -0.35rem;
			color: var(--text-muted);
		}
	}
</style>
