<script lang="ts">
	import { withBase } from '#lib/paths.js';

	const name = 'Timothée Hennequin';
	const year = new Date().getFullYear();
</script>

<footer class="footer">
	<p class="copy">
		© {year} {name}
		<a class="ride" href={withBase('/balade')}>Partir en balade</a>
	</p>
</footer>

<style>
	.footer {
		margin-top: auto;
		padding: var(--spacing-6) var(--spacing-4) calc(5.5rem + env(safe-area-inset-bottom));
		view-transition-name: app-footer;
	}

	.copy {
		margin: 0;
		color: var(--text-secondary);
		font: 400 var(--text-body-s-size) / var(--text-body-s-line) var(--font-sans);
		text-align: center;
	}

	/* Sur la même ligne : la hauteur du pied de page cale la fin du défilement de l’accueil. */
	.ride {
		margin-left: var(--spacing-2);
		padding: var(--spacing-1) 0;
		border-radius: var(--radius-sm);
		color: inherit;
		text-underline-offset: 0.2em;
	}

	.ride:hover {
		color: var(--text-primary);
	}

	.ride:focus-visible {
		outline: 2px solid var(--action-focus);
		outline-offset: 2px;
	}

	@media (min-width: 64rem) and (pointer: fine) {
		.footer {
			padding-bottom: var(--spacing-8);
		}
	}
</style>
