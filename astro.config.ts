import svelte from '@astrojs/svelte';
import type { AstroIntegration } from 'astro';
import { defineConfig, fontProviders } from 'astro/config';

declare const process: {
	env: Record<string, string | undefined>;
};

/** Défini par le workflow GitHub Pages : vide pour <user>.github.io, `/<repo>` sinon. */
function resolveBasePath(): string {
	const value = process.env.BASE_PATH;
	if (!value) {
		return '/';
	}

	return value.startsWith('/') ? value : `/${value}`;
}

const base = resolveBasePath();

/** Éditeur de croquis du jeu (`/balade/editeur`) : servi par `npm run dev` seulement, jamais publié. */
const sketchEditor: AstroIntegration = {
	name: 'balade-editeur',
	hooks: {
		'astro:config:setup': ({ command, injectRoute }) => {
			if (command === 'dev')
				injectRoute({ pattern: '/balade/editeur', entrypoint: './src/dev/balade-editeur.astro' });
		}
	}
};

/** Polices de repli, comme avant l'arrivée de la police du site. */
const fallbacks: [string, ...string[]] = [
	'system-ui',
	'-apple-system',
	'BlinkMacSystemFont',
	'Segoe UI',
	'sans-serif'
];

export default defineConfig({
	base,
	// Même dossier de sortie que l’ancienne version : le workflow de déploiement ne change pas.
	outDir: './build',
	// Pages générées en `projets/vroum.html` : mêmes URL que la version SvelteKit.
	build: {
		format: 'file'
	},
	integrations: [svelte(), sketchEditor],
	// Téléchargées au build et servies par le site : aucune requête vers Google pour les visiteurs.
	// Polices variables : un seul fichier par famille et par jeu de caractères.
	// `optimizedFallbacks` désactivé : l'ajustement calculé pour Sora (171 %) est faux, les titres
	// s'afficheraient bien trop grands avant l'arrivée de la police.
	fonts: [
		{
			provider: fontProviders.google(),
			name: 'Onest',
			cssVariable: '--font-onest',
			weights: ['400 700'],
			styles: ['normal'],
			// `symbols` : flèches (« Voir le projet → ») et coche des paramètres.
			subsets: ['latin', 'latin-ext', 'symbols'],
			fallbacks,
			optimizedFallbacks: false
		},
		{
			provider: fontProviders.google(),
			name: 'Sora',
			cssVariable: '--font-sora',
			weights: ['600 700'],
			styles: ['normal'],
			subsets: ['latin', 'latin-ext'],
			fallbacks,
			optimizedFallbacks: false
		}
	],
	prefetch: {
		prefetchAll: true,
		defaultStrategy: 'hover'
	},
	devToolbar: {
		enabled: false
	}
});
