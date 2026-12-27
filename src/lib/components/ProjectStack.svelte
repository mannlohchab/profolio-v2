<script lang="ts">
	/** A project's `stack` frontmatter: tools by role, such as Database: ['PostgreSQL']. */
	let { stack }: { stack: Record<string, string[]> } = $props();

	/** File names under /static/icons. A tool that is not here shows as its name alone. */
	const icons: Record<string, string> = {
		TypeScript: 'typescript',
		JavaScript: 'javascript',
		Python: 'python',
		Rust: 'rust',
		Zig: 'zig',
		C: 'c',
		CSS: 'css',
		React: 'react',
		Svelte: 'svelte',
		Vite: 'vite',
		'Tailwind CSS': 'tailwindcss',
		'Node.js': 'nodejs',
		Deno: 'deno',
		Bun: 'bun',
		Hono: 'hono',
		Express: 'express',
		workerd: 'cloudflareworkers',
		LiveKit: 'livekit',
		PostgreSQL: 'postgresql',
		'PostgreSQL (Supabase)': 'supabase',
		MongoDB: 'mongodb',
		Drizzle: 'drizzle',
		Caddy: 'caddy',
		Docker: 'docker',
		Nginx: 'nginx',
		Candle: 'candle',
		PyTorch: 'pytorch',
		NumPy: 'numpy',
		pandas: 'pandas',
		'scikit-learn': 'scikitlearn',
		Dash: 'dash',
		Plotly: 'plotly',
		Linux: 'linux'
	};

	/** Near-black marks that need a light version in dark mode. */
	const darkMarks = new Set(['Rust', 'Deno', 'Bun', 'Express', 'LiveKit', 'pandas']);
</script>

<dl>
	{#each Object.entries(stack) as [role, tools] (role)}
		<div>
			<dt>{role}</dt>
			<dd>
				<ul>
					{#each tools as tool (tool)}
						<li>
							{#if icons[tool]}
								<img
									src="/icons/{icons[tool]}.svg"
									alt=""
									width="13"
									height="13"
									loading="lazy"
									class:invert-dark={darkMarks.has(tool)}
								/>
							{/if}
							{tool}
						</li>
					{/each}
				</ul>
			</dd>
		</div>
	{/each}
</dl>

<style>
	dl {
		display: grid;
		gap: 0.3rem;
		margin: 0;
		font-size: 12px;
		line-height: 1.5;
		text-align: left;
	}

	div {
		display: grid;
		grid-template-columns: 4.75rem 1fr;
		gap: 0.5rem;
	}

	dt {
		font-weight: 600;
		color: var(--text);
	}

	dd {
		margin: 0;
		color: var(--text-muted);
	}

	ul {
		display: flex;
		flex-wrap: wrap;
		gap: 0.2rem 0.6rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
	}

	img {
		width: 13px;
		height: 13px;
		object-fit: contain;
	}

	:global(.dark) .invert-dark,
	:global(.project-card) .invert-dark {
		filter: invert(1);
	}
</style>
