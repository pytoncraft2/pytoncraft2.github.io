<script lang="ts">
	import ProjectStack from './ProjectStack.svelte';
	import ProjectTags from './ProjectTags.svelte';

	let {
		slug,
		href,
		title,
		tags,
		stack = [],
		description,
		linkLabel = 'Voir le projet →',
		imageSrc,
		imageAlt = ''
	}: {
		slug: string;
		/** Lien vers l’étude de cas, chemin de base inclus. */
		href: string;
		title: string;
		tags: string[];
		/** Technologies principales, affichées sous le titre (champ `stack`). */
		stack?: string[];
		description: string;
		linkLabel?: string;
		imageSrc?: string;
		imageAlt?: string;
	} = $props();

	const restored = $derived(
		typeof document !== 'undefined' && document.documentElement.dataset.projectTransition === slug
	);

	function arm(event: MouseEvent) {
		if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
			return;
		}

		const card = event.currentTarget;
		if (!(card instanceof HTMLElement)) {
			return;
		}

		document.querySelectorAll('[data-project-card][data-transition]').forEach((node) => {
			node.removeAttribute('data-transition');
		});
		card.closest('[data-project-card]')?.setAttribute('data-transition', '');
	}
</script>

<article
	class="card"
	data-project-card={slug}
	data-transition={restored ? '' : undefined}
	style:--vt-title={`project-${slug}-title`}
	style:--vt-media={`project-${slug}-media`}
	style:--vt-stack={`project-${slug}-stack`}
	style:--vt-tags={`project-${slug}-tags`}
	style:--vt-summary={`project-${slug}-summary`}
	style:--vt-card={`project-${slug}-card`}
>
	<div class="media">
		{#if imageSrc}
			<img src={imageSrc} alt={imageAlt} />
		{/if}
	</div>
	<h3 class="title">{title}</h3>
	<ProjectStack {stack} />
	<ProjectTags {tags} />
	<p class="description">{description}</p>
	<!-- Nom complet : hors de la carte (liste des liens), « Voir le projet » seul serait ambigu. -->
	<a class="link" {href} aria-label={`${linkLabel.replace(/\s*→$/, '')} ${title}`} onclick={arm}>{linkLabel}</a>
</article>

<style>
	.card {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		gap: var(--spacing-3);
		width: 100%;
		max-width: var(--project-card-max-width, 390px);
		padding: var(--spacing-5);
		background: var(--surface-elevated);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-lg);
	}

	.media {
		width: 100%;
		aspect-ratio: 35 / 18;
		overflow: hidden;
		background: var(--surface-subtle);
		border-radius: var(--radius-md);
	}

	.media img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}

	h3 {
		margin: 0;
		color: var(--text-heading);
		font: 600 var(--text-h3-size) / var(--text-h3-line) var(--font-heading);
	}

	.title,
	.card :global(.stack),
	.card :global(.tags) {
		width: fit-content;
	}

	/*
	 * 1px de hauteur en plus, sans effet visible, pour que ces blocs changent de taille entre la
	 * carte et l'étude de cas. À taille égale, Chrome anime leur déplacement sur le compositeur,
	 * et le reste (largeur, hauteur) sur le fil principal : ils partent alors en avance.
	 */
	.card :global(.stack),
	.card :global(.tags) {
		padding-bottom: 1px;
		margin-bottom: -1px;
	}

	.description {
		margin: 0;
		color: var(--text-secondary);
		font: 400 var(--text-body-s-size) / var(--text-body-s-line) var(--font-sans);
	}

	.card[data-transition] {
		view-transition-name: var(--vt-card);
		view-transition-class: project-frame;
	}

	.card[data-transition] .title {
		view-transition-name: var(--vt-title);
		view-transition-class: project-text project-title;
	}

	.card[data-transition] .media {
		view-transition-name: var(--vt-media);
		view-transition-class: project-media;
	}

	.card[data-transition] :global(.stack) {
		view-transition-name: var(--vt-stack);
		view-transition-class: project-text project-chips;
	}

	.card[data-transition] :global(.tags) {
		view-transition-name: var(--vt-tags);
		view-transition-class: project-text project-chips;
	}

	.card[data-transition] .description {
		view-transition-name: var(--vt-summary);
		view-transition-class: project-text project-summary;
	}

	/* Bouton contouré, identique dans le carrousel et sur la page « Tous les projets ». */
	.link {
		align-self: flex-start;
		min-height: 44px;
		margin-top: auto;
		display: inline-flex;
		align-items: center;
		padding-inline: var(--spacing-4);
		border: 1px solid color-mix(in srgb, var(--action-primary) 65%, transparent);
		border-radius: var(--radius-md);
		color: var(--action-primary);
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-decoration: none;
		/* Le carrousel affiche une main « saisir » : le lien garde la sienne. */
		cursor: pointer;
	}

	.link:hover,
	.link:focus-visible {
		border-color: var(--action-primary);
		background: color-mix(in srgb, var(--action-primary) 10%, transparent);
	}

	.link:focus-visible {
		outline: 2px solid var(--action-focus);
		outline-offset: 3px;
		border-radius: var(--radius-sm);
	}
</style>
