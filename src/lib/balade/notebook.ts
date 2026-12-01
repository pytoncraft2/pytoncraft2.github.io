import { bonus, crossings } from './rules.js';

/** Carnet du joueur : gardé dans son navigateur si possible, sinon le temps de la page. */
export type Notebook = {
	places: Set<string>;
	meets: Set<string>;
	/** Clairière secrète trouvée. */
	grove: boolean;
	/** Vrai si le navigateur conserve le carnet. */
	stored: boolean;
};

const key = 'balade';
const tapKey = 'balade-appui';

export const allPaths = crossings.flatMap((crossing) => crossing.paths);
export const total = allPaths.length;

export function emptyNotebook(): Notebook {
	return { places: new Set(), meets: new Set(), grove: false, stored: true };
}

/** Un carnet absent, abîmé ou d'une ancienne version ne bloque jamais le jeu. */
export function loadNotebook(): Notebook {
	const notebook = emptyNotebook();
	try {
		const saved: unknown = JSON.parse(localStorage.getItem(key) ?? 'null');
		if (saved && typeof saved === 'object' && 'places' in saved && 'meets' in saved) {
			const { places, meets } = saved;
			notebook.grove = 'grove' in saved && saved.grove === true;
			if (Array.isArray(places) && Array.isArray(meets)) {
				for (const path of [...allPaths, ...bonus]) {
					if (places.includes(path.place)) notebook.places.add(path.place);
					if (meets.includes(path.meet)) notebook.meets.add(path.meet);
				}
			}
		}
	} catch {
		// Carnet illisible : on repart d'un carnet neuf.
	}
	saveNotebook(notebook);
	return notebook;
}

export function saveNotebook(notebook: Notebook) {
	try {
		const { places, meets, grove } = notebook;
		localStorage.setItem(key, JSON.stringify({ places: [...places], meets: [...meets], grove }));
		notebook.stored = true;
	} catch {
		notebook.stored = false;
	}
}

export function loadTapMode() {
	try {
		return localStorage.getItem(tapKey) === 'true';
	} catch {
		return false;
	}
}

export function saveTapMode(on: boolean) {
	try {
		localStorage.setItem(tapKey, String(on));
	} catch {
		// Sans stockage, le choix dure le temps de la page.
	}
}
