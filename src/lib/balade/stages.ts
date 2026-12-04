/**
 * « À mon rythme » : le même voyage par étapes fixes, sans défilement ni réflexe. Les chemins
 * et les objets sont ceux du jeu ; seule la vitesse n'entre plus en compte.
 */
import { CLIFF, EDGE, SIGN, bonusPlaces, crossings, shapes, vehicles } from './rules.js';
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
		climbed: false,
		story: 'Il fait beau, la route est libre. Un premier croisement approche.'
	};
}

/** Ce qu'on voit d'un chemin avant de le prendre. Le lieu reste une surprise. */
export function describePath(walk: Walk, path: PathIndex) {
	const data = crossings[walk.index].paths[path];
	if (walk.vehicle === 'bear') return 'En surface, à dos d’ours.';
	const extra = data.extra && !(data.extra === 'jet' ? walk.hasJet : walk.hasKite) ? data.extra : undefined;
	const objects = vehicles[data.vehicle].name + (extra ? ` et ${extraNames[extra]}` : '');
	const hazard =
		data.hazard === 'tronc'
			? ' Un tronc barre l’entrée.'
			: data.hazard === 'verre'
				? ' Du verre jonche l’entrée.'
				: '';
	return `${pathNames[path]} : ${objects}.${hazard}`;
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
		data.place === 'Port' ? 'Un ponton longe les voiliers. ' : ''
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

/** Le détour par la montagne se propose une fois, dans la grande plaine. */
export const canFollowSign = (walk: Walk) => walk.index === 2 && walk.path === null && !walk.climbed;

/** Détour complet, par le tremplin ou par la grotte. On revient juste après le panneau. */
export function followSign(walk: Walk, cavern: boolean): Walk {
	const way = cavern
		? 'La descente à skis, tout en douceur, glisse dans une grotte de glace'
		: 'La descente à skis, en schuss, finit par un tremplin au-dessus d’une crevasse';
	// L'ours flaire la ruche, file au sous-bois et nous y laisse : on finit en monocycle, porté jusque-là.
	const bear = walk.vehicle === 'bear';
	const woods = bear
		? 'la forêt, où l’ours s’arrête et renifle l’air : du miel. Il n’écoute plus rien, trotte par un sentier plus bas jusque sous une ruche et se dresse. Vous glissez de son dos ; étourdi, vous le laissez à son festin et repartez en monocycle. Puis'
		: 'la forêt, où un sentier plus bas passe sous un arbre et sa ruche. Puis';
	return {
		...walk,
		vehicle: bear ? 'mono' : walk.vehicle,
		climbed: true,
		places: [...walk.places, bonusPlaces[cavern ? 1 : 0]],
		story: `Le sentier grimpe, raide : la prairie, puis ${woods} la roche, et la neige. Au sommet, une grande tyrolienne file d’une montagne à l’autre. ${way}. La neige s’arrête, et l’on retrouve la plaine.`
	};
}

/** Poursuit la route jusqu'au croisement suivant. */
export function rideOn(walk: Walk): Walk {
	const index = walk.index + 1;
	return {
		...walk,
		index,
		path: null,
		story:
			roadStory(index, walk.vehicle, walk.hasKite) +
			(index === 2 ? ' Un panneau montre aussi un sentier, vers la montagne.' : '')
	};
}

export const atCliff = (walk: Walk) => walk.index >= crossings.length;

/** Fin du voyage : l'envol en jetpack, sinon en deltaplane. */
export function walkEnding(walk: Walk): Ending {
	return walk.hasJet ? 'jet' : 'glide';
}

/** Endroit du paysage à montrer derrière l'étape. */
export function walkX(walk: Walk) {
	if (atCliff(walk)) return Math.min(EDGE, CLIFF - 160);
	const crossing = crossings[walk.index];
	return walk.path === null ? crossing.x - 260 : crossing.x + shapes[walk.path].object + 320;
}

/** Le secret du monocycle : revenir sur ses pas jusqu'à l'arbre du début. */
export const canTurnBack = (walk: Walk) => walk.index === 0 && walk.vehicle === 'mono' && walk.path !== null;

export function turnBack(walk: Walk): Walk {
	return {
		...walk,
		story:
			'De retour au début, l’arbre est creux de ce côté. Il mène à une clairière secrète. Un feu y brûle, et quelque chose d’énorme dort au fond.'
	};
}

export function rideBear(walk: Walk): Walk {
	return {
		...walk,
		vehicle: 'bear',
		story:
			'Au fond de la clairière, la colline bouge : c’est un ours. Il se couche pour vous laisser monter, monocycle sanglé dans le dos, et vous ramène sur la route. Trop gros pour les galeries, il restera en surface.'
	};
}

/** Chemins possibles : en surface seulement, à dos d'ours. */
export const openPaths = (walk: Walk): readonly PathIndex[] => (walk.vehicle === 'bear' ? [0] : [0, 1, 2]);

/** À dos d'ours, la falaise laisse le choix : sauter, foncer trop court, ou s'arrêter. */
export const bearAtCliff = (walk: Walk) => atCliff(walk) && walk.vehicle === 'bear';
