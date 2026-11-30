/**
 * Règles de « La balade » : aucun accès au DOM ni au dessin, pour pouvoir les simuler hors du
 * navigateur. L'état est un objet simple, modifié par `step` ; `events` liste ce qui vient de
 * se passer, à lire puis vider par l'appelant.
 */

export type VehicleId = 'start' | 'mono' | 'hover' | 'skate' | 'vtt' | 'route' | 'scoot' | 'jet' | 'bear';
export type Hazard = 'tronc' | 'verre';
export type Extra = 'kite' | 'jet';
/** 0 : surface, 1 : galerie courte, 2 : galerie profonde. */
export type PathIndex = 0 | 1 | 2;
export type AnimalState = 'asleep' | 'alert' | 'met' | 'fled';
/** `leap` : saut de l'ours ; `swim` : il a sauté trop court et nage dans la brume. */
export type Phase = 'ride' | 'flight' | 'stars' | 'leap' | 'swim' | 'camp' | 'shore';
export type Ending = '' | 'jet' | 'stars' | 'leap' | 'swim';

export type GameEvent =
	| { type: 'place'; place: string; vehicle: VehicleId }
	| { type: 'stylish' | 'careful' | 'mishap'; hazard: Hazard }
	| { type: 'met' | 'fled' | 'back'; meet: string }
	| { type: 'kite' | 'jet' | 'open' | 'surge' | 'charge' | 'crackle' | 'struck' }
	| { type: 'headwind' | 'tailwind' | 'rain' | 'storm' | 'clear' }
	| { type: 'gallop' | 'unison' | 'charging' | 'leap' | 'short' | 'splash' }
	| { type: 'sign' }
	| { type: 'grove' | 'leave' | 'mount' | 'snore' | 'swim' }
	| { type: 'skim' | 'surf' | 'dive' | 'zip' | 'mist' }
	| { type: 'road' | 'flight' | 'camp' | 'shore' | 'end' };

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
	zone: number;
	hazard: number;
};

export type PathData = {
	vehicle: VehicleId;
	place: string;
	meet: string;
	hazard?: Hazard;
	extra?: Extra;
	zone?: number;
	zip?: boolean;
};

export type Crossing = { x: number; paths: readonly [PathData, PathData, PathData] };

export type Game = {
	phase: Phase;
	ending: Ending;
	/** Temps écoulé, en secondes. */
	t: number;
	x: number;
	v: number;
	/** Altitude et vitesse verticale, en vol ou sur la route d'étoiles. */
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
	stopKind: Hazard | 'foudre' | '';
	places: string[];
	/** Lieux dont l'objet a été ramassé : il ne réapparaît pas après un demi-tour. */
	taken: string[];
	/** Temps passé arrêté devant le panneau du lac, en secondes ; oublié en s'éloignant. */
	reading: number;
	meets: string[];
	animal: AnimalState;
	hasStars: boolean;
	hasKite: boolean;
	hasJet: boolean;
	raised: boolean;
	lake: boolean;
	/** Abscisse où le skateboard lancé sur le lac commence à couler ; 0 s'il ne surfe pas. */
	surfTo: number;
	/** Point le plus loin atteint : en reculant, rien de déjà passé ne se redéclenche. */
	reach: number;
	/** Limite de la marche arrière du monocycle ; 0 s'il ne peut pas reculer. */
	floor: number;
	/** L'animal enfui est revenu : une seconde rencontre est possible. */
	retry: boolean;
	/** Dans la clairière secrète, et instant du dernier passage par l'arbre. */
	grove: boolean;
	doorAt: number;
	/** Animaux du carnet : assez nombreux, ils réveillent l'ours. */
	friends: number;
	snored: boolean;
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
	calm: 85,
	calmMono: 110,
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
	{ from: 0, to: LENGTH, ramp: 1, depth: 0, object: 760, extra: 0, zone: 1150, hazard: 0 },
	{ from: 442, to: 1502, ramp: 400, depth: 85, object: 592, extra: 760, zone: 950, hazard: 537 },
	{ from: 0, to: LENGTH, ramp: 560, depth: 170, object: 150, extra: 420, zone: 1000, hazard: 95 }
];
export const crossings: readonly Crossing[] = [
	{
		x: 760,
		paths: [
			{ vehicle: 'mono', place: 'Muret de pierre', meet: 'Renard' },
			{ vehicle: 'hover', place: 'Rivière souterraine', meet: 'Loutre' },
			{ vehicle: 'skate', place: 'Grande conduite', meet: 'Lucioles' }
		]
	},
	{
		x: 760 + LENGTH + 1860,
		paths: [
			{ vehicle: 'vtt', place: 'Forêt', meet: 'Cerf' },
			{ vehicle: 'route', place: 'Village troglodyte', meet: 'Chat', hazard: 'tronc', extra: 'kite' },
			{ vehicle: 'scoot', place: 'Grotte claire', meet: 'Chauve-souris', hazard: 'verre' }
		]
	},
	// Après le croisement 2 : grande plaine (vent arrière). Après le 3 : plaine d'orage, puis le 4.
	{
		x: 10360,
		paths: [
			{ vehicle: 'skate', place: 'Port', meet: 'Héron', zone: 1300, zip: true },
			{ vehicle: 'mono', place: 'Racines géantes', meet: 'Hérisson', hazard: 'tronc' },
			{ vehicle: 'hover', place: 'Lac de cristal', meet: 'Salamandre', extra: 'kite' }
		]
	},
	{
		x: 15500,
		paths: [
			{ vehicle: 'vtt', place: 'Crête aux étoiles', meet: 'Chouette' },
			{ vehicle: 'route', place: 'Vieux tunnel', meet: 'Blaireau' },
			{ vehicle: 'scoot', place: 'Sous-bois de fougères', meet: 'Taupe', extra: 'jet' }
		]
	}
];
// Au bout : la falaise, puis l'autre rive.
export const CLIFF = crossings[3].x + LENGTH + 900,
	FAR = CLIFF + 2400;
export const EDGE = CLIFF - 130,
	LANDING = FAR + 260;
// Foudre : secondes de cerf-volant ouvert sous l'orage, comptées à partir de `wait`.
export const CHARGE = { wait: 0.8, crackle: 0.5, daring: 1.4, strike: 2, rest: 6 };
export const smooth = (t: number) => {
	t = Math.max(0, Math.min(1, t));
	return t * t * (3 - 2 * t);
};
export const groundY = (x: number) => 265 + 16 * Math.sin(x / 430);
export const depthAt = (path: PathIndex, local: number) => {
	const s = shapes[path];
	return s.depth * smooth((local - s.from) / s.ramp) * smooth((s.to - local) / s.ramp);
};
// Lac entre les croisements 1 et 2 : l'hoverboard le survole, les autres roulent au fond.
export const LAKE = { from: 2860, to: 3860, depth: 150, ramp: 400, level: 276 };
export const inLake = (x: number) => x > LAKE.from && x < LAKE.to;
export const bedY = (x: number) =>
	groundY(x) + LAKE.depth * smooth((x - LAKE.from) / LAKE.ramp) * smooth((LAKE.to - x) / LAKE.ramp);
// Tyrolienne du Port : ponton de `pier` à `from`, câble de `from` à `to` (abscisses locales).
export const ZIP = { pier: 800, from: 980, to: 1600, lift: 70, rise: 60, push: 15, brake: 120, max: 330 };
function zipLift(local: number) {
	if (local <= ZIP.pier || local >= ZIP.to) return 0;
	if (local < ZIP.from) return ZIP.lift * smooth((local - ZIP.pier) / (ZIP.from - ZIP.pier));
	const t = (local - ZIP.from) / (ZIP.to - ZIP.from);
	return Math.max(0, ZIP.lift * (1 - t) - 14 * Math.sin(Math.PI * t));
}
export function pathY(crossing: Crossing | undefined, path: PathIndex, x: number) {
	if (crossing && path) return groundY(x) + depthAt(path, x - crossing.x);
	return bedY(x) - (crossing?.paths[0].zip ? zipLift(x - crossing.x) : 0);
}
/** Surf : à partir de la vitesse `from`, chaque unité en plus prolonge la glisse de `stretch`. */
const SURF = { from: 195, stretch: 3.5, max: 350, sink: 320, drag: 55 };
export const surfing = (g: Game) => g.surfTo > 0 && g.lake && g.x < g.surfTo;
/** Hauteur du cycliste : surface du lac en hoverboard, câble seulement si on y est monté. */
export function riderY(g: Game, x: number) {
	const c: Crossing | undefined = crossings[g.index];
	if (g.path) return pathY(c, g.path, x);
	const y = g.raised ? pathY(c, 0, x) : bedY(x);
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
export const onCable = (g: Game) => g.raised && g.x - crossings[g.index].x >= ZIP.from;
const band = (x: number, from: number, to: number, ramp = 300) =>
	smooth((x - from) / ramp) * smooth((to - x) / ramp);
/** Météo en surface : vent de -1 (face) à 1 (dos), pluie et orage de 0 à 1. */
export function weatherAt(x: number) {
	return {
		wind: band(x, 6504, 10004) + band(x, 12300, 15500) - band(x, 2960, 6400),
		rain: band(x, 9900, 17400, 500),
		storm: band(x, 12100, 17100)
	};
}
export const sheltered = (g: Game) => g.path > 0 && depthAt(g.path, g.x - crossings[g.index].x) > 40;
export function createGame(hasStars = false, friends = 0): Game {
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
		places: [],
		taken: [],
		reading: 0,
		meets: [],
		animal: 'asleep',
		hasStars,
		hasKite: false,
		hasJet: false,
		raised: false,
		lake: false,
		surfTo: 0,
		reach: 120,
		floor: 0,
		retry: false,
		grove: false,
		doorAt: -9,
		friends,
		snored: false,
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
/** Galerie que « Descendre » viserait, ou 0. */
/** Un chemin choisi l'est pour de bon : en revenant, les autres galeries restent fermées. */
const chosen = (g: Game, c: Crossing) => c.paths.some((p) => g.places.includes(p.place));
export function nextPath(g: Game): PathIndex {
	const c: Crossing | undefined = crossings[g.index];
	if (!c || g.path || g.vehicle === 'bear' || chosen(g, c)) return 0;
	const local = g.x - c.x;
	return local < -700 ? 0 : local < 0 ? 2 : local < shapes[1].from ? 1 : 0;
}
function canPick(g: Game, path: PathIndex) {
	const c: Crossing | undefined = crossings[g.index];
	return (
		!!c &&
		!g.path &&
		g.vehicle !== 'bear' &&
		!chosen(g, c) &&
		g.x - c.x > -700 &&
		g.x - c.x < shapes[path].from
	);
}
/** Réserve une galerie (la prochaine par défaut), ou annule la réservation. */
export function choose(g: Game, path?: PathIndex) {
	if (g.pick && path === undefined) g.pick = 0;
	else {
		const wanted = path ?? nextPath(g);
		if (wanted && canPick(g, wanted)) g.pick = g.pick === wanted ? 0 : wanted;
	}
}
/** Mésaventure : de 1 à 2,5 s selon la vitesse. */
function fall(g: Game, kind: Hazard | 'foudre') {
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
/** Forme d'un chemin, avec l'emplacement de rencontre propre à un lieu s'il en a un. */
export const shapeOf = (c: Crossing, k: PathIndex): Shape =>
	c.paths[k].zone ? { ...shapes[k], zone: c.paths[k].zone } : shapes[k];
/** Le cerf-volant et le jetpack s'ajoutent au véhicule et restent sur le dos. */
export const owns = (g: Game, extra: Extra) => (extra === 'jet' ? g.hasJet : g.hasKite);
/** Tracé de la route d'étoiles, de la falaise à l'autre rive. */
export function arcY(x: number) {
	const p = Math.max(0, Math.min(1, (x - EDGE) / (LANDING - EDGE)));
	return groundY(EDGE) + (groundY(LANDING) - groundY(EDGE)) * p - 165 * Math.sin(Math.PI * p);
}
/**
 * Passage secret : un arbre devant lequel on passe au début, creux quand on y revient en monocycle.
 * La clairière se trouve à gauche du départ, hors de vue ; on y entre par la droite.
 */
export const GROVE = { door: 330, from: -1760, to: -360, first: -540, gap: 92, bear: -1680, wake: 6 };
/** Profondeur de l'ours à la nage : ses pattes sont dans l'eau, le cycliste reste au sec. */
const SWIM = 52;
/** Petit panneau au fond du lac : on le lit en s'arrêtant ou en se retournant devant, en monocycle seulement. */
export const SIGN = { x: 3400, near: 75, pause: 2.6, text: 'Un arbre peut cacher une forêt…' };
/** Place d'un animal dans la clairière, dans l'ordre du carnet. */
export const groveSpot = (index: number) => GROVE.first - index * GROVE.gap;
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
/** Vol libre : ↑ monte, → avance plus vite, ← ralentit. Rien n'est automatique, sauf les filets. */
function stepFlight(g: Game, dt: number, braking: boolean, pushing: boolean, lifting: boolean) {
	const f = FLIGHT,
		past = g.x > FAR + 250;
	g.lifting = lifting && !past;
	// Passé le rivage, l'élan retombe pour se poser près du phare.
	const target = braking || past ? f.slow : pushing ? f.fast : f.cruise;
	g.v += Math.max(-170 * dt, Math.min(170 * dt, target - g.v));
	g.vy = Math.max(-f.climb, Math.min(f.sink, g.vy + (g.lifting ? -f.lift : f.gravity) * dt));
	g.x += g.v * dt;
	g.y += g.vy * dt;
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
		g.ending = 'jet';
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
	else if (g.phase === 'stars') {
		const target = braking ? defaults.slow : defaults.cruise * (pushing ? vehicles[g.vehicle].top : 1);
		g.v += Math.max(-120 * dt, Math.min(120 * dt, target - g.v));
		// L'arrivée ralentit toute seule.
		g.v = Math.min(g.v, 70 + Math.sqrt(Math.max(0, 260 * (LANDING - g.x))));
		g.x = Math.min(LANDING, g.x + g.v * dt);
		g.spin += g.v * dt;
		advanceStride(g, dt, braking);
		g.y = arcY(g.x);
		if (g.x >= LANDING) {
			g.ending = 'stars';
			g.phase = 'shore';
			g.rest = SHOW;
			g.v = 0;
			g.events.push({ type: 'shore' });
		}
	} else if (g.phase === 'camp' || g.phase === 'shore') {
		g.rest -= dt;
		if (g.rest <= 0) {
			g.over = true;
			g.events.push({ type: 'end' });
		}
	}
}
/** Freiner l'emporte sur accélérer ; sans action, on revient à l'allure normale. */
/**
 * Demi-tour : propre au monocycle, quand il veut. Seule limite, `floor` : l'endroit où il a été
 * pris, puis l'entrée ou la sortie de la dernière galerie, car un chemin choisi l'est pour de bon.
 */
const REVERSE = { glade: 110, comeback: 60 };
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
		g.stopped -= dt;
		if (g.stopped <= 0) {
			g.stopped = 0;
			g.v = 40;
		}
		return;
	}
	const backward = reversing && reversible(g);
	if (backward) braking = pushing = false;
	const last = g.x,
		heading = g.v < 0,
		before = Math.max(g.x, g.reach),
		weather = weatherAt(g.x),
		wet = wetness(g),
		cable = onCable(g),
		open = sheltered(g) || wet > 0.5 ? 0 : 1;
	announce(g);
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
	const gust = 1 + Math.max(0, wind) * 0.2 - head * (sprint ? 1 : 0.5);
	let target =
		k.cruise *
			(sprint ? 1 + (v.top - 1) * (1 - 0.7 * wet) : 1) *
			(1 + g.drive * BEAT.top) *
			(1 - 0.4 * wet) *
			gust *
			(1 + k.relief * slope) *
			(pulled ? k.pull : 1) +
		g.boost;
	let gain = (sprint ? k.push * v.push : k.accel) * (1 - head) * (1 + g.drive * 2);
	if (g.surge > 0) {
		target = Math.max(target, g.surgeV);
		gain = 320;
	} else if (pulled) gain = 220;
	if (g.vehicle === 'bear' && g.lake) target *= 0.75;
	// Devant le panneau, le monocycle s'arrête vraiment. Une fois lu, freiner ne fait plus que ralentir :
	// on ne peut pas y rester bloqué.
	const atSign =
		g.vehicle === 'mono' && wet > 0.5 && Math.abs(g.x - SIGN.x) < SIGN.near && g.reading < SIGN.pause;
	if (braking) target = atSign ? 0 : k.slow;
	if (backward) {
		// Au retour, même allure qu'à l'aller : pente et vent jouent dans l'autre sens. Dans la clairière,
		// il ralentit de lui-même, juste assez pour ne réveiller personne.
		const pace = k.cruise * (1 - 0.4 * wet) * (1 - k.relief * slope);
		const air = 1 + Math.max(0, -wind) * 0.2 - Math.max(0, wind) * (1 - v.wind) * 0.5;
		target = g.x <= g.floor ? 0 : g.grove ? -REVERSE.glade : -pace * air;
	}
	target = Math.min(target, 640);
	// Roue libre : sans freiner, l'élan ne se perd que lentement.
	let loss = backward
		? k.brake * v.brake
		: braking
			? k.brake * v.brake * grip * (1 - 0.4 * slope) * (1 + 1.5 * wet)
			: k.coast + 200 * wet;
	// En rythme, l'ours garde la vitesse acquise : la fin du vent ou une bosse ne la lui reprend pas.
	if (!braking && galloping(g) && g.t - g.triedAt < BEAT.rest) loss *= 1 - 0.95 * g.drive;
	if (cable && !braking) {
		target = Math.max(g.v, ZIP.max);
		gain = ZIP.rise + (sprint ? ZIP.push : 0);
	} else if (cable) loss = ZIP.brake * (1 - 0.3 * weather.rain);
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
			if (g.friends >= GROVE.wake) {
				g.previous = g.vehicle;
				g.vehicle = 'bear';
				g.changed = g.t;
				g.x = GROVE.bear;
				g.v = 0;
				g.floor = 0;
				g.events.push({ type: 'mount' });
			} else if (!g.snored) {
				g.snored = true;
				g.events.push({ type: 'snore' });
			}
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
	if (!g.hasJet && !g.hasStars && !g.charging) g.v = Math.min(g.v, safe);
	if (g.x >= EDGE) {
		g.x = EDGE;
		g.surge = 0;
		g.kiteOpen = false;
		if (g.charging && g.leapReady && g.v >= LEAP.clear) {
			g.phase = 'leap';
			g.leapV = g.v;
			g.y = groundY(g.x);
			g.events.push({ type: 'leap' });
		} else if (g.charging && !g.hasStars) {
			g.phase = 'swim';
			g.y = groundY(g.x);
			g.vy = -170;
			g.v = Math.min(g.v, 420);
			g.events.push({ type: 'short' });
		} else if (g.hasStars) {
			g.phase = 'stars';
			g.y = groundY(g.x);
			g.events.push({ type: 'road' });
		} else if (g.hasJet) {
			g.phase = 'flight';
			g.previous = g.vehicle;
			g.vehicle = 'jet';
			g.changed = g.t;
			g.y = groundY(g.x);
			g.vy = -150;
			g.events.push({ type: 'flight' });
		} else {
			g.v = 0;
			g.phase = 'camp';
			g.rest = 5.5;
			g.events.push({ type: 'camp' });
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
	// Demi-tour jusque dans le croisement précédent : on y retrouve son animal.
	const earlier: Crossing | undefined = crossings[g.index - 1];
	if (g.v < 0 && !g.path && earlier && g.x < earlier.x + LENGTH) {
		const { place, meet } = earlier.paths[0];
		g.index -= 1;
		g.pick = 0;
		g.animal = !g.places.includes(place) ? 'asleep' : g.meets.includes(meet) ? 'met' : 'fled';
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
		s = shapeOf(c, g.path);
	if (data.zip && g.vehicle !== 'bear' && at(ZIP.pier)) g.raised = true;
	if (g.raised && at(ZIP.from)) g.events.push({ type: 'zip' });
	if (g.raised && at(ZIP.to)) {
		g.raised = false;
		g.v = Math.min(g.v, 300);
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
		g.animal = 'asleep';
		g.places.push(data.place);
		g.events.push({ type: 'place', place: data.place, vehicle: 'bear' });
	} else if (at(s.object)) {
		g.previous = g.vehicle;
		g.vehicle = data.vehicle;
		g.changed = g.t;
		g.animal = 'asleep';
		// Pris en surface au premier croisement, il peut revenir jusqu'à l'arbre du début.
		g.floor = data.vehicle !== 'mono' ? 0 : g.index === 0 ? GROVE.door - 10 : g.x;
		g.retry = false;
		g.places.push(data.place);
		g.taken.push(data.place);
		g.events.push({ type: 'place', place: data.place, vehicle: data.vehicle });
	}
	if (data.extra && at(s.extra) && !owns(g, data.extra)) {
		if (data.extra === 'jet') g.hasJet = true;
		else g.hasKite = true;
		g.events.push({ type: data.extra });
	}
	const local = g.x - c.x,
		// Les animaux connaissent l'ours : ils ne le fuient pas.
		limit = g.vehicle === 'bear' ? Infinity : g.vehicle === 'mono' ? k.calmMono : k.calm;
	if (local >= s.zone && local < s.zone + 100 && g.animal !== 'fled' && g.animal !== 'met')
		g.animal = g.v > limit ? 'alert' : 'asleep';
	// Reculer assez loin laisse à l'animal enfui le temps de revenir se coucher.
	if (g.animal === 'fled' && g.floor && local < s.zone - REVERSE.comeback) {
		g.animal = 'asleep';
		g.retry = true;
		g.events.push({ type: 'back', meet: data.meet });
	}
	const again = g.retry && last < c.x + s.zone + 100 && g.x >= c.x + s.zone + 100;
	if (at(s.zone + 100) || again) {
		g.retry = false;
		if (g.v <= limit) {
			g.animal = 'met';
			g.meets.push(data.meet);
			g.events.push({ type: 'met', meet: data.meet });
		} else {
			g.animal = 'fled';
			g.events.push({ type: 'fled', meet: data.meet });
		}
	}
	if (cross(s.to) || cross(LENGTH)) {
		if (g.path && g.floor) g.floor = g.x;
		g.path = 0;
		if (local >= LENGTH) {
			g.index += 1;
			g.pick = 0;
			g.animal = 'asleep';
		}
	}
}
