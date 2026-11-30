<script lang="ts">
	import { onMount } from 'svelte';
	import { prefersReducedMotion } from 'svelte/motion';

	const themeDuration = 220;
	const themeColors = {
		light: '#eee9ec',
		dark: '#0f0f0f'
	} as const;

	type Theme = 'light' | 'dark';
	type ThemeChoice = Theme | 'system';

	const themeChoices: readonly { value: ThemeChoice; label: string }[] = [
		{ value: 'system', label: 'Système' },
		{ value: 'light', label: 'Clair' },
		{ value: 'dark', label: 'Sombre' }
	];

	// « Système » n’est pas mémorisé : sans clé `theme`, le script de BaseLayout.astro suit
	// `prefers-color-scheme`, et ce composant suit ensuite ses changements.
	let themeChoice = $state<ThemeChoice>('system');
	let themeTimer = 0;
	let themeFrame = 0;
	let settingsOpen = $state(false);
	let reducedMotion = $state(false);
	let systemReducesMotion = $state(false);

	function systemTheme(): Theme {
		return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
	}

	function syncBrowserChrome(next: Theme) {
		document.documentElement.style.colorScheme = next;

		let meta = document.querySelector('meta[name="theme-color"]');
		if (!meta) {
			meta = document.createElement('meta');
			meta.setAttribute('name', 'theme-color');
			document.head.appendChild(meta);
		}
		meta.setAttribute('content', themeColors[next]);
	}

	onMount(() => {
		const root = document.documentElement;
		try {
			const stored = localStorage.getItem('theme');
			if (stored === 'light' || stored === 'dark') themeChoice = stored;
		} catch {
			// Sans stockage, le thème suit le système.
		}
		const current = root.dataset.theme;
		if (current === 'dark' || current === 'light') syncBrowserChrome(current);

		const colorScheme = matchMedia('(prefers-color-scheme: dark)');
		const syncSystemTheme = () => {
			if (themeChoice === 'system') applyTheme(systemTheme());
		};
		colorScheme.addEventListener('change', syncSystemTheme);

		const media = matchMedia('(prefers-reduced-motion: reduce)');
		const syncMotion = () => {
			systemReducesMotion = media.matches;
			reducedMotion = root.hasAttribute('data-reduced-motion');
		};
		syncMotion();
		const observer = new MutationObserver(syncMotion);
		observer.observe(root, { attributes: true, attributeFilter: ['data-reduced-motion'] });
		media.addEventListener('change', syncMotion);
		return () => {
			observer.disconnect();
			media.removeEventListener('change', syncMotion);
			colorScheme.removeEventListener('change', syncSystemTheme);
			window.cancelAnimationFrame(themeFrame);
			window.clearTimeout(themeTimer);
		};
	});

	function toggleMotion() {
		reducedMotion = !reducedMotion;
		const root = document.documentElement;
		// Le changement de mode s'applique sans transition (`data-motion-switching`, voir
		// index.astro) : sinon la bulle Contact, remise en place au-dessus du paysage, s'efface
		// à l'écran. La lecture de `offsetWidth` applique le nouveau style avant le retrait.
		root.setAttribute('data-motion-switching', '');
		root.toggleAttribute('data-reduced-motion', reducedMotion);
		void root.offsetWidth;
		root.removeAttribute('data-motion-switching');
		try {
			localStorage.setItem('reduce-motion', String(reducedMotion));
		} catch {
			// Le choix s’applique sur la page courante même sans stockage.
		}
	}

	function selectTheme(next: ThemeChoice) {
		themeChoice = next;
		try {
			if (next === 'system') localStorage.removeItem('theme');
			else localStorage.setItem('theme', next);
		} catch {
			// Le choix s’applique sur la page courante même sans stockage.
		}
		applyTheme(next === 'system' ? systemTheme() : next);
	}

	function applyTheme(next: Theme) {
		syncBrowserChrome(next);

		// Un changement encore en attente est annulé : sinon, deux choix rapprochés
		// laisseraient la frame précédente appliquer l’ancien thème après le nouveau.
		const root = document.documentElement;
		window.cancelAnimationFrame(themeFrame);
		window.clearTimeout(themeTimer);

		if (root.dataset.theme === next || prefersReducedMotion.current || reducedMotion) {
			root.classList.remove('theme-transition');
			root.dataset.theme = next;
			return;
		}

		root.classList.add('theme-transition');
		themeFrame = requestAnimationFrame(() => {
			root.dataset.theme = next;
			themeTimer = window.setTimeout(() => {
				root.classList.remove('theme-transition');
			}, themeDuration);
		});
	}
</script>

<header class="header">
	<div class="inner">
		<button
			class="settings-button"
			type="button"
			popovertarget="portfolio-settings"
			aria-label="Paramètres"
			aria-expanded={settingsOpen}
			aria-controls="portfolio-settings"
			title="Paramètres"
		>
			<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linejoin="round" aria-hidden="true">
				<path d="m10 3-.5 2.5-2 .9-2.2-.9-2 3.4L5 10.6v2.8l-1.7 1.7 2 3.4 2.2-.9 2 .9.5 2.5h4l.5-2.5 2-.9 2.2.9 2-3.4-1.7-1.7v-2.8l1.7-1.7-2-3.4-2.2.9-2-.9L14 3z" />
				<circle cx="12" cy="12" r="3" />
			</svg>
		</button>
		<div
			id="portfolio-settings"
			class="settings-panel"
			popover="auto"
			ontoggle={(event) => (settingsOpen = event.newState === 'open')}
		>
			<fieldset class="theme-setting">
				<legend>Thème</legend>
				<div class="theme-options">
					{#each themeChoices as option (option.value)}
						<label class="theme-option">
							<input
								type="radio"
								name="theme"
								value={option.value}
								checked={themeChoice === option.value}
								onchange={() => selectTheme(option.value)}
							/>
							<span>{option.label}</span>
						</label>
					{/each}
				</div>
			</fieldset>
			<button
				class="setting"
				type="button"
				onclick={toggleMotion}
				aria-pressed={reducedMotion}
				disabled={systemReducesMotion}
				aria-describedby={systemReducesMotion ? 'motion-system' : undefined}
			>
				<span>Réduire les animations</span>
				<span aria-hidden="true" class="setting-state">{reducedMotion ? '✓' : ''}</span>
			</button>
			{#if systemReducesMotion}
				<p id="motion-system">Activé dans les réglages du système.</p>
			{/if}
		</div>
	</div>
</header>

<style>
	.header {
		position: sticky;
		top: 0;
		z-index: 15;
		height: 0;
		overflow: visible;
		pointer-events: none;
	}

	.inner {
		--settings-top: var(--spacing-3);
		--settings-right: var(--spacing-3);
		display: flex;
		justify-content: flex-end;
		padding: var(--settings-top) var(--settings-right);
	}

	.settings-button,
	.setting {
		min-height: 44px;
		padding: var(--spacing-2);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-md);
		background: var(--surface-elevated);
		color: var(--text-primary);
		cursor: pointer;
	}

	/* Nom de transition sur le bouton et non sur `.header` : de hauteur nulle, celui-ci donnerait
	   une capture vide, et le bouton disparaîtrait pendant la transition. */
	.settings-button {
		view-transition-name: app-settings;
		pointer-events: auto;
		width: 44px;
		display: grid;
		place-items: center;
	}

	.settings-panel {
		position: fixed;
		inset: calc(var(--settings-top) + 44px + var(--spacing-2)) var(--settings-right) auto auto;
		width: min(18rem, calc(100% - 2 * var(--settings-right)));
		max-height: calc(100% - var(--settings-top) - 44px - 2 * var(--spacing-2));
		margin: 0;
		padding: var(--spacing-2);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-lg);
		background: var(--surface-elevated);
		color: var(--text-primary);
		pointer-events: auto;
	}

	/* Voile léger qui détache le panneau des encarts du hero. Il laisse passer les clics :
	   un clic à côté ferme toujours le panneau et atteint l’élément visé, comme sans voile. */
	.settings-panel::backdrop {
		background: var(--overlay-scrim, rgb(32 32 48 / 0.18));
		pointer-events: none;
	}

	.setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--spacing-2);
		width: 100%;
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-align: left;
	}

	.theme-setting + .setting { margin-top: var(--spacing-2); }

	.theme-setting {
		margin: 0;
		padding: 0;
		border: 0;
		min-width: 0;
	}

	.theme-setting legend {
		padding: 0 var(--spacing-2) var(--spacing-1);
		color: var(--text-secondary);
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
	}

	.theme-options {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--spacing-1);
	}

	.theme-option {
		position: relative;
		display: grid;
		place-items: center;
		min-height: 44px;
		padding: var(--spacing-1);
		border: 1px solid var(--border-default);
		border-radius: var(--radius-md);
		background: var(--surface-elevated);
		color: var(--text-primary);
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-align: center;
		cursor: pointer;
	}

	/* Bouton radio natif posé sur toute l’étiquette : il garde la sémantique, le clavier
	   (flèches) et la cible tactile ; seul son dessin est remplacé par celui de l’étiquette. */
	.theme-option input {
		position: absolute;
		inset: 0;
		margin: 0;
		opacity: 0;
		cursor: inherit;
	}

	.theme-option:hover {
		background: var(--surface-subtle);
		border-color: var(--border-strong);
	}

	/* L’option choisie ne repose pas sur la seule couleur : bordure doublée et graisse. */
	.theme-option:has(input:checked) {
		border-color: var(--action-primary);
		box-shadow: inset 0 0 0 1px var(--action-primary);
		background: var(--surface-subtle);
		font-weight: 600;
	}

	.theme-option:has(input:focus-visible) {
		outline: 2px solid var(--action-focus);
		outline-offset: 2px;
	}

	.setting-state {
		flex: 0 0 1em;
		color: var(--action-primary);
	}

	.setting:disabled { cursor: default; }

	.settings-panel p {
		margin: var(--spacing-2);
		color: var(--text-secondary);
		font: 400 var(--text-body-s-size) / var(--text-body-s-line) var(--font-sans);
	}

	.icon {
		width: 1.25rem;
		height: 1.25rem;
	}

	.settings-button:hover,
	.setting:hover:not(:disabled) {
		background: var(--surface-subtle);
		border-color: var(--border-strong);
	}

	@media (min-width: 64rem) {
		.inner {
			--settings-top: var(--spacing-4);
			--settings-right: var(--spacing-5);
		}
	}
</style>
