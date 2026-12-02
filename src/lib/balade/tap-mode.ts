/** Commandes par appui : choix du joueur, gardé dans son navigateur si possible. */
const key = 'balade-appui';

export function loadTapMode() {
	try {
		return localStorage.getItem(key) === 'true';
	} catch {
		return false;
	}
}

export function saveTapMode(on: boolean) {
	try {
		localStorage.setItem(key, String(on));
	} catch {
		// Sans stockage, le choix dure le temps de la page.
	}
}
