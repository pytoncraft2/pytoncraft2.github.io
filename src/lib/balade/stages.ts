/**
 * « À mon rythme » : le même voyage par étapes fixes, sans défilement ni réflexe. Les chemins, les
 * objets et le carnet sont ceux du jeu ; seule la vitesse n'entre plus en compte.
 */
import { bonus, CLIFF, EDGE, GROVE, SIGN, crossings, shapeOf, vehicles } from './rules.js';
import type { Ending, Extra, PathIndex, VehicleId } from './rules.js';

export type Walk = {
	/** Croisement en cours ; au-delà du dernier, la falaise. */
	index: number;
	/** Chemin pris à ce croisement, ou null tant qu'il reste à choisir. */
	path: PathIndex | null;
	vehicle: VehicleId;
	hasKite: boolean;
	hasJet: boolean;
	places: string[];
	meets: string[];
	/** Le panneau de la grande plaine a été suivi. */
	climbed: boolean;
	/** Ce qui vient de se passer, en une ou deux phrases. */
	story: string;
};

export const pathNames = ['En surface', 'Par la galerie courte', 'Par la galerie profonde'] as const;
const extraNames: Record<Extra, string> = { kite: 'un cerf-volant', jet: 'un jetpack' };

export function startWalk(): Walk {
	return {
		index: 0,
		path: null,
		vehicle: 'start',
		hasKite: false,
		hasJet: false,
		places: [],
		meets: [],
		climbed: false,
		story: 'Il fait beau, la route est libre. Un premier croisement approche.'
	};
}

/** Ce qu'on voit d'un chemin avant de le prendre. Le lieu reste une surprise s'il est inconnu. */
export function describePath(walk: Walk, path: PathIndex, known: ReadonlySet<string>) {
	const data = crossings[walk.index].paths[path];
	if (walk.vehicle === 'bear')
		return `En surface, à dos d’ours${known.has(data.place) ? `, vers ${data.place}` : ''}.`;
	const extra = data.extra && !(data.extra === 'jet' ? walk.hasJet : walk.hasKite) ? data.extra : undefined;
	const objects = vehicles[data.vehicle].name + (extra ? ` et ${extraNames[extra]}` : '');
	const place = known.has(data.place) ? `, vers ${data.place}` : '';
	const hazard =
		data.hazard === 'tronc'
			? ' Un tronc barre l’entrée.'
			: data.hazard === 'verre'
				? ' Du verre jonche l’entrée.'
				: '';
	return `${pathNames[path]} : ${objects}${place}.${hazard}`;
}

function hazardStory(walk: Walk, path: PathIndex) {
	const { hazard } = crossings[walk.index].paths[path];
	if (!hazard) return '';
	if (vehicles[walk.vehicle].good.includes(hazard)) {
		return hazard === 'tronc' ? 'Un saut par-dessus le tronc. ' : 'Le verre ne gêne pas. ';
	}
	return hazard === 'tronc' ? 'Le tronc se franchit doucement. ' : 'Le verre se contourne doucement. ';
}

export function takePath(walk: Walk, path: PathIndex): Walk {
	const data = crossings[walk.index].paths[path];
	const bear = walk.vehicle === 'bear';
	const story = [
		hazardStory(walk, path),
		bear
			? `${data.place}, à dos d’ours. `
			: `${data.place}, en ${vehicles[data.vehicle].name.toLowerCase()}. `,
		data.extra === 'kite' && !walk.hasKite ? 'Un cerf-volant se plie dans le dos. ' : '',
		data.extra === 'jet' ? 'Un jetpack servira plus loin. ' : '',
		data.place === 'Port' ? 'Un ponton longe les voiliers. ' : '',
		'Quelque chose dort un peu plus loin.'
	].join('');
	return {
		...walk,
		path,
		vehicle: bear ? 'bear' : data.vehicle,
		hasKite: walk.hasKite || data.extra === 'kite',
		hasJet: walk.hasJet || data.extra === 'jet',
		places: [...walk.places, data.place],
		story
	};
}

/** Route entre deux croisements, selon le véhicule et ce qu'on porte. */
function roadStory(index: number, vehicle: VehicleId, hasKite: boolean) {
	if (index === 1) {
		if (vehicle === 'bear') return 'Un lac : l’ours le traverse à la nage, vous au sec sur son dos.';
		return vehicle === 'hover'
			? 'Un lac : l’hoverboard file à la surface, face au vent.'
			: 'Un lac : il faut rouler au fond, parmi les poissons, à l’abri du vent.' +
					(vehicle === 'mono' ? ` Un petit panneau y est planté : « ${SIGN.text} »` : '');
	}
	if (index === 2) {
		return hasKite
			? 'Une grande plaine, vent dans le dos : le cerf-volant s’ouvre et tire très fort. Puis vient la pluie.'
			: 'Une grande plaine, vent dans le dos. Puis vient la pluie.';
	}
	if (index === 3) {
		return hasKite
			? 'L’orage gronde : le cerf-volant reste plié, à l’abri de la foudre.'
			: 'L’orage gronde au loin, sans danger.';
	}
	return 'Le ciel se dégage. La route s’arrête au bord d’une falaise.';
}

/** Le détour par la montagne se propose une fois, dans la grande plaine ; l'ours est trop lourd. */
export const canFollowSign = (walk: Walk) =>
	walk.index === 2 && walk.path === null && walk.vehicle !== 'bear' && !walk.climbed;

/** Détour complet, par le tremplin ou par la grotte. On revient juste après le panneau. */
export function followSign(walk: Walk, cavern: boolean): Walk {
	const { place, meet } = bonus[cavern ? 1 : 0];
	const way = cavern
		? 'La descente à skis, tout en douceur, glisse dans une grotte de glace'
		: 'La descente à skis, en schuss, finit par un tremplin au-dessus d’une crevasse';
	return {
		...walk,
		climbed: true,
		places: [...walk.places, place],
		meets: [...walk.meets, meet],
		story: `Le sentier grimpe, raide : la prairie, la forêt, la roche, puis la neige. Au sommet, une grande tyrolienne file d’une montagne à l’autre. ${way}. Rencontre : ${meet}. La neige s’arrête, et l’on retrouve la plaine.`
	};
}

/** Ralentir permet la rencontre ; sinon l'animal s'en va et l'on continue. */
export function passAnimal(walk: Walk, slow: boolean): Walk {
	if (walk.path === null) return walk;
	const { meet } = crossings[walk.index].paths[walk.path];
	const index = walk.index + 1;
	const met = slow ? `Rencontre : ${meet}. ` : `${meet} : parti, trop vite. `;
	return {
		...walk,
		index,
		path: null,
		meets: slow ? [...walk.meets, meet] : walk.meets,
		story:
			met +
			roadStory(index, walk.vehicle, walk.hasKite) +
			(index === 2 && walk.vehicle !== 'bear' ? ' Un panneau montre aussi un sentier, vers la montagne.' : '')
	};
}

export const atCliff = (walk: Walk) => walk.index >= crossings.length;

/** Fin du voyage : l'envol en jetpack, sinon le camp. */
export function walkEnding(walk: Walk): Ending {
	return walk.hasJet ? 'jet' : '';
}

/** Endroit du paysage à montrer derrière l'étape. */
export function walkX(walk: Walk) {
	if (atCliff(walk)) return Math.min(EDGE, CLIFF - 160);
	const crossing = crossings[walk.index];
	return walk.path === null ? crossing.x - 260 : crossing.x + shapeOf(crossing, walk.path).zone - 60;
}

/** Le secret du monocycle : revenir sur ses pas jusqu'à l'arbre du début. */
export const canTurnBack = (walk: Walk) => walk.index === 0 && walk.vehicle === 'mono' && walk.path !== null;

export function turnBack(walk: Walk, meets: ReadonlySet<string>): Walk {
	const company = meets.size
		? `Autour d’un feu : ${[...meets].join(', ')}.`
		: 'Un feu y brûle, entouré de places vides : personne n’est encore venu.';
	return {
		...walk,
		story: `De retour au début, l’arbre est creux de ce côté. Il mène à une clairière secrète. ${company}`
	};
}

/** L'ours se réveille quand assez d'animaux sont réunis dans la clairière. */
export const canRide = (walk: Walk, meets: ReadonlySet<string>) =>
	canTurnBack(walk) && meets.size >= GROVE.wake;

export function rideBear(walk: Walk): Walk {
	return {
		...walk,
		vehicle: 'bear',
		story:
			'Au fond de la clairière, la colline bouge : c’est un ours. Il se couche pour vous laisser monter, et vous ramène sur la route. Trop gros pour les galeries, il restera en surface.'
	};
}

/** Chemins possibles : en surface seulement, à dos d'ours. */
export const openPaths = (walk: Walk): readonly PathIndex[] => (walk.vehicle === 'bear' ? [0] : [0, 1, 2]);

/** À dos d'ours, la falaise laisse le choix : sauter, foncer trop court, ou s'arrêter. */
export const bearAtCliff = (walk: Walk) => atCliff(walk) && walk.vehicle === 'bear';
