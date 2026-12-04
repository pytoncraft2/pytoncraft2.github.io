/**
 * Règles de « La balade » : aucun accès au DOM ni au dessin, pour pouvoir les simuler hors du
 * navigateur. L'état est un objet simple, modifié par `step` ; `events` liste ce qui vient de
 * se passer, à lire puis vider par l'appelant.
 */

export type VehicleId = 'start' | 'mono' | 'hover' | 'skate' | 'vtt' | 'route' | 'scoot' | 'ski' | 'glider' | 'jet' | 'bear';
export type Hazard = 'tronc' | 'verre';
export type Mishap = Hazard | 'foudre' | 'roche';
export type Extra = 'kite' | 'jet';
/** 0 : surface, 1 : galerie courte, 2 : galerie profonde. */
export type PathIndex = 0 | 1 | 2;
/** `leap` : saut de l'ours ; `swim` : il a sauté trop court et nage dans la brume. */
export type Phase = 'ride' | 'flight' | 'leap' | 'swim' | 'shore';
export type Ending = '' | 'jet' | 'leap' | 'swim' | 'glide';

export type GameEvent =
	| { type: 'place'; place: string; vehicle: VehicleId }
	| { type: 'stylish' | 'careful' | 'mishap'; hazard: Hazard }
	| { type: 'kite' | 'jet' | 'open' | 'surge' | 'charge' | 'crackle' | 'struck' }
	| { type: 'headwind' | 'tailwind' | 'rain' | 'storm' | 'clear' }
	| { type: 'gallop' | 'unison' | 'charging' | 'leap' | 'short' | 'splash' }
	| { type: 'cave' | 'bong' | 'dash' | 'ring' | 'carved' }
	| { type: 'stir' | 'befriend' | 'flee'; who: Sleeper }
	| { type: 'hive'; mood: Exclude<HiveMood, 'calm'> }
	| { type: 'sign' | 'fork' | 'trail' | 'cloud' | 'summit' | 'skis' | 'kicker' | 'grotto' | 'cavern' | 'home' }
	| { type: 'woods' }
	| { type: 'grove' | 'leave' | 'mount' | 'swim' | 'sniff' | 'thrown' }
	| { type: 'skim' | 'surf' | 'dive' | 'zip' | 'mist' }
	| { type: 'flight' | 'glide' | 'shore' | 'end' };

/** `wind` et `grip` : part de l'allure gardée face au vent, et du freinage sous la pluie. */
type Vehicle = {
	name: string;
	wind: number;
	grip: number;
	top: number;
	push: number;
	brake: number;
	good: readonly Hazard[];
	bad: readonly Hazard[];
};

type Shape = {
	from: number;
	to: number;
	ramp: number;
	depth: number;
	object: number;
	extra: number;
	hazard: number;
};

export type PathData = {
	vehicle: VehicleId;
	place: string;
	hazard?: Hazard;
	extra?: Extra;
};

export type Crossing = { x: number; paths: readonly [PathData, PathData, PathData] };

export type Game = {
	phase: Phase;
	ending: Ending;
	/** Temps écoulé, en secondes. */
	t: number;
	x: number;
	v: number;
	/** Altitude et vitesse verticale, en l'air. */
	y: number;
	vy: number;
	lifting: boolean;
	misted: boolean;
	/** Temps restant avant l'écran de fin. */
	rest: number;
	index: number;
	path: PathIndex;
	/** Galerie réservée, ou 0. */
	pick: PathIndex;
	vehicle: VehicleId;
	previous: VehicleId;
	changed: number;
	jumped: number;
	boost: number;
	stopped: number;
	stoppedFor: number;
	stopKind: Mishap | '';
	/** Cercles de la traversée : 0 à venir, 1 traversé, -1 manqué. */
	rings: number[];
	/** Secrets : instant où ils se sont produits (-9 tant qu'on ne les a pas vus), et temps passé à attendre. */
	/** Les deux dormeurs : humeur, et instant où elle a changé. */
	sleepers: Record<Sleeper, { mood: Mood; at: number }>;
	/** Ruche : humeur, instant où elle a changé, et agitation de 0 à 1. */
	hive: { mood: HiveMood; at: number; stir: number };
	/** Ours gourmand : instant où il a flairé la ruche, puis où il nous a désarçonnés (-9 avant). */
	craved: number;
	thrown: number;
	carved: boolean;
	lingered: number;
	/** Note de l'atterrissage en deltaplane, ou -1. */
	landing: number;
	/** Accidents du voyage, dans l'ordre : ils laissent une trace jusqu'à l'arrivée. */
	hits: Mishap[];
	/** Stalactites : fissure de 0 à 1, et instant de la chute. */
	rocks: { crack: number; fell: number }[];
	/** Vacarme accumulé dans la grotte, de 0 à 1. */
	echo: number;
	places: string[];
	/** Lieux dont l'objet a été ramassé : il ne réapparaît pas après un demi-tour. */
	taken: string[];
	/** Temps passé arrêté devant le panneau du lac, en secondes ; oublié en s'éloignant. */
	reading: number;
	hasKite: boolean;
	hasJet: boolean;
	/** Sur le chemin bonus. */
	alp: boolean;
	/** Cumul des décalages d'abscisse : `x + pan` ne saute jamais, pour les collines et l'herbe. */
	pan: number;
	/** Sentier choisi au panneau ; panneau déjà signalé ; véhicule porté sur le dos, à skis ou à dos d'ours. */
	climb: boolean;
	forked: boolean;
	carried: VehicleId | '';
	/** En l'air, après le tremplin : hauteur et vitesse verticale dans `y` et `vy`. */
	soaring: boolean;
	/** Grotte de glace choisie avec ↓. */
	dive: boolean;
	/** Dans la grotte de glace, par choix ou faute d'élan pour le tremplin. */
	cavern: boolean;
	/** Sentier du sous-bois choisi avec ↓ ; puis en train de le suivre. */
	woodsPick: boolean;
	woods: boolean;
	/** Balade VTT de la vallée choisie avec ↓ ; puis en train de la suivre. */
	valley: boolean;
	low: boolean;
	lake: boolean;
	/** Abscisse où le skateboard lancé sur le lac commence à couler ; 0 s'il ne surfe pas. */
	surfTo: number;
	/** Point le plus loin atteint : en reculant, rien de déjà passé ne se redéclenche. */
	reach: number;
	/** Limite de la marche arrière du monocycle ; 0 s'il ne peut pas reculer. */
	floor: number;
	/** Dans la clairière secrète, et instant du dernier passage par l'arbre. */
	grove: boolean;
	doorAt: number;
	/** Ours : foulée (il touche le sol à chaque tour), part de galop et élan pris en rythme, de 0 à 1. */
	stride: number;
	gallop: number;
	drive: number;
	/** Dernier choc au sol, dernier appui réussi et sa précision, foulée déjà jugée. */
	groundAt: number;
	groundX: number;
	beatAt: number;
	/** Dernier appui, réussi ou non : il entretient le galop. */
	triedAt: number;
	beatGrade: number;
	judged: number;
	galloped: boolean;
	unison: boolean;
	/** Lancé vers le vide, et dernier appui réussi sur le rocher. */
	charging: boolean;
	leapReady: boolean;
	/** Vitesse au départ du saut. */
	leapV: number;
	kiteOpen: boolean;
	kiteUsed: boolean;
	charge: number;
	told: number;
	burn: number;
	surge: number;
	surgeV: number;
	/** Dernier éclair provoqué par le cerf-volant. */
	bolt: number;
	boltX: number;
	sky: number;
	spin: number;
	events: GameEvent[];
	over: boolean;
};

/** Réglages : vitesses et freinages en unités du paysage par seconde. */
export const defaults = {
	cruise: 170,
	slow: 70,
	pull: 1.6,
	brake: 120,
	accel: 90,
	push: 110,
	coast: 45,
	relief: 0.5,
	safe: 95,
	mishap: 2
};
export const vehicles: Record<VehicleId, Vehicle> = {
	start: {
		name: 'Vélo',
		wind: 0.85,
		grip: 0.8,
		top: 1.5,
		push: 1,
		brake: 1.4,
		good: [],
		bad: ['tronc', 'verre']
	},
	mono: {
		name: 'Monocycle',
		wind: 0.7,
		grip: 0.8,
		top: 1.3,
		push: 1.1,
		brake: 2.2,
		good: [],
		bad: ['tronc', 'verre']
	},
	hover: {
		name: 'Hoverboard',
		wind: 0.68,
		grip: 1,
		top: 1.75,
		push: 0.8,
		brake: 0.75,
		good: ['tronc', 'verre'],
		bad: []
	},
	skate: {
		name: 'Skateboard',
		wind: 0.8,
		grip: 0.6,
		top: 1.6,
		push: 0.9,
		brake: 1,
		good: ['verre'],
		bad: ['tronc']
	},
	vtt: { name: 'VTT', wind: 0.8, grip: 0.9, top: 1.45, push: 1.3, brake: 2, good: ['tronc'], bad: ['verre'] },
	route: {
		name: 'Vélo de route',
		wind: 0.9,
		grip: 0.7,
		top: 1.9,
		push: 1,
		brake: 1,
		good: [],
		bad: ['tronc', 'verre']
	},
	scoot: {
		name: 'Trottinette',
		wind: 0.8,
		grip: 0.75,
		top: 1.55,
		push: 1.2,
		brake: 1.3,
		good: [],
		bad: ['tronc', 'verre']
	},
	// Lent à plat, il prend toute sa vitesse dans la pente (voir `ALP.relief`).
	ski: {
		name: 'Skis',
		wind: 0.85,
		grip: 0.95,
		top: 1.25,
		push: 0.9,
		brake: 1.2,
		good: [],
		bad: ['tronc', 'verre']
	},
	// Posé au bord de la falaise : tout le monde peut traverser.
	glider: {
		name: 'Deltaplane',
		wind: 1,
		grip: 1,
		top: 1.4,
		push: 1,
		brake: 1,
		good: [],
		bad: []
	},
	// Trouvé dans la clairière : rien ne l'arrête, mais il est trop gros pour les galeries.
	bear: {
		name: 'Ours',
		wind: 1,
		grip: 1,
		top: 1.7,
		push: 0.55,
		brake: 0.9,
		good: ['tronc', 'verre'],
		bad: []
	},
	jet: {
		name: 'Jetpack',
		wind: 0.85,
		grip: 1,
		top: 1.8,
		push: 1.5,
		brake: 1.2,
		good: ['tronc', 'verre'],
		bad: []
	}
};
export const LENGTH = 1942;
// Chemins d'un croisement : 0 principal, 1 court, 2 profond (abscisses locales).
export const shapes: readonly [Shape, Shape, Shape] = [
	{ from: 0, to: LENGTH, ramp: 1, depth: 0, object: 760, extra: 0, hazard: 0 },
	{ from: 442, to: 1502, ramp: 400, depth: 85, object: 592, extra: 760, hazard: 537 },
	{ from: 0, to: LENGTH, ramp: 560, depth: 170, object: 200, extra: 420, hazard: 95 }
];
export const crossings: readonly Crossing[] = [
	{
		x: 760,
		paths: [
			{ vehicle: 'mono', place: 'Muret de pierre' },
			{ vehicle: 'hover', place: 'Rivière souterraine' },
			{ vehicle: 'skate', place: 'Grande conduite' }
		]
	},
	{
		x: 760 + LENGTH + 1860,
		paths: [
			{ vehicle: 'vtt', place: 'Forêt' },
			{ vehicle: 'route', place: 'Village troglodyte', hazard: 'tronc', extra: 'kite' },
			{ vehicle: 'scoot', place: 'Grotte claire', hazard: 'verre' }
		]
	},
	// Après le croisement 2 : grande plaine (vent arrière). Après le 3 : plaine d'orage, puis le 4.
	{
		x: 10360,
		paths: [
			{ vehicle: 'skate', place: 'Port' },
			{ vehicle: 'mono', place: 'Racines géantes', hazard: 'tronc' },
			{ vehicle: 'hover', place: 'Lac de cristal', extra: 'kite' }
		]
	},
	{
		x: 15500,
		paths: [
			{ vehicle: 'vtt', place: 'Crête aux étoiles' },
			{ vehicle: 'route', place: 'Vieux tunnel' },
			{ vehicle: 'scoot', place: 'Sous-bois de fougères', extra: 'jet' }
		]
	}
];
// Au bout : la falaise, puis l'autre rive.
export const CLIFF = crossings[3].x + LENGTH + 900,
	FAR = CLIFF + 2400;
export const EDGE = CLIFF - 130,
	LANDING = FAR + 260;
// Foudre : secondes de cerf-volant ouvert sous l'orage, comptées à partir de `wait`. Entre `daring` (replier
// donne l'élan) et `strike` (la foudre tombe), il reste le temps de voir le ciel noircir et de réagir.
export const CHARGE = { wait: 1.2, crackle: 1, daring: 1.8, strike: 3.4, rest: 6 };
export const smooth = (t: number) => {
	t = Math.max(0, Math.min(1, t));
	return t * t * (3 - 2 * t);
};
/** Relief de la route, sans le lac ni la montagne. */
const WAVE = 430;
const road = (x: number) => 265 + 16 * Math.sin(x / WAVE);
/**
 * Chemin bonus. Au début de la grande plaine, un panneau propose un sentier qui part de `TRAIL.from`. La
 * montagne (`ALP`) est en fait loin de la route, en abscisses locales, mais son pied et son arrivée sont
 * des copies exactes de la plaine : on y entre et on en sort sans que rien ne change à l'image.
 * `TRAIL.back` tombe sur la même phase du relief que `ALP.end`, pour que le retour se raccorde aussi.
 */
export const ALP = {
	x: 60000,
	/** Raidillons : début, fin, dénivelé. Un replat les sépare, pour reprendre de l'élan. */
	steps: [
		[30, 360, 100],
		[460, 800, 130],
		[920, 1220, 110],
		[1440, 1740, 135],
		[1960, 2240, 150]
	],
	summit: 2240,
	cable: 2440,
	dock: 4700,
	/** Dénivelés : tyrolienne, descente à skis, dernière pente jusqu'à la plaine. La somme vaut la montée. */
	fall: 90,
	skis: 4880,
	slope: 5000,
	bowl: 5950,
	drop: 300,
	fork: 6180,
	ramp: 6320,
	lip: 6620,
	land: 6970,
	rise: 80,
	merge: 8050,
	/** Dernière pente, et fin de la neige : on y quitte les skis. */
	last: 8000,
	thaw: 8400,
	foot: 8900,
	end: 9400,
	/** Pente subie à skis, vitesse qui décide du tremplin, allure à pied. */
	relief: 2.2,
	launch: 500,
	/** Skis : vitesse multipliée sur la neige, puis sur la glace de la grotte, et plafond sur la glace. */
	glide: 1.45,
	ice: 1.5,
	top: 760,
	/** Saut : part de la vitesse qui envoie vers le haut, et gravité douce. */
	kick: 0.5,
	gravity: 300,
	walk: 46
};
const SUMMIT = 625;
export const TRAIL = { near: 6250, from: 6950, back: 6950 + ALP.end - 6 * Math.PI * WAVE };
/** La plaine, prolongée à l'identique sous la montagne. */
export const plainY = (x: number) => road(x > ALP.x - 3000 ? x - ALP.x + TRAIL.from : x);
/** Effort en montée : un bon grimpeur perd peu d'élan. */
const climbing: Partial<Record<VehicleId, number>> = { vtt: 0.75, route: 1, scoot: 1.25, bear: 0.5 };
/** Lieux du chemin bonus : par le tremplin, ou par la grotte. */
export const bonusPlaces = ['Piste haute', 'Grotte de glace'] as const;
const part = (u: number, from: number, to: number) => smooth((u - from) / (to - from));
/** Altitude au-dessus de la plaine, sans le tremplin ni les bosses de la piste haute. */
export function altitude(u: number) {
	let h = 0;
	for (const [from, to, rise] of ALP.steps) h += rise * part(u, from, to);
	h -= ALP.fall * part(u, ALP.cable, ALP.dock) + ALP.drop * part(u, ALP.slope, ALP.bowl);
	return h - (SUMMIT - ALP.fall - ALP.drop) * part(u, ALP.last, ALP.foot);
}
export const alpBase = (u: number) => plainY(ALP.x + u) - altitude(u);
export function alpGround(u: number) {
	const y = alpBase(u);
	if (u > ALP.ramp && u <= ALP.lip) return y - ALP.rise * ((u - ALP.ramp) / (ALP.lip - ALP.ramp)) ** 2;
	if (u > 7080 && u < 7500) return y - 11 * (1 - Math.cos(((u - 7080) / 210) * 2 * Math.PI));
	return y;
}
export const cavernY = (u: number) =>
	alpBase(u) + 130 * part(u, ALP.fork, ALP.fork + 440) * (1 - part(u, ALP.merge - 450, ALP.merge));
/**
 * Sentier du sous-bois, dans la montée : il quitte le sentier bonus dans le deuxième raidillon (`from`), reste
 * en pente douce (`rise` jusqu'à `flat`) pendant que le sentier grimpe au-dessus, passe sous l'arbre de la
 * ruche, puis remonte le rejoindre au bout du quatrième replat (`to`). On le prend avec ↓ dans les `near`
 * qui précèdent son départ.
 */
export const WOODS = { from: 600, ramp: 280, flat: 1320, to: 1950, rise: 30, near: 480 };
const woodsAlt = (u: number) => {
	const start = altitude(WOODS.from);
	return (
		start +
		WOODS.rise * part(u, WOODS.from, WOODS.flat) +
		(altitude(WOODS.to) - start - WOODS.rise) * part(u, WOODS.flat, WOODS.to)
	);
};
/**
 * Hauteur du sentier du sous-bois ; ailleurs, celle du sentier bonus. Au départ, il s'écarte peu à peu (sur
 * `ramp`) avec la pente du raidillon, comme l'entrée d'une galerie : ni cassure, ni saut de la caméra.
 */
export const woodsY = (u: number) =>
	u > WOODS.from && u < WOODS.to
		? alpBase(u) + (altitude(u) - woodsAlt(u)) * part(u, WOODS.from, WOODS.from + WOODS.ramp)
		: alpBase(u);
/** Hauteur du voyageur sur la montagne : sol, câble, saut par-dessus la crevasse ou grotte. */
function alpLine(g: Game, u: number) {
	if (u >= ALP.cable && u <= ALP.dock) {
		const t = (u - ALP.cable) / (ALP.dock - ALP.cable);
		const from = alpBase(ALP.cable);
		return from + (alpBase(ALP.dock) - from) * t + 40 * Math.sin(Math.PI * t) * (1 - 0.35 * t);
	}
	if (g.cavern) return cavernY(u);
	if (g.woods) return woodsY(u);
	if (g.soaring) return g.y;
	// Au-dessus du vide, on n'y est jamais au sol ; mais l'inclinaison se mesure un peu devant et derrière :
	// la pente du tremplin s'y prolonge, et l'autre bord reste plat.
	if (u > ALP.lip && u < ALP.land) {
		const lip = alpGround(ALP.lip),
			rate = (2 * ALP.rise) / (ALP.lip - ALP.ramp);
		return u - ALP.lip < (ALP.land - ALP.lip) / 2 ? lip - (u - ALP.lip) * rate : alpGround(ALP.land);
	}
	return alpGround(u);
}
export const overCrevasse = (g: Game) => g.alp && g.soaring;
/** Dans la montée : ni la route, ni le sommet. */
export const onClimb = (g: Game) => g.alp && g.x - ALP.x < ALP.summit;
/** À bout d'élan dans un raidillon, on met pied à terre et on pousse. */
export const onFoot = (g: Game) =>
	onClimb(g) && g.vehicle !== 'bear' && g.v < 64 && riderY(g, g.x - 8) - riderY(g, g.x + 8) > 3;
export const groundY = (x: number) =>
	x > ALP.x - 3000 ? alpGround(x - ALP.x) : road(x);
export const depthAt = (path: PathIndex, local: number) => {
	const s = shapes[path];
	return s.depth * smooth((local - s.from) / s.ramp) * smooth((s.to - local) / s.ramp);
};
// Lac entre les croisements 1 et 2 : l'hoverboard le survole, les autres roulent au fond.
export const LAKE = { from: 2860, to: 3860, depth: 150, ramp: 400, level: 276 };
export const inLake = (x: number) => x > LAKE.from && x < LAKE.to;
/**
 * Vallée de la cascade, sous la grande plaine. La route y passe en surplomb et franchit la chute sur un
 * pont (`bridge`), au-dessus d'une entaille (`notch`). Un chemin caché, en VTT seulement, quitte la route
 * à `from`, descend en forêt jusqu'au fond (`floor`, `depth` sous la route), longe la rivière au pied de
 * la chute (`pool`), puis remonte en deux raidillons, avec un replat entre eux, jusqu'à `to`. On le
 * prend avec ↓ dans les `near` qui précèdent son départ, juste après le panneau du sentier bonus.
 */
export const VALE = {
	from: 7050,
	floor: 7800,
	pool: 8960,
	climb: 9300,
	to: 10100,
	depth: 290,
	near: 500,
	bridge: [8330, 9580],
	notch: [8640, 9270]
} as const;
/** Profondeur du chemin sous la route. */
export const valeDepth = (x: number) =>
	VALE.depth * part(x, VALE.from + 70, VALE.floor) -
	160 * part(x, VALE.climb, VALE.climb + 360) -
	(VALE.depth - 160) * part(x, VALE.climb + 450, VALE.to - 20);
export const valeY = (x: number) => groundY(x) + valeDepth(x);
/** Le départ du chemin approche, et le véhicule est un VTT. */
export const canValley = (g: Game) =>
	g.phase === 'ride' &&
	g.vehicle === 'vtt' &&
	!g.alp &&
	!g.path &&
	!g.low &&
	g.x > VALE.from - VALE.near &&
	g.x < VALE.from;
/** Au pied de la chute : on peut s'y arrêter en freinant. */
export const onBank = (g: Game) => g.low && Math.abs(g.x - VALE.pool) < 220;
export const bedY = (x: number) =>
	groundY(x) + LAKE.depth * smooth((x - LAKE.from) / LAKE.ramp) * smooth((LAKE.to - x) / LAKE.ramp);
/** Tyrolienne : élan pris sur le câble, frein, vitesse de pointe. */
export const ZIP = { rise: 55, push: 15, brake: 130, max: 330, slow: 110 };
export function pathY(crossing: Crossing | undefined, path: PathIndex, x: number) {
	if (crossing && path) return groundY(x) + depthAt(path, x - crossing.x);
	return bedY(x);
}
/** Surf : à partir de la vitesse `from`, chaque unité en plus prolonge la glisse de `stretch`. */
const SURF = { from: 195, stretch: 3.5, max: 350, sink: 320, drag: 55 };
export const surfing = (g: Game) => g.surfTo > 0 && g.lake && g.x < g.surfTo;
/** Hauteur du cycliste : surface du lac en hoverboard, sentier ou montagne s'il y est. */
export function riderY(g: Game, x: number) {
	const c: Crossing | undefined = crossings[g.index];
	if (g.alp) return alpLine(g, x - ALP.x);
	if (g.low) return valeY(x);
	if (g.path) return pathY(c, g.path, x);
	const y = bedY(x);
	if (!inLake(x)) return y;
	if (g.vehicle === 'hover') return Math.min(y, LAKE.level);
	if (g.vehicle === 'bear') return Math.min(y, LAKE.level + SWIM);
	// Surf du skateboard : à la surface jusqu'à `surfTo`, puis il s'enfonce peu à peu.
	const afloat = g.surfTo ? 1 - smooth((x - g.surfTo) / SURF.sink) : 0;
	return y + (Math.min(y, LAKE.level) - y) * afloat;
}
/** Immersion, de 0 (à sec) à 1 (au fond). */
export const wetness = (g: Game) =>
	g.path || g.vehicle === 'hover' || g.vehicle === 'bear' || !inLake(g.x)
		? 0
		: Math.max(0, Math.min(1, (riderY(g, g.x) - LAKE.level) / 70));
export const onCable = (g: Game) =>
	g.alp && g.x - ALP.x >= ALP.cable && g.x - ALP.x <= ALP.dock;
const band = (x: number, from: number, to: number, ramp = 300) =>
	smooth((x - from) / ramp) * smooth((to - x) / ramp);
/** Météo en surface : vent de -1 (face) à 1 (dos), pluie et orage de 0 à 1. */
export function weatherAt(x: number) {
	// Le vent de la plaine pousse dans la montée, et se retrouve au pied de la descente.
	if (x > ALP.x - 3000) {
		const u = x - ALP.x;
		return { wind: 1 - smooth((u - ALP.summit + 300) / 300) + smooth((u - ALP.thaw) / 400), rain: 0, storm: 0 };
	}
	// Le vent de face se lève une fois sorti du lac : sous l'eau, il n'aurait aucun sens.
	return {
		wind: band(x, 6504, 10004) + band(x, 12300, 15500) - band(x, LAKE.to, 6400),
		rain: band(x, 9900, 17400, 500),
		storm: band(x, 12100, 17100)
	};
}
export const sheltered = (g: Game) => g.path > 0 && depthAt(g.path, g.x - crossings[g.index].x) > 40;
/**
 * Grotte claire : le bruit (la vitesse, au-delà de `quiet`) fissure les stalactites à portée. Doucement, rien
 * ne bouge. Vite, elles cèdent derrière ; entre les deux, elles tombent dessus. Mais le vacarme s'accumule
 * (`echo`) et les fait céder de plus en plus tôt : il faut lâcher un instant avant de relancer.
 */
export const CAVE = {
	crossing: 1,
	path: 2 as PathIndex,
	/** Abscisses locales des stalactites. */
	spots: [470, 585, 700, 805, 920, 1035, 1140, 1255, 1370, 1475],
	quiet: 125,
	reach: 175,
	crack: 1.05,
	echo: 0.85,
	grow: 0.34,
	calm: 0.9,
	drop: 0.42,
	exit: 1560
};
/**
 * Secrets, sans rien à collectionner : ils arrivent à qui ralentit au bon endroit. `crawl` : allure sous
 * laquelle on attend ; `wait` : durée. Le mot gravé se lit sous `read`, dans la grotte de glace.
 */
export const SECRETS = {
	crawl: 82,
	wait: 1.4,
	/** Au-delà, on fait peur : il s'enfuit. */
	scare: 125,
	read: 200,
	/** Abscisse locale (Grotte claire) où dort la chauve-souris. */
	roost: 900,
	/** Abscisse locale du mot gravé, et son texte. */
	carve: 7560,
	text: 'Là où tout commence, quelque chose dort.'
};
/** Attendre en roulant au pas : `true` une fois la durée atteinte. */
function linger(g: Game, dt: number, here: boolean) {
	g.lingered = here && g.v < SECRETS.crawl ? g.lingered + dt : 0;
	return g.lingered >= SECRETS.wait;
}
export type Sleeper = 'bat' | 'eagle';
/** Endormi, puis curieux si l'on approche doucement ; ami si l'on reste au pas, enfui si l'on passe vite. */
export type Mood = 'asleep' | 'curious' | 'friend' | 'fled';
function meet(g: Game, dt: number, who: Sleeper, near: boolean, calm: boolean) {
	const s = g.sleepers[who],
		set = (mood: Mood, type: 'stir' | 'befriend' | 'flee') => {
			s.mood = mood;
			s.at = g.t;
			g.events.push({ type, who });
		};
	if (!near || s.mood === 'friend' || s.mood === 'fled') return;
	if (g.v > SECRETS.scare) set('fled', 'flee');
	else if (s.mood === 'asleep') set('curious', 'stir');
	else if (linger(g, dt, calm)) set('friend', 'befriend');
}
/**
 * Ruche, pendue à un arbre du sentier du sous-bois (`u`, en abscisse locale de la montagne) : on ne la
 * rencontre qu'en choisissant ce sentier ; du sentier bonus, on voit seulement sa couronne. À `hear`, les
 * abeilles nous remarquent (« ? ») : la vitesse, au-delà de `quiet`, les agite alors (`stir`), d'autant plus
 * vite qu'on va vite, et freiner les calme. À 1, ou si l'on passe dessous trop vite, elles attaquent : on fuit
 * en pédalant à fond, sans pouvoir freiner, pendant `chase`. Passer dessous au pas : elles nous saluent.
 */
export const HIVE = { u: 1290, hear: 360, quiet: 125, range: 120, grow: 1, calm: 0.5, chase: 3 };
/** `wary` : elles nous ont remarqués ; `angry`, `friend` et `raided` (l'ours pille la ruche) sont définitifs. */
export type HiveMood = 'calm' | 'wary' | 'angry' | 'friend' | 'raided';
/** Bruit perçu par la ruche, de 0 à 1. */
export const hiveNoise = (g: Game) => Math.min(1, Math.max(0, g.v - HIVE.quiet) / HIVE.range);
/** Les abeilles poursuivent le voyageur. */
export const chased = (g: Game) => g.hive.mood === 'angry' && g.t - g.hive.at < HIVE.chase;
/**
 * Ours gourmand : sur le sentier du panneau, il sent quelque chose (`sniff`) et n'écoute plus rien. Il
 * s'arrête (`halt`, en freinant de `brake`), renifle l'air (`smell`), puis part au trot vers le sous-bois
 * et ralentit en approchant de la ruche (`near`). Arrivé dessous (`stop`), il se dresse : on glisse de
 * son dos (`fly`, `toss` en arrière), on reste étourdi (`daze`), puis on repart sur le véhicule qu'il
 * portait dans notre dos. Il reste à la ruche.
 */
export const GREED = {
	sniff: 300,
	halt: 1.3,
	brake: 220,
	smell: 1.8,
	near: 260,
	stop: HIVE.u - 45,
	toss: -70,
	fly: 0.7,
	daze: 1.6
};
/** L'ours a senti la ruche : il ne répond plus aux commandes. */
export const craving = (g: Game) => g.vehicle === 'bear' && g.alp && g.craved > 0;
/** Arrêté, il renifle pour trouver d'où vient l'odeur. */
export const sniffing = (g: Game) => craving(g) && g.t - g.craved < GREED.halt + GREED.smell;
function stepHive(g: Game, dt: number, u: number, last: number) {
	const h = g.hive,
		set = (mood: Exclude<HiveMood, 'calm'>) => {
			h.mood = mood;
			h.at = g.t;
			g.events.push({ type: 'hive', mood });
		};
	if (h.mood !== 'calm' && h.mood !== 'wary') return;
	// Les abeilles ne s'occupent que de l'ours : il arrive pour leur miel.
	if (g.vehicle === 'bear') return;
	const near = g.woods && u > HIVE.u - HIVE.hear && last < HIVE.u,
		loud = near ? hiveNoise(g) : 0;
	h.stir = Math.max(0, Math.min(1, h.stir + (loud > 0.02 ? HIVE.grow * loud : -HIVE.calm) * dt));
	if (near && (h.stir >= 1 || (u >= HIVE.u && loud > 0.02))) set('angry');
	else if (near && u >= HIVE.u) set('friend');
	else if (near && h.mood === 'calm') set('wary');
}
export const inCave = (g: Game) => g.index === CAVE.crossing && g.path === CAVE.path;
export const noise = (g: Game) => (inCave(g) ? Math.max(0, Math.min(1, (g.v - CAVE.quiet) / 120)) : 0);
function stepCave(g: Game, dt: number, last: number, pushing: boolean) {
	const c = crossings[CAVE.crossing],
		local = g.x - c.x,
		loud = noise(g);
	if (last - c.x < 330 && local >= 330) g.events.push({ type: 'cave' });
	if (local < 330) return;
	// La chauve-souris endormie : doucement, elle vient ; trop vite, elle s'enfuit.
	meet(g, dt, 'bat', Math.abs(local - SECRETS.roost) < 240, g.echo < 0.1 && !pushing);
	g.echo = Math.max(0, Math.min(1, g.echo + (pushing && loud > 0.1 ? CAVE.grow * loud : -CAVE.calm) * dt));
	for (let i = 0; i < CAVE.spots.length; i += 1) {
		const rock = g.rocks[i],
			ahead = CAVE.spots[i] - local;
		if (rock.fell > 0) {
			const since = g.t - rock.fell;
			if (since > 0.1 && since < CAVE.drop && Math.abs(ahead) < 17) {
				fall(g, 'roche');
				g.echo = 0;
				g.events.push({ type: 'bong' });
				return;
			}
			continue;
		}
		if (ahead > CAVE.reach || ahead < -110) continue;
		// Lâcher → étouffe le bruit : on roule sur son élan, presque en silence.
		const din = pushing ? 1 : 0.45 * Math.min(1, loud + 0.35);
		if (loud > 0.05) rock.crack += CAVE.crack * din * (1 + CAVE.echo * g.echo) * (ahead < 0 ? 1.6 : 1) * dt;
		else rock.crack = Math.max(0, rock.crack - 0.9 * dt);
		if (rock.crack >= 1) rock.fell = g.t;
	}
	// Sorti à fond, sans une bosse : l'effondrement nous pousse dehors.
	if (last - c.x < CAVE.exit && local >= CAVE.exit && !g.hits.includes('roche') && g.echo > 0.45) {
		g.surge = 1.6;
		g.surgeV = Math.min(520, g.v * 1.55);
		g.events.push({ type: 'dash' });
	}
}
export function createGame(): Game {
	return {
		phase: 'ride',
		ending: '',
		t: 0,
		x: 120,
		v: 120,
		y: 0,
		vy: 0,
		lifting: false,
		misted: false,
		rest: 0,
		index: 0,
		path: 0,
		pick: 0,
		vehicle: 'start',
		previous: 'start',
		changed: -9,
		jumped: -9,
		boost: 0,
		stopped: 0,
		stoppedFor: 1,
		stopKind: '',
		landing: -1,
		sleepers: { bat: { mood: 'asleep', at: -9 }, eagle: { mood: 'asleep', at: -9 } },
		hive: { mood: 'calm', at: -9, stir: 0 },
		craved: -9,
		thrown: -9,
		carved: false,
		lingered: 0,
		rings: RINGS.map(() => 0),
		hits: [],
		rocks: CAVE.spots.map(() => ({ crack: 0, fell: -9 })),
		echo: 0,
		places: [],
		taken: [],
		reading: 0,
		hasKite: false,
		hasJet: false,
		alp: false,
		pan: 0,
		climb: false,
		forked: false,
		carried: '',
		dive: false,
		valley: false,
		low: false,
		soaring: false,
		cavern: false,
		woodsPick: false,
		woods: false,
		lake: false,
		surfTo: 0,
		reach: 120,
		floor: 0,
		grove: false,
		doorAt: -9,
		stride: 0,
		gallop: 0,
		drive: 0,
		groundAt: -9,
		groundX: 0,
		beatAt: -9,
		triedAt: -9,
		beatGrade: 0,
		judged: -1,
		galloped: false,
		unison: false,
		charging: false,
		leapReady: false,
		leapV: 0,
		kiteOpen: false,
		kiteUsed: false,
		charge: 0,
		told: 0,
		burn: 0,
		surge: 0,
		surgeV: 0,
		bolt: -9,
		boltX: 0,
		sky: 0,
		spin: 0,
		events: [],
		over: false
	};
}
/**
 * Le panneau est en vue et le sentier peut encore être pris. L'ours aussi peut le prendre : trop lourd pour
 * la tyrolienne, il n'ira pas plus loin que la ruche (`GREED`).
 */
export const canClimb = (g: Game) =>
	g.phase === 'ride' && !g.alp && !g.path && g.x > TRAIL.near && g.x < TRAIL.from;
/** Choisit le sentier du panneau, ou y renonce. */
export function chooseTrail(g: Game) {
	if (canClimb(g)) g.climb = !g.climb;
}
/** L'entrée de la grotte approche : elle peut être choisie, comme une galerie. */
export const canDive = (g: Game) =>
	g.alp && g.phase === 'ride' && g.x - ALP.x > ALP.fork - 1000 && g.x - ALP.x < ALP.fork;
/** Le départ du sentier du sous-bois approche. */
export const canWoods = (g: Game) =>
	g.alp &&
	g.vehicle !== 'bear' &&
	g.phase === 'ride' &&
	!g.woods &&
	g.x - ALP.x > WOODS.from - WOODS.near &&
	g.x - ALP.x < WOODS.from;
/** Galerie que « Descendre » viserait, ou 0. */
/** Un chemin choisi l'est pour de bon : en revenant, les autres galeries restent fermées. */
const chosen = (g: Game, c: Crossing) => c.paths.some((p) => g.places.includes(p.place));
export function nextPath(g: Game): PathIndex {
	const c: Crossing | undefined = crossings[g.index];
	if (!c || g.path || g.low || g.vehicle === 'bear' || chosen(g, c)) return 0;
	const local = g.x - c.x;
	return local < -700 ? 0 : local < 0 ? 2 : local < shapes[1].from ? 1 : 0;
}
function canPick(g: Game, path: PathIndex) {
	const c: Crossing | undefined = crossings[g.index];
	return (
		!!c &&
		!g.path &&
		!g.low &&
		g.vehicle !== 'bear' &&
		!chosen(g, c) &&
		g.x - c.x > -700 &&
		g.x - c.x < shapes[path].from
	);
}
/** Réserve une galerie (la prochaine par défaut), ou annule la réservation. */
export function choose(g: Game, path?: PathIndex) {
	if (canValley(g)) {
		g.valley = !g.valley;
		return;
	}
	if (canDive(g)) {
		g.dive = !g.dive;
		return;
	}
	if (canWoods(g)) {
		g.woodsPick = !g.woodsPick;
		return;
	}
	if (g.pick && path === undefined) g.pick = 0;
	else {
		const wanted = path ?? nextPath(g);
		if (wanted && canPick(g, wanted)) g.pick = g.pick === wanted ? 0 : wanted;
	}
}
/** Mésaventure : de 1 à 2,5 s selon la vitesse. */
function fall(g: Game, kind: Mishap) {
	g.hits.push(kind);
	const hard = Math.max(0, Math.min(1, (g.v - defaults.safe) / 250));
	g.stopped = g.stoppedFor = defaults.mishap * (0.5 + 0.75 * hard);
	g.stopKind = kind;
	g.v = 0;
	g.surge = 0;
	g.kiteOpen = false;
}
/**
 * Cerf-volant : ramassé comme un objet, il reste sur le dos et s'ajoute au véhicule. Il s'ouvre
 * seul quand on accélère vent dans le dos et se replie dès qu'on lâche, freine ou s'abrite.
 */
function stepKite(g: Game, dt: number, sprint: boolean, wind: number, storm: number) {
	g.burn = Math.max(0, g.burn - dt);
	const open = g.hasKite && sprint && wind > 0.3 && !g.burn;
	if (open && !g.kiteOpen && !g.kiteUsed) {
		g.kiteUsed = true;
		g.events.push({ type: 'open' });
	}
	if (!open && g.kiteOpen && g.charge - CHARGE.wait >= CHARGE.daring) {
		g.surge = 2;
		g.surgeV = Math.min(640, g.v * 1.15);
		g.charge = 0;
		g.told = 0;
		g.bolt = g.t;
		g.boltX = g.x - 40;
		g.events.push({ type: 'surge' });
	}
	g.kiteOpen = open;
	if (!open) g.charge = Math.max(0, g.charge - dt * 1.5);
	else if (storm > 0.5 && g.t - g.bolt > CHARGE.rest) g.charge += dt;
	const charge = g.charge - CHARGE.wait;
	if (charge < 0) g.told = 0;
	if (charge >= 0 && g.told < 1) {
		g.told = 1;
		g.events.push({ type: 'charge' });
	}
	if (charge >= CHARGE.crackle && g.told < 2) {
		g.told = 2;
		g.events.push({ type: 'crackle' });
	}
	if (charge >= CHARGE.strike) {
		g.bolt = g.t;
		g.boltX = g.x;
		fall(g, 'foudre');
		g.charge = 0;
		g.told = 0;
		g.burn = 4;
		g.events.push({ type: 'struck' });
	}
}
/** Annonce chaque changement de temps une seule fois. */
function announce(g: Game) {
	const steps: [number, 'headwind' | 'tailwind' | 'rain' | 'storm' | 'clear'][] = [
		[3950, 'headwind'],
		[6550, 'tailwind'],
		[10050, 'rain'],
		[12250, 'storm'],
		[17350, 'clear']
	];
	const next: (typeof steps)[number] | undefined = steps[g.sky];
	if (next && g.x >= next[0]) {
		g.sky += 1;
		g.events.push({ type: next[1] });
	}
}
/** Le cerf-volant et le jetpack s'ajoutent au véhicule et restent sur le dos. */
export const owns = (g: Game, extra: Extra) => (extra === 'jet' ? g.hasJet : g.hasKite);
/**
 * Passage secret : un arbre devant lequel on passe au début, creux quand on y revient en monocycle.
 * La clairière se trouve à gauche du départ, hors de vue ; on y entre par la droite.
 */
export const GROVE = { door: 330, from: -1760, to: -360, fire: -905, bear: -1680 };
/** Profondeur de l'ours à la nage : ses pattes sont dans l'eau, le cycliste reste au sec. */
const SWIM = 52;
/** Petit panneau au fond du lac : on le lit en s'arrêtant ou en se retournant devant, en monocycle seulement. */
export const SIGN = { x: 3400, near: 75, pause: 2.6, text: 'Un arbre peut cacher une forêt…' };
/** Durée du feu d'artifice avant l'écran de fin : tout est éteint quand il s'affiche. */
export const SHOW = 6,
	WORD = 5.2;
export const FLIGHT = {
	lift: 300,
	gravity: 170,
	climb: 190,
	sink: 200,
	ceiling: -60,
	mist: 395,
	cruise: 200,
	fast: 390,
	slow: 45
};
/**
 * Cible peinte au pied du phare : on y pose le deltaplane. Au centre (`bull`), dans l'anneau (`ring`) ou à
 * côté. Arriver en piqué (plus vite que `soft` vers le bas) fait glisser au-delà. Bien au-delà (`past`), il
 * se pose de lui-même pour ne jamais survoler la rive sans fin.
 */
export const TARGET = { x: FAR + 470, bull: 30, ring: 90, past: 700, soft: 65, skid: 0.9 };
/**
 * Cercles de la traversée, en vague au-dessus du vide (abscisse, hauteur). Le dernier, sur l'autre rive,
 * met en position pour freiner au-dessus de la cible. Aucun n'est obligatoire.
 */
export const RINGS: readonly (readonly [number, number])[] = [
	[CLIFF + 380, 215],
	[CLIFF + 800, 300],
	[CLIFF + 1250, 205],
	[CLIFF + 1700, 320],
	[CLIFF + 2150, 250],
	[FAR + 270, 205]
];
export const RING = 30;
/** Note d'un atterrissage : 2 au centre, 1 dans l'anneau, 0 à côté. */
export const aim = (x: number) => {
	const off = Math.abs(x - TARGET.x);
	return off <= TARGET.bull ? 2 : off <= TARGET.ring ? 1 : 0;
};
/**
 * Deltaplane : il plane tout seul. ↑ cabre, en échangeant de la vitesse contre de la hauteur ; → pique et
 * accélère ; ← ralentit. Pour la cible : arriver au-dessus en gardant de la hauteur, puis piquer, sans
 * trop d'élan (au-delà de `TARGET.soft`, il glisse).
 */
export const GLIDE = { cruise: 215, fast: 350, slow: 130, stall: 125, sink: 16, dive: 85, climb: 130 };
function stepGlide(g: Game, dt: number, braking: boolean, pushing: boolean, lifting: boolean) {
	const past = g.x > TARGET.x + TARGET.past;
	g.lifting = lifting && !past;
	const power = Math.max(0, Math.min(1, (g.v - GLIDE.stall) / 120)),
		target = past ? 90 : g.lifting ? GLIDE.stall : braking ? GLIDE.slow : pushing ? GLIDE.fast : GLIDE.cruise;
	g.v += Math.max(-75 * dt, Math.min(70 * dt, target - g.v));
	const fall = past ? 70 : g.lifting ? GLIDE.sink - GLIDE.climb * power : pushing ? GLIDE.dive : GLIDE.sink;
	g.vy += Math.max(-190 * dt, Math.min(110 * dt, fall - g.vy));
}
/** Vol libre : ↑ monte, → avance plus vite, ← ralentit. Rien n'est automatique, sauf les filets. */
function stepFlight(g: Game, dt: number, braking: boolean, pushing: boolean, lifting: boolean) {
	const f = FLIGHT,
		past = g.x > FAR + 250;
	if (g.vehicle === 'glider') stepGlide(g, dt, braking, pushing, lifting);
	else {
		g.lifting = lifting && !past;
		// Passé le rivage, l'élan retombe pour se poser près du phare.
		const target = braking || past ? f.slow : pushing ? f.fast : f.cruise;
		g.v += Math.max(-170 * dt, Math.min(170 * dt, target - g.v));
		g.vy = Math.max(-f.climb, Math.min(f.sink, g.vy + (g.lifting ? -f.lift : f.gravity) * dt));
	}
	const from = g.x;
	g.x += g.v * dt;
	g.y += g.vy * dt;
	RINGS.forEach(([x, y], i) => {
		if (g.rings[i] || from >= x || g.x < x) return;
		g.rings[i] = Math.abs(g.y - y) < RING ? 1 : -1;
		if (g.rings[i] > 0) g.events.push({ type: 'ring' });
	});
	if (g.y < f.ceiling) {
		g.y = f.ceiling;
		g.vy = Math.max(0, g.vy);
	}
	// Bord de départ : on glisse dessus tant qu'on ne l'a pas quitté.
	if (g.x < CLIFF && g.y > groundY(g.x)) {
		g.y = groundY(g.x);
		g.vy = Math.min(0, g.vy);
	}
	// Filets : la brume fait rebondir, et l'air remonte le long de l'autre rive.
	if (g.x >= CLIFF && g.x < FAR && g.y > f.mist) {
		g.y = f.mist;
		g.vy = -165;
		if (!g.misted) {
			g.misted = true;
			g.events.push({ type: 'mist' });
		}
	}
	if (g.x > FAR - 14 && g.x < FAR + 30 && g.y > groundY(FAR) + 1) {
		g.x = FAR - 14;
		g.v = 0;
		g.vy = Math.min(g.vy, -120);
	} else if (g.x >= FAR && g.y >= groundY(g.x)) {
		g.y = groundY(g.x);
		g.ending = g.vehicle === 'glider' ? 'glide' : 'jet';
		if (g.vehicle === 'glider') {
			// Posé trop vite, on glisse sur l'herbe avant de s'arrêter.
			g.x += Math.max(0, g.vy - TARGET.soft) * TARGET.skid;
			g.y = groundY(g.x);
			g.landing = aim(g.x);
		}
		g.groundAt = g.t;
		g.phase = 'shore';
		g.rest = SHOW;
		g.v = 0;
		g.lifting = false;
		g.events.push({ type: 'shore' });
	}
}
/**
 * Galop en rythme : appuyer quand l'ours touche le sol lui donne de l'élan, au-delà de sa pointe.
 * Garder l'accélérateur ne donne que le galop ordinaire ; un appui à côté ne retire rien.
 */
const BEAT = {
	perfect: 0.08,
	good: 0.16,
	wide: 1.6,
	// On réagit un peu après avoir vu le choc : la fenêtre est décalée d'autant.
	late: 0.04,
	gain: 0.12,
	half: 0.08,
	top: 0.453,
	// Durée pendant laquelle un appui, même manqué, entretient le galop.
	rest: 3,
	fade: 0.06
};
const TURN = 2 * Math.PI;
/**
 * Rotation de la foulée, en radians par unité parcourue. Au-delà de 300, le pas s'allonge : sans cela
 * la cadence deviendrait trop rapide pour être suivie longtemps.
 */
export const strideRate = (g: Game) => {
	const usual = 1 / (19 + g.gallop * 16 + Math.max(0, g.v - 300) * 0.03);
	const left = LEAP.rock - g.x;
	if (!g.charging || left < 1 || left > 760) return usual;
	// À l'approche du vide, il ajuste sa foulée pour toucher le sol exactement sur le rocher.
	const turns = Math.max(Math.floor(g.stride / TURN) + 1, Math.round((g.stride + left * usual) / TURN));
	return Math.max(usual * 0.6, Math.min(usual * 1.5, (turns * TURN - g.stride) / left));
};
/** Le grand saut : rocher de la dernière foulée, vitesses pour s'élancer et pour réussir. */
export const LEAP = { rock: EDGE - 110, dare: 330, clear: 400, height: 200 };
/** Entretenu par les appuis, le galop tient même si la vitesse baisse un peu entre deux foulées. */
export const galloping = (g: Game) =>
	g.vehicle === 'bear' &&
	g.phase === 'ride' &&
	!g.lake &&
	(g.gallop > 0.5 || (g.gallop > 0.1 && g.t - g.triedAt < BEAT.rest));

/** Fait avancer la foulée de la distance parcourue, et retient chaque choc au sol. */
function advanceStride(g: Game, dt: number, braking: boolean) {
	if (g.vehicle !== 'bear') return;
	g.gallop += (smooth((g.v - 190) / 110) - g.gallop) * Math.min(1, dt * 4);
	const before = Math.floor(g.stride / TURN);
	g.stride += g.lake && g.phase === 'ride' ? dt * 5 : g.v * dt * strideRate(g);
	if (Math.floor(g.stride / TURN) > before) {
		g.groundAt = g.t;
		g.groundX = g.x;
	}
	if (galloping(g) && !g.galloped) {
		g.galloped = true;
		g.events.push({ type: 'gallop' });
	}
	// À la nage, l'élan est mis de côté et retrouvé sur l'autre berge.
	if (g.lake) {
		g.triedAt += dt;
		g.beatAt += dt;
		return;
	}
	const fade = braking ? 0.5 : g.t - g.triedAt > BEAT.rest ? BEAT.fade : 0;
	g.drive = Math.max(0, g.drive - fade * dt);
}

/** Appui sur l'accélérateur, jugé d'après le choc le plus proche. Un seul essai par foulée. */
export function beat(g: Game, wide = false): 0 | 1 | 2 {
	if (!galloping(g) || g.stopped) return 0;
	const nearest = Math.round(g.stride / TURN);
	if (nearest <= g.judged) return 0;
	g.judged = nearest;
	g.triedAt = g.t;
	const seconds = Math.abs((g.stride - nearest * TURN) / (g.v * strideRate(g)) - BEAT.late);
	const ease = wide ? BEAT.wide : 1;
	const grade = seconds <= BEAT.perfect * ease ? 2 : seconds <= BEAT.good * ease ? 1 : 0;
	if (!grade) return 0;
	g.beatAt = g.t;
	g.beatGrade = grade;
	const contact = g.x - (g.stride - nearest * TURN) / strideRate(g);
	if (g.charging && Math.abs(contact - LEAP.rock) < 40) g.leapReady = true;
	g.drive = Math.min(1, g.drive + (grade === 2 ? BEAT.gain : BEAT.half));
	if (g.drive >= 1 && !g.unison) {
		g.unison = true;
		g.events.push({ type: 'unison' });
	}
	return grade;
}
/** Saut de l'ours : montée lourde, long sommet un peu ralenti, chute franche. */
function stepLeap(g: Game, dt: number, braking: boolean, pushing: boolean) {
	const p = Math.max(0, Math.min(1, (g.x - EDGE) / (LANDING - EDGE)));
	g.v = 600 - 230 * Math.sin(Math.PI * p);
	g.x = Math.min(LANDING, g.x + g.v * dt);
	// Les touches le penchent : sans effet sur l'arrivée, seulement sur l'allure.
	g.vy += ((braking ? -1 : pushing ? 1 : 0) - g.vy) * Math.min(1, dt * 4);
	// Les pattes s'étirent puis restent tendues ; en voyant le sol, il mouline, de moins en moins vite.
	const turned = g.stride % TURN;
	if (p < 0.66) g.stride += Math.min(dt * 5, (Math.PI - turned + TURN) % TURN);
	else g.stride += dt * 12 * smooth((p - 0.66) / 0.1) * (1 - smooth((p - 0.88) / 0.12));
	const q = (g.x - EDGE) / (LANDING - EDGE);
	g.y = groundY(EDGE) + (groundY(LANDING) - groundY(EDGE)) * q - LEAP.height * Math.sin(Math.PI * q ** 0.9);
	if (g.x >= LANDING) land(g, 'leap');
}
/** Trop court : il tombe dans la brume, la traverse à la nage, et l'air le soulève jusqu'à la rive. */
function stepSwim(g: Game, dt: number, braking: boolean, pushing: boolean) {
	const depth = FLIGHT.mist + SWIM - 8,
		wall = FAR - 80;
	if (!g.misted) {
		g.vy += 300 * dt;
		g.x += g.v * dt;
		g.y += g.vy * dt;
		if (g.y >= depth) {
			g.y = depth;
			g.vy = 0;
			g.misted = true;
			g.events.push({ type: 'splash' });
		}
		return;
	}
	if (g.x < wall) {
		const target = braking ? 90 : pushing ? 330 : 210;
		g.v += Math.max(-260 * dt, Math.min(150 * dt, target - g.v));
		g.x = Math.min(wall, g.x + g.v * dt);
		g.stride += dt * (3 + g.v / 60);
		return;
	}
	if (g.y > groundY(FAR) - 14) {
		g.v = 0;
		g.y -= 120 * dt;
		g.stride += dt * 3;
		return;
	}
	g.v = 130;
	g.x += g.v * dt;
	g.stride += dt * 5;
	if (g.x > FAR + 110) {
		g.y = groundY(g.x);
		land(g, 'swim');
	}
}
function land(g: Game, ending: Ending) {
	g.ending = ending;
	g.phase = 'shore';
	g.rest = SHOW;
	g.v = 0;
	g.vy = 0;
	g.groundAt = g.t;
	g.groundX = g.x;
	g.events.push({ type: 'shore' });
}
function stepEnding(g: Game, dt: number, braking: boolean, pushing: boolean, lifting: boolean) {
	if (g.phase === 'flight') stepFlight(g, dt, braking, pushing, lifting);
	else if (g.phase === 'leap') stepLeap(g, dt, braking, pushing);
	else if (g.phase === 'swim') stepSwim(g, dt, braking, pushing);
	else if (g.phase === 'shore') {
		g.rest -= dt;
		if (g.rest <= 0) {
			g.over = true;
			g.events.push({ type: 'end' });
		}
	}
}
/** Sentier et montagne : aucun croisement, aucune chute, et toujours une issue. */
function stepAlp(g: Game, last: number, dt: number) {
	const u = g.x - ALP.x,
		at = (mark: number) => last - ALP.x < mark && u >= mark;
	if (g.vehicle === 'bear' && at(GREED.sniff)) {
		g.craved = g.t;
		g.events.push({ type: 'sniff' });
	}
	if (g.vehicle !== 'bear' && at(WOODS.from - WOODS.near)) g.events.push({ type: 'woods' });
	// L'ours choisit pour nous : le sous-bois, et sa ruche.
	if (at(WOODS.from)) {
		g.woods = g.woodsPick || g.vehicle === 'bear';
		g.woodsPick = false;
	}
	if (g.vehicle === 'bear' && g.woods && u >= GREED.stop) {
		// Sous la ruche, il se dresse : on glisse de son dos, et l'on repartira sur le véhicule du dos.
		g.x = ALP.x + GREED.stop;
		g.thrown = g.t;
		g.previous = 'bear';
		g.vehicle = g.carried || 'mono';
		g.carried = '';
		g.changed = g.t;
		g.stopped = g.stoppedFor = GREED.fly + GREED.daze;
		g.stopKind = '';
		g.v = 0;
		g.drive = g.gallop = 0;
		g.charging = false;
		g.hive.mood = 'raided';
		g.hive.at = g.t;
		g.events.push({ type: 'thrown' }, { type: 'hive', mood: 'raided' });
		return;
	}
	if (at(WOODS.to)) g.woods = false;
	stepHive(g, dt, u, last - ALP.x);
	// Le tremplin envoie en l'air : un vrai vol, lent à retomber, qui se pose loin sur la piste haute.
	if (!g.cavern && !g.soaring && at(ALP.lip)) {
		g.soaring = true;
		g.y = alpGround(ALP.lip);
		g.vy = -g.v * ALP.kick;
	}
	if (g.soaring) {
		g.vy += ALP.gravity * dt;
		g.y += g.vy * dt;
		if (u > ALP.land && g.y >= alpGround(u)) {
			g.soaring = false;
			g.groundAt = g.t;
		} else if (u > ALP.lip && u < ALP.land && g.y >= cavernY(u)) {
			// Trop court : on retombe au fond de la crevasse, et l'on continue par la grotte.
			g.soaring = false;
			g.cavern = true;
		}
	}
	if (at(ALP.steps[3][1])) g.events.push({ type: 'cloud' });
	if (at(ALP.summit)) g.events.push({ type: 'summit' });
	// L'aigle perché sur le drapeau, même chose.
	meet(g, dt, 'eagle', u > ALP.summit - 120 && u < ALP.cable - 20, true);
	// Doucement dans la grotte de glace : le mot gravé devient lisible.
	if (!g.carved && g.cavern && Math.abs(u - SECRETS.carve) < 160 && g.v < SECRETS.read) {
		g.carved = true;
		g.events.push({ type: 'carved' });
	}
	if (at(ALP.cable)) g.events.push({ type: 'zip' });
	if (at(ALP.skis)) {
		g.carried = g.previous = g.vehicle;
		g.vehicle = 'ski';
		g.changed = g.t;
		g.events.push({ type: 'skis' });
	}
	if (at(ALP.fork - 900)) g.events.push({ type: 'grotto' });
	if (at(ALP.fork)) {
		g.cavern = g.dive || g.v < ALP.launch;
		// Sur la glace, l'élan repart de plus belle.
		if (g.cavern) g.v *= 1.2;
		g.dive = false;
		const place = bonusPlaces[g.cavern ? 1 : 0];
		g.places.push(place);
		g.events.push({ type: g.cavern ? 'cavern' : 'kicker' }, { type: 'place', place, vehicle: 'ski' });
	}
	// La neige s'arrête : on quitte les skis, le véhicule redescend du dos.
	if (at(ALP.thaw) && g.carried) {
		g.previous = g.vehicle;
		g.vehicle = g.carried;
		g.carried = '';
		g.changed = g.t;
		g.events.push({ type: 'home' });
	}
	if (u >= ALP.end) {
		shift(g, g.x - ALP.x - ALP.end + TRAIL.back);
		g.alp = g.climb = g.cavern = false;
		g.reach = Math.max(g.reach, g.x);
	}
}
/** Change d'abscisse sans que l'image saute : le décor suit `x + pan`. */
function shift(g: Game, x: number) {
	g.pan += g.x - x;
	g.x = x;
}
/** Freiner l'emporte sur accélérer ; sans action, on revient à l'allure normale. */
/**
 * Demi-tour : propre au monocycle, quand il veut. Seule limite, `floor` : l'endroit où il a été
 * pris, puis l'entrée ou la sortie de la dernière galerie, car un chemin choisi l'est pour de bon.
 */
/** Allure de la marche arrière dans la clairière. */
const GLADE = 110;
export const reversible = (g: Game) =>
	g.vehicle === 'mono' && g.floor !== 0 && g.phase === 'ride' && !g.stopped;
export function step(
	g: Game,
	dt: number,
	braking: boolean,
	pushing = false,
	lifting = false,
	reversing = false
) {
	if (g.over) return;
	g.t += dt;
	if (g.phase !== 'ride') {
		stepEnding(g, dt, braking, pushing, lifting);
		return;
	}
	const k = defaults,
		v = vehicles[g.vehicle];
	if (g.stopped > 0) {
		// Désarçonné par l'ours qui se dresse : on glisse en arrière avant de retomber, étourdi.
		const flown = (g.t - g.thrown) / GREED.fly;
		if (flown <= 1.05) g.x = ALP.x + GREED.stop + GREED.toss * smooth(flown);
		g.stopped -= dt;
		if (g.stopped <= 0) {
			g.stopped = 0;
			g.v = 40;
		}
		return;
	}
	const backward = reversing && reversible(g);
	if (backward) braking = pushing = false;
	// Poursuivi par les abeilles, on pédale à fond : impossible de freiner. Pas d'élan en plus : dans la
	// montée, la fuite ne doit pas valoir mieux que le passage au pas.
	if (chased(g)) {
		braking = false;
		pushing = true;
	}
	// L'ours qui a senti le miel n'écoute plus rien : il s'arrête, renifle, puis trotte vers la ruche.
	if (craving(g)) braking = pushing = false;
	const last = g.x,
		heading = g.v < 0,
		before = Math.max(g.alp ? 0 : g.x, g.reach),
		weather = weatherAt(g.x),
		wet = wetness(g),
		cable = onCable(g),
		open = sheltered(g) || wet > 0.5 ? 0 : 1 - (g.low ? smooth(valeDepth(g.x) / 120) : 0);
	if (!g.alp) announce(g);
	const wind = weather.wind * open,
		// En rythme, on ne garde pas la touche : l'appui réussi vaut accélération jusqu'au suivant.
		sprint = !braking && (pushing || (g.vehicle === 'bear' && g.t - g.triedAt < BEAT.rest));
	stepKite(g, dt, sprint, wind, weather.storm);
	if (g.stopped > 0) return;
	const head = Math.max(0, -wind) * (1 - v.wind),
		grip = 1 - weather.rain * open * (1 - v.grip);
	const c: Crossing | undefined = crossings[g.index];
	const slope = (riderY(g, g.x + 5) - riderY(g, g.x - 5)) / 10;
	g.boost = Math.max(0, g.boost - dt * 45);
	const pulled = g.kiteOpen;
	g.surge = Math.max(0, g.surge - dt);
	// À skis, la pente fait tout ; dans la montée, chacun grimpe à sa façon.
	const ascent = onClimb(g) ? (climbing[g.vehicle] ?? 1) : 0;
	const relief = Math.max(0.2, 1 + (g.vehicle === 'ski' ? ALP.relief : ascent ? 1.4 * ascent : k.relief) * slope);
	const gust = 1 + Math.max(0, wind) * 0.2 - head * (sprint ? 1 : 0.5);
	let target =
		k.cruise *
			(sprint ? 1 + (v.top - 1) * (1 - 0.7 * wet) : 1) *
			(1 + g.drive * BEAT.top) *
			(1 - 0.4 * wet) *
			gust *
			relief *
			(pulled ? (ascent ? 1.2 : k.pull) : 1) +
		g.boost;
	let gain = (sprint ? k.push * v.push : k.accel) * (1 - head) * (1 + g.drive * 2);
	if (g.surge > 0) {
		target = Math.max(target, g.surgeV);
		gain = 320;
	} else if (pulled) gain = ascent ? 130 : 220;
	if (g.vehicle === 'bear' && g.lake) target *= 0.75;
	if (ascent) target = Math.max(ALP.walk, target);
	// À skis, la neige glisse : on garde l'élan, et la glace de la grotte va plus vite encore.
	const skiing = g.vehicle === 'ski' && g.alp,
		icy = skiing && g.cavern;
	if (skiing) {
		target *= icy ? ALP.ice : ALP.glide;
		gain *= icy ? 3 : 1.6;
	}
	// Devant le panneau, le monocycle s'arrête vraiment. Une fois lu, freiner ne fait plus que ralentir :
	// on ne peut pas y rester bloqué.
	const atSign =
		g.vehicle === 'mono' && wet > 0.5 && Math.abs(g.x - SIGN.x) < SIGN.near && g.reading < SIGN.pause;
	if (braking) target = atSign || onBank(g) ? 0 : cable ? ZIP.slow : k.slow;
	if (braking && ascent) target = Math.min(target, ALP.walk + 10);
	// L'ours gourmand : arrêté le temps de renifler, puis au pas en arrivant sous la ruche.
	const halting = sniffing(g),
		left = ALP.x + GREED.stop - g.x,
		nearing = craving(g) && !halting && left < GREED.near;
	if (halting) target = 0;
	else if (nearing) target = Math.min(target, 25 + left * 0.6);
	if (backward) {
		// Au retour, même allure qu'à l'aller : pente et vent jouent dans l'autre sens. Dans la clairière,
		// il ralentit de lui-même, juste assez pour ne réveiller personne.
		const pace = k.cruise * (1 - 0.4 * wet) * (1 - k.relief * slope);
		const air = 1 + Math.max(0, -wind) * 0.2 - Math.max(0, wind) * (1 - v.wind) * 0.5;
		target = g.x <= g.floor ? 0 : g.grove ? -GLADE : -pace * air;
	}
	target = Math.min(target, icy ? ALP.top : 640);
	// Roue libre : sans freiner, l'élan ne se perd que lentement.
	let loss = backward
		? k.brake * v.brake
		: braking
			? k.brake * v.brake * grip * (1 - 0.4 * slope) * (1 + 1.5 * wet)
			: k.coast + 200 * wet;
	if (skiing && !braking) loss = icy ? 8 : 20;
	// En rythme, l'ours garde la vitesse acquise : la fin du vent ou une bosse ne la lui reprend pas.
	if (!braking && galloping(g) && g.t - g.triedAt < BEAT.rest) loss *= 1 - 0.95 * g.drive;
	// L'élan se perd vite dans un raidillon : c'est le replat qui permet de le reprendre.
	if (ascent && slope < 0) loss += 330 * ascent * -slope;
	if (halting || nearing) loss = Math.max(loss, GREED.brake);
	if (cable && !braking) {
		target = ZIP.max;
		gain = ZIP.rise + (sprint ? ZIP.push : 0);
	} else if (cable) loss = ZIP.brake;
	// Sur l'eau, l'élan ne peut que se perdre ; freiner fait couler tout de suite.
	const surfs = surfing(g);
	if (surfs && braking) g.surfTo = g.x;
	else if (surfs) {
		target = k.slow;
		loss = SURF.drag;
	}
	g.v += Math.max(-loss * dt, Math.min(gain * dt, target - g.v));
	g.x += g.v * dt;
	g.spin += g.v * dt;
	advanceStride(g, dt, braking);
	if (g.alp) {
		stepAlp(g, last, dt);
		return;
	}
	if (!g.forked && g.x > TRAIL.near && canClimb(g)) {
		g.forked = true;
		g.events.push({ type: 'fork' });
	}
	if (g.valley && last < VALE.from && g.x >= VALE.from) {
		g.low = true;
		g.valley = false;
	}
	if (g.low && g.x >= VALE.to) g.low = false;
	if (g.climb && last < TRAIL.from && g.x >= TRAIL.from) {
		g.alp = true;
		shift(g, g.x - TRAIL.from + ALP.x);
		g.events.push({ type: 'trail' });
		return;
	}
	// Dans la clairière, la limite est le fond du bois.
	if (g.v < 0 && g.x < g.floor) {
		g.x = g.floor;
		g.v = 0;
	}
	// On peut le relire en revenant, une fois qu'on s'en est éloigné.
	if (Math.abs(g.x - SIGN.x) > SIGN.near + 40) g.reading = 0;
	// Un demi-tour devant lui suffit aussi : en se retournant, on s'arrête forcément un instant.
	if (atSign && g.reading < 0.5 && heading !== g.v < 0) {
		g.reading = SIGN.pause;
		g.events.push({ type: 'sign' });
	} else if (atSign && braking && Math.abs(g.v) < 14) {
		const before = g.reading;
		g.reading += dt;
		if (before < 0.5 && g.reading >= 0.5) g.events.push({ type: 'sign' });
	}
	if (!g.grove && g.floor && g.v < 0 && g.x <= GROVE.door) {
		g.grove = true;
		g.x = GROVE.to - 20;
		g.floor = GROVE.from;
		g.doorAt = g.t;
		g.events.push({ type: 'grove' });
		return;
	}
	if (g.grove) {
		if (g.vehicle !== 'bear' && g.x <= GROVE.bear + 60) {
			g.previous = g.vehicle;
			// Le monocycle part sanglé dans le dos : il servira si l'ours nous lâche.
			g.carried = g.vehicle;
			g.vehicle = 'bear';
			g.changed = g.t;
			g.x = GROVE.bear;
			g.v = 0;
			g.floor = 0;
			g.events.push({ type: 'mount' });
		}
		if (g.x >= GROVE.to) {
			g.grove = false;
			g.x = GROVE.door + 20;
			g.floor = g.vehicle === 'bear' ? 0 : GROVE.door - 10;
			g.doorAt = g.t;
			g.events.push({ type: 'leave' });
		}
		return;
	}
	g.reach = Math.max(g.reach, g.x);
	// Avec le jetpack, on décolle sans s'arrêter ; sinon on s'arrête toujours avant le vide.
	const safe = Math.sqrt(Math.max(0, 320 * (EDGE - g.x))) + 12;
	// Lancé en rythme, l'ours ne s'arrête plus : le vide est pour lui une foulée comme une autre.
	const dares = !braking && galloping(g) && g.v >= LEAP.dare && g.t - g.triedAt < BEAT.rest;
	if (dares && !g.charging && (g.v > safe || g.x > EDGE - 560) && g.x > EDGE - 900) {
		g.charging = true;
		g.events.push({ type: 'charging' });
	}
	// Freiner tôt annule l'élan ; trop près du bord, il est trop tard pour s'arrêter.
	if (g.charging && braking && g.x < EDGE - 420) g.charging = false;
	// Seul l'ours s'arrête au bord : les autres s'élancent, avec le jetpack ou le deltaplane.
	if (g.vehicle === 'bear' && !g.hasJet && !g.charging) g.v = Math.min(g.v, safe);
	if (g.x >= EDGE) {
		g.x = EDGE;
		g.surge = 0;
		g.kiteOpen = false;
		if (g.charging && g.leapReady && g.v >= LEAP.clear) {
			g.phase = 'leap';
			g.leapV = g.v;
			g.y = groundY(g.x);
			g.events.push({ type: 'leap' });
		} else if (g.charging) {
			g.phase = 'swim';
			g.y = groundY(g.x);
			g.vy = -170;
			g.v = Math.min(g.v, 420);
			g.events.push({ type: 'short' });
		} else if (g.hasJet) {
			g.phase = 'flight';
			g.previous = g.vehicle;
			g.vehicle = 'jet';
			g.changed = g.t;
			g.y = groundY(g.x);
			g.vy = -150;
			g.events.push({ type: 'flight' });
		} else {
			g.phase = 'flight';
			g.previous = g.vehicle;
			g.vehicle = 'glider';
			g.changed = g.t;
			g.y = groundY(g.x);
			g.v = Math.max(150, Math.min(g.v, 330));
			g.vy = -90;
			g.events.push({ type: 'glide' });
		}
		return;
	}
	if (inLake(g.x) !== g.lake) {
		g.lake = inLake(g.x);
		const reach = g.vehicle === 'skate' ? Math.min(SURF.max, (g.v - SURF.from) * SURF.stretch) : 0;
		g.surfTo = g.lake && reach > 0 ? g.x + reach : 0;
		if (g.lake)
			g.events.push({
				type: g.vehicle === 'hover' ? 'skim' : g.vehicle === 'bear' ? 'swim' : g.surfTo ? 'surf' : 'dive'
			});
	}
	if (surfs && !surfing(g) && g.lake) g.events.push({ type: 'dive' });
	if (!c) return;
	const at = (local: number) => before < c.x + local && g.x >= c.x + local;
	/** Passage vers l'avant, même si l'endroit a déjà été vu avant un demi-tour. */
	const cross = (local: number) => last < c.x + local && g.x >= c.x + local;
	// Demi-tour jusque dans le croisement précédent.
	const earlier: Crossing | undefined = crossings[g.index - 1];
	if (g.v < 0 && !g.path && earlier && g.x < earlier.x + LENGTH) {
		g.index -= 1;
		g.pick = 0;
		return;
	}
	if (!g.path)
		for (const path of [2, 1] as const)
			if (g.pick === path && cross(shapes[path].from)) {
				g.path = path;
				g.pick = 0;
				// Dans la galerie, tout est à découvrir, même si l'on était allé plus loin en surface.
				g.reach = g.x;
				if (g.floor) g.floor = g.x;
			}
	const data = c.paths[g.path],
		s = shapes[g.path];
	if (inCave(g)) {
		stepCave(g, dt, last, sprint);
		if (g.stopped > 0) return;
	}
	if (data.hazard && at(s.hazard)) {
		const now = vehicles[g.vehicle];
		if (now.good.includes(data.hazard)) {
			if (!braking && g.v > 130) {
				g.boost = 55;
				g.jumped = g.t;
				g.events.push({ type: 'stylish', hazard: data.hazard });
			}
		} else if (now.bad.includes(data.hazard)) {
			if (g.v > k.safe) {
				fall(g, data.hazard);
				g.events.push({ type: 'mishap', hazard: data.hazard });
			} else g.events.push({ type: 'careful', hazard: data.hazard });
		}
	}
	if (at(s.object) && g.vehicle === 'bear') {
		// Il enjambe l'objet : le lieu est découvert, et l'on reste sur son dos.
		g.places.push(data.place);
		g.events.push({ type: 'place', place: data.place, vehicle: 'bear' });
	} else if (at(s.object)) {
		g.previous = g.vehicle;
		g.vehicle = data.vehicle;
		g.changed = g.t;
		// Pris en surface au premier croisement, il peut revenir jusqu'à l'arbre du début.
		g.floor = data.vehicle !== 'mono' ? 0 : g.index === 0 ? GROVE.door - 10 : g.x;
		g.places.push(data.place);
		g.taken.push(data.place);
		g.events.push({ type: 'place', place: data.place, vehicle: data.vehicle });
	}
	if (data.extra && at(s.extra) && !owns(g, data.extra)) {
		if (data.extra === 'jet') g.hasJet = true;
		else g.hasKite = true;
		g.events.push({ type: data.extra });
	}
	const local = g.x - c.x;
	if (cross(s.to) || cross(LENGTH)) {
		if (g.path && g.floor) g.floor = g.x;
		g.path = 0;
		if (local >= LENGTH) {
			g.index += 1;
			g.pick = 0;
		}
	}
}
