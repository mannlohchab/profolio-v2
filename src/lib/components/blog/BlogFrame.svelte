<!-- The column the blog is set in, held between the same dotted rails as the homepage. -->
<div class="frame">
	<slot />
</div>

<style>
	.frame {
		position: relative;
		width: 100%;
		max-width: 46rem;
		min-height: 70vh;
		margin: 0 auto;
		padding: 1.5rem 2.5rem 1rem;
	}

	/* The rails: a band of fine slanted lines down each side, edged with dots. */
	.frame::before,
	.frame::after {
		content: '';
		position: absolute;
		top: 0;
		bottom: 0;
		width: 14px;
		border-inline: 1px dotted var(--blueprint-node);
		background: repeating-linear-gradient(
			-45deg,
			transparent 0 5px,
			color-mix(in srgb, var(--text) 9%, transparent) 5px 6px
		);
		pointer-events: none;
	}

	.frame::before {
		left: 0;
	}

	.frame::after {
		right: 0;
	}

	@media (max-width: 640px) {
		.frame {
			padding-inline: 1.25rem;
		}

		.frame::before,
		.frame::after {
			display: none;
		}
	}
</style>
