/**
 * Dessin de « La balade » sur un canvas 2D : lit l'état du jeu sans jamais le modifier. Les
 * couleurs reprennent la palette de jour et de nuit du paysage d'accueil (`--scene-*`), mais la
 * lumière suit l'avancée du voyage et non le thème du site.
 */
import {
	ALP,
	CAVE,
	CHARGE,
	CLIFF,
	EDGE,
	FAR,
	VALE,
	FLIGHT,
	GREED,
	GROVE,
	HIVE,
	WOODS,
	LAKE,
	LEAP,
	RING,
	SECRETS,
	RINGS,
	LANDING,
	SHOW,
	SIGN,
	TARGET,
	WORD,
	TRAIL,
	alpBase,
	alpGround,
	altitude,
	plainY,
	valeY,
	valeDepth,
	bedY,
	createGame,
	crossings,
	defaults,
	depthAt,
	galloping,
	groundY,
	inCave,
	inLake,
	noise,
	cavernY,
	craving,
	sniffing,
	onCable,
	onFoot,
	overCrevasse,
	owns,
	pathY,
	riderY,
	shapes,
	sheltered,
	smooth,
	surfing,
	weatherAt,
	wetness,
	woodsY,
	type Crossing,
	type Game,
	type PathIndex,
	type VehicleId
} from './rules.js';

type Point = readonly [number, number];

/** État affiché : `reduced` fige les mouvements d'ambiance, sans effet sur les règles. */
export type Frame = {
	game: Game;
	braking: boolean;
	pushing: boolean;
	running: boolean;
	reduced: boolean;
};

const day: Palette = {
	top: '#eee9ec',
	low: '#d4e9ea',
	far: '#bcdada',
	mid: '#93c9bd',
	near: '#62ab97',
	ground: '#8a7468',
	cave: '#c9b8aa',
	road: '#39304a',
	rider: '#39304a',
	bike: '#202030',
	helmet: '#1d7383',
	tree: '#3f8f78'
};
const night: Palette = {
	top: '#0f1823',
	low: '#0d2036',
	far: '#163a5c',
	mid: '#10304e',
	near: '#0b2540',
	ground: '#0f0f14',
	cave: '#26313d',
	road: '#aacccc',
	rider: '#d0d0d0',
	bike: '#aacccc',
	helmet: '#aacccc',
	tree: '#0d3838'
};
type Palette = Record<
	'top' | 'low' | 'far' | 'mid' | 'near' | 'ground' | 'cave' | 'road' | 'rider' | 'bike' | 'helmet' | 'tree',
	string
>;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number) =>
	`rgb(${rgb(a)
		.map((n, i) => Math.round(n + (rgb(b)[i] - n) * t))
		.join(' ')})`;
const blend = (t: number): Palette => ({
	top: mix(day.top, night.top, t),
	low: mix(day.low, night.low, t),
	far: mix(day.far, night.far, t),
	mid: mix(day.mid, night.mid, t),
	near: mix(day.near, night.near, t),
	ground: mix(day.ground, night.ground, t),
	cave: mix(day.cave, night.cave, t),
	road: mix(day.road, night.road, t),
	rider: mix(day.rider, night.rider, t),
	bike: mix(day.bike, night.bike, t),
	helmet: mix(day.helmet, night.helmet, t),
	tree: mix(day.tree, night.tree, t)
});
/** Couleurs de l'arc-en-ciel de la cascade, de l'extérieur vers l'intérieur. */
const RAINBOW = ['#e8505b', '#f29b4a', '#f4d35e', '#6fcf86', '#4fa9e0', '#6c6fd6', '#a86ad0'];
/** Coucher du soleil, après l'orage : il commence à `from` et finit `span` plus loin, juste avant la falaise. */
const SUNSET = { from: 17500, span: 700 };
const sparks = ['#f2b45a', '#ff8a9a', '#8fe3ff', '#9be3b4', '#fcf7f8'];

/** Rafale : un trait effilé qui file le long d'une courbe, parfois terminé par une boucle. */
type Gust = {
	at: number;
	life: number;
	x: number;
	/** Hauteur au-dessus du sol. */
	up: number;
	length: number;
	way: number;
	wave: number;
	curl: number;
	force: number;
	leaf: boolean;
};

/** Écart entre les deux points d'appui au sol ; nul pour une seule roue. */
const wheelbase: Record<VehicleId, number> = {
	start: 40,
	mono: 0,
	hover: 50,
	skate: 26,
	vtt: 40,
	route: 40,
	scoot: 42,
	jet: 0,
	ski: 0,
	glider: 0,
	bear: 110
};

/** Profondeur où une galerie se couvre : la voûte commence là, assez haut pour passer dessous. */
const COVER = 80;
/** Amplitude des vagues à la surface du lac. */
const WAVE = 2.5;
/** Éclats de verre sur la route : abscisse, hauteur, demi-largeur à la base, penchant de la pointe. */
const GLASS: readonly [number, number, number, number][] = [
	[-14, 6, 3, -2],
	[-8, 11, 3.5, 1],
	[-1, 7, 3, -1.5],
	[5, 13, 4, 2.5],
	[12, 5, 3, 1.5]
];
/** Seuil de la voûte, compté depuis le début de la galerie ; le même avant la sortie, par symétrie. */
const LINTEL = ([0, 1, 2] as const).map((k) => {
	let l = shapes[k].from;
	while (k && l < shapes[k].to && depthAt(k, l) < COVER) l += 2;
	return l - shapes[k].from;
});
/** Amorce d'une galerie, seule partie visible du dehors : la rampe, puis le tunnel qui s'enfonce dans le noir. */
const mouthLength = (k: PathIndex) => LINTEL[k] + 160;
/** Relief lent et irrégulier, de 0 à 1 : hauteur de voûte, épaisseur de roche. */
const rough = (x: number) => 0.5 + 0.5 * Math.sin(x / 37) * Math.sin(x / 91 + 1);
/** Hasard fixe, de 0 à 1, pour placer pierres et cailloux toujours au même endroit. */
const hash = (n: number) => {
	const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
	return v - Math.floor(v);
};

/** Enfoncement dans la neige : un pneu large porte mieux qu'un pneu fin ; les skis glissent dessus. */
const sinks: Partial<Record<VehicleId, number>> = { vtt: 4, route: 7, scoot: 5 };
const WHITE = '#f3f7fa';
/** Enneigement, de 0 à 1. Le versant de la descente, à l'ombre, garde sa neige plus bas. */
const snowOn = (u: number) =>
	u < ALP.cable
		? smooth((altitude(u) - 330) / 130)
		: 1 - smooth((u - ALP.thaw + 260) / 300);
/** Altitude du sentier du sous-bois, et sa neige : elle suit sa propre hauteur, pas celle du sentier bonus. */
const woodsAltitude = (u: number) => altitude(u) - (woodsY(u) - alpBase(u));
const woodsSnow = (u: number) => smooth((woodsAltitude(u) - 330) / 130);
const snowAt = (g: Game) => (g.alp ? (g.woods ? woodsSnow : snowOn)(g.x - ALP.x) : 0);
/** Paliers du sol, par altitude : terre, forêt, roche, neige. */
const strata = [
	[0, '#8a7468'],
	[0.22, '#7d6d5c'],
	[0.45, '#6f6a66'],
	[0.62, '#858b97'],
	[1, '#9aa3b2']
] as const;

/** Vue de la plaine, la montagne redescend entre ces abscisses ; `TINT` : longueur du fondu de teinte. */
const HILL = { from: 880, to: 1900 };
const TINT = 620;

/**
 * Tracé des fissures de la Grotte claire, une par stalactite : un tronc qui monte en zigzag depuis la
 * voûte, et deux branches qui en partent. Tirées une fois pour toutes, pour rester les mêmes à chaque image.
 */
const fissures = CAVE.spots.map((_, i) => {
	let seed = i * 7919 + 13;
	const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
	const trunk: Point[] = [[0, -2]];
	for (let k = 1; k <= 7; k += 1) {
		const [x, y] = trunk[k - 1];
		trunk.push([x + rand() * 13 + (i % 2 ? 5 : -5), y - 12 - Math.abs(rand()) * 5]);
	}
	const branch = (from: number, way: number): Point[] => {
		const out: Point[] = [trunk[from]];
		for (let k = 1; k <= 4; k += 1) {
			const [x, y] = out[k - 1];
			out.push([x + way * (10 + Math.abs(rand()) * 8), y - 4 + rand() * 7]);
		}
		return out;
	};
	return [trunk, branch(3, -1), branch(5, 1)] as const;
});

/** Rend null si le navigateur ne fournit pas de contexte 2D. */
export function createRenderer(canvas: HTMLCanvasElement) {
	const context = canvas.getContext('2d');
	if (!context) return null;
	const ctx = context;
	let game: Game = createGame();
	let braking = false,
		pushing = false,
		running = false,
		reduced = false;
	let view = { scale: 1, cam: 0, oy: 0 };
	// Grandeurs lissées d'une image à l'autre.
	let braked = 0,
		effort = 0,
		lean = 0,
		/** Sens du cycliste, de 1 (vers l'avant) à -1 après un demi-tour. */
		facing = 1,
		/** Élan de l'ours, lissé pour la caméra. */
		drive = 0,
		/** Part du sous-bois dans la visée de la caméra : elle glisse vers lui dès qu'il est choisi. */
		woodsView = 0,
		/** Arbre de la ruche à dessiner devant le cycliste, quand il passe derrière sur le sentier bonus. */
		hiveFront: { grown: number; tint: number; tone: string } | null = null,
		/** Épaule et tête du cycliste, posées par le dessin du corps : les bras du hourra s'y calent. */
		shoulder: Point = [0, 0],
		face: Point = [0, 0],
		/** Bassin du cycliste : avec l'épaule, il donne l'axe du dos où s'accrochent véhicule porté et jetpack. */
		waist: Point = [-4, -30],
		/** Main avant, en pixels du canevas, posée par le dessin du bras : le fil du cerf-volant y part. */
		grip: DOMPoint | null = null,
		rush = 0,
		kiteShow = 0,
		ambient = -9;
	/** Rafales en cours, nées au hasard là où souffle le vent. */
	let gusts: Gust[] = [];
	let gustAt = 0;
	let panned = 0;
	/** Intérieur des galeries, par lieu : de 0 (caché) à 1 (révélé). Absent vaut 0. */
	let opened = new Map<string, number>();
	/** Grotte claire : instant où chaque section s'est écroulée derrière nous, ou rien. */
	let fallen = new Map<number, number>();
	/** Instant où chaque cercle a été traversé, pour ses étincelles. */
	let crossed = new Map<number, number>();

	let col: Palette = day;
	const line = (points: readonly Point[], width: number, color: string | CanvasGradient) => {
		ctx.beginPath();
		points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
		ctx.lineWidth = width;
		ctx.strokeStyle = color;
		ctx.stroke();
	};
	const disc = (x: number, y: number, r: number, color: string) => {
		ctx.beginPath();
		ctx.arc(x, y, r, 0, 7);
		ctx.fillStyle = color;
		ctx.fill();
	};
	const poly = (points: readonly Point[], color: string | CanvasGradient) => {
		ctx.beginPath();
		points.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p)));
		ctx.closePath();
		ctx.fillStyle = color;
		ctx.fill();
	};
	function wheel(x: number, r: number, spin: number, width = 2.5) {
		ctx.beginPath();
		// L'épaisseur du pneu reste à l'intérieur du rayon : il touche le sol sans s'y enfoncer.
		ctx.arc(x, -r, r - width / 2, 0, 7);
		ctx.lineWidth = width;
		ctx.strokeStyle = col.bike;
		ctx.stroke();
		for (let i = 0; i < 3; i += 1) {
			const a = spin / r + (i * Math.PI) / 3,
				dx = Math.cos(a) * r,
				dy = Math.sin(a) * r;
			line(
				[
					[x - dx, -r - dy],
					[x + dx, -r + dy]
				],
				0.8,
				col.bike
			);
		}
	}
	function leg(hx: number, hy: number, fx: number, fy: number, a: number, b: number) {
		const d = Math.min(a + b - 0.1, Math.hypot(fx - hx, fy - hy));
		const angle =
			Math.atan2(fy - hy, fx - hx) -
			Math.acos(Math.max(-1, Math.min(1, (a * a + d * d - b * b) / (2 * a * d))));
		line(
			[
				[hx, hy],
				[hx + Math.cos(angle) * a, hy + Math.sin(angle) * a],
				[fx, fy],
				[fx + 5, fy]
			],
			3.5,
			col.rider
		);
	}
	function head(x: number, y: number) {
		face = [x, y];
		disc(x, y, 6.5, col.rider);
		ctx.beginPath();
		ctx.arc(x, y - 1, 7.7, Math.PI, 0);
		ctx.closePath();
		ctx.fillStyle = col.helmet;
		ctx.fill();
		// Une stalactite laisse une bosse, avec son pansement, jusqu'à l'arrivée.
		if (game.hits.includes('roche')) {
			disc(x - 2, y - 8, 4.6, col.helmet);
			line([[x - 5, y - 10], [x + 1, y - 13]], 2, '#fcf7f8');
			line([[x - 4, y - 14], [x, y - 9]], 2, '#fcf7f8');
		}
	}
	/** Hourra : les deux bras montent et descendent de part et d'autre de la tête (`up` de 0 à 1). */
	function cheer(up: number) {
		const [x, y] = face;
		for (const side of [-1, 1]) {
			line(
				[shoulder, [x + side * (13 - up), y + 8 - up * 7], [x + side * (12 + up * 3), y - 5 - up * 11]],
				3.5,
				col.rider
			);
		}
	}
	/** Penche le buste autour des hanches : le véhicule, les pieds et les mains au guidon ne bougent pas. */
	/** Retient où finit le bras, quelle que soit la pose ou l'inclinaison du dessin. */
	function hold(p: Point): Point {
		grip = ctx.getTransform().transformPoint(new DOMPoint(p[0], p[1]));
		return p;
	}
	function bend(hx: number, hy: number) {
		waist = [hx, hy];
		const cos = Math.cos(lean),
			sin = Math.sin(lean);
		return (x: number, y: number): Point => [
			hx + (x - hx) * cos - (y - hy) * sin,
			hy + (x - hx) * sin + (y - hy) * cos
		];
	}
	function drawVehicle(kind: VehicleId, spin: number, withRider: boolean, t: number, crouch: number) {
		ctx.lineCap = ctx.lineJoin = 'round';
		const pedal = spin / 26;
		// À l'arrivée, les bras quittent le guidon : ils sont dessinés levés (voir `cheer`).
		const cheering = withRider && game.phase === 'shore';
		if (kind === 'bear') {
			drawBear(t, withRider);
		} else if (['start', 'route', 'vtt'].includes(kind)) {
			const low = kind === 'route' ? 7 : 0,
				foot = (p: number): Point => [-2 + Math.cos(p) * 4.5, -12 + Math.sin(p) * 4.5];
			if (withRider) leg(-8, -35, ...foot(pedal + Math.PI), 13.5, 13.5);
			wheel(-20, 11, spin, kind === 'vtt' ? 5 : kind === 'route' ? 1.6 : 2.5);
			wheel(20, 11, spin, kind === 'vtt' ? 5 : kind === 'route' ? 1.6 : 2.5);
			const frame = kind === 'vtt' ? '#d0643c' : kind === 'route' ? '#e0b13a' : col.bike;
			line(
				[
					[-20, -11],
					[-2, -12],
					[-8, -30],
					[-20, -11]
				],
				2.5,
				frame
			);
			line(
				[
					[-8, -30],
					[14, -31],
					[-2, -12]
				],
				2.5,
				frame
			);
			line(
				[
					[14, -31],
					[20, -11]
				],
				2.5,
				frame
			);
			if (kind === 'route') {
				// Guidon de course : potence, puis cintre qui plonge et revient vers le cycliste.
				line(
					[
						[14, -31],
						[16, -36]
					],
					2.5,
					frame
				);
				ctx.beginPath();
				ctx.moveTo(16, -36);
				ctx.lineTo(22, -37);
				ctx.bezierCurveTo(30, -37, 29, -27, 20.5, -27.5);
				ctx.lineWidth = 2.5;
				ctx.strokeStyle = frame;
				ctx.stroke();
			} else
				line(
					[
						[14, -31],
						[17, -37],
						[22, -37]
					],
					2.5,
					frame
				);
			line(
				[
					[-12, -32],
					[-4, -32]
				],
				2.5,
				frame
			);
			if (withRider) {
				leg(-8, -35, ...foot(pedal), 13.5, 13.5);
				const body = bend(-8, -35);
				shoulder = body(6 + low, -50 + low);
				line([[-8, -35], body(6 + low, -52 + low)], 3.5, col.rider);
				if (!cheering)
					line(
						[
							body(6 + low, -50 + low),
							body(12 + low / 2, kind === 'route' ? -38 : -41),
							hold(kind === 'route' ? [25.5, -34] : [19, -37])
						],
						3.5,
						col.rider
					);
				head(...body(10 + low, -60 + low));
			}
		} else if (kind === 'mono') {
			// La jambe du côté opposé passe derrière la roue et la tige, l'autre devant.
			const pedalAt = (p: number): Point => [Math.cos(p) * 5, -13 + Math.sin(p) * 5];
			if (withRider) leg(0, -41, ...pedalAt(pedal + Math.PI), 14, 14);
			wheel(0, 13, spin, 3);
			line(
				[
					[0, -13],
					[0, -38]
				],
				2.5,
				'#b8438c'
			);
			line(
				[
					[-6, -39],
					[6, -39]
				],
				3,
				'#b8438c'
			);
			if (withRider) {
				const sway = Math.sin(t * 4) * 2;
				leg(0, -41, ...pedalAt(pedal), 14, 14);
				const body = bend(0, -41);
				shoulder = body(sway, -57);
				line([[0, -41], body(sway, -59)], 3.5, col.rider);
				if (!cheering) line([body(-13, -54 + sway), body(sway, -57), hold(body(13, -54 - sway))], 3.5, col.rider);
				head(...body(sway + 1, -67));
			}
		} else if (kind === 'skate' || kind === 'hover') {
			const base = kind === 'skate' ? -8 : -11 + Math.sin(t * 5) * 1.5;
			if (kind === 'skate') {
				line(
					[
						[-25, -11],
						[-19, -8],
						[19, -8],
						[25, -11]
					],
					3.5,
					'#d0643c'
				);
				disc(-13, -4, 3.5, col.bike);
				disc(13, -4, 3.5, col.bike);
			} else {
				line(
					[
						[-25, base],
						[25, base]
					],
					5,
					'#2d9cc4'
				);
				line(
					[
						[-15, base + 5],
						[15, base + 5]
					],
					2,
					'#8fe3ff'
				);
			}
			if (withRider) {
				const hip = base - 25 + crouch * 9;
				leg(0, hip, -10, base - 2, 14, 14);
				leg(0, hip, 9, base - 2, 14, 14);
				const body = bend(0, hip);
				shoulder = body(4, hip - 17);
				line([[0, hip], body(4, hip - 19)], 3.5, col.rider);
				if (!cheering) line([body(-9, hip - 10), body(4, hip - 17), hold(body(16, hip - 11))], 3.5, col.rider);
				head(...body(6, hip - 27));
			}
		} else if (kind === 'glider') {
			// Aile vue de profil, au-dessus du cycliste allongé dans son harnais.
			const high = withRider ? -62 : -34;
			poly(
				[
					[46, high + 6],
					[8, high - 12],
					[-46, high - 4],
					[-22, high + 7]
				],
				'#d0643c'
			);
			poly(
				[
					[46, high + 6],
					[8, high - 12],
					[2, high + 4]
				],
				'#f2b45a'
			);
			line(
				[
					[46, high + 6],
					[-46, high - 4]
				],
				2.5,
				col.bike
			);
			const bar = high + 40;
			line(
				[
					[4, high],
					[12, bar],
					[-4, bar],
					[4, high]
				],
				2,
				col.bike
			);
			if (!withRider) {
				line(
					[
						[-30, high],
						[-38, 0]
					],
					2,
					col.bike
				);
			} else if (cheering) {
				leg(0, -27, -6, -1, 14, 14);
				leg(0, -27, 6, -1, 14, 14);
				waist = [0, -27];
				shoulder = [2, -44];
				line([[0, -27], shoulder], 3.5, col.rider);
				head(4, -54);
			} else {
				const dip = braking ? -3 : pushing ? 4 : 0;
				line(
					[
						[2, bar - 16],
						[-18, bar - 12 - dip],
						[-44, bar - 13 - dip]
					],
					4,
					col.rider
				);
				waist = [-18, bar - 12 - dip];
				shoulder = [0, bar - 15];
				line([shoulder, [6, bar - 6], hold([8, bar])], 3.5, col.rider);
				head(9, bar - 18);
			}
		} else if (kind === 'ski') {
			line(
				[
					[-30, -2],
					[24, -2],
					[33, -8]
				],
				3.5,
				'#d0475a'
			);
			const tuck = Math.max(0, crouch);
			const hip = -28 + tuck * 8;
			const plant = withRider && crouch < 0.2 ? Math.sin(spin / 45) : 0;
			if (withRider) {
				leg(-5, hip, 0, -5, 13, 13);
				leg(-5, hip, -5, -5, 13, 13);
				const body = bend(-5, hip),
					neck = body(3 + tuck * 13, hip - 19 + tuck * 13);
				shoulder = neck;
				waist = [-5, hip];
				line([[-5, hip], neck], 3.5, col.rider);
				if (!cheering) {
					const hand: Point = [neck[0] + 9 + plant * 5, neck[1] + 12 - tuck * 6];
					line([neck, hold(hand)], 3.5, col.rider);
					// Bâtons : plantés debout, couchés sous le bras en schuss.
					line([hand, [hand[0] - 10 - tuck * 24, Math.min(-1, hand[1] + 24 - tuck * 18)]], 1.8, col.bike);
				}
				head(neck[0] + 4 + tuck * 4, neck[1] - 9 + tuck * 4);
			} else
				for (const x of [-8, 6])
					line(
						[
							[x, -2],
							[x + 8, -40]
						],
						1.8,
						col.bike
					);
		} else if (kind === 'scoot') {
			// Pousser : le pied d'appel se pose au sol, glisse vers l'arrière, puis revient en l'air. En roue
			// libre, les deux pieds restent sur le plateau ; au freinage, le pied arrière écrase le garde-boue.
			const kicking = withRider ? effort * (1 - braked) : 0,
				pressing = withRider ? braked : 0,
				// Un seul mouvement continu : le pied ralentit à chaque bout de sa course au lieu de repartir sec.
				// Première moitié au sol, vers l'arrière ; seconde en l'air, vers l'avant.
				turn = t * 1.4 * Math.PI * 2,
				lift = Math.sin(turn) < 0 ? Math.sin(turn) ** 2 * 11 : 0;
			disc(-21, -6, 6, col.bike);
			disc(21, -6, 6, col.bike);
			// Garde-boue : il sert de frein, et plie un peu sous le pied.
			ctx.beginPath();
			ctx.arc(-21, -6 + pressing * 1.5, 8.5, -Math.PI * 0.95, -Math.PI * 0.3);
			ctx.lineWidth = 3;
			ctx.strokeStyle = '#d9e2e6';
			ctx.stroke();
			// Plateau d'un axe à l'autre, potence partant de l'axe avant.
			line(
				[
					[-24, -7],
					[21, -7]
				],
				3.5,
				'#4f9d69'
			);
			line(
				[
					[21, -6],
					[15, -44]
				],
				3,
				'#4f9d69'
			);
			line(
				[
					[10, -44],
					[20, -44]
				],
				3,
				'#4f9d69'
			);
			if (withRider) {
				// Pour atteindre le sol, la jambe d'appui plie : le bassin descend.
				const hip = -35 + Math.max(crouch * 5, kicking * (7.5 - 1.5 * Math.cos(turn)), pressing * 4);
				const rest: Point = [-12, -9],
					kickAt: Point = [-9 + 9 * Math.cos(turn), -1.5 - lift],
					brakeAt: Point = [-24, -15.5 + pressing * 1.5],
					foot: Point = [
						rest[0] + (kickAt[0] - rest[0]) * kicking + (brakeAt[0] - rest[0]) * pressing,
						rest[1] + (kickAt[1] - rest[1]) * kicking + (brakeAt[1] - rest[1]) * pressing
					];
				leg(-4, hip, foot[0], foot[1], 14, 14);
				leg(-4, hip, 2, -9, 13, 13);
				const body = bend(-4, hip);
				shoulder = body(1, hip - 17);
				line([[-4, hip], body(1, hip - 19)], 3.5, col.rider);
				if (!cheering) line([body(1, hip - 17), body(8, hip - 9), hold([14, -44])], 3.5, col.rider);
				head(...body(4, hip - 27));
			}
		} else {
			// Arrivé sur l'autre rive, il est debout au sol : jambes tendues, réacteur éteint.
			const landed = withRider && game.phase === 'shore';
			const y = landed ? -8 : -14 + Math.sin(t * 3) * 3;
			// Flamme attachée au réacteur, donc penchée avec lui : longue quand on monte, courte sinon.
			const thrust = withRider && game.phase === 'flight' ? (game.lifting ? 30 : 10) : 0;
			const tip = y - 4 + thrust + Math.sin(t * (thrust ? 40 : 30)) * 3;
			if (!landed)
				poly(
					[
						[-12, y - 15],
						[-2, y - 15],
						[-7, tip]
					],
					'#f2b45a'
				);
			if (thrust)
				poly(
					[
						[-10, y - 15],
						[-4, y - 15],
						[-7, y - 10 + thrust * 0.55]
					],
					'#fff3c4'
				);
			ctx.fillStyle = '#b84d45';
			ctx.fillRect(-11, y - 35, 8, 20);
			if (withRider) {
				waist = [0, y - 18];
				shoulder = [2, y - 34];
				if (landed) {
					leg(0, y - 18, -4, -1.75, 12.5, 12.5);
					leg(0, y - 18, 3, -1.75, 12.5, 12.5);
				} else {
					leg(0, y - 18, -5, y - 1, 11, 11);
					leg(0, y - 18, 1, y, 11, 11);
				}
				line(
					[
						[0, y - 18],
						[2, y - 36]
					],
					3.5,
					col.rider
				);
				if (!cheering)
					line(
						[
							[2, y - 34],
							[9, y - 26],
							hold([15, y - 30])
						],
						3.5,
						col.rider
					);
				head(4, y - 44);
			}
		}
	}
	/** Patte d'ours : épaisse, articulée une fois, levée pendant qu'elle avance. */
	function paw(x: number, phase: number, reach: number, color: string) {
		const swing = Math.sin(phase),
			lift = Math.max(0, Math.cos(phase));
		const foot: Point = [x + swing * reach, -5 - lift * reach * 0.55];
		line([[x, -44], [x + swing * reach * 0.35 + 4, -25 - lift * 5], foot], 19, color);
		line([foot, [foot[0] + 8, foot[1]]], 12, color);
	}
	/** Ours : au pas les pattes alternent ; lancé, avant et arrière partent ensemble, au galop. */
	function drawBear(t: number, withRider: boolean) {
		const fur = '#7a5640',
			dark = '#5d4030',
			swims = (game.lake && game.phase === 'ride') || game.phase === 'swim';
		const flown = game.phase === 'leap' && withRider;
		const progress = flown ? (game.x - EDGE) / (LANDING - EDGE) : 0;
		// En mouvement réduit, il garde la pose en vol et à la nage.
		const pace = reduced && flown ? Math.PI : withRider && !(reduced && swims) ? game.stride : 0;
		const gallop = !withRider ? 0 : flown ? 1 : game.phase === 'swim' ? 0 : game.gallop;
		// Juste avant de se poser, les pattes se ramènent sous lui.
		const reach =
			withRider && (game.v > 5 || swims) ? (15 + gallop * 13) * (1 - smooth((progress - 0.9) / 0.1)) : 0;
		// Au galop, le corps bondit : il retombe net à chaque tour de foulée, l'instant où il faut appuyer.
		const leap = flown ? 0 : Math.abs(Math.sin(pace / 2)) * gallop * (13 + game.drive * 9);
		const walk = (Math.sin(pace * 2) - 1) * (1 - gallop);
		const bob = reach ? walk - leap : Math.sin(t * 2) * 0.8 - 0.8;
		const rock = reach ? -Math.sin(pace) * gallop * 0.07 : 0;
		/** Phase d'une patte : au pas elles alternent, au galop elles poussent ensemble au moment du choc. */
		const phase = (slow: number, fast: number) => pace + slow * (1 - gallop) + (Math.PI + fast) * gallop;
		ctx.save();
		ctx.translate(0, bob - Math.abs(rock) * 55 * (gallop > 0 ? 0.4 : 1));
		ctx.rotate(rock);
		paw(-40, phase(Math.PI / 2, -0.85), reach, dark);
		paw(40, phase(Math.PI * 1.5, 0.2), reach, dark);
		// Corps : croupe, dos et épaules d'un seul tenant, puis la tête, basse.
		ctx.fillStyle = fur;
		ctx.beginPath();
		ctx.ellipse(-30, -62, 38, 33, 0, 0, 7);
		ctx.ellipse(2, -62, 52, 29, 0, 0, 7);
		ctx.fill();
		disc(36, -68, 33, fur);
		disc(-68, -66, 7, fur);
		// Il renifle : museau levé, qui frémit.
		const nod = Math.sin(pace) * (reach ? 2 : 0.5) + (withRider && sniffing(game) ? -9 + Math.sin(t * 16) * 1.6 : 0);
		disc(56, -96 + nod, 8, dark);
		disc(72, -101 + nod, 8, fur);
		disc(68, -82 + nod, 23, fur);
		ctx.beginPath();
		ctx.ellipse(88, -74 + nod, 15, 10, 0.15, 0, 7);
		ctx.fillStyle = '#a27c5e';
		ctx.fill();
		ctx.beginPath();
		ctx.ellipse(100, -78 + nod, 5, 4, 0, 0, 7);
		ctx.fillStyle = '#202030';
		ctx.fill();
		disc(77, -88 + nod, 2.6, '#202030');
		line(
			[
				[90, -67 + nod],
				[98, -68 + nod]
			],
			1.8,
			'#202030'
		);
		paw(-34, phase(0, -0.5), reach, fur);
		paw(46, phase(Math.PI, 0.5), reach, fur);
		if (withRider) {
			// Le cycliste, minuscule, assis derrière les épaules.
			// Il décolle un peu de la fourrure entre deux chocs.
			// Il décolle un peu de la fourrure entre deux chocs, et flotte au sommet du saut.
			const hip = -97 - leap * 0.3 - (flown ? Math.sin(Math.PI * progress) * 12 : 0),
				body = bend(-2, hip);
			shoulder = body(2, hip - 17);
			leg(-2, hip, 12, hip + 17, 13, 13);
			line([[-2, hip], body(2, hip - 19)], 3.5, col.rider);
			if (game.phase !== 'shore') line([body(2, hip - 17), body(10, hip - 8), hold([19, hip - 2])], 3.5, col.rider);
			head(...body(5, hip - 27));
		}
		ctx.restore();
	}
	/**
	 * Au sol, sous l'ours : un anneau se resserre jusqu'au choc, puis la poussière éclate, dorée quand
	 * l'appui tombe juste.
	 */
	function strideMarks(still: number) {
		const turn = (((game.stride / (2 * Math.PI)) % 1) + 1) % 1,
			x = game.x + 6,
			y = riderY(game, x) - 1;
		const ring = (cx: number, cy: number, radius: number, width: number, color: string) => {
			ctx.beginPath();
			ctx.ellipse(cx, cy, radius, radius * 0.16, 0, 0, 7);
			ctx.lineWidth = width;
			ctx.strokeStyle = color;
			ctx.stroke();
		};
		ctx.globalAlpha = 0.3;
		ring(x, y, 46, 3, col.road);
		ctx.globalAlpha = 0.25 + turn * 0.65;
		ring(x, y, 46 + (1 - turn) * 74, 2 + turn * 2.5, '#fcf7f8');
		const since = game.t - game.groundAt,
			grade = game.t - game.beatAt < 0.4 ? game.beatGrade : 0;
		if (since < 0.35) {
			const f = since / 0.35,
				gx = game.groundX + 6,
				gy = riderY(game, gx) - 1;
			ctx.globalAlpha = (1 - f) * (grade ? 0.9 : 0.4);
			ring(gx, gy, 46 + f * (40 + grade * 26), 2 + grade * 1.6, grade ? '#f2b45a' : col.road);
			const count = still ? 5 + grade * 4 + Math.round(game.drive * 5) : 0;
			for (let i = 0; i < count; i += 1) {
				const side = i % 2 ? 1 : -1,
					d = 20 + i * 7;
				disc(
					gx + side * d * (0.5 + f * 0.8),
					gy - 3 - f * (12 + (i % 3) * 9),
					(3.5 + grade) * (1 - f),
					grade ? '#f2b45a' : col.road
				);
			}
		}
		ctx.globalAlpha = 1;
	}
	/** Petit panneau de bois au fond du lac, usé : on devine deux lignes, on ne les lit qu'en s'arrêtant. */
	function signpost() {
		placed(SIGN.x, bedY(SIGN.x), () => {
			line(
				[
					[0, 2],
					[2, -30]
				],
				4,
				'#5d4030'
			);
			placed(
				2,
				-36,
				() => {
					poly(
						[
							[-21, -11],
							[20, -12],
							[22, 10],
							[-20, 12]
						],
						'#7a583d'
					);
					line(
						[
							[-14, -4],
							[-3, -4.5]
						],
						1.6,
						'#c9b49a'
					);
					line(
						[
							[2, -4.6],
							[13, -5]
						],
						1.6,
						'#c9b49a'
					);
					line(
						[
							[-13, 4],
							[6, 3.5]
						],
						1.6,
						'#c9b49a'
					);
				},
				-0.09
			);
			const sway = reduced ? 0 : Math.sin(game.t * 1.5) * 3;
			line(
				[
					[-15, 0],
					[-15 + sway * 0.4, -10],
					[-14 + sway, -20]
				],
				3,
				'#3f8f78'
			);
		});
	}
	/** Dans la clairière : endormi, on dirait une colline ; il ouvre l'œil quand on approche. */
	function restingBear(t: number) {
		const awake = Math.abs(game.x - GROVE.bear) < 260;
		const breath = 1 + Math.sin(t * 1.4) * 0.025,
			fur = '#7a5640',
			dark = '#5d4030';
		ctx.save();
		ctx.scale(1, breath);
		ctx.beginPath();
		ctx.ellipse(-14, 0, 92, 82, 0, Math.PI, 0);
		ctx.fillStyle = fur;
		ctx.fill();
		ctx.restore();
		const up = awake ? -46 : -20;
		disc(52, up - 20, 9, dark);
		disc(72, up - 25, 9, fur);
		disc(66, up, 28, fur);
		ctx.beginPath();
		ctx.ellipse(91, up + 8, 18, 12, 0.1, 0, 7);
		ctx.fillStyle = '#a27c5e';
		ctx.fill();
		ctx.beginPath();
		ctx.ellipse(106, up + 4, 5, 4, 0, 0, 7);
		ctx.fillStyle = '#202030';
		ctx.fill();
		if (awake) {
			disc(78, up - 6, 5, '#fcf7f8');
			disc(80, up - 6, 2.8, '#202030');
		} else
			line(
				[
					[72, up - 5],
					[78, up - 3],
					[84, up - 6]
				],
				2,
				'#202030'
			);
		line(
			[
				[24, -8],
				[88, -8]
			],
			17,
			dark
		);
		if (!awake) {
			ctx.font = '700 24px system-ui';
			ctx.textAlign = 'center';
			ctx.fillStyle = '#ffffff';
			ctx.fillText('z', 112, up - 34 - Math.sin(t) * 4);
			ctx.fillText('Z', 128, up - 56 - Math.sin(t) * 6);
		}
	}
	function placed(x: number, y: number, draw: () => void, angle = 0) {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		draw();
		ctx.restore();
	}
	/**
	 * Bord d'une voûte, vu de profil : pour une grotte, de la roche qui pend sous la route, sans descendre
	 * plus bas que la tête d'un cycliste ; pour la conduite, le bout de la buse, perpendiculaire à la pente.
	 * `side` vaut 1 à l'entrée, -1 à la sortie.
	 */
	function portal(c: Crossing, k: PathIndex, x: number, side: number, dusk: number) {
		if (c.paths[k].place === 'Grande conduite') {
			const y = pathY(c, k, x),
				a = Math.atan2(pathY(c, k, x + 5) - pathY(c, k, x - 5), 10),
				up: Point = [Math.sin(a), -Math.cos(a)],
				h = y - Math.max(y - 79, groundY(x) + 6) + 4;
			line(
				[
					[x, y],
					[x + up[0] * h, y + up[1] * h]
				],
				9,
				mix('#c8c4bd', '#353a44', dusk)
			);
			line(
				[
					[x + 5 * side, y],
					[x + 5 * side + up[0] * h, y + up[1] * h]
				],
				2,
				mix('#8f8b86', '#14161b', dusk)
			);
			return;
		}
		if (c.paths[k].place === 'Vieux tunnel') {
			// Tête du tunnel : un pilier de briques claires, de la voûte au sol.
			const y = pathY(c, k, x),
				top = Math.max(y - 79, groundY(x) + 6) - 4,
				face = mix('#b98a72', '#33272a', dusk),
				joint = mix('#6e4a3e', '#120d0e', dusk);
			ctx.fillStyle = face;
			ctx.fillRect(x - 5, top, 10, y - top);
			for (let r = top + 9, i = 0; r < y; r += 9, i += 1)
				line(
					[
						[x - 5, r],
						[x + 5, r]
					],
					1.2,
					joint
				);
			return;
		}
		const rock = mix('#9b8a80', '#1b1e26', dusk),
			top: Point[] = [],
			edge: Point[] = [];
		for (let d = -20; d <= 30; d += 5) {
			const px = x + d * side,
				ground = groundY(px),
				jag = 3 + 15 * Math.exp(-(((d - 6) / 14) ** 2)) * (0.6 + 0.8 * hash(px * 0.31 + k));
			top.push([px, ground - 1]);
			edge.push([px, ground + Math.max(2, Math.min(jag, pathY(c, k, px) - 66 - ground))]);
		}
		poly([...top, ...edge.reverse()], rock);
	}
	/**
	 * Intérieur de la conduite : un tuyau de béton, clair au milieu et sombre en haut et en bas comme une
	 * paroi ronde, avec ses joints boulonnés et un filet d'eau qui coule au fond.
	 */
	function conduit(c: Crossing, k: PathIndex, vault: Point[], ceiling: (x: number) => number, dusk: number) {
		if (vault.length < 2) return;
		const band = (a: number, b: number, color: string) =>
				poly(
					[
						...vault.map(([x, y]): Point => [x, ceiling(x) + (y - ceiling(x)) * a]),
						...vault.map(([x, y]): Point => [x, ceiling(x) + (y - ceiling(x)) * b]).reverse()
					],
					color
				),
			dim = (a: number) => mix('#6f6b66', '#06070a', dusk).replace(')', ` / ${a})`),
			glow = `rgb(255 255 255 / ${0.22 * (1 - dusk)})`;
		band(0, 0.2, dim(0.28));
		band(0.2, 0.32, dim(0.12));
		band(0.42, 0.62, glow);
		band(0.84, 1, dim(0.22));
		// Joints entre deux éléments : un anneau un peu bombé, boulonné en haut et en bas.
		const joint = mix('#8f8b86', '#14161b', dusk),
			bolt = mix('#6d6964', '#0c0d10', dusk),
			[first] = vault[0],
			[last] = vault[vault.length - 1];
		for (let x = first + 30; x < last - 10; x += 66) {
			const y = pathY(c, k, x),
				top = ceiling(x);
			line(
				[
					[x, top],
					[x + 4, (top + y) / 2],
					[x, y]
				],
				3,
				joint
			);
			disc(x + 7, top + 8, 1.8, bolt);
			disc(x + 7, y - 8, 1.8, bolt);
		}
		// Le filet d'eau, et ses reflets qui descendent le courant.
		const t = reduced ? 0 : game.t,
			water = mix('#5fb3d6', '#1d4a63', dusk);
		line(
			vault.map(([x, y]): Point => [x, y - 2]),
			4,
			water
		);
		ctx.globalAlpha *= 0.8;
		for (let x = first + ((t * 60) % 48); x < last; x += 48)
			line(
				[
					[x, pathY(c, k, x) - 3],
					[x + 9, pathY(c, k, x + 9) - 3]
				],
				1.5,
				mix('#eef8fb', '#9ab4c4', dusk)
			);
		ctx.globalAlpha /= 0.8;
	}
	/**
	 * Village troglodyte : des maisons creusées dans la paroi, façade taillée, porte en bois et fenêtre
	 * éclairée ; des lanternes pendent de la voûte entre elles.
	 */
	function village(c: Crossing, k: PathIndex, vault: Point[], ceiling: (x: number) => number, dusk: number) {
		if (vault.length < 2) return;
		const [first] = vault[0],
			[last] = vault[vault.length - 1],
			stone = mix('#b8a698', '#2c2e35', dusk),
			groove = mix('#8c7a6e', '#17181d', dusk),
			wood = mix('#7a5240', '#1d1614', dusk),
			light = mix('#f6cf7a', '#ffc35c', dusk),
			frame = mix('#6b5250', '#120f10', dusk),
			glow = (x: number, y: number, r: number) => {
				ctx.save();
				ctx.globalAlpha *= 0.18 + 0.3 * dusk;
				disc(x, y, r, '#ffd27a');
				ctx.restore();
			};
		const houses = [];
		for (let x = first + 40; x < last - 40; x += 150) houses.push(x);
		for (const x of houses) {
			const y = pathY(c, k, x),
				top = Math.max(y - 64, ceiling(x) + 8);
			// Façade taillée dans la roche, au sommet arrondi.
			ctx.beginPath();
			ctx.moveTo(x - 38, y);
			ctx.lineTo(x - 38, top + 14);
			ctx.quadraticCurveTo(x - 38, top, x - 24, top);
			ctx.lineTo(x + 24, top);
			ctx.quadraticCurveTo(x + 38, top, x + 38, top + 14);
			ctx.lineTo(x + 38, y);
			ctx.closePath();
			ctx.fillStyle = stone;
			ctx.fill();
			ctx.lineWidth = 2;
			ctx.strokeStyle = groove;
			ctx.stroke();
			// Porte cintrée, avec sa marche.
			ctx.beginPath();
			ctx.moveTo(x - 26, y);
			ctx.lineTo(x - 26, y - 30);
			ctx.arc(x - 16, y - 30, 10, Math.PI, 2 * Math.PI);
			ctx.lineTo(x - 6, y);
			ctx.closePath();
			ctx.fillStyle = wood;
			ctx.fill();
			disc(x - 10, y - 18, 1.6, light);
			ctx.fillStyle = groove;
			ctx.fillRect(x - 29, y - 3, 26, 3);
			// Fenêtre éclairée, à croisillon.
			const wy = Math.max(y - 46, top + 6);
			glow(x + 15, wy + 9, 22);
			ctx.fillStyle = light;
			ctx.fillRect(x + 5, wy, 20, 18);
			line(
				[
					[x + 15, wy],
					[x + 15, wy + 18]
				],
				2,
				frame
			);
			line(
				[
					[x + 5, wy + 9],
					[x + 25, wy + 9]
				],
				2,
				frame
			);
			ctx.lineWidth = 2;
			ctx.strokeStyle = frame;
			ctx.strokeRect(x + 5, wy, 20, 18);
		}
		// Lanternes entre les maisons, suspendues à la voûte.
		for (let i = 0; i < houses.length - 1; i += 1) {
			const x = (houses[i] + houses[i + 1]) / 2,
				top = ceiling(x),
				hang = top + 18;
			line(
				[
					[x, top],
					[x, hang]
				],
				1.5,
				frame
			);
			glow(x, hang + 6, 16);
			ctx.fillStyle = frame;
			ctx.fillRect(x - 4, hang, 8, 11);
			ctx.fillStyle = light;
			ctx.fillRect(x - 2.5, hang + 2, 5, 7);
		}
	}
	/**
	 * Vieux tunnel : murs de briques noircis de suie vers la voûte, une voie ferrée abandonnée au sol et de
	 * vieilles lampes qui éclairent à peine. `points` suit le sol, rampe comprise : on voit les murs du dehors.
	 */
	function masonry(c: Crossing, k: PathIndex, points: Point[], ceiling: (x: number) => number, dusk: number) {
		if (points.length < 2) return;
		const joint = mix('#6e4a3e', '#120d0e', dusk),
			[first] = points[0],
			[last] = points[points.length - 1],
			top = (x: number) => Math.max(ceiling(x), groundY(x) + 2);
		// Rangs de briques, parallèles au sol ; joints verticaux décalés d'un rang à l'autre.
		ctx.save();
		ctx.globalAlpha *= 0.55;
		for (let row = 1; row < 9; row += 1) {
			const course: Point[] = [];
			for (const [x, y] of points) if (y - row * 9 > top(x)) course.push([x, y - row * 9]);
			if (course.length > 1) line(course, 1.2, joint);
			for (let x = first + (row % 2) * 9; x < last; x += 18) {
				const y = pathY(c, k, x) - row * 9;
				if (y - 9 > top(x)) line([[x, y], [x, y + 9]], 1.2, joint);
			}
		}
		ctx.restore();
		// Suie sous la voûte.
		const soot = (a: number) => mix('#3a2a26', '#050405', dusk).replace(')', ` / ${a})`);
		for (const deep of [24, 12])
			poly(
				[
					...points.map(([x]): Point => [x, top(x)]),
					...points.map(([x]): Point => [x, Math.min(pathY(c, k, x), top(x) + deep)]).reverse()
				],
				soot(0.2)
			);
		// La voie : traverses de bois, puis le rail.
		const sleeper = mix('#5a4034', '#120e0d', dusk),
			rail = mix('#7d8a94', '#3a4450', dusk);
		for (let x = first + 6; x < last; x += 15) {
			const y = pathY(c, k, x);
			ctx.fillStyle = sleeper;
			ctx.fillRect(x - 4, y - 4, 8, 4);
		}
		line(
			points.map(([x, y]): Point => [x, y - 5]),
			2.5,
			rail
		);
		// Vieilles lampes au mur, à la lumière faible.
		for (let x = first + 90; x < last - 60; x += 170) {
			const y = Math.max(pathY(c, k, x) - 58, top(x) + 10);
			ctx.save();
			ctx.globalAlpha *= 0.16 + 0.24 * dusk;
			disc(x, y, 26, '#ffcf7a');
			ctx.restore();
			ctx.fillStyle = joint;
			ctx.fillRect(x - 5, y - 6, 10, 3);
			disc(x, y + 2, 4, mix('#f3d58a', '#ffcf6a', dusk));
		}
	}
	/**
	 * Racines géantes : elles traversent la voûte et descendent le long de la paroi, épaisses en haut,
	 * effilées en bas ; les plus longues touchent le sol et s'y étalent, les autres pendent avec leur chevelu.
	 */
	function roots(c: Crossing, k: PathIndex, vault: Point[], ceiling: (x: number) => number, dusk: number) {
		if (vault.length < 2) return;
		const [first] = vault[0],
			[last] = vault[vault.length - 1],
			bark = mix('#7a5a44', '#1c1513', dusk),
			light = mix('#9c7a5e', '#2c221e', dusk);
		// Une grosse racine court sous la voûte, d'un bout à l'autre.
		const crown = vault.map(([x]): Point => [x, ceiling(x) + 2 + 4 * Math.sin(x / 47)]);
		line(crown, 11, bark);
		line(
			crown.map(([x, y]): Point => [x, y - 3]),
			2,
			light
		);
		for (let x = first + 18, i = 0; x < last - 10; x += 52 + 30 * hash(x * 0.17), i += 1) {
			const top = ceiling(x) - 6,
				floor = pathY(c, k, x),
				reach = hash(x * 0.41) > 0.35 ? 1 : 0.45 + 0.3 * hash(x * 0.23),
				sway = (hash(x * 0.71) - 0.5) * 40,
				thick = 13 + 9 * hash(x * 0.53),
				spine: Point[] = [];
			for (let t = 0; t <= 1.001; t += 0.1)
				spine.push([x + sway * Math.sin(t * 2.6) + 4 * Math.sin(t * 9 + i), top + (floor - top) * reach * t]);
			// Contour effilé autour de l'axe.
			const sideA: Point[] = [],
				sideB: Point[] = [];
			spine.forEach(([px, py], j) => {
				const [nx, ny] = spine[Math.min(j + 1, spine.length - 1)],
					[bx, by] = spine[Math.max(j - 1, 0)],
					len = Math.hypot(nx - bx, ny - by) || 1,
					half = (thick * (1 - 0.7 * (j / (spine.length - 1)))) / 2,
					ox = (-(ny - by) / len) * half,
					oy = ((nx - bx) / len) * half;
				sideA.push([px + ox, py + oy]);
				sideB.push([px - ox, py - oy]);
			});
			poly([...sideA, ...sideB.reverse()], bark);
			line(sideA, 1.5, light);
			const [ex, ey] = spine[spine.length - 1];
			if (reach === 1)
				// Au sol, la racine s'étale.
				for (const d of [-1, 1])
					line(
						[
							[ex, ey],
							[ex + d * 10, ey - 1],
							[ex + d * 18, ey]
						],
						2.5,
						bark
					);
			else
				// Chevelu au bout d'une racine qui pend.
				for (const d of [-5, 0, 5])
					line(
						[
							[ex, ey],
							[ex + d, ey + 7],
							[ex + d * 1.4, ey + 13]
						],
						1,
						bark
					);
			// Une radicelle qui part de côté.
			const [rx, ry] = spine[3];
			line(
				[
					[rx, ry],
					[rx + (sway > 0 ? -1 : 1) * 12, ry + 9],
					[rx + (sway > 0 ? -1 : 1) * 16, ry + 20]
				],
				2,
				bark
			);
		}
	}
	/**
	 * Rivière souterraine : l'eau coule au fond, ses reflets dansent sur la paroi sous la voûte, et des gouttes
	 * tombent du plafond en faisant des ronds.
	 */
	function stream(c: Crossing, k: PathIndex, vault: Point[], ceiling: (x: number) => number, dusk: number) {
		const from = c.x + 690,
			to = c.x + 1290,
			t = reduced ? 0 : game.t,
			water = mix('#3fa7d6', '#174a68', dusk),
			pale = mix('#9fd9ee', '#4f8fae', dusk),
			surface: Point[] = [],
			bed: Point[] = [];
		for (let x = from; x <= to; x += 10) {
			const y = pathY(c, k, x),
				// Plus profonde au milieu, l'eau s'amincit aux deux bouts.
				deep = 4 + 9 * smooth((x - from) / 80) * smooth((to - x) / 80);
			surface.push([x, y - deep + Math.sin(x / 23 - t * 3) * 1.2]);
			bed.push([x, y]);
		}
		ctx.save();
		ctx.globalAlpha *= 0.85;
		poly([...surface, ...bed.reverse()], water);
		ctx.restore();
		line(surface, 2, pale);
		// Courant : de petits traits clairs qui filent vers la droite.
		for (let x = from + ((t * 55) % 40); x < to - 20; x += 40) {
			const y = pathY(c, k, x) - 5;
			line(
				[
					[x, y],
					[x + 12, y]
				],
				1.5,
				pale
			);
		}
		if (vault.length < 2) return;
		// Reflets de l'eau sur la paroi : des ondes claires qui bougent sous la voûte.
		ctx.save();
		ctx.globalAlpha *= 0.25 * (1 - 0.5 * dusk);
		for (let row = 0; row < 3; row += 1) {
			const wave: Point[] = vault.map(([x]): Point => [
				x,
				ceiling(x) + 14 + row * 10 + Math.sin(x / 19 + t * (1.4 + row * 0.5) + row) * 3
			]);
			line(wave, 2, '#e8f8ff');
		}
		ctx.restore();
		// Gouttes qui tombent du plafond, et leurs ronds dans l'eau.
		const [first] = vault[0],
			[last] = vault[vault.length - 1];
		for (let i = 0; i < 4; i += 1) {
			const x = first + ((i + 0.5) / 4) * (last - first) + 20 * hash(i + c.x),
				top = ceiling(x) + 6,
				y = pathY(c, k, x) - 8,
				cycle = (t * 0.6 + hash(i * 3.1)) % 1,
				fall = cycle / 0.6;
			if (fall < 1) disc(x, top + (y - top) * fall * fall, 1.8, pale);
			else {
				const ring = (cycle - 0.6) / 0.4;
				ctx.save();
				ctx.globalAlpha *= 1 - ring;
				ctx.beginPath();
				ctx.ellipse(x, y, 3 + ring * 14, 1 + ring * 2.5, 0, 0, 7);
				ctx.lineWidth = 1.2;
				ctx.strokeStyle = pale;
				ctx.stroke();
				ctx.restore();
			}
		}
	}
	function decor(c: Crossing, k: PathIndex) {
		const p = c.paths[k];
		const each = (from: number, to: number, gap: number, draw: (l: number) => void) => {
			for (let l = from; l < to; l += gap) placed(c.x + l, pathY(c, k, c.x + l), () => draw(l));
		};
		if (p.place === 'Muret de pierre')
			each(700, 1500, 30, () => {
				ctx.fillStyle = '#9a948f';
				ctx.fillRect(1, -13, 27, 14);
			});
		if (p.place === 'Forêt')
			each(520, 1760, 74, (l) => {
				const h = 70 + (l % 5) * 8;
				ctx.globalAlpha = 0.85;
				poly(
					[
						[0, -h],
						[-24, 0],
						[24, 0]
					],
					col.tree
				);
				ctx.globalAlpha = 1;
			});
		if (p.place === 'Grotte claire') stalactites(c);
	}
	/** Voûte fragile : petites pointes fixes, et grandes stalactites qui frémissent, se fissurent et tombent. */
	function stalactites(c: Crossing) {
		const still = reduced ? 0 : 1;
		const floor = (l: number) => pathY(c, CAVE.path, c.x + l);
		for (let l = 430; l < 1520; l += 48)
			placed(c.x + l, floor(l) - 77, () =>
				poly(
					[
						[-7, 0],
						[7, 0],
						[0, 9 + (l % 4) * 3]
					],
					'#6b5f68'
				)
			);
		// Fissures dans la roche, au-dessus de chaque stalactite : elles montent avec elle, et restent.
		CAVE.spots.forEach((l, i) => {
			const { crack, fell } = game.rocks[i],
				grown = fell > 0 ? 1 : Math.min(1, crack * 1.15);
			if (grown < 0.08) return;
			const [trunk, ...branches] = fissures[i];
			const base = (x: number) => floor(l + x) - 79;
			const draw = (path: readonly Point[], part: number, width: number) => {
				const n = Math.max(1, Math.round((path.length - 1) * part));
				line(
					path.slice(0, n + 1).map(([x, y]): Point => [c.x + l + x, base(x) + y]),
					width,
					'#3a2f33'
				);
			};
			draw(trunk, grown, 3.4);
			branches.forEach((branch, k) => draw(branch, Math.max(0, (grown - 0.35 - k * 0.15) / 0.5), 2.4));
		});
		CAVE.spots.forEach((l, i) => {
			const { crack, fell } = game.rocks[i],
				falling = fell > 0 ? game.t - fell : -1,
				ceiling = floor(l) - 79,
				long = 31 + ((i * 7) % 3) * 4;
			if (falling > CAVE.drop) {
				// Tombée : il n'en reste que des débris au sol, et une cassure nette à la voûte.
				for (let k = 0; k < 4; k += 1)
					placed(c.x + l + (k - 1.5) * 11, floor(l + (k - 1.5) * 11) - 1, () =>
						poly(
							[
								[-6, 0],
								[-1, -8 - ((k * 5) % 6)],
								[6, 0]
							],
							'#7d7079'
						)
					);
				return;
			}
			const shake = still && falling < 0 && crack > 0.12 ? Math.sin(game.t * 46 + i) * (0.6 + crack * 2.6) : 0,
				drop = falling >= 0 ? 62 * (falling / CAVE.drop) ** 2 : crack > 0.75 ? 2 : 0;
			placed(c.x + l + shake, ceiling + drop, () => {
				// Elle chauffe en se fissurant : le danger se voit aussi sans tremblement.
				poly(
					[
						[-13, -2],
						[13, -2],
						[5, long * 0.55],
						[0, long]
					],
					mix('#5d525b', '#d08a5a', Math.min(1, Math.max(0, crack)) ** 1.5)
				);
				poly(
					[
						[-13, -2],
						[-3, -2],
						[0, long]
					],
					'#4d434b'
				);
				if (crack > 0.4) line([[-9, 6], [-1, 9], [2, 4], [8, 8]], 1.6, '#2c2429');
				if (crack > 0.7) line([[-5, 15], [1, 13], [4, 18]], 1.6, '#2c2429');
			});
			if (crack > 0.12 && falling < 0)
				for (let k = 0; k < 5; k += 1) {
					const f = still ? (game.t * 1.5 + k * 0.21) % 1 : 0.2 + k * 0.15;
					ctx.globalAlpha = Math.min(1, crack * 1.2) * (1 - f);
					disc(c.x + l + (k - 2) * 4, ceiling + 12 + f * 52, 1.6, '#cdbfc4');
				}
			ctx.globalAlpha = 1;
		});
		// Une stalactite tombée fait céder le plafond derrière nous : un pan de roche se détache, laisse un
		// trou dans la voûte et s'écrase en morceaux.
		CAVE.spots.forEach((l, i) => {
			const local = game.x - c.x;
			if (game.rocks[i].fell <= 0 || local < l + 30) return;
			if (!fallen.has(i)) fallen.set(i, running && !reduced ? game.t : -9);
			const since = game.t - (fallen.get(i) ?? -9),
				drop = Math.min(1, (since / 0.6) ** 2),
				haze = 1 - smooth(since / 1.4),
				half = 56,
				thick = 34;
			const ceiling = (d: number) => floor(l + d) - 79;
			// Bord dentelé du pan, le même à chaque image.
			const jag = (d: number) => thick - 6 + ((((d + 64) * 37 + i * 11) % 13) - 6);
			const edge: Point[] = [];
			for (let d = -half; d <= half; d += 8) edge.push([c.x + l + d, ceiling(d) - jag(d)]);
			// Le trou laissé dans la roche : on voit le fond de la grotte au-dessus de l'ancienne voûte.
			poly(
				[...edge, ...edge.map(([x]): Point => [x, ceiling(x - c.x - l) + 1]).reverse()],
				mix(day.cave, night.cave, 0.25)
			);
			line(edge, 2.5, '#3a2f33');
			// Trois morceaux qui tombent, puis restent couchés au sol.
			[-36, 0, 36].forEach((d, k) => {
				const fall = drop * (79 - 14),
					tilt = drop * [-0.35, 0.12, 0.4][k];
				placed(c.x + l + d, ceiling(d) - thick / 2 + fall + drop * thick * 0.3, () => {
					poly(
						[
							[-17, -thick / 2 + 3],
							[-6, -thick / 2 - 2],
							[15, -thick / 2 + 4],
							[18, thick / 2 - 6],
							[3, thick / 2],
							[-16, thick / 2 - 4]
						],
						col.ground
					);
					line(
						[
							[-17, -thick / 2 + 3],
							[-6, -thick / 2 - 2],
							[15, -thick / 2 + 4],
							[18, thick / 2 - 6],
							[3, thick / 2],
							[-16, thick / 2 - 4],
							[-17, -thick / 2 + 3]
						],
						2,
						'#3a2f33'
					);
				}, tilt);
			});
			if (haze > 0) {
				for (let k = 0; k < 9; k += 1) {
					ctx.globalAlpha = haze * 0.7 * Math.min(1, since * 4);
					disc(
						c.x + l + (k - 4) * 16 + since * 25,
						floor(l) - 12 - (k % 3) * 14 - since * 18,
						9 + since * 16,
						'#e3d8dc'
					);
				}
				ctx.globalAlpha = 1;
			}
		});
	}
	/** Le bruit, vu : des ronds partent des roues et montent vers la voûte, plus larges quand on force. */
	function din(still: number) {
		const loud = noise(game) * (pushing ? 1 : 0.35);
		if (loud < 0.06) return;
		const y = riderY(game, game.x) - 8;
		for (let k = 0; k < 3; k += 1) {
			const f = still ? (game.t * 1.5 + k / 3) % 1 : (k + 1) / 4;
			ctx.globalAlpha = (1 - f) * 0.55 * loud;
			ctx.beginPath();
			ctx.arc(game.x, y, 14 + f * (34 + loud * 80), Math.PI * 1.08, Math.PI * 1.92);
			ctx.lineWidth = 2.5;
			ctx.strokeStyle = '#fcf7f8';
			ctx.stroke();
		}
		ctx.globalAlpha = 1;
	}
	function decorLate(c: Crossing, k: PathIndex) {
		const p = c.paths[k];
		const each = (from: number, to: number, gap: number, draw: (l: number) => void) => {
			for (let l = from; l < to; l += gap) placed(c.x + l, pathY(c, k, c.x + l), () => draw(l));
		};
		if (p.place === 'Port') {
			const g = (l: number) => groundY(c.x + l),
				sea: Point[] = [],
				deck: Point[] = [];
			for (let l = 840; l <= 1640; l += 15) sea.push([c.x + l, g(l) - 10]);
			for (let l = 800; l <= 1680; l += 15) deck.push([c.x + l, g(l) - 3]);
			for (const l of [960, 1090, 1480])
				placed(c.x + l, g(l) - 12, () => {
					poly(
						[
							[0, -8],
							[0, -58],
							[24, -12]
						],
						'#e8e2e4'
					);
					poly(
						[
							[-22, -8],
							[30, -8],
							[21, 4],
							[-13, 4]
						],
						'#8a4b3c'
					);
				});
			line(sea, 12, '#3fa7d6');
			for (let l = 830; l <= 1660; l += 46)
				line(
					[
						[c.x + l, g(l) - 2],
						[c.x + l, g(l) - 14]
					],
					4,
					'#6b5250'
				);
			line(deck, 6, '#a8743c');
		}
		if (p.place === 'Lac de cristal')
			// Des cristaux, pas des pointes : une facette claire qui accroche la lumière, un petit frère penché.
			each(440, 1520, 64, (l) => {
				const top = -24 - (l % 5) * 6,
					tilt = l % 3 === 0 ? -1 : 1;
				poly(
					[
						[3 * tilt, 0],
						[11 * tilt, top * 0.45],
						[13 * tilt, 0]
					],
					'#6fbcd8'
				);
				poly(
					[
						[-8, 0],
						[-4, top * 0.8],
						[0, top],
						[8, 0]
					],
					'#8fd0e8'
				);
				poly(
					[
						[0, top],
						[3, top * 0.5],
						[0, 0],
						[-4, top * 0.8]
					],
					'#d6f1fb'
				);
			});
		if (p.place === 'Sous-bois de fougères')
			each(440, 1520, 46, (l) => {
				for (const d of [-14, -6, 6, 14])
					line(
						[
							[0, 0],
							[d * 0.5, -16 - (l % 4) * 2],
							[d, -24 - (l % 4) * 3]
						],
						2.5,
						'#5da283'
					);
			});
	}
	function ridge(
		base: number,
		height: number,
		size: number,
		shift: number,
		color: string,
		w: number,
		h: number
	) {
		const points: Point[] = [[0, h]];
		for (let x = 0; x <= w + 20; x += 20) {
			const u = (x + shift) / size;
			points.push([x, base - height * (0.5 + 0.35 * Math.sin(u) + 0.15 * Math.sin(u * 2.3))]);
		}
		points.push([w + 20, h]);
		poly(points, color);
	}
	function paint() {
		const w = canvas.clientWidth,
			h = canvas.clientHeight,
			dpr = Math.min(devicePixelRatio || 1, 2);
		if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		// Le soir avance jusqu'à la fin de l'orage, le soleil se couche juste avant la falaise ; l'aube se
		// lève pendant l'envol. Sous l'orage, les nuages assombrissent tout et cachent le soleil : l'éclaircie
		// le retrouve bas. Dans la clairière, il fait toujours nuit.
		// Sur la montagne, l'heure avance comme si l'on restait sur la plaine.
		const when = game.alp
			? TRAIL.from + ((TRAIL.back - TRAIL.from) * (game.x - ALP.x)) / ALP.end
			: game.x;
		const sun = game.grove
			? 1
			: (0.6 * smooth((when / CLIFF - 0.42) / 0.5) + 0.4 * smooth((when - SUNSET.from) / SUNSET.span)) *
				(1 - 0.3 * smooth((when - CLIFF - 300) / 2300));
		const cover =
			game.grove || game.alp ? 0 : 0.9 * smooth((when - 11800) / 1200) * (1 - smooth((when - 16800) / 500));
		const dusk = Math.max(sun, cover),
			clouded = cover / 0.9;
		col = blend(dusk);
		const aimed = game.alp && (game.woods || game.woodsPick) ? 1 : 0;
		woodsView = running && !reduced ? woodsView + (aimed - woodsView) * 0.04 : aimed;
		// `let` : à l'arrivée, le paysage se rapproche du cycliste (voir plus bas), pas le ciel.
		let scale = Math.min(w / Math.max(800, Math.min(1250, w)), h / 560),
			ahead = w / scale;
		let cam =
				game.x -
				ahead * (0.2 - rush * 0.08 - drive * 0.03 + (1 - facing) * 0.15 * (reduced ? 0 : 1)),
			framing = Math.min(h * 0.5 - 265 * scale, h - 92 - 460 * scale),
			// En l'air, la caméra monte juste assez pour garder la tête à l'écran.
			tall = game.vehicle === 'bear' ? 150 : 85,
			// Sentier et montagne : la caméra suit le relief, un peu en avance pour laisser voir la suite.
			sunk = cameraSink(),
			lowered = framing - sunk * scale,
			oy = airborneOrShore() ? Math.max(lowered, 26 - (game.y - tall) * scale) : lowered;
		view = { scale, cam, oy };
		// Vitesse ressentie : la caméra prend de l'avance (sauf en mouvement réduit).
		const fast = Math.max(0, Math.min(1, (game.v / defaults.cruise - 1.1) / 0.8));
		rush += ((reduced ? 0 : fast) - rush) * 0.04;
		const still = reduced ? 0 : 1,
			// Vues d'en haut, les collines s'abaissent un peu.
			horizon = oy + (265 + sunk - sunk * 0.16) * scale,
			height = game.alp ? altitude(game.x - ALP.x) : 0,
			above = smooth((height - 300) / 150);
		const sky = ctx.createLinearGradient(0, 0, 0, horizon);
		sky.addColorStop(0, col.top);
		sky.addColorStop(1, col.low);
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, w, h);
		const weather = weatherAt(game.x),
			under = sheltered(game);
		const sunset = 4 * sun * (1 - sun) * (1 - clouded);
		if (sunset > 0.02) {
			const glow = ctx.createLinearGradient(0, horizon * 0.2, 0, horizon);
			glow.addColorStop(0, 'rgb(240 150 110 / 0)');
			glow.addColorStop(1, `rgb(240 150 110 / ${0.6 * sunset})`);
			ctx.fillStyle = glow;
			ctx.fillRect(0, 0, w, horizon);
		}
		ctx.globalAlpha = 1 - clouded;
		disc(w * 0.72, horizon * (0.25 + sun * 0.9), 36 * scale, '#f2b45a');
		ctx.globalAlpha = 1;
		if (sun > 0.7) {
			ctx.globalAlpha = (sun - 0.7) / 0.3;
			disc(w * 0.82, horizon * 0.3, 24 * scale, '#e8eef0');
			for (let i = 0; i < 40; i += 1)
				disc(((i * 0.618034) % 1) * w, ((i * i * 0.414214) % 1) * horizon * 0.6, 1, '#ffffff');
			ctx.globalAlpha = 1;
		}
		// Nuages : plus bas et plus sombres quand l'orage se charge au-dessus du cerf-volant.
		const charge = Math.max(0, Math.min(1, (game.charge - CHARGE.wait) / CHARGE.strike));
		if (weather.rain > 0.02) {
			ctx.globalAlpha = weather.rain * (0.55 + weather.storm * 0.25);
			for (let i = 0; i < 9; i += 1)
				disc(
					(i / 8) * w,
					-10 + (i % 3) * 14 + charge * 26,
					w / 9 + 34,
					mix('#8b95a3', '#0c0e16', Math.max(weather.storm * 0.35, charge))
				);
			ctx.globalAlpha = 1;
		}
		// Éclairs d'ambiance : au plus un toutes les 7 s, aucun tant qu'un cerf-volant est en jeu.
		if (still && running && weather.storm > 0.6 && !game.hasKite && game.t - Math.max(game.bolt, ambient) > 7)
			ambient = game.t;
		const age = game.t - game.bolt,
			glow = game.t - ambient;
		if (still && glow < 0.35) {
			ctx.globalAlpha = 1 - glow / 0.35;
			const bx = w * (0.3 + 0.6 * ((ambient * 0.37) % 1));
			line(
				[
					[bx, 0],
					[bx - 14, horizon * 0.3],
					[bx + 6, horizon * 0.32],
					[bx - 10, horizon * 0.75]
				],
				2,
				'#cfdcff'
			);
			ctx.globalAlpha = 1;
		}
		ridge(horizon, 190 * scale, 130 * scale, (cam + game.pan) * 0.08 * still, col.far, w, h);
		ridge(horizon, 110 * scale, 210 * scale, (cam + game.pan) * 0.18 * still, col.mid, w, h);
		ridge(horizon, 60 * scale, 170 * scale, (cam + game.pan) * 0.35 * still, col.near, w, h);
		if (above > 0) cloudSea(w, h, horizon, (cam + game.pan) * still, above);
		if (game.phase === 'shore') fireworks(w, horizon, still);

		// À l'arrivée, la caméra s'approche du cycliste, posé en bas : le ciel et ses fusées ne bougent pas.
		const arrived = game.phase === 'shore' ? (reduced ? 1 : smooth((SHOW - game.rest - 1.8) / 2.6)) : 0;
		if (arrived > 0) {
			const close = scale * (1 + ((game.vehicle === 'bear' ? 1.4 : 1.85) - 1) * arrived);
			cam += (game.x - (w / close) * 0.42 - cam) * arrived;
			oy += (h * 0.82 - game.y * close - oy) * arrived;
			scale = close;
			ahead = w / scale;
			view = { scale, cam, oy };
		}
		// L'impact secoue le paysage un court instant.
		const jolt = game.ending === 'leap' && still ? Math.max(0, 1 - (game.t - game.groundAt) / 0.45) : 0;
		ctx.translate(0, oy + Math.sin(game.t * 60) * 7 * jolt);
		ctx.scale(scale, scale);
		ctx.translate(-cam, 0);
		const left = cam - 40,
			right = cam + ahead + 40,
			bottom = (h - oy) / scale + 10,
			surface: Point[] = [];
		// Sous la montagne, la plaine continue à l'identique.
		for (let x = left; x <= right; x += 12)
			surface.push([x, x > CLIFF && x < FAR ? bottom + 60 : game.alp ? plainY(x) : bedY(x)]);
		crossings.forEach((c) => decorSurface(c));
		mountain(left, right, bottom, dusk);
		if (game.grove) groveBack(left, right, still);
		else if (right > GROVE.door - 120 && left < GROVE.door + 120)
			hollowTree(GROVE.door, smooth((0.2 - facing) / 0.9));
		grass(left, right, still);
		const soil = () => {
			ctx.beginPath();
			surface.forEach((p) => ctx.lineTo(...p));
			ctx.lineTo(right, bottom);
			ctx.lineTo(left, bottom);
			ctx.closePath();
		};
		soil();
		ctx.fillStyle = col.ground;
		ctx.fill();
		ctx.save();
		soil();
		ctx.clip();
		crossings.forEach((c, i) =>
			([2, 1] as const).forEach((k) => {
				const s = shapes[k],
					floor: Point[] = [];
				for (let l = s.from; l <= s.to; l += 10) floor.push([c.x + l, pathY(c, k, c.x + l)]);
				if (floor[0][0] > right || floor[floor.length - 1][0] < left) return;
				const chosen = i === game.index && (game.pick === k || game.path === k);
				const { place } = c.paths[k];
				const inside = i === game.index && game.path === k ? 1 : 0;
				let shown = opened.get(place) ?? 0;
				// Image isolée (pause, « À mon rythme ») ou mouvement réduit : sans fondu.
				shown = running && still ? shown + (inside - shown) * 0.12 : inside;
				if (Math.abs(inside - shown) < 0.02) shown = inside;
				opened.set(place, shown);
				const cave = chosen ? mix(day.cave, night.cave, dusk * 0.7) : col.cave,
					edge = chosen ? '#f2b45a' : col.road,
					shade = mix('#4a3b38', '#030407', dusk),
					rock = mix('#9b8a80', '#1b1e26', dusk),
					lin = LINTEL[k],
					// Voûte : ouverte sur la rampe, puis rocheuse, toujours sous la route. La conduite est un
					// tuyau de béton : voûte lisse, sans roche.
					flat = c.paths[k].place === 'Grotte claire',
					pipe = c.paths[k].place === 'Grande conduite',
					// Le Vieux tunnel est maçonné : voûte lisse, murs de briques.
					brick = c.paths[k].place === 'Vieux tunnel',
					built = pipe || brick,
					wall = pipe ? mix('#b9b6b0', '#2a2e36', dusk) : brick ? mix('#9c6b58', '#241b1d', dusk) : cave,
					covered = (x: number) => x - c.x >= s.from + lin && x - c.x <= s.to - lin,
					ceiling = (x: number) =>
						covered(x)
							? Math.max(pathY(c, k, x) - 79 - (flat || built ? 0 : 10 * rough(x)), groundY(x) + 6)
							: pathY(c, k, x) - 200,
					hollow = (points: Point[]) => [...points, ...points.map(([x]): Point => [x, ceiling(x)]).reverse()],
					lip = (points: Point[]) => {
						const top = points.filter(([x]) => covered(x));
						if (top.length < 2) return [];
						return [
							...top.map(([x]): Point => [x, ceiling(x)]),
							...top.map(([x]): Point => [x, ceiling(x) + 4 + 6 * rough(x * 1.7 + 40)]).reverse()
						];
					};
				if (shown < 1) {
					// Du dehors : la rampe, puis le tunnel qui suit la pente et s'enfonce dans le noir.
					const len = mouthLength(k),
						mouth = floor.slice(0, len / 10 + 1),
						tunnel = floor.slice(lin / 10, len / 10 + 1),
						x0 = c.x + s.from + lin,
						along = (stops: [number, string][]) => {
							const g = ctx.createLinearGradient(x0, 0, x0 + len - lin, 0);
							for (const [at, color] of stops) g.addColorStop(at, color);
							return g;
						},
						night = (a: number) => shade.replace(')', ` / ${a})`),
						earth = (a: number) => col.ground.replace(')', ` / ${a})`);
					poly(hollow(mouth), wall);
					if (pipe) conduit(c, k, tunnel, ceiling, dusk);
					else if (brick) masonry(c, k, mouth, ceiling, dusk);
					else {
						const roof = lip(tunnel);
						if (roof.length) poly(roof, rock);
					}
					line(mouth, chosen ? 5 : 2.5, edge);
					poly(
						hollow(tunnel),
						along([
							[0, night(0.45)],
							[0.3, night(0.92)],
							[1, night(0.96)]
						])
					);
					poly(
						hollow(tunnel),
						along([
							[0.4, earth(0)],
							[0.75, earth(0.6)],
							[1, earth(1)]
						])
					);
					portal(c, k, x0, 1, dusk);
				}
				if (shown > 0) {
					ctx.globalAlpha = shown;
					poly(hollow(floor), wall);
					// Plus sombre loin des deux entrées.
					const dark = ctx.createLinearGradient(c.x + s.from, 0, c.x + s.to, 0),
						span = s.to - s.from,
						veil = (a: number) => shade.replace(')', ` / ${a})`);
					dark.addColorStop(0, veil(0));
					dark.addColorStop(lin / span, veil(0));
					dark.addColorStop(0.5, veil(0.3));
					dark.addColorStop(1 - lin / span, veil(0));
					dark.addColorStop(1, veil(0));
					poly(hollow(floor), dark);
					// Ombre sous la voûte, puis son bord de roche, avec de petites pointes.
					const vault = floor.filter(([x]) => covered(x));
					if (pipe) conduit(c, k, vault, ceiling, dusk);
					else if (brick) masonry(c, k, floor, ceiling, dusk);
					else if (c.paths[k].place === 'Village troglodyte') village(c, k, vault, ceiling, dusk);
					else if (c.paths[k].place === 'Racines géantes') roots(c, k, vault, ceiling, dusk);
					else if (c.paths[k].place === 'Rivière souterraine') stream(c, k, vault, ceiling, dusk);
					if (!built && vault.length > 1)
						for (const deep of [26, 12])
							poly(
								[
									...vault.map(([x]): Point => [x, ceiling(x)]),
									...vault.map(([x]): Point => [x, ceiling(x) + deep]).reverse()
								],
								veil(0.14)
							);
					const roof = built ? [] : lip(floor);
					if (roof.length) poly(roof, rock);
					for (const [x] of vault) {
						const n = hash(x * 0.13);
						if (flat || built || n < 0.72) continue;
						const y = ceiling(x) + 6;
						poly(
							[
								[x - 4, y],
								[x + 4, y],
								[x, y + 6 + 10 * hash(x * 0.29)]
							],
							rock
						);
					}
					// Pierres sur la paroi du fond, cailloux au sol.
					const bare = !built && c.paths[k].place !== 'Village troglodyte';
					for (let l = s.from + 20; bare && l < s.to - 20; l += 23) {
						const x = c.x + l,
							y = pathY(c, k, x),
							n = hash(l + k * 7.3);
						if (n < 0.22) {
							const r = 6 + 7 * hash(l + 0.4),
								at = Math.min(y - 16 - 38 * hash(l + 0.8), y - 10);
							if (at - r < ceiling(x) + 8) continue;
							ctx.globalAlpha = shown * 0.35;
							ctx.beginPath();
							ctx.ellipse(x, at, r * 1.3, r, 0, 0, 7);
							ctx.fillStyle = rock;
							ctx.fill();
							ctx.globalAlpha = shown;
						} else if (n > 0.7) {
							const r = 2.5 + 2.5 * hash(l + 0.6);
							ctx.beginPath();
							ctx.ellipse(x, y - 1, r * 1.4, r, 0, Math.PI, 2 * Math.PI);
							ctx.fillStyle = rock;
							ctx.fill();
						}
					}
					decor(c, k);
					decorLate(c, k);
					line(floor, chosen ? 5 : 2.5, edge);
					portal(c, k, c.x + s.from + lin, 1, dusk);
					portal(c, k, c.x + s.to - lin, -1, dusk);
					ctx.globalAlpha = 1;
				}
			})
		);
		ctx.restore();
		vale(left, right, still, dusk);
		// Vue d'en haut, la route de la plaine s'efface : il n'y en a qu'une sous les roues.
		ctx.globalAlpha = 1 - 0.75 * smooth((height - 60) / 110);
		line(surface, 4, col.road);
		ctx.globalAlpha = 1;
		if (game.alp) alpine(left, right, bottom, still, above);
		if (right > CLIFF - 400) {
			// La cible, peinte au sol au pied du phare : rouge au centre, blanche autour, deux fanions aux bords.
			target(still);
			// L'autre rive : un phare allumé, visible depuis la falaise quand l'écran le permet.
			placed(TARGET.x + 120, groundY(TARGET.x + 120), () => {
				poly(
					[
						[-12, 0],
						[-8, -110],
						[8, -110],
						[12, 0]
					],
					'#e8e2e4'
				);
				// Pile dans la cible : le phare balaie le ciel pendant toute la fête.
				if (game.landing === 2 && game.phase === 'shore') beam(still);
				ctx.globalAlpha = 0.3;
				disc(0, -118, 40, '#ffe27a');
				ctx.globalAlpha = 1;
				disc(0, -118, 10, '#ffe27a');
			});
		}
		// Lueur du phare à l'horizon, depuis la falaise.
		if (game.x > CLIFF - 900 && game.x < FAR - ahead * 0.8) {
			const gx = cam + ahead * 0.93,
				gy = groundY(CLIFF) - 40;
			ctx.globalAlpha = 0.35;
			disc(gx, gy, 16, '#ffe27a');
			ctx.globalAlpha = 1;
			disc(gx, gy, 4, '#ffe27a');
		}
		const lower: Crossing | undefined = crossings[game.index];
		crossings.forEach((c) =>
			([0, 1, 2] as const).forEach((k) => {
				const p = c.paths[k],
					s = shapes[k],
					y = (l: number) => pathY(c, k, c.x + l) - 2,
					// Posés sur la pente de la rampe, et non à plat au-dessus.
					lie = (l: number) => Math.atan2(y(l + 12) - y(l - 12), 24);
				if (c.x + s.to < left || c.x > right) return;
				// Du dehors, seuls l'obstacle et le véhicule se voient : ils sont dans l'amorce.
				const open = !k || (opened.get(p.place) ?? 0) > 0.5;
				if (p.hazard)
					placed(
						c.x + s.hazard,
						y(s.hazard),
						() => {
							if (p.hazard === 'tronc') {
								// Rondin couché en travers du chemin, vu de trois quarts : le flanc d'écorce,
								// un moignon de branche, un peu de mousse, et la coupe avec ses cernes face au cycliste.
								const bark = mix('#6b5250', '#2c2224', dusk),
									groove = mix('#4a3532', '#120d0e', dusk),
									wood = mix('#dcb48a', '#6e5a48', dusk),
									ring = mix('#a5774f', '#3e3028', dusk),
									moss = mix('#6f9f55', '#1d4636', dusk),
									oval = (rx: number, ry: number, fill: string, stroke?: string) => {
										ctx.beginPath();
										ctx.ellipse(13, -10, rx, ry, 0, 0, 7);
										ctx.fillStyle = fill;
										ctx.fill();
										if (!stroke) return;
										ctx.lineWidth = 1.2;
										ctx.strokeStyle = stroke;
										ctx.stroke();
									};
								line(
									[
										[-14, -10],
										[8, -10]
									],
									20,
									bark
								);
								line(
									[
										[-14, -3],
										[8, -3]
									],
									6,
									groove
								);
								for (const [a, b, h] of [
									[-16, -6, -14],
									[-3, 6, -16],
									[-9, 2, -9]
								])
									line(
										[
											[a, h],
											[b, h]
										],
										1.5,
										groove
									);
								poly(
									[
										[-4, -18],
										[-7, -25],
										[-3, -26],
										[0, -18]
									],
									bark
								);
								disc(-5, -25.5, 1.8, wood);
								disc(-13, -18.5, 3, moss);
								disc(-9.5, -19.5, 2.5, moss);
								disc(-16.5, -16, 2.5, moss);
								oval(5.5, 10, bark);
								oval(4, 8.5, wood, ring);
								oval(2.4, 5, wood, ring);
								disc(13, -10, 1, ring);
								line(
									[
										[13, -10],
										[15.5, -16]
									],
									1,
									groove
								);
							} else
								// Éclats de bouteille : quelques pointes inégales, penchées, serrées sur la route.
								for (const [x, h, w, bend] of GLASS) {
									poly(
										[
											[x - w, 1],
											[x + bend, -h],
											[x + w, 1]
										],
										'#bdf3ff'
									);
									line(
										[
											[x - w * 0.3, -1],
											[x + bend * 0.8, -h * 0.75]
										],
										1,
										'#ffffff'
									);
								}
						},
						lie(s.hazard)
					);
				if (!game.taken.includes(p.place))
					placed(
						c.x + s.object,
						y(s.object),
						() => {
							ctx.globalAlpha = 0.35;
							disc(0, -22, 33, '#ffe7a8');
							ctx.globalAlpha = 1;
							drawVehicle(p.vehicle, 0, false, 0, 0);
						},
						lie(s.object)
					);
				if (open && p.extra && !owns(game, p.extra))
					placed(c.x + s.extra, y(s.extra), () => {
						ctx.globalAlpha = 0.35;
						disc(0, -26, 30, '#ffe7a8');
						ctx.globalAlpha = 1;
						if (p.extra === 'jet') drawVehicle('jet', 0, false, 0, 0);
						else {
							poly(
								[
									[0, -50],
									[15, -28],
									[0, -4],
									[-15, -28]
								],
								'#d0475a'
							);
							poly(
								[
									[0, -50],
									[15, -28],
									[0, -28]
								],
								'#f7d08a'
							);
						}
					});
			})
		);
		const airborne = airborneOrShore();
		// Le deltaplane attend au bord, pour qui n'a pas d'autre moyen de traverser.
		if (!game.hasJet && game.vehicle !== 'glider' && !airborne && right > EDGE - 60 && left < EDGE + 60)
			placed(EDGE + 44, groundY(EDGE + 44) - 2, () => {
				ctx.globalAlpha = 0.35;
				disc(0, -26, 46, '#ffe7a8');
				ctx.globalAlpha = 1;
				drawVehicle('glider', 0, false, 0, 0);
			});
		if (right > LEAP.rock - 120 && left < LEAP.rock + 120) rock(still);
		const wet = wetness(game),
			cable = onCable(game),
			y = airborne ? game.y : riderY(game, game.x),
			slope = airborne || cable
				? 0
				: overCrevasse(game)
					? // En vol, les skis suivent la trajectoire : nez levé à la montée, baissé à la descente.
						Math.atan(game.vy / Math.max(1, game.v)) * 0.8
					: Math.atan((riderY(game, game.x + 14) - riderY(game, game.x - 14)) / 28);
		lakeBed(left, right, still);
		fork(left, right);
		const hopping = overCrevasse(game),
			foot = onFoot(game),
			// Désarçonné par l'ours, une fois retombé : étourdi, sur le dos.
			// Seulement pour cet arrêt-là : les autres (foudre, crevaison…) gardent leur propre animation.
			dazed =
				game.stopped > 0 &&
				game.t - game.thrown > GREED.fly &&
				game.t - game.thrown <= game.stoppedFor - game.stopped + 0.05;
		const tilt = game.vehicle === 'hover' ? slope * 0.35 : game.vehicle === 'jet' ? 0 : slope;
		const since = game.t - game.changed,
			leap = game.t - game.jumped;
		let hop = leap < 0.7 ? Math.sin((leap / 0.7) * Math.PI) * 24 : 0;
		if (since < 0.6 && game.previous !== 'bear') {
			if (still) hop += Math.sin((since / 0.6) * Math.PI) * 14;
			ctx.globalAlpha = 1 - since / 0.6;
			placed(
				game.x - since * 130,
				y - 2,
				() => drawVehicle(game.previous, game.spin, false, game.t, 0),
				slope
			);
			ctx.globalAlpha = 1;
		}
		if (right > CLIFF && left < FAR) mist(left, right, bottom, still, 0.28);
		rings(left, right, still, false);

		// Le corps répond aussitôt à la commande : c'est lui, et non le bouton, qui montre l'effort.
		braked += ((braking ? 1 : 0) - braked) * 0.15;
		effort += ((pushing && !braking ? 1 : 0) - effort) * 0.15;
		const wanted = game.stopped ? 0.3 : rush * 0.1 + effort * 0.08 - braked * 0.16;
		// Très léger tassement : la roue avant s'enfonce au freinage, l'arrière à l'accélération. L'autre
		// reste posée, et l'enfoncement ne dépasse pas l'épaisseur du trait de route (4).
		const rolling = game.phase === 'ride' && !game.stopped && !hopping && wet < 0.2 && !surfing(game);
		const sink = rolling ? braked * 1.4 - effort * 0.6 : 0;
		const base = wheelbase[game.vehicle];
		const pitch = base ? Math.asin(sink / base) : 0;
		const pivot = (base / 2) * (sink > 0 ? -1 : 1);
		facing += ((game.phase === 'ride' && game.v < 0 ? -1 : 1) - facing) * 0.14;
		drive += (game.drive - drive) * 0.06;
		if (galloping(game)) strideMarks(still);
		// L'atterrissage de l'ours soulève un grand nuage.
		const landed = game.t - game.groundAt;
		if (game.phase === 'shore' && game.vehicle === 'bear' && still && landed < 0.9) {
			const f = landed / 0.9;
			ctx.globalAlpha = (1 - f) * 0.8;
			for (let i = 0; i < 18; i += 1) {
				const side = i % 2 ? 1 : -1,
					d = 20 + i * 7;
				disc(
					game.x + side * d * (0.4 + f),
					y - 4 - f * (18 + (i % 4) * 14),
					(6 + (i % 3) * 3) * (1 - f * 0.6),
					col.road
				);
			}
			ctx.globalAlpha = 1;
		}
		// Cabriole d'autant plus franche que le choc était rapide.
		const gone = game.stopped ? (game.stoppedFor - game.stopped) / 0.7 : 1;
		const flip =
			still && game.stopped && game.stopKind !== 'foudre' && game.stoppedFor > 1.5 && gone < 1 ? gone : 0;
		if (flip) hop += Math.sin(flip * Math.PI) * 44;
		// Glissé du dos de l'ours dressé : on retombe de sa hauteur, en arrière.
		const slid = (game.t - game.thrown) / GREED.fly,
			backward = slid >= 0 && slid < 1;
		if (backward) hop += 80 * (1 - slid * slid);
		// Surf : les roues passent sous la surface et la planche flotte dessus. L'enfoncement vient en
		// entrant dans l'eau et s'efface pendant que le skateboard coule.
		const afloat =
			game.surfTo && game.lake
				? smooth((game.x - LAKE.from - 55) / 80) * (1 - smooth((game.x - game.surfTo) / 140))
				: 0;
		hop -= afloat * 8;
		const depth = cable || game.cavern ? 0 : (sinks[game.vehicle] ?? 0) * snowAt(game);
		hop -= depth;
		if (inCave(game)) din(still);
		if (game.kiteOpen && still) hop += 4 + Math.sin(game.t * 6) * 4;
		grip = null;
		// Le cerf-volant se déplie au bout de sa ficelle, ou se replie sur le dos.
		kiteShow += ((game.kiteOpen ? 1 : 0) - kiteShow) * (still ? 0.12 : 1);
		if (game.stopped && game.stopKind === 'foudre') col = { ...col, rider: '#85858f', helmet: '#5d5d68' };
		placed(
			game.x,
			y - 2 - hop,
			() => {
				// Demi-tour sur place : le cycliste se retourne, sans jamais devenir invisible de profil.
				if (facing < 0.99) ctx.scale(Math.sign(facing || 1) * Math.max(0.12, Math.abs(facing)), 1);
				// Sous l'eau, le buste reste droit.
				// Au hourra, on se redresse sur le vélo.
				const proud = game.vehicle === 'route' ? -0.75 : game.vehicle === 'jet' ? 0 : -0.4;
				lean = game.phase === 'shore' ? proud : wet > 0.2 ? 0 : wanted;
				// Replié, le cerf-volant tient sur le dos, derrière le jetpack ; ouvert, il est au bout de sa ficelle.
				if (game.hasKite && kiteShow < 0.5) strapped(() => foldedKite(game.burn > 0), 0.7, 10, -0.6);
				if (game.hasJet && !airborne) strapped(foldedJet, 0.55, 6);
				if (cable) hanging(game.vehicle, still ? game.t : 0);
				else if (dazed) lying(still ? game.t : 0);
				else if (foot) pushed(game.vehicle, still ? game.t : 0);
				else {
					ctx.save();
					ctx.translate(pivot, base ? 0 : Math.abs(sink));
					ctx.rotate(pitch);
					ctx.translate(-pivot, 0);
					// Derrière le skieur, dans le repère de la pente : il suit le dos (posé à l'image précédente).
					if (game.carried) onBack(game.carried);
					drawVehicle(
						game.vehicle,
						// Retourné, le dessin est en miroir : la roue et les pédales tournent alors en sens inverse.
						facing < 0 ? -game.spin : game.spin,
						true,
						still ? game.t : 0,
						wet > 0.2 || game.phase === 'shore'
							? 0
							: game.vehicle === 'ski'
								? effort
								: Math.max(braked, rush, effort * 0.5, slope > 0.2 ? 0.8 : 0)
					);
					ctx.restore();
				}
				// Posés sur la tête telle qu'elle vient d'être dessinée : ils oscillent avec elle.
				const mask = face;
				if (wet > 0.2) {
					line(
						[
							[mask[0] + 1, mask[1] + 1],
							[mask[0] + 8, mask[1] + 1]
						],
						5,
						'#8fe3ff'
					);
					line(
						[
							[mask[0] - 4, mask[1] + 5],
							[mask[0] - 9, mask[1] + 2],
							[mask[0] - 9, mask[1] - 16]
						],
						2,
						'#f2b45a'
					);
					for (let i = 0; i < 4; i += 1) {
						const f = ((still ? game.t * 0.7 : 0.4) + i * 0.27) % 1;
						ctx.beginPath();
						ctx.arc(mask[0] - 8 - f * 26 + Math.sin(f * 9 + i) * 3, mask[1] - 18 - f * 48, 2 + f * 2.5, 0, 7);
						ctx.lineWidth = 1.2;
						ctx.strokeStyle = '#e8fbff';
						ctx.stroke();
					}
				}
				if (
					((surfing(game) && afloat > 0.2) || (game.vehicle === 'hover' && inLake(game.x))) &&
					!game.path &&
					still
				)
					for (let i = 0; i < 7; i += 1) {
						const f = (game.t * 1.6 + i / 7) % 1;
						disc(
							-22 - f * (26 + game.v * 0.16),
							2 - afloat * 8 - Math.sin(f * Math.PI) * (10 + (i % 3) * 7 + rush * 12),
							2.4 - f,
							'#e8fbff'
						);
					}
				if (game.phase === 'shore') {
					cheer(still ? (1 + Math.sin(game.rest * 8)) / 2 : 1);
				}
				if (game.stopped && game.stopKind === 'foudre') {
					ctx.globalAlpha = 0.6;
					[0, 1, 2].forEach((i) =>
						disc(-4 + i * 7, -76 - ((i * 9 + (game.stoppedFor - game.stopped) * 22) % 34), 4 + i, '#8b8b92')
					);
					ctx.globalAlpha = 1;
				}
				if (game.stopped) {
					ctx.font = '700 22px system-ui';
					ctx.textAlign = 'center';
					ctx.lineWidth = 3;
					ctx.strokeStyle = '#202030';
					ctx.fillStyle = '#fff';
					const m = { verre: 'pssst…', tronc: 'ouille', foudre: 'bzzz', roche: 'bong !', '': '' }[game.stopKind];
					ctx.strokeText(m, 0, -88);
					ctx.fillText(m, 0, -88);
				}
			},
			flip
				? tilt + flip * Math.PI * 2 * (backward ? -1 : 1)
				: game.phase === 'flight'
					? game.vehicle === 'glider'
						? Math.max(-0.32, Math.min(0.3, game.vy / 420))
						: Math.max(-0.2, Math.min(0.35, (game.v - 150) / 700 + game.vy / 1400))
					: game.phase === 'leap'
						? -0.3 + ((game.x - EDGE) / (LANDING - EDGE)) * 0.6 + game.vy * 0.18
						: tilt
		);
		if (depth > 0.2 && !foot) powder(depth);
		// L'ours a senti le miel : arrêté, il renifle l'odeur venue de devant (« ? »), puis la trouve (« ! »).
		const sniffed = game.t - game.craved,
			found = sniffed - GREED.halt - GREED.smell;
		if (sniffing(game) && sniffed > 0.5) {
			const show = smooth((sniffed - 0.5) / 0.5) * (1 - smooth((sniffed - GREED.halt - GREED.smell + 0.4) / 0.4)),
				nose: Point = [game.x + 102, y - hop - 86],
				drift = still ? game.t * 60 : 0;
			ctx.globalAlpha = show * 0.7;
			for (let i = 0; i < 3; i += 1) {
				const wisp: Point[] = [];
				for (let k = 0; k <= 12; k += 1) {
					const d = 14 + k * 15 + i * 30;
					wisp.push([nose[0] + d, nose[1] - 6 + i * 7 + Math.sin((d + drift) / 14 + i * 2) * (2 + k * 0.5)]);
				}
				line(wisp, 2, '#e3a63c');
			}
			ctx.globalAlpha = 1;
			if (sniffed > 1.1) mark('?', game.x + 74, y - hop - 128, show);
		}
		if (craving(game) && found > 0 && found < 1.2) mark('!', game.x + 74, y - hop - 128, 1 - smooth((found - 0.8) / 0.4));
		if (hiveFront) hiveTree(hiveFront);
		hiveFront = null;
		if (game.alp) wisps(left, right, still);
		rings(left, right, still, true);
		secrets(still);
		bees(still);
		if (game.phase === 'swim') mist(left, right, bottom, still, 0.45);
		water(left, right, still);
		if (game.hasKite) {
			// Le fil part de la main, telle que le bras vient d'être dessiné ; à défaut, du buste.
			const held = grip ? ctx.getTransform().inverse().transformPoint(grip) : null,
				hx = held ? held.x : game.x + 8,
				hy = held ? held.y : y - hop - 56;
			if (kiteShow > 0.02) {
				const kx = hx + 87 * kiteShow,
					ky = hy - 109 * kiteShow;
				ctx.globalAlpha = Math.min(1, kiteShow * 1.5);
				drawKite(kx, ky, '#d0475a', still ? game.t : 0, hx, hy);
				ctx.globalAlpha = 1;
			}
			if (game.kiteOpen && game.charge - CHARGE.wait > CHARGE.crackle) {
				for (let i = 1; i < 5; i += 1) {
					const px = hx + (i * 87) / 5,
						py = hy - (i * 109) / 5,
						j = still ? Math.sin(game.t * 9 + i * 2) * 4 : 2;
					line(
						[
							[px - 8, py - 5 + j],
							[px - 2, py + 4],
							[px + 3, py - 4],
							[px + 9, py + 5 - j]
						],
						2.5,
						'#ffe27a'
					);
				}
				[-6, 0, 6].forEach((d) =>
					line(
						[
							[game.x + 8 + d, y - hop - 68],
							[game.x + 8 + d * 1.7, y - hop - 80]
						],
						2,
						col.rider
					)
				);
			}
		}
		if (still && age < 0.35) {
			ctx.globalAlpha = 1 - age / 0.35;
			const by = groundY(game.boltX) - 60;
			line(
				[
					[game.boltX + 30, by - 330],
					[game.boltX + 8, by - 190],
					[game.boltX + 24, by - 180],
					[game.boltX, by]
				],
				3,
				'#cfdcff'
			);
			ctx.globalAlpha = 1;
		}
		if (!under && weather.rain > 0.02) {
			ctx.globalAlpha = weather.rain * 0.5;
			for (let i = 0; i < 90; i += 1) {
				const rx = left + ((((i * 137.5 - game.x * 0.5) % (right - left)) + (right - left)) % (right - left)),
					fall = still ? game.t * 420 : 0;
				const ry = groundY(rx) - ((((i * 71 - fall) % 330) + 330) % 330);
				line(
					[
						[rx, ry],
						[rx + weather.wind * 9, ry + 13]
					],
					1.4,
					'#8fb4d8'
				);
			}
			ctx.globalAlpha = 1;
		}
		blow(weather.wind, ahead, still === 1 && !under && (!game.alp || height < 120));

		// Ombre du deltaplane au sol, sur l'autre rive : elle grandit et fonce en approchant, pour juger la hauteur.
		if (game.phase === 'flight' && game.vehicle === 'glider' && game.x > FAR) {
			const ground = groundY(game.x),
				near = 1 - Math.max(0, Math.min(1, (ground - game.y) / 260));
			ctx.globalAlpha = 0.3 + near * 0.5;
			ctx.beginPath();
			ctx.ellipse(game.x, ground - 1, 18 + near * 26, 3 + near * 3, 0, 0, 7);
			// Couleur de la route : contrastée sur le sol, de jour comme de nuit.
			ctx.fillStyle = col.road;
			ctx.fill();
			ctx.globalAlpha = 1;
		}
		// En deltaplane, la cible encore hors de l'écran s'annonce au bord droit, à sa hauteur.
		if (game.phase === 'flight' && game.vehicle === 'glider' && TARGET.x > cam + ahead - 30) {
			const top = -oy / scale + 50,
				low = (h - oy) / scale - 50,
				ty = Math.max(top, Math.min(low, groundY(TARGET.x) - 10));
			placed(cam + ahead - 40, ty, () => {
				ctx.globalAlpha = 0.9;
				disc(0, 0, 22, '#fcf7f8');
				ctx.globalAlpha = 1;
				disc(0, 0, 15, '#d0475a');
				disc(0, 0, 10, '#fcf7f8');
				disc(0, 0, 5, '#d0475a');
				line(
					[
						[26, -7],
						[33, 0],
						[26, 7]
					],
					3,
					'#f2b45a'
				);
			});
		}
		// Objets encore hors de l'écran : icônes au bord droit, pour choisir en connaissance de cause.
		if (
			lower &&
			!game.path &&
			!lower.paths.some((p) => game.places.includes(p.place)) &&
			game.x > lower.x - 700 &&
			game.x < lower.x + shapes[1].from
		) {
			([0, 1, 2] as const)
				.filter((i) => {
					const { extra } = lower.paths[i];
					// Un extra caché dans une galerie garde son icône jusqu'à l'entrée.
					const hidden = i > 0 && extra !== undefined && !owns(game, extra);
					return (
						(hidden || lower.x + shapes[i].object > cam + ahead - 20) && (i !== 2 || game.x < lower.x)
					);
				})
				.forEach((i) => {
					placed(
						cam + ahead - 54,
						[groundY(game.x) - 150, groundY(game.x) - 70, groundY(game.x) + 110][i],
						() => {
							ctx.globalAlpha = 0.9;
							disc(0, -20, 34, '#fcf7f8');
							ctx.globalAlpha = 1;
							const keep = col;
							col = day;
							ctx.scale(0.8, 0.8);
							drawVehicle(lower.paths[i].vehicle, 0, false, 0, 0);
							col = keep;
							const more = lower.paths[i].extra;
							if (more && !owns(game, more))
								placed(
									20,
									-46,
									() => (more === 'jet' ? foldedJet() : foldedKite(false)),
									more === 'jet' ? 0 : 0.5
								);
							line(
								[
									[38, -32],
									[46, -24],
									[38, -16]
								],
								3,
								'#f2b45a'
							);
						}
					);
				});
		}
		if (running && rush > 0.1)
			for (let i = 0; i < 7; i += 1) {
				const lx = game.x - 34 - ((i * 53 + (game.x + game.pan) * 1.4) % 150),
					ly = y - 12 - ((i * 29) % 62);
				ctx.globalAlpha = rush * 0.7;
				line(
					[
						[lx, ly],
						[lx - 18 - rush * 34, ly]
					],
					2,
					col.road
				);
				ctx.globalAlpha = 1;
			}
		// Poussière au ras des roues, au sol et à sec : à l'accélération, et au freinage tant qu'il ralentit.
		const grounded =
			game.phase === 'ride' && !cable && !hopping && wet < 0.2 && game.vehicle !== 'hover' && !surfing(game);
		const skid = braked * smooth((game.v - 72) / 90);
		const dust = Math.max(effort, skid);
		if (running && still && dust > 0.05 && grounded && !game.stopped) {
			const rear = Math.max(9, wheelbase[game.vehicle] / 2 + 4);
			for (let i = 0; i < 4; i += 1) {
				const f = (game.t * 2.4 + i / 4) % 1;
				ctx.globalAlpha = dust * (0.5 + skid * 0.2) * (1 - f);
				const dx = game.x - rear - f * 34;
				disc(dx, riderY(game, dx) - 5 - f * 10 - (i % 2) * 3, 2 + f * (3.5 + skid * 2), snowAt(game) > 0.5 ? '#ffffff' : col.road);
			}
			ctx.globalAlpha = 1;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		// Le passage par l'arbre se fait dans un bref fondu au noir.
		const door = 1 - (game.t - game.doorAt) / 0.6;
		if (door > 0) {
			ctx.globalAlpha = Math.min(1, door);
			ctx.fillStyle = '#0f1823';
			ctx.fillRect(0, 0, w, h);
			ctx.globalAlpha = 1;
		}
	}
	/** Points d'un mot, lus sur un canvas hors écran ; largeur ramenée à 1, centrée sur 0. */
	let wordPoints: Point[] | null = null;
	function word(text: string): Point[] {
		if (wordPoints) return wordPoints;
		const c = document.createElement('canvas'),
			k = c.getContext('2d', { willReadFrequently: true }),
			step = 4;
		if (!k) return [];
		c.width = 620;
		c.height = 120;
		k.font = `700 76px ${getComputedStyle(canvas).getPropertyValue('--font-heading') || 'sans-serif'}`;
		k.textAlign = 'center';
		k.textBaseline = 'middle';
		k.fillText(text, 310, 60, 600);
		const { data } = k.getImageData(0, 0, c.width, c.height),
			dots: Point[] = [];
		for (let y = 0; y < c.height; y += step)
			for (let x = 0; x < c.width; x += step)
				if (data[(y * c.width + x) * 4 + 3] > 128) dots.push([(x - 310) / 620, (y - 60) / 620]);
		wordPoints = dots;
		return dots;
	}
	/** Gerbes douces, deux par seconde au plus et sans éclair ; figées en mouvement réduit. */
	function fireworks(w: number, horizon: number, still: number) {
		const t = SHOW - game.rest,
			count = 7,
			size = Math.min(w / 700, horizon / 300, 1.6);
		const burst = (
			cx: number,
			cy: number,
			age: number,
			life: number,
			radius: number,
			color: string | readonly string[],
			shape: readonly Point[],
			dot = 0
		) => {
			const open = 1 - (1 - Math.min(1, age / (life * 0.5))) ** 3,
				fade = Math.min(1, age / 0.15) * (1 - smooth((age - life * 0.45) / (life * 0.55))),
				fall = age * age * (dot ? 2 : 9) * size;
			ctx.globalAlpha = fade * (dot ? 1 : 0.6);
			for (let i = 0; i < shape.length; i += 1) {
				const [px, py] = shape[i];
				disc(
					cx + px * radius * open,
					cy + py * radius * open + fall,
					dot ? dot * (0.85 + (i % 3) * 0.15) : (1.4 + (i % 3) * 0.5) * Math.max(1, size),
					Array.isArray(color) ? color[i % color.length] : color
				);
			}
			ctx.globalAlpha = 1;
		};
		for (let i = 0; i < count; i += 1) {
			const age = still ? t - 0.1 - i * 0.5 : i < 4 ? 0.75 : -1;
			const x = w * (0.12 + ((i * 0.618 + 0.2) % 1) * 0.76),
				y = horizon * (0.2 + ((i * 0.414 + 0.1) % 1) * 0.34);
			if (age > 0 && age < 0.45) {
				const f = age / 0.45;
				line(
					[
						[x, horizon - (horizon - y) * f + 14],
						[x, horizon - (horizon - y) * f]
					],
					2.5,
					'#ffe7a8'
				);
			} else if (age >= 0.45 && age < 2.2) {
				const n = 30 + (i % 3) * 8,
					shape = Array.from({ length: n }, (_, k): Point => {
						const a = k * 2.39996,
							d = 0.45 + 0.55 * Math.sqrt((k + 0.5) / n);
						return [Math.cos(a) * d, Math.sin(a) * d];
					});
				burst(
					x,
					y,
					age - 0.45,
					1.75,
					(46 + (i % 4) * 11) * size,
					i % 4 === 3 ? sparks : sparks[i % sparks.length],
					shape
				);
			}
		}
		// Le mot s'ouvre presque avec les premières gerbes, devant elles.
		const said = t - (SHOW - WORD),
			wide = Math.min(w * 0.9, 680, horizon * 2.6);
		if (said > 0)
			burst(
				w * 0.5,
				horizon * 0.36,
				still ? said : 1,
				WORD - 0.2,
				wide,
				sparks,
				word('Félicitations !'),
				wide / 340
			);
	}
	/** Vent : fait naître les rafales et dessine celles qui vivent encore. */
	function blow(wind: number, ahead: number, visible: boolean) {
		const now = game.t,
			force = Math.abs(wind),
			any = (from: number, to: number) => from + Math.random() * (to - from);
		if (gustAt > now + 2) gustAt = now;
		if (visible && running && force > 0.1 && now > gustAt) {
			// Plus le vent est fort, plus elles se suivent ; jamais à intervalle régulier.
			gustAt = now + any(0.12, 0.5) / force;
			const way = Math.sign(wind);
			gusts.push({
				at: now,
				life: any(0.8, 1.4),
				x: game.x + any(way > 0 ? -0.25 : 0, way > 0 ? 0.7 : 1) * ahead,
				up: any(28, 210),
				length: any(90, 210),
				way,
				wave: any(5, 13) * (Math.random() < 0.5 ? -1 : 1),
				curl: Math.random() < 0.35 ? any(9, 15) : 0,
				force,
				leaf: Math.random() < 0.45
			});
		}
		// Au passage de la plaine à la montagne, elles suivent le décor.
		for (const g of gusts) g.x += panned - game.pan;
		panned = game.pan;
		gusts = gusts.filter((g) => now >= g.at && now - g.at < g.life);
		if (!visible) return;
		for (const g of gusts) drawGust(g, (now - g.at) / g.life);
	}
	/** `f` : avancée de la rafale, de 0 à 1. La tête file devant, la queue la rattrape. */
	function drawGust(g: Gust, f: number) {
		const y = plainY(g.x) + cameraSink() - g.up,
			drift = f * 130,
			loop = g.curl ? 0.62 : 1;
		const at = (u: number): Point => {
			const v = Math.min(u, loop) / loop,
				straight = g.length * loop;
			const x = v * straight,
				h = Math.sin(v * Math.PI * 1.5) * g.wave;
			if (u <= loop) return [g.x + g.way * (x + drift), y + h];
			// Boucle finale, enroulée vers le haut et de plus en plus serrée.
			const turn = ((u - loop) / (1 - loop)) * Math.PI * 1.7,
				radius = g.curl * (1 - ((u - loop) / (1 - loop)) * 0.45);
			return [g.x + g.way * (x + drift + Math.sin(turn) * radius), y + h - g.curl + Math.cos(turn) * radius];
		};
		const head = Math.min(1, f * 1.7),
			tail = Math.max(0, f * 1.7 - 0.7),
			steps = 26;
		ctx.lineCap = 'round';
		for (let i = 0; i < steps; i += 1) {
			const a = tail + ((head - tail) * i) / steps,
				b = tail + ((head - tail) * (i + 1)) / steps;
			const taper = Math.sin((Math.PI * (i + 1)) / (steps + 1));
			ctx.globalAlpha = 0.42 * g.force * Math.sin(Math.PI * f) * (0.35 + taper * 0.65);
			line([at(a), at(b)], 0.7 + taper * 2.3, col.road);
		}
		if (g.leaf) {
			const [lx, ly] = at(Math.min(loop, 0.15 + f * 0.85));
			ctx.globalAlpha = Math.sin(Math.PI * f) * 0.9;
			placed(
				lx,
				ly + 9 + Math.sin(f * 9) * 7,
				() => {
					ctx.beginPath();
					ctx.ellipse(0, 0, 5, 2.2, 0, 0, 7);
					ctx.fillStyle = col.tree;
					ctx.fill();
				},
				g.way * f * 7 + g.wave
			);
		}
		ctx.globalAlpha = 1;
	}
	/** Mer de brume au fond du vide ; redessinée devant l'ours quand il y nage. */
	function mist(left: number, right: number, bottom: number, still: number, alpha: number) {
		const top: Point[] = [];
		for (let x = Math.max(CLIFF, left); x <= Math.min(FAR, right); x += 20)
			top.push([x, FLIGHT.mist - 6 + Math.sin(x / 70 + (still ? game.t * 0.8 : 0)) * 7]);
		if (top.length < 2) return;
		ctx.globalAlpha = alpha;
		poly([...top, [top[top.length - 1][0], bottom], [top[0][0], bottom]], '#d4e9ea');
		ctx.globalAlpha = 1;
	}
	/** Rocher plat de la dernière foulée ; il s'éclaire quand l'ours est lancé. */
	function rock(still: number) {
		placed(LEAP.rock + 6, groundY(LEAP.rock), () => {
			const lit = game.charging ? 0.55 + (still ? Math.sin(game.t * 9) * 0.2 : 0) : 0;
			if (lit) {
				ctx.globalAlpha = lit * 0.5;
				ctx.beginPath();
				ctx.ellipse(0, 0, 120, 26, 0, 0, 7);
				ctx.fillStyle = '#f2b45a';
				ctx.fill();
				ctx.globalAlpha = 1;
			}
			poly(
				[
					[-78, 4],
					[-64, -5],
					[62, -6],
					[80, 4]
				],
				'#77727a'
			);
			poly(
				[
					[-64, -5],
					[62, -6],
					[54, -1],
					[-56, 0]
				],
				lit ? '#f2b45a' : '#98929a'
			);
		});
	}
	/** Décalage vertical de la caméra par rapport à la route ; nul aux deux raccords avec la plaine. */
	function cameraSink() {
		// Dans la vallée, la caméra descend presque autant que le chemin : la route reste en haut de l'image.
		if (game.low)
			return 0.72 * Math.max(valeDepth(game.x), valeDepth(game.x + 230)) * smooth((game.x - VALE.from) / 250);
		if (!game.alp) return 0;
		const here = (u: number) => {
			const level = game.cavern
				? cavernY(u)
				: woodsView > 0
					? alpBase(u) + (woodsY(u) - alpBase(u)) * woodsView
				: onCable(game)
					? riderY(game, ALP.x + Math.min(u, ALP.dock))
					: alpBase(u);
			return level - plainY(ALP.x + u);
		};
		const u = game.x - ALP.x,
			// En plein saut, la caméra monte avec le skieur pour le garder à l'écran.
			now = game.soaring ? Math.min(here(u), game.y + 40 - plainY(game.x)) : here(u),
			lead = smooth(u / 400) * (1 - smooth((u - ALP.foot) / 300));
		return now + Math.max(-60, Math.min(60, here(u + 230) - now)) * lead;
	}
	/** Mer de nuages derrière la montagne : elle monte et se referme quand on passe au-dessus. */
	function cloudSea(w: number, h: number, horizon: number, shift: number, above: number) {
		for (const [drop, rate, color] of [
			[0, 0.1, '#d3e0e8'],
			[50, 0.22, '#e2ebf0'],
			[110, 0.4, '#eff4f7']
		] as const) {
			const step = 92,
				move = (((shift * rate) % step) + step) % step,
				first = Math.floor((shift * rate) / step),
				top = horizon + drop + (1 - above) * 260;
			ctx.beginPath();
			ctx.rect(0, top, w, h);
			for (let i = -1; i * step < w + 2 * step; i += 1) {
				const size = 40 + (((((first + i) * 37) % 23) + 23) % 23);
				ctx.moveTo(i * step - move + size, top);
				ctx.arc(i * step - move, top, size, 0, 7);
			}
			ctx.globalAlpha = Math.min(1, above * 1.6);
			ctx.fillStyle = color;
			ctx.fill();
		}
		ctx.globalAlpha = 1;
	}
	/**
	 * La montagne, derrière la route. Vue de la plaine, c'est une colline pleine, teintée comme les autres au
	 * loin, qui redescend derrière son premier replat. En s'y engageant, la teinte recule et le flanc
	 * continue de monter. Même dessin avant et après l'entrée : le passage ne se voit pas.
	 */
	function mountain(left: number, right: number, bottom: number, dusk: number) {
		// Au retour, elle est loin derrière : `pan` garde la trace du détour.
		if (!game.alp && game.pan) return;
		const dx = game.alp ? 0 : TRAIL.from - ALP.x,
			from = left - dx - ALP.x,
			// Vue de la plaine, rien au-delà de la colline : la paroi du premier vide, qui tombe du sommet,
			// y dessinerait un trait vertical en travers du ciel.
			to = Math.min(right - dx - ALP.x, game.alp ? ALP.end : HILL.to),
			u = game.alp ? Math.max(0, game.x - ALP.x) : 0,
			grown = smooth(u / 320);
		if (to < -20 || (!game.alp && from > HILL.to)) return;
		ctx.save();
		ctx.translate(dx, 0);
		massif(from, to, bottom, {
			grown,
			tint: 180 + u * 3,
			tone: mix('#5a9f8b', '#0a2038', dusk),
			dusk
		});
		ctx.restore();
	}
	/** Flanc vu de la plaine : il redescend, tant qu'on n'a pas commencé à monter. */
	function slopeAt(u: number, grown: number) {
		if (u <= HILL.from || grown >= 1) return alpGround(u);
		const low = altitude(HILL.from) * (1 - smooth((u - HILL.from) / (HILL.to - HILL.from)));
		return plainY(ALP.x + u) - (low + (altitude(u) - low) * grown);
	}
	/** Roche, couverture du sol et sapins, de `from` à `to` en abscisses locales. */
	function massif(
		from: number,
		to: number,
		bottom: number,
		far: { grown: number; tint: number; tone: string; dusk: number }
	) {
		firs(from, to, far);
		// Profil découpé aux bords exacts des vides ; le fond de la crevasse est le sol de la grotte.
		const marks = [0, ALP.cable + 20, ALP.dock - 20, ALP.lip, ALP.land, ALP.foot];
		const body = ctx.createLinearGradient(0, 265, 0, 265 - 640);
		for (const [at, tone] of strata) body.addColorStop(at, at ? tone : col.ground);
		marks.slice(0, -1).forEach((start, k) => {
			const end = marks[k + 1];
			if (k === 1 || end < from || start > to) return;
			const top: Point[] = [];
			const height = (u: number) => (k === 3 ? cavernY(u) : k ? alpGround(u) : slopeAt(u, far.grown));
			const first = Math.max(start, Math.floor(from / 10) * 10);
			for (let u = first; u < Math.min(end, to + 10); u += 10) top.push([ALP.x + u, height(u)]);
			if (end <= to + 10) top.push([ALP.x + end, height(end - 0.01)]);
			if (top.length < 2) return;
			// Le sol de la crevasse déborde un peu sous ses voisins : sinon une couture se voit.
			const lap = k === 3 ? 2 : 0;
			const flank: Point[] = [
				[top[0][0] - lap, top[0][1]],
				...top,
				[top[top.length - 1][0] + lap, top[top.length - 1][1]],
				[top[top.length - 1][0] + lap, bottom + 60],
				[top[0][0] - lap, bottom + 60]
			];
			poly(flank, body);
			// Couverture : herbe, terre de forêt, éboulis, puis neige, d'un palier à l'autre.
			const cover = ctx.createLinearGradient(top[0][0], 0, top[top.length - 1][0], 0);
			for (let i = 0; i <= 24; i += 1) {
				const x = top[0][0] + ((top[top.length - 1][0] - top[0][0]) * i) / 24;
				cover.addColorStop(i / 24, coverAt(x - ALP.x));
			}
			// Au fond de la crevasse, la neige s'amincit contre les parois.
			const taper = (u: number) => (k === 3 ? smooth((u - start) / 60) * smooth((end - u) / 60) : 1);
			poly([...top, ...top.map(([x, y]): Point => [x, y + thickness(x - ALP.x) * taper(x - ALP.x)]).reverse()], cover);
			line(top, 4, col.road);
			if (k === 0) woods(from, to, far);
			if (k === 0 && far.tint < to) {
				// Au loin, tout prend la teinte des collines ; le tracé du sentier reste deviné.
				const veil = (strength: number) => {
					const g = ctx.createLinearGradient(ALP.x + far.tint, 0, ALP.x + far.tint + TINT, 0);
					for (let i = 0; i <= 8; i += 1)
						g.addColorStop(i / 8, far.tone.replace(')', ` / ${(strength * smooth(i / 8)).toFixed(3)})`));
					return g;
				};
				poly(flank, veil(1));
				line(top, 5, veil(1));
			}
			if (k === 0 && first <= 700 && (game.climb || game.alp)) {
				const lit = ctx.createLinearGradient(ALP.x + 250, 0, ALP.x + 700, 0);
				lit.addColorStop(0, '#f2b45a');
				lit.addColorStop(1, 'rgb(242 180 90 / 0)');
				line(
					top.filter(([x]) => x < ALP.x + 720),
					5,
					lit
				);
			}
			// Parois : celles du vide descendent hors de vue, celles de la crevasse jusqu'à son sol.
			const wall = (u: number, side: number) => {
				const x = ALP.x + u,
					deep = u === ALP.lip || u === ALP.land ? cavernY(u) : bottom + 60;
				line(
					[
						[x, alpGround(u + side * 0.01)],
						[x, deep]
					],
					4,
					col.road
				);
			};
			if ((k === 0 || k === 2) && end < to + 10) wall(end, -1);
			if ((k === 2 || k === 4) && start > from - 10) wall(start, 1);
		});
	}
	const thickness = (u: number) =>
		Math.max(0, (9 + 15 * snowOn(u) + 4 * Math.sin((ALP.x + u) / 37)) * smooth(altitude(u) / 12));
	/** Couleur de la couverture : le palier d'altitude, puis la neige par-dessus. */
	function coverAt(u: number, h = altitude(u), snow = snowOn(u)) {
		const tones = [
				[0, '#6b9a80'],
				[170, '#55806a'],
				[300, '#7a7568'],
				[420, '#8d929c']
			] as const;
		let k = 0;
		while (k < tones.length - 2 && h > tones[k + 1][0]) k += 1;
		const [low, a] = tones[k],
			[high, b] = tones[k + 1];
		const t = Math.max(0, Math.min(1, (h - low) / (high - low)));
		const base = rgb(a).map((n, i) => n + (rgb(b)[i] - n) * t);
		return `rgb(${base.map((n, i) => Math.round(n + (rgb(WHITE)[i] - n) * snow)).join(' ')})`;
	}
	/**
	 * Panneau du sentier : une flèche vers la route, une vers le haut, ornée d'un flocon, et en VTT une
	 * vers le bas, ornée d'une vague, pour le chemin de la cascade.
	 */
	function fork(left: number, right: number) {
		const x = (game.alp ? ALP.x : TRAIL.from) - 60,
			chosen = game.climb || game.alp,
			vale = game.vehicle === 'vtt' && !game.alp,
			down = game.valley || game.low;
		if (right < x - 100 || left > x + 100) return;
		placed(x, plainY(x) - 2, () => {
			line(
				[
					[0, 2],
					[0, -100]
				],
				5,
				'#5d4030'
			);
			placed(
				2,
				-86,
				() => {
					poly(
						[
							[-8, -11],
							[46, -11],
							[60, 0],
							[46, 11],
							[-8, 11]
						],
						chosen ? '#f2b45a' : '#b0563f'
					);
					for (let i = 0; i < 3; i += 1) {
						const a = (i * Math.PI) / 3;
						line(
							[
								[20 - Math.cos(a) * 7.5, -Math.sin(a) * 7.5],
								[20 + Math.cos(a) * 7.5, Math.sin(a) * 7.5]
							],
							2,
							'#ffffff'
						);
					}
				},
				-0.42
			);
			poly(
				[
					[-6, -64],
					[40, -64],
					[53, -54],
					[40, -44],
					[-6, -44]
				],
				chosen || down ? '#b0563f' : '#8a5a40'
			);
			if (vale)
				placed(
					2,
					-26,
					() => {
						poly(
							[
								[-8, -10],
								[44, -10],
								[56, 0],
								[44, 10],
								[-8, 10]
							],
							down ? '#f2b45a' : '#3f7f9a'
						);
						for (const dy of [-3, 3]) {
							const wave: Point[] = [];
							for (let i = 0; i <= 8; i += 1) wave.push([10 + i * 2.5, dy + Math.sin(i * 1.2) * 1.6]);
							line(wave, 1.8, '#ffffff');
						}
					},
					0.38
				);
		});
	}
	/** Devant la montagne : grotte, câble, drapeau, skis, animaux et nuages. */
	function alpine(left: number, right: number, bottom: number, still: number, above: number) {
		// D'en haut, la plaine se perd sous les nuages.
		if (above > 0) {
			const top: Point[] = [];
			for (let x = left; x <= right + 12; x += 12)
				top.push([x, plainY(x) - 96 - 13 * Math.sin(x / 61) - 9 * Math.sin(x / 23)]);
			const veil = ctx.createLinearGradient(0, 265 - 72, 0, 265 + 40);
			veil.addColorStop(0, 'rgb(234 241 245 / 0)');
			veil.addColorStop(1, '#eaf1f5');
			ctx.globalAlpha = above;
			poly([...top, [right + 12, bottom + 60], [left, bottom + 60]], veil);
			ctx.globalAlpha = 1;
		}
		cavern(left, right, still);
		const a = ALP.x + ALP.cable,
			b = ALP.x + ALP.dock;
		if (right > a - 60 && left < b + 60) {
			const rope: Point[] = [];
			const high = alpBase(ALP.cable),
				low = alpBase(ALP.dock);
			for (let i = 0; i <= 60; i += 1) {
				const t = i / 60;
				rope.push([a + (b - a) * t, high + (low - high) * t + 40 * Math.sin(Math.PI * t) * (1 - 0.35 * t) - 92]);
			}
			for (const x of [a, b])
				line(
					[
						[x, groundY(x) - 98],
						[x, groundY(x)]
					],
					7,
					'#6b5250'
				);
			line(rope, 2.5, col.road);
		}
		// Drapeau du sommet.
		placed(ALP.x + ALP.summit + 70, groundY(ALP.x + ALP.summit + 70), () => {
			line(
				[
					[0, 0],
					[0, -70]
				],
				3,
				'#6b5250'
			);
			poly(
				[
					[0, -70],
					[30, -61],
					[0, -52]
				],
				'#d0475a'
			);
		});
		// Skis posés au bord de la piste, et plantés là où la neige s'arrête.
		if (!game.carried && game.x < ALP.x + ALP.skis)
			placed(ALP.x + ALP.skis, groundY(ALP.x + ALP.skis) - 2, () => {
				ctx.globalAlpha = 0.35;
				disc(0, -22, 33, '#ffe7a8');
				ctx.globalAlpha = 1;
				drawVehicle('ski', 0, false, 0, 0);
			});
	}
	/** Écharpes de nuages traversées en montant, et plus bas dans la descente. */
	function wisps(left: number, right: number, still: number) {
		for (const [u, up, size] of [
			[1330, 40, 1],
			[1560, 70, 1.3],
			[1700, 10, 1.1],
			[1860, 60, 0.9],
			[5560, 50, 1.1],
			[5800, 20, 1]
		]) {
			const x = ALP.x + u + (still ? Math.sin(game.t * 0.5 + u) * 14 : 0);
			if (x < left - 260 || x > right + 260) continue;
			placed(x, alpBase(u) - up, () => {
				for (const [dx, dy, rx] of [
					[-70, 5, 80],
					[0, -6, 115],
					[80, 4, 85]
				]) {
					ctx.globalAlpha = 0.34;
					ctx.beginPath();
					ctx.ellipse(dx * size, dy * size, rx * size, 15 * size, 0, 0, 7);
					ctx.fillStyle = '#f2f6f9';
					ctx.fill();
				}
			});
		}
		ctx.globalAlpha = 1;
	}
	/** Grotte de glace : cachée du dehors comme les galeries, sauf l'amorce. */
	function cavern(left: number, right: number, still: number) {
		const floor: Point[] = [];
		for (let u = ALP.fork; u <= ALP.merge; u += 10) floor.push([ALP.x + u, cavernY(u)]);
		if (right < floor[0][0] || left > floor[floor.length - 1][0]) return;
		const inside = game.cavern ? 1 : 0;
		let shown = opened.get('Grotte de glace') ?? 0;
		shown = running && still ? shown + (inside - shown) * 0.12 : inside;
		if (Math.abs(inside - shown) < 0.02) shown = inside;
		opened.set('Grotte de glace', shown);
		const roof = (points: Point[]) => [...points, ...points.map(([x, y]): Point => [x, y - 84]).reverse()];
		// L'entrée s'assombrit vers l'intérieur, puis se perd dans la roche ; choisie, son sol s'allume.
		const mouth = floor.slice(0, 33),
			start = floor[0][0],
			ice = ctx.createLinearGradient(start, 0, start + 320, 0);
		ice.addColorStop(0, '#b9deed');
		ice.addColorStop(0.35, '#86b6cd');
		ice.addColorStop(0.62, '#4f7489');
		ice.addColorStop(0.8, '#56646b');
		ice.addColorStop(1, 'rgb(118 107 96 / 0)');
		const rim = ctx.createLinearGradient(start, 0, start + 320, 0),
			edge = game.dive || (game.cavern && game.x < start + 400) ? '242 180 90' : '232 246 252';
		rim.addColorStop(0.55, `rgb(${edge})`);
		rim.addColorStop(0.9, `rgb(${edge} / 0)`);
		// La glace reste sous la surface, et la crevasse à ciel ouvert.
		ctx.save();
		ctx.beginPath();
		for (const [start, end] of [
			[ALP.fork, ALP.lip],
			[ALP.land, ALP.merge]
		]) {
			ctx.moveTo(ALP.x + start, 2000);
			for (let u = start; u <= end; u += 10) {
				// À l'entrée et à la sortie, la neige s'ouvre ; entre les deux, elle fait un pont intact.
				const bridge = smooth((u - ALP.fork - 130) / 130) * smooth((ALP.merge - 130 - u) / 130);
				ctx.lineTo(ALP.x + u, alpGround(u) + 2 + (thickness(u) - 2) * bridge);
			}
			ctx.lineTo(ALP.x + end, 2000);
			ctx.closePath();
		}
		ctx.clip();
		poly(roof(mouth), ice);
		line(mouth, game.dive ? 6 : 4, rim);
		if (!shown) {
			ctx.restore();
			return;
		}
		ctx.globalAlpha = shown;
		poly(roof(floor), '#a9d3e6');
		for (let i = 30; i < floor.length - 30; i += 5) {
			const [x, y] = floor[i],
				h = 14 + ((i * 13) % 22);
			poly(
				[
					[x - 8, y - 84],
					[x + 8, y - 84],
					[x, y - 84 + h]
				],
				'#e4f3fa'
			);
			if (i % 4 === 2)
				poly(
					[
						[x - 9, y],
						[x - 2, y - h],
						[x + 8, y]
					],
					'#d3ecf7'
				);
		}
		line(floor, 5, '#e8f6fc');
		// Le mot gravé dans la glace : net à petite vitesse, qui se brouille puis s'efface quand on va vite.
		// Il suit le sol lettre par lettre, à hauteur constante : il reste ainsi entier dans la grotte.
		const legible = 1 - smooth((game.v - SECRETS.read + 40) / 160);
		ctx.font = 'italic 700 24px system-ui';
		const wide = ctx.measureText(SECRETS.text).width,
			first = SECRETS.carve - wide / 2;
		if (shown > 0.02 && right > ALP.x + first - 40 && left < ALP.x + first + wide + 40) {
			const along = (u: number) => {
				const tilt = Math.atan((cavernY(u + 12) - cavernY(u - 12)) / 24);
				return { x: ALP.x + u, y: cavernY(u) - 40, tilt };
			};
			// Un bandeau de glace plus sombre, comme une plaque taillée : il dit « quelque chose est là ».
			const band: Point[] = [];
			for (let u = first - 18; u <= first + wide + 18; u += 12) {
				const p = along(u);
				band.push([p.x, p.y - 8]);
			}
			ctx.globalAlpha = shown * 0.55;
			ctx.lineCap = 'round';
			line(band, 38, '#8cc0d8');
			// À toute allure, les lettres tremblent et pâlissent ; en ralentissant, elles deviennent nettes.
			const blur = (1 - legible) * (still ? 9 : 4),
				copies = blur > 1 ? 3 : 1;
			ctx.textAlign = 'left';
			for (let k = 0; k < copies; k += 1) {
				const back = copies > 1 ? (k / (copies - 1)) * blur : 0;
				ctx.globalAlpha = shown * (copies > 1 ? 0.3 + 0.4 * legible : 1);
				let offset = 0;
				for (const letter of SECRETS.text) {
					const size = ctx.measureText(letter).width,
						p = along(first + offset + size / 2 - back);
					placed(p.x, p.y, () => {
						if (k === 0 && legible > 0.6) {
							ctx.fillStyle = '#f4fbff';
							ctx.fillText(letter, -size / 2 + 1.5, 1.5);
						}
						ctx.fillStyle = '#3d7795';
						ctx.fillText(letter, -size / 2, 0);
					}, p.tilt);
					offset += size;
				}
			}
		}
		ctx.globalAlpha = 1;
		ctx.restore();
	}
	/** Neige devant les roues enfoncées : elle les cache, au niveau de la route. */
	function powder(depth: number) {
		const top: Point[] = [];
		const reach = Math.max(20, wheelbase[game.vehicle] / 2 + 16);
		for (let x = game.x - reach; x <= game.x + reach; x += 4) top.push([x, riderY(game, x)]);
		// Sur le sous-bois, la neige est celle de sa couverture, encore mêlée de roche en bas : un blanc pur
		// s'y verrait glisser sous les roues.
		const u = game.x - ALP.x;
		poly(
			[...top, ...top.map(([x, y]): Point => [x, y + depth + 3]).reverse()],
			game.woods ? coverAt(u, woodsAltitude(u), woodsSnow(u)) : WHITE
		);
		// Sur le sous-bois, le bord du sol est la trace dorée du sentier choisi.
		if (game.woods) line(top, 5, '#f2b45a');
		else line(top, 4, col.road);
	}
	/** Sapins : verts en bas, blanchis en montant, rares vers le sommet. */
	function firs(from: number, to: number, far: { grown: number; tint: number; tone: string }) {
		for (let i = Math.max(0, Math.floor(from / 118) - 1); i * 118 < to + 60; i += 1) {
			const u = i * 118 + ((i * 47) % 61);
			if (u < 380 || u > ALP.foot - 260) continue;
			if ((u > ALP.summit - 280 && u < ALP.slope) || (u > ALP.ramp - 60 && u < ALP.land + 60)) continue;
			if (u < ALP.summit && altitude(u) > 400 && i % 2) continue;
			const h = 78 + ((i * 31) % 46),
				snow = snowOn(u),
				haze = smooth((u - far.tint) / TINT),
				green = `rgb(${rgb('#3f8f78')
					.map((n, k) => Math.round(n + (rgb('#2f6f63')[k] - n) * snow))
					.join(' ')})`;
			// Vue de la plaine, la colline n'a d'arbres que sur son premier flanc ; les autres sortent avec elle.
			const size = u > HILL.from ? far.grown : 1;
			if (!size) continue;
			placed(ALP.x + u, slopeAt(u, far.grown) + 4, () => {
				ctx.scale(size, size);
				line(
					[
						[0, 0],
						[0, -h * 0.3]
					],
					5,
					'#5f4a40'
				);
				for (const [at, half] of [
					[0.18, 27],
					[0.42, 21],
					[0.66, 14]
				]) {
					poly(
						[
							[-half, -h * at],
							[half, -h * at],
							[0, -h * (at + 0.36)]
						],
						green
					);
					if (snow > 0.05)
						poly(
							[
								[-half * 0.5 * snow, -h * (at + 0.36 - 0.18 * snow)],
								[half * 0.5 * snow, -h * (at + 0.36 - 0.18 * snow)],
								[0, -h * (at + 0.36)]
							],
							WHITE
						);
					if (haze)
						poly(
							[
								[-half, -h * at],
								[half, -h * at],
								[0, -h * (at + 0.36)]
							],
							far.tone.replace(')', ` / ${(haze * 0.75).toFixed(3)})`)
						);
				}
			});
		}
	}
	/**
	 * À pied : le cycliste marche derrière son véhicule et le pousse, la main sur la selle. La trottinette n'en
	 * a pas : elle marche à côté de lui, reculée pour que la main tienne le guidon.
	 */
	function pushed(kind: VehicleId, t: number) {
		const scoot = kind === 'scoot',
			hand: Point = scoot ? [2, -43] : [0, -36];
		placed(scoot ? -14 : 8, 0, () => drawVehicle(kind, game.spin, false, t, 0));
		const step = Math.sin(game.x / 7);
		leg(-26, -27, -27 + step * 8, -1 - Math.max(0, step) * 3, 14, 14);
		leg(-26, -27, -27 - step * 8, -1 - Math.max(0, -step) * 3, 14, 14);
		waist = [-26, -27];
		shoulder = [-18, -44];
		line([[-26, -27], shoulder], 3.5, col.rider);
		line([shoulder, [-10, -38], hold(hand)], 3.5, col.rider);
		head(-13, -53);
	}
	function target(still: number) {
		const at = (d: number): Point => [TARGET.x + d, groundY(TARGET.x + d) - 1];
		const band = (from: number, to: number, color: string) => line([at(from), at((from + to) / 2), at(to)], 7, color);
		band(-TARGET.ring, TARGET.ring, '#f3f7fa');
		for (const d of [-TARGET.ring + 14, TARGET.ring - 14]) band(d - 7, d + 7, '#d0475a');
		band(-TARGET.bull, TARGET.bull, '#d0475a');
		for (const d of [-TARGET.ring, TARGET.ring])
			placed(...at(d), () => {
				line(
					[
						[0, 0],
						[0, -26]
					],
					2,
					'#6b5250'
				);
				poly(
					[
						[0, -26],
						[13, -21],
						[0, -16]
					],
					'#d0475a'
				);
			});
		// À l'atterrissage, des ondes partent de la cible ; plus larges au centre.
		const since = game.t - game.groundAt;
		if (game.phase === 'shore' && game.landing > 0 && since < 1.6) {
			const [x, y] = at(0);
			for (let k = 0; k < 3; k += 1) {
				const f = still ? Math.min(1, since / 1.2 - k * 0.18) : 0.5;
				if (f <= 0) continue;
				ctx.globalAlpha = (1 - f) * 0.8;
				ctx.beginPath();
				ctx.ellipse(x, y, 30 + f * (game.landing === 2 ? 190 : 110), 6 + f * 22, 0, 0, 7);
				ctx.lineWidth = 3;
				ctx.strokeStyle = '#ffe27a';
				ctx.stroke();
			}
			ctx.globalAlpha = 1;
		}
	}
	/** Faisceau du phare, qui balaie lentement. */
	function beam(still: number) {
		const a = Math.PI + (still ? Math.sin(game.t * 0.9) * 0.6 : 0.2);
		ctx.globalAlpha = 0.22;
		poly(
			[
				[0, -118],
				[Math.cos(a - 0.08) * 900, -118 + Math.sin(a - 0.08) * 900],
				[Math.cos(a + 0.08) * 900, -118 + Math.sin(a + 0.08) * 900]
			],
			'#ffe27a'
		);
		ctx.globalAlpha = 1;
	}
	/**
	 * Cercles de la traversée, vus de profil : une moitié derrière le voyageur, l'autre devant, pour qu'on
	 * passe dedans. Dorés tant qu'ils attendent, verts et étincelants une fois traversés, pâles si manqués.
	 */
	function rings(left: number, right: number, still: number, front: boolean) {
		if (game.vehicle === 'bear' || game.phase === 'leap' || game.phase === 'swim') return;
		// Centré sur le pilote, pas sur ses pieds : la règle mesure la hauteur des pieds.
		RINGS.forEach(([x, feet], i) => {
			const y = feet - (game.vehicle === 'jet' || game.hasJet ? 40 : 30);
			if (x < left - 40 || x > right + 40) return;
			const state = game.rings[i];
			if (state > 0 && !crossed.has(i)) crossed.set(i, game.t);
			const since = state > 0 ? game.t - (crossed.get(i) ?? 0) : 9,
				pulse = still && !state ? 1 + Math.sin(game.t * 3 + i) * 0.06 : 1;
			ctx.globalAlpha = state < 0 ? 0.3 : 1;
			ctx.beginPath();
			ctx.ellipse(x, y, 12 * pulse, (RING + 16) * pulse, 0, front ? -Math.PI / 2 : Math.PI / 2, front ? Math.PI / 2 : (Math.PI * 3) / 2);
			ctx.lineWidth = front ? 6 : 5;
			ctx.strokeStyle = state > 0 ? '#9be3b4' : state < 0 ? '#fcf7f8' : '#f2b45a';
			ctx.stroke();
			ctx.globalAlpha = 1;
			if (front && since < 0.8) {
				const f = since / 0.8;
				for (let k = 0; k < 10; k += 1) {
					const a = (k / 10) * Math.PI * 2;
					ctx.globalAlpha = 1 - f;
					disc(x + Math.cos(a) * (12 + f * 46), y + Math.sin(a) * (RING + f * 40), 2.6, k % 2 ? '#ffe27a' : '#9be3b4');
				}
				ctx.globalAlpha = 1;
			}
		});
	}
	/** « z z z » au-dessus d'un dormeur : il y a quelqu'un, et il vaut mieux approcher doucement. */
	function snore(x: number, y: number, still: number) {
		ctx.font = '700 15px system-ui';
		ctx.textAlign = 'center';
		ctx.lineWidth = 3;
		ctx.strokeStyle = '#202030';
		ctx.fillStyle = '#ffffff';
		for (let k = 0; k < 3; k += 1) {
			const f = still ? (game.t * 0.5 + k / 3) % 1 : (k + 1) / 4;
			ctx.globalAlpha = Math.sin(Math.PI * f);
			const zx = x + 6 + f * 18,
				zy = y - f * 26;
			ctx.strokeText('z', zx, zy);
			ctx.fillText('z', zx, zy);
		}
		ctx.globalAlpha = 1;
	}
	/** Un signe au-dessus d'un animal : « ? », « ♥ » ou « !! ». */
	function mark(text: string, x: number, y: number, alpha = 1) {
		ctx.font = '700 18px system-ui';
		ctx.textAlign = 'center';
		ctx.lineWidth = 3;
		ctx.strokeStyle = '#202030';
		ctx.fillStyle = text === '♥' ? '#ff8a9a' : '#ffffff';
		ctx.globalAlpha = alpha;
		ctx.strokeText(text, x, y);
		ctx.fillText(text, x, y);
		ctx.globalAlpha = 1;
	}
	/** Secrets vus en ralentissant : la chauve-souris de la Grotte claire, l'aigle du sommet. */
	function secrets(still: number) {
		const c = crossings[CAVE.crossing],
			roost = c.x + SECRETS.roost,
			hang = pathY(c, CAVE.path, roost) - 77;
		const { mood: batMood, at: batAt } = game.sleepers.bat,
			bat = game.t - batAt,
			roosting = batMood === 'asleep' || batMood === 'curious',
			// Elle dort dans la grotte : on ne la voit qu'avec elle, jamais à travers le sol.
			cave = opened.get(c.paths[CAVE.path].place) ?? 0;
		ctx.globalAlpha = cave;
		if (cave > 0.01 && roosting && Math.abs(game.x - roost) < 1200)
			// Endormie, la tête en bas, les ailes repliées : on la voit en passant.
			placed(roost, hang, () => {
				line(
					[
						[0, 0],
						[0, 5]
					],
					2,
					'#3d3245'
				);
				poly(
					[
						[-6, 5],
						[6, 5],
						[4, 22],
						[0, 26],
						[-4, 22]
					],
					'#3d3245'
				);
				poly(
					[
						[-4, 26],
						[-6, 31],
						[-1, 27],
						[1, 27],
						[6, 31],
						[4, 26]
					],
					'#3d3245'
				);
				// Elle respire, doucement.
				if (still) disc(0, 14, 1.5 + Math.sin(game.t * 2) * 0.4, '#5d4f66');
			});
		if (cave > 0.5 && roosting && Math.abs(game.x - roost) < 1200) {
			if (batMood === 'asleep') snore(roost + 8, hang + 30, still);
			else mark('?', roost + 16, hang + 28);
		}
		ctx.globalAlpha = 1;
		/** Juste sous la voûte, qui suit le relief de la grotte : elle n'entre jamais dans la roche. */
		const underRoof = (x: number) => pathY(c, CAVE.path, Math.min(x, c.x + CAVE.exit)) - 57;
		// Trop vite : elle file au ras de la voûte, loin de nous, et se perd dans le noir.
		if (batMood === 'fled' && bat < 1.6 && inCave(game)) {
			const f = bat / 1.6,
				x = roost + f * 700;
			ctx.globalAlpha = 1 - smooth((f - 0.7) / 0.3);
			placed(x, underRoof(x) - Math.sin(f * Math.PI) * 6, () => {
				ctx.scale(1.7, 1.7);
				const flap = still ? Math.sin(game.t * 30) : 0.5;
				poly(
					[
						[-16, -2 - flap * 7],
						[0, 2],
						[16, -2 - flap * 7],
						[7, 6],
						[-7, 6]
					],
					'#3d3245'
				);
			});
			ctx.globalAlpha = 1;
			mark('!!', roost + 10, hang + 26, 1 - smooth((bat - 0.6) / 0.6));
		}
		if (batMood === 'friend' && bat < 4.5 && inCave(game)) {
			const f = bat / 4.5,
				// Elle se décroche, tourne deux fois autour de nous, puis file sous la voûte vers la sortie.
				drop = smooth(f / 0.15),
				turn = smooth((f - 0.1) / 0.55) * Math.PI * 4,
				out = smooth((f - 0.6) / 0.4),
				around = smooth((f - 0.05) / 0.2),
				circleX = roost + (game.x + Math.cos(turn) * 70 - roost) * around,
				circleY = hang + 14 * drop + (underRoof(game.x) + 13 + Math.sin(turn) * 16 - hang - 14 * drop) * around,
				x = circleX + (Math.max(circleX, c.x + CAVE.exit - 40) - circleX) * out,
				y = circleY + (underRoof(x) - circleY) * out,
				flap = still ? Math.sin(game.t * 22) : 0.5;
			if (bat < 1.4) mark('♥', x, y - 30, 1 - smooth((bat - 0.8) / 0.6));
			ctx.globalAlpha = 1 - smooth((f - 0.85) / 0.15);
			placed(x, y, () => {
				ctx.scale(1.7, 1.7);
				poly(
					[
						[-16, -2 - flap * 7],
						[0, 2],
						[16, -2 - flap * 7],
						[7, 6],
						[-7, 6]
					],
					'#3d3245'
				);
				disc(0, 4, 4, '#3d3245');
				disc(-1.5, 3.5, 0.9, '#ffe27a');
				disc(1.5, 3.5, 0.9, '#ffe27a');
			});
			ctx.globalAlpha = 1;
		}
		const { mood: eagleMood, at: eagleAt } = game.sleepers.eagle,
			perched = eagleMood === 'asleep' || eagleMood === 'curious',
			eagle = game.t - eagleAt,
			perchX = ALP.x + ALP.summit + 70,
			perchY = alpGround(ALP.summit + 70) - 72;
		if (perched && game.alp && Math.abs(game.x - perchX) < 1400)
			// Perché sur le drapeau, de profil : on le voit en arrivant au sommet.
			placed(perchX, perchY, () => {
				poly(
					[
						[-6, 0],
						[-12, -14],
						[-4, -26],
						[8, -24],
						[8, -6]
					],
					'#5d4030'
				);
				disc(6, -27, 5, '#f3f7fa');
				poly(
					[
						[10, -28],
						[16, -26],
						[10, -24]
					],
					'#f2b45a'
				);
				poly(
					[
						[-12, -14],
						[-18, -2],
						[-6, -4]
					],
					'#4a3326'
				);
			});
		if (perched && game.alp && Math.abs(game.x - perchX) < 1400) {
			if (eagleMood === 'asleep') snore(perchX + 4, perchY - 34, still);
			else mark('?', perchX + 10, perchY - 36);
		}
		// Trop vite : il s'envole droit vers le ciel et disparaît.
		if (eagleMood === 'fled' && eagle < 2 && game.alp) {
			const f = eagle / 2,
				flap = still ? Math.sin(game.t * 9) : 0.3;
			placed(perchX + f * 260, perchY - f * f * 420, () =>
				poly(
					[
						[-34, -4 - flap * 10],
						[-10, -2],
						[0, 2],
						[10, -2],
						[34, -4 - flap * 10],
						[12, 5],
						[-12, 5]
					],
					'#5d4030'
				)
			);
			mark('!!', perchX + 8, perchY - 36, 1 - smooth((eagle - 0.6) / 0.6));
		}
		if (eagleMood === 'friend' && eagle < 6 && game.alp) {
			const f = eagle / 6,
				// Il s'envole du drapeau, plane au-dessus de nous en nous suivant, puis descend en planant vers la
				// vallée, ailes tendues, et s'efface au loin.
				rise = smooth(f / 0.3),
				dive = smooth((f - 0.6) / 0.4),
				fx = game.x + 150 + Math.sin(f * Math.PI * 2.2) * 90 + dive * 520,
				fy = riderY(game, game.x) - 130 + dive * 220,
				x = perchX + (fx - perchX) * rise,
				y = perchY + (fy - perchY) * rise,
				flap = still ? Math.sin(game.t * 7) * (1 - rise * 0.6) * (1 - dive) : 0.3;
			if (eagle < 1.6) mark('♥', x, y - 34, 1 - smooth((eagle - 1) / 0.6));
			ctx.globalAlpha = 1 - smooth((f - 0.82) / 0.18);
			placed(x, y, () => {
				poly(
					[
						[-34, -4 - flap * 10],
						[-10, -2],
						[0, 2],
						[10, -2],
						[34, -4 - flap * 10],
						[12, 5],
						[-12, 5]
					],
					'#5d4030'
				);
				disc(12, 0, 5, '#f3f7fa');
				poly(
					[
						[16, -1],
						[22, 1],
						[16, 2]
					],
					'#f2b45a'
				);
			}, dive * 0.22);
			ctx.globalAlpha = 1;
		}
	}
	/**
	 * Sentier du sous-bois : sous le sentier bonus, un versant boisé, puis la trace du sentier, à peine
	 * visible sauf une fois choisi, et l'arbre de la ruche. Vu de la plaine, il suit la colline (`far.grown`).
	 */
	function woods(from: number, to: number, far: { grown: number; tint: number; tone: string; dusk: number }) {
		const a = Math.max(WOODS.from, Math.floor(from / 10) * 10),
			b = Math.min(WOODS.to, to + 10);
		if (a >= b) return;
		const lower = (u: number) => slopeAt(u, far.grown) - alpGround(u),
			upper = (u: number) => slopeAt(u, far.grown) + thickness(u),
			// Au départ et à l'arrivée, la trace rejoint la ligne du sentier bonus, au-dessus de sa couverture.
			line0 = (u: number) => Math.max(slopeAt(u, far.grown), woodsY(u) + lower(u)),
			path = (u: number) => Math.max(upper(u), line0(u)),
			top: Point[] = [],
			trace: Point[] = [],
			edge: Point[] = [];
		for (let u = a; u <= b; u += 10) {
			top.push([ALP.x + u, upper(u)]);
			trace.push([ALP.x + u, path(u)]);
			edge.push([ALP.x + u, line0(u)]);
		}
		// Versant : vert de forêt, blanchi en montant, comme la couverture du sentier bonus au même endroit.
		const slope = ctx.createLinearGradient(ALP.x + a, 0, ALP.x + b, 0),
			night = rgb('#0b2236');
		for (let i = 0; i <= 16; i += 1) {
			const u = a + ((b - a) * i) / 16,
				snow = Math.max(woodsSnow(u), snowOn(u) * 0.8),
				day = rgb('#7fae98').map((n, k) => n + (rgb(WHITE)[k] - n) * snow);
			slope.addColorStop(i / 16, `rgb(${day.map((n, k) => Math.round(n + (night[k] - n) * far.dusk)).join(' ')})`);
		}
		poly([...trace, ...top.reverse()], slope);
		// Sapins du versant, plus petits que ceux du sentier bonus : ils restent sous lui.
		const greens = [mix('#3f8f78', '#0d3838', far.dusk), mix('#37806c', '#0b3233', far.dusk)],
			trunk = mix('#5f4a40', '#15100f', far.dusk);
		for (let i = 0; WOODS.from + 60 + i * 64 < WOODS.to - 60; i += 1) {
			const u = WOODS.from + 60 + i * 64 + ((i * 37) % 23),
				depth = path(u) - upper(u),
				row = 0.35 + ((i * 53) % 40) / 100;
			if (u < a || u > b || depth < 50 || Math.abs(u - HIVE.u) < 70 || i % 3 === 1) continue;
			const base = path(u) - depth * (1 - row),
				h = Math.min(70, depth * row * 0.9),
				snow = woodsSnow(u);
			line(
				[
					[ALP.x + u, base],
					[ALP.x + u, base - h * 0.3]
				],
				3,
				trunk
			);
			for (const [at, half] of [
				[0.2, 0.32],
				[0.45, 0.24],
				[0.68, 0.16]
			])
				poly(
					[
						[ALP.x + u - h * half, base - h * at],
						[ALP.x + u + h * half, base - h * at],
						[ALP.x + u, base - h * (at + 0.34)]
					],
					greens[i % 2]
				);
			if (snow > 0.05)
				for (const [at, half] of [
					[0.2, 0.32],
					[0.45, 0.24],
					[0.68, 0.16]
				])
					poly(
						[
							[ALP.x + u - h * half * 0.5 * snow, base - h * (at + 0.34 - 0.17 * snow)],
							[ALP.x + u + h * half * 0.5 * snow, base - h * (at + 0.34 - 0.17 * snow)],
							[ALP.x + u, base - h * (at + 0.34)]
						],
						WHITE
					);
		}
		// Couverture du sentier : terre de forêt, puis neige en montant.
		const ground = ctx.createLinearGradient(ALP.x + a, 0, ALP.x + b, 0);
		for (let i = 0; i <= 16; i += 1) {
			const u = a + ((b - a) * i) / 16;
			ground.addColorStop(i / 16, coverAt(u, woodsAltitude(u), woodsSnow(u)));
		}
		poly(
			[...edge, ...edge.map(([x, y]): Point => [x, y + 6 + 14 * woodsSnow(x - ALP.x)]).reverse()],
			ground
		);
		const marked = game.woods || game.woodsPick;
		ctx.globalAlpha = marked ? 1 : 0.4;
		line(edge, marked ? 5 : 2.5, marked ? '#f2b45a' : col.road);
		ctx.globalAlpha = 1;
		if (a < HIVE.u + 120 && b > HIVE.u - 120) {
			// Planté plus près de nous que le sentier bonus : on y passe derrière sa couronne.
			if (game.alp && !game.woods) hiveFront = far;
			else hiveTree(far);
		}
	}
	/** Hauteur de la ruche au-dessus du sentier, et de son entrée, d'où sortent les abeilles. */
	const HANG = { top: 118, middle: 98, mouth: 84 };
	/**
	 * Arbre de la ruche, sur le sentier du sous-bois : une branche part vers le sentier, la ruche y pend
	 * au-dessus du passage, et la couronne monte jusqu'au sentier bonus. Agitée, la ruche tremble. Comme les
	 * sapins, il sort avec la colline et se voile au loin (`far`).
	 */
	function hiveTree(far: { grown: number; tint: number; tone: string }) {
		const size = HIVE.u > HILL.from ? far.grown : 1;
		if (!size) return;
		const haze = smooth((HIVE.u - far.tint) / TINT),
			{ stir, mood } = game.hive,
			shake = !reduced && mood !== 'friend' ? Math.sin(game.t * 38) * 1.4 * stir : 0;
		/** `veil` : tout d'une seule couleur, pour poser le voile par-dessus. */
		const shape = (veil?: string) => {
			const bark = veil ?? '#6b5250';
			poly(
				[
					[-52, 4],
					[-48, -96],
					[-30, -96],
					[-26, 4]
				],
				bark
			);
			disc(-66, -126, 30, veil ?? col.tree);
			disc(-14, -132, 30, veil ?? col.tree);
			disc(-40, -158, 38, veil ?? col.tree);
			// Une branche sort du feuillage, au-dessus du sentier.
			line(
				[
					[-24, -112],
					[-8, -120],
					[8, -HANG.top - 3]
				],
				4,
				bark
			);
			// La ruche : des rayons empilés, plus larges au milieu, et l'entrée sombre en bas.
			placed(shake, 0, () => {
				line(
					[
						[0, -HANG.top - 2],
						[0, -HANG.top + 4]
					],
					2,
					bark
				);
				const rows: [number, number, number][] = [
					[-HANG.top + 6, 7, 4.5],
					[-HANG.top + 13, 11.5, 6],
					[-HANG.middle, 14, 7],
					[-HANG.middle + 8, 12.5, 6.5],
					[-HANG.mouth + 2, 8.5, 4.5]
				];
				for (const [y, rx, ry] of rows) {
					ctx.beginPath();
					ctx.ellipse(0, y, rx, ry, 0, 0, 7);
					ctx.fillStyle = veil ?? '#e3a63c';
					ctx.fill();
					ctx.lineWidth = 1.2;
					ctx.strokeStyle = veil ?? '#b7792a';
					ctx.stroke();
				}
				ctx.beginPath();
				ctx.ellipse(0, -HANG.mouth + 2, 3.5, 2.4, 0, 0, 7);
				ctx.fillStyle = veil ?? '#2b2320';
				ctx.fill();
			});
		};
		placed(ALP.x + HIVE.u, woodsY(HIVE.u) + slopeAt(HIVE.u, far.grown) - alpGround(HIVE.u), () => {
			ctx.scale(size, size);
			shape();
			if (haze > 0.01) shape(far.tone.replace(')', ` / ${(haze * 0.75).toFixed(3)})`));
			if (mood === 'raided') placed(GREED.stop - HIVE.u, 0, raidingBear);
		});
	}
	/**
	 * L'ours gourmand, dressé sous la ruche (à `HIVE.u - GREED.stop` devant lui) : il y plonge la patte et la
	 * lèche, sans plus s'occuper de rien.
	 */
	function raidingBear() {
		const fur = '#7a5640',
			dark = '#5d4030',
			t = reduced ? 0 : game.t,
			dip = (Math.sin(t * 2.2) + 1) / 2,
			reach = HIVE.u - GREED.stop;
		// D'abord à quatre pattes, comme il est arrivé : il lève l'avant, puis se tient debout.
		const rise = reduced ? 1 : (game.t - game.hive.at) / 0.45;
		if (rise < 1) {
			ctx.translate(-40, 0);
			ctx.rotate(-0.75 * smooth(rise));
			ctx.translate(40, 0);
			drawBear(t, false);
			return;
		}
		line([[-12, -40], [-16, -2], [-6, -2]], 17, dark);
		line([[10, -40], [8, -2], [18, -2]], 17, dark);
		ctx.beginPath();
		ctx.ellipse(0, -62, 30, 40, 0.18, 0, 7);
		ctx.fillStyle = fur;
		ctx.fill();
		disc(-2, -96, 26, fur);
		disc(8, -114, 7, dark);
		disc(-8, -118, 7, fur);
		ctx.beginPath();
		ctx.ellipse(16, -94 + dip * 2, 13, 9, 0.35, 0, 7);
		ctx.fillStyle = '#a27c5e';
		ctx.fill();
		disc(26, -99 + dip * 2, 3.5, '#202030');
		// Les yeux mi-clos : il se régale.
		line([[2, -104], [8, -103], [13, -105]], 2, '#202030');
		// La patte entre dans la ruche puis revient à la gueule, dégoulinante de miel.
		const paw: Point = [reach - 6 - dip * 16, -HANG.mouth - 8 + dip * 4];
		line([[4, -70], [14 + dip * 4, -84], paw], 16, fur);
		disc(paw[0] + 2, paw[1] + 4, 4.5, '#e3a63c');
		const drop = ((t * 0.9) % 1) * 30;
		disc(paw[0] + 1, paw[1] + 10 + drop, 2.4, '#e3a63c');
		line([[-2, -60], [4, -40]], 15, fur);
	}
	/** Étourdi au sol, sur le dos, le véhicule couché derrière : des étoiles tournent au-dessus de la tête. */
	function lying(t: number) {
		placed(-34, -2, () => drawVehicle(game.vehicle, 0, false, 0, 0), -1.4);
		leg(-8, -6, -30, -4, 13, 13);
		line([[-8, -6], [12, -8]], 3.5, col.rider);
		line([[8, -8], [2, -17], [-6, -15]], 3.5, col.rider);
		head(20, -10);
		const [fx, fy] = face;
		for (let i = 0; i < 3; i += 1) {
			const a = t * 4 + (i * Math.PI * 2) / 3,
				x = fx + Math.cos(a) * 15,
				y = fy - 18 + Math.sin(a) * 5,
				spikes: Point[] = [];
			for (let k = 0; k < 10; k += 1) {
				const r = k % 2 ? 2 : 5,
					b = (k * Math.PI) / 5 - Math.PI / 2;
				spikes.push([x + Math.cos(b) * r, y + Math.sin(b) * r]);
			}
			poly(spikes, '#f4d35e');
		}
	}
	/** Une abeille, de profil, vers `way` (1 à droite, -1 à gauche). */
	function bee(x: number, y: number, way: number, flap: number) {
		ctx.beginPath();
		ctx.ellipse(x, y, 3.4, 2.5, 0, 0, 7);
		ctx.fillStyle = '#f2c94c';
		ctx.fill();
		ctx.lineWidth = 1;
		ctx.strokeStyle = '#2b2320';
		ctx.stroke();
		line(
			[
				[x - 0.6 * way, y - 2.3],
				[x - 0.6 * way, y + 2.3]
			],
			1.3,
			'#2b2320'
		);
		ctx.globalAlpha *= 0.75;
		ctx.beginPath();
		ctx.ellipse(x - way, y - 3.4 - flap, 2.2, 1.4, -0.4 * way, 0, 7);
		ctx.fillStyle = '#ffffff';
		ctx.fill();
		ctx.globalAlpha /= 0.75;
	}
	/**
	 * Les abeilles : quelques-unes autour de la ruche, « ? » quand elles nous remarquent, plus nombreuses et plus
	 * vives quand la vitesse les agite.
	 * En colère (« !! »), l'essaim fond sur le voyageur et le suit tant qu'il fuit, puis rentre. Au pas, elles
	 * le saluent (« ♥ ») : trois l'accompagnent un moment.
	 */
	function bees(still: number) {
		// Comme l'arbre, elles sortent avec la colline une fois sur le sentier bonus.
		if (!game.alp) return;
		const grown = smooth((game.x - ALP.x) / 320),
			drop = slopeAt(HIVE.u, grown) - alpGround(HIVE.u),
			t = still ? game.t : 0,
			{ mood, stir, at } = game.hive,
			since = game.t - at,
			hx = ALP.x + HIVE.u,
			hy = woodsY(HIVE.u) + drop - HANG.middle,
			mouth = woodsY(HIVE.u) + drop - HANG.mouth,
			flap = still ? Math.abs(Math.sin(game.t * 60)) * 1.2 : 0.6,
			head = riderY(game, game.x) - 58,
			/** Bruit fixe par abeille : chacune a son orbite. */
			seed = (i: number) => {
				const v = Math.sin(i * 91.7 + 13.1) * 43758.5453;
				return v - Math.floor(v);
			};
		if (Math.abs(game.x - hx) > 1600 || !grown) return;
		ctx.globalAlpha = grown;
		// Autour de la ruche, celles qui ne sont pas parties.
		const home = mood === 'angry' || mood === 'raided' ? 1 : mood === 'friend' ? 3 : 3 + Math.round(stir * 8),
			wide = 16 + stir * 26,
			fast = 1.4 + stir * 5;
		for (let i = 0; i < home; i += 1) {
			const a = t * fast * (0.7 + seed(i) * 0.6) + seed(i + 0.5) * 7,
				r = wide * (0.55 + seed(i + 0.25) * 0.45);
			bee(hx + Math.cos(a) * r, hy + 10 + Math.sin(a * 1.3) * r * 0.55, Math.sin(a) > 0 ? -1 : 1, flap);
		}
		ctx.globalAlpha = 1;
		if (mood === 'wary') mark('?', hx + 2, hy - 34);
		if (mood === 'raided') {
			// L'essaim tourne autour de la tête de l'ours, qui n'en a cure.
			if (since < 1.4) mark('!!', hx + 2, hy - 34, 1 - smooth((since - 0.8) / 0.6));
			const go = smooth(since / 0.6),
				bx = ALP.x + GREED.stop - 2,
				by = woodsY(GREED.stop) + slopeAt(GREED.stop, grown) - alpGround(GREED.stop) - 100;
			for (let i = 0; i < 12; i += 1) {
				const a = t * (4 + seed(i) * 3) + seed(i + 0.5) * 7,
					r = 22 + seed(i + 0.25) * 26,
					tx = bx + Math.cos(a) * r,
					ty = by + Math.sin(a * 1.3) * r * 0.7;
				bee(hx + (tx - hx) * go, mouth + (ty - mouth) * go, Math.sin(a) > 0 ? -1 : 1, flap);
			}
		}
		if (mood === 'angry') {
			if (since < 1.4) mark('!!', hx + 2, hy - 34, 1 - smooth((since - 0.8) / 0.6));
			const swarm = 14,
				go = smooth(since / 0.45),
				back = smooth((since - HIVE.chase) / 1.2);
			if (back < 1) {
				ctx.globalAlpha = 1 - back;
				for (let i = 0; i < swarm; i += 1) {
					const a = t * (5 + seed(i) * 4) + seed(i + 0.5) * 7,
						r = 10 + seed(i + 0.25) * 18,
						// Elles traînent un peu derrière, et décrochent en rentrant.
						tx = game.x - 4 - back * 260 + Math.cos(a) * r,
						ty = head + Math.sin(a * 1.4) * r * 0.6;
					bee(hx + (tx - hx) * go, mouth + (ty - mouth) * go, 1, flap);
				}
				ctx.globalAlpha = 1;
			}
		}
		if (mood === 'friend') {
			if (since < 1.8) mark('♥', hx + 2, hy - 34, 1 - smooth((since - 1.2) / 0.6));
			const out = smooth(since / 0.6),
				home = smooth((since - 2.6) / 1);
			if (home < 1) {
				ctx.globalAlpha = 1 - home;
				for (let i = 0; i < 3; i += 1) {
					const a = t * 2.4 + (i * Math.PI * 2) / 3,
						tx = game.x + 6 + Math.cos(a) * 30,
						ty = head - 6 + Math.sin(a) * 12;
					bee(hx + (tx - hx) * out, mouth + (ty - mouth) * out, Math.sin(a) > 0 ? -1 : 1, flap);
				}
				ctx.globalAlpha = 1;
			}
		}
	}
	/** Véhicule sanglé dans le dos, roues contre le dos, l'avant vers les épaules : il suit la position du buste. */
	function onBack(kind: VehicleId) {
		const [hx, hy] = waist,
			[sx, sy] = shoulder,
			kept = shoulder;
		ctx.save();
		ctx.translate(hx + (sx - hx) * 0.45, hy + (sy - hy) * 0.45);
		ctx.rotate(Math.atan2(sy - hy, sx - hx));
		ctx.scale(0.6, 0.6);
		ctx.translate(0, 4);
		drawVehicle(kind, 0, false, 0, 0);
		ctx.restore();
		shoulder = kept;
	}
	/**
	 * Objet replié sanglé dans le dos (jetpack, cerf-volant) : il suit l'axe du bassin à l'épaule, posé à
	 * l'image précédente. `along` : part du dos depuis le bassin ; `out` : décalage vers l'arrière ; `turn` :
	 * inclinaison en plus de celle du dos.
	 */
	function strapped(draw: () => void, along: number, out: number, turn = 0) {
		const [hx, hy] = waist,
			dx = shoulder[0] - hx,
			dy = shoulder[1] - hy,
			len = Math.hypot(dx, dy) || 1;
		// Décalé vers le dos, du côté opposé au regard.
		placed(hx + dx * along + (dy / len) * out, hy + dy * along - (dx / len) * out, draw, Math.atan2(dx, -dy) + turn);
	}
	const airborneOrShore = () => game.phase !== 'ride';
	/** Cycliste suspendu au câble, 90 au-dessus de ses pieds, véhicule rangé sur le dos. */
	function hanging(kind: VehicleId, t: number) {
		const sway = Math.sin(t * 2.6) * 4 - game.v * 0.03;
		// Même sangle que sur les skis : le long du dos, du bassin aux épaules.
		waist = [sway * 0.7, -36];
		shoulder = [sway * 0.3, -57];
		onBack(kind);
		disc(0, -88, 4, '#5d6670');
		line(
			[
				[0, -88],
				[0, -80]
			],
			2,
			'#5d6670'
		);
		line(
			[
				[-7, -80],
				[7, -80]
			],
			3,
			'#5d6670'
		);
		line(
			[
				[-6, -80],
				[sway * 0.3 - 1, -56]
			],
			3.5,
			col.rider
		);
		line(
			[
				[6, -80],
				[sway * 0.3 + 1, -56]
			],
			3.5,
			col.rider
		);
		line(
			[
				[sway * 0.3, -57],
				[sway * 0.7, -36]
			],
			3.5,
			col.rider
		);
		line(
			[
				[sway * 0.7, -36],
				[sway + 4, -24],
				[sway - 1, -11]
			],
			3.5,
			col.rider
		);
		line(
			[
				[sway * 0.7, -36],
				[sway + 8, -26],
				[sway + 5, -13]
			],
			3.5,
			col.rider
		);
		head(sway * 0.3 + 3, -64);
		if (braking)
			[-10, 0, 10].forEach((d) =>
				line(
					[
						[d, -93],
						[d - 5, -99]
					],
					2,
					'#ffe27a'
				)
			);
	}
	const lakeSeen = (left: number, right: number) => right > LAKE.from && left < LAKE.to;
	/** Surface du lac : de petites vagues de `WAVE` de part et d'autre du niveau. */
	const waveY = (x: number, still: number) => LAKE.level + Math.sin(x / 26 + (still ? game.t * 2.4 : 0)) * WAVE;
	function lakeBed(left: number, right: number, still: number) {
		if (!lakeSeen(left, right)) return;
		const t = still ? game.t : 0,
			shape: Point[] = [];
		for (let x = LAKE.from; x <= LAKE.to; x += 10) if (bedY(x) > LAKE.level) shape.push([x, bedY(x)]);
		// Le fond monte jusqu'à la vague, et non jusqu'au niveau plat : sinon il dépasse dans ses creux.
		const surface: Point[] = shape.map(([x]): Point => [x, waveY(x, still)]);
		poly([...surface, ...[...shape].reverse()], mix('#bfe6ee', '#1a4a66', 0.1));
		// Rais de lumière : ils pâlissent en descendant et s'éteignent avant le fond, sans entrer dans le sol.
		for (let i = 0; i < 5; i += 1) {
			const x = LAKE.from + 300 + i * 95,
				end = LAKE.level + (Math.min(bedY(x - 8), bedY(x - 50)) - LAKE.level) * 0.7,
				fade = ctx.createLinearGradient(0, LAKE.level, 0, end),
				// Sous le creux des vagues, pour ne pas dépasser de la surface.
				start = LAKE.level + WAVE;
			fade.addColorStop(0, 'rgb(255 255 255 / 0.25)');
			fade.addColorStop(1, 'rgb(255 255 255 / 0)');
			poly(
				[
					[x, start],
					[x + 26, start],
					[x - 8, end],
					[x - 50, end]
				],
				fade
			);
		}
		signpost();
		const sand = shape.map(([x, y]): Point => [x, y + 1]);
		line(sand, 7, '#e0cfa4');
		for (let x = LAKE.from + 230; x < LAKE.to - 200; x += 41) {
			const h = 22 + (x % 5) * 7,
				w = Math.sin(t * 1.6 + x) * 6;
			line(
				[
					[x, bedY(x)],
					[x + w * 0.4, bedY(x) - h * 0.5],
					[x + w, bedY(x) - h]
				],
				3,
				'#3f8f78'
			);
		}
		for (let i = 0; i < 7; i += 1) {
			const x = LAKE.from + 300 + ((i * 97 + t * (14 + i * 3)) % 420),
				y = LAKE.level + 34 + ((i * 37) % 70) + Math.sin(t * 2 + i) * 3,
				tone = ['#f2b45a', '#d0475a', '#fcf7f8'][i % 3];
			ctx.beginPath();
			ctx.ellipse(x, y, 9, 4.5, 0, 0, 7);
			ctx.fillStyle = tone;
			ctx.fill();
			poly(
				[
					[x - 7, y],
					[x - 15, y - 5],
					[x - 15, y + 5]
				],
				tone
			);
		}
	}
	/**
	 * Décalages où dessiner la vallée : sur la montagne, la plaine copiée la montre au départ (juste
	 * après le panneau) et à l'arrivée (au retour du sentier bonus).
	 */
	const valeShifts = () => (game.alp ? [ALP.x - TRAIL.from, ALP.x + ALP.end - TRAIL.back] : [0]);
	/**
	 * Vallée de la cascade, sous la route. Le versant boisé descend de la route au chemin du VTT, à peine
	 * marqué tant qu'on ne l'a pas choisi ; un petit cairn au bord de la route le signale. Au milieu,
	 * l'entaille de la chute, sous le pont : la rivière tombe sur deux paliers jusqu'au fond, puis longe
	 * le chemin entre les rochers.
	 */
	function vale(left: number, right: number, still: number, dusk: number) {
		for (const shift of valeShifts()) {
			if (right - shift < VALE.from - 60 || left - shift > VALE.to + 20) continue;
			ctx.save();
			ctx.translate(shift, 0);
			valley(left - shift, right - shift, still, dusk);
			ctx.restore();
		}
	}
	/** La vallée en abscisses de la plaine : la route y est `groundY`. */
	function valley(left: number, right: number, still: number, dusk: number) {
		const t = still ? game.t : 0,
			from = Math.max(VALE.from, Math.floor(left / 10) * 10),
			to = Math.min(VALE.to, right),
			[bank, back] = VALE.notch,
			path: Point[] = [],
			top: Point[] = [];
		for (let x = from; x <= to + 10; x += 10) {
			path.push([x, valeY(x)]);
			top.push([x, groundY(x) + 2]);
		}
		// Le versant, un peu plus loin que le sol du premier plan, dans les verts des collines.
		poly([...path, ...top.reverse()], mix('#7fae98', '#0b2236', dusk));
		// Sapins du versant, épars et par bosquets ; aucun dans l'entaille. Les plus hauts sur la pente
		// sont plus loin : dessinés d'abord, un peu plus petits.
		const hash = (n: number) => {
				const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
				return v - Math.floor(v);
			},
			greens = [
				mix('#3f8f78', '#0d3838', dusk),
				mix('#478f73', '#0f3a36', dusk),
				mix('#37806c', '#0b3233', dusk)
			],
			trunk = mix('#5f4a40', '#15100f', dusk),
			trees: { x: number; base: number; h: number; tone: string; row: number }[] = [];
		for (let i = Math.floor((from - VALE.from) / 28) - 2; VALE.from + i * 28 < to + 60; i += 1) {
			const x = VALE.from + i * 28 + hash(i) * 24,
				depth = valeDepth(x),
				// Bosquets : plus serrés là où cette ondulation lente est haute.
				clump = 0.5 + 0.5 * Math.sin(i * 0.23) * Math.sin(i * 0.071 + 1);
			if (depth < 60 || (x > bank - 60 && x < back + 60) || hash(i + 0.5) > 0.25 + 0.55 * clump) continue;
			const row = 0.22 + 0.68 * hash(i + 0.25),
				// La pointe reste sous la route : la ligne de la route est tracée par-dessus.
				h = Math.min((48 + 44 * hash(i + 0.75)) * (0.8 + 0.3 * row), (depth * row - 8) / 1.02);
			if (h < 30) continue;
			trees.push({
				x,
				row,
				base: groundY(x) + depth * row,
				h,
				tone: greens[Math.floor(hash(i + 0.125) * 3)]
			});
		}
		trees.sort((p, q) => p.row - q.row);
		for (const { x, base, h, tone } of trees) {
			line(
				[
					[x, base],
					[x, base - h * 0.3]
				],
				Math.max(3, h * 0.06),
				trunk
			);
			for (const [at, half] of [
				[0.2, 0.32],
				[0.45, 0.24],
				[0.68, 0.16]
			])
				poly(
					[
						[x - h * half, base - h * at],
						[x + h * half, base - h * at],
						[x, base - h * (at + 0.34)]
					],
					tone
				);
		}
		if (right > bank - 40 && left < back + 40) cascade(still, dusk);
		// Le chemin : à peine une trace, sauf une fois choisi.
		const marked = game.valley || game.low;
		ctx.globalAlpha = marked ? 1 : 0.35;
		line(path, marked ? 5 : 2.5, marked ? '#f2b45a' : col.road);
		ctx.globalAlpha = 1;
		// La rivière, au pied de la chute, devant le chemin : elle file entre les rochers.
		const river: [number, number] = [bank - 30, VALE.climb - 30];
		if (right > river[0] && left < river[1]) {
			const water = mix('#7cc3d6', '#1a4a66', dusk),
				foam = mix('#eef8fb', '#9ab4c4', dusk),
				surface: Point[] = [],
				bed: Point[] = [];
			for (let x = river[0]; x <= river[1]; x += 12) {
				const thin = smooth((x - river[0]) / 60) * smooth((river[1] - x) / 160);
				surface.push([x, valeY(x) + 8 + Math.sin(x / 30 + t * 3) * 1.5]);
				bed.push([x, valeY(x) + 8 + 22 * thin]);
			}
			poly([...surface, ...bed.reverse()], water);
			ctx.globalAlpha = 0.8;
			for (let x = river[0] + 20; x < river[1] - 40; x += 37) {
				const at = (x + t * 70) % 37;
				line(
					[
						[x + at, valeY(x) + 14],
						[x + at + 10, valeY(x) + 14]
					],
					2,
					foam
				);
			}
			ctx.globalAlpha = 1;
			const stone = mix('#a49890', '#2a2a32', dusk);
			for (let i = 0; i < 9; i += 1) {
				const x = river[0] + 70 + i * 103 + ((i * 41) % 37);
				if (x > river[1] - 60) break;
				const r = 7 + ((i * 13) % 8);
				ctx.beginPath();
				ctx.ellipse(x, valeY(x) + 16, r * 1.4, r, 0, Math.PI, 2 * Math.PI);
				ctx.fillStyle = stone;
				ctx.fill();
			}
		}
		// Cairn au bord de la route, au départ du chemin.
		const cx = VALE.from - 26;
		[
			[0, 7, 4],
			[1, 5.5, 11],
			[-1, 4, 17]
		].forEach(([dx, r, h]) => {
			ctx.beginPath();
			ctx.ellipse(cx + dx, groundY(cx) - h, r, r * 0.7, 0, 0, 7);
			ctx.fillStyle = mix('#b3a79c', '#3a3a44', dusk);
			ctx.fill();
		});
	}
	/**
	 * Entaille de la chute, vue de face, sous le pont : la rivière arrive sur deux paliers, puis tombe le
	 * long de la paroi jusqu'au fond de la vallée, dans la bruine. Le pont la franchit au niveau de la route.
	 */
	function cascade(still: number, dusk: number) {
		const t = still ? game.t : 0,
			[bank, back] = VALE.notch,
			[from, to] = VALE.bridge,
			y = groundY,
			wall: Point[] = [];
		for (let x = bank - 50; x <= back + 50; x += 10) wall.push([x, valeY(x) + 2]);
		for (let x = back + 50; x >= bank - 50; x -= 10) {
			const edge = smooth((x - bank + 50) / 60) * smooth((back + 50 - x) / 60);
			wall.push([x, y(x) + 2 + 30 * (1 - edge)]);
		}
		poly(wall, mix('#6c5a53', '#08080c', dusk));
		const ledges = [26, 82],
			wide = [bank + 10, back - 10],
			water = mix('#7cc3d6', '#1a4a66', dusk),
			foam = mix('#eef8fb', '#9ab4c4', dusk),
			edge = (k: number) => {
				const points: Point[] = [];
				for (let x = wide[0]; x <= wide[1]; x += 16)
					points.push([x, y(x) + ledges[k] + Math.sin(x / (k ? 90 : 60) + k) * (k ? 6 : 4)]);
				return points;
			};
		const upper = edge(0),
			lower = edge(1),
			deep = (x: number) => valeY(x) + 4;
		poly([...upper, ...lower.slice().reverse()], water);
		poly([...lower, ...lower.map(([x]): Point => [x, deep(x)]).reverse()], water);
		// Filets d'eau qui tombent : traits clairs qui défilent vers le bas.
		ctx.globalAlpha = 0.8;
		for (let x = wide[0] + 8; x < wide[1]; x += 23) {
			const seed = (x * 0.618) % 1,
				head = y(x) + ledges[1] + Math.sin(x / 90 + 1) * 6,
				span = deep(x) - head,
				run = 40 + seed * 50,
				speed = 140 + seed * 90;
			for (let k = 0; k < 4; k += 1) {
				const at = head + ((t * speed + seed * span + (k * span) / 4) % span);
				line(
					[
						[x, at],
						[x + 1, Math.min(deep(x), at + run)]
					],
					2 + seed * 1.5,
					foam
				);
			}
		}
		ctx.globalAlpha = 1;
		line(upper, 3, foam);
		line(lower, 4, foam);
		// Rideau court du premier palier au second.
		ctx.globalAlpha = 0.7;
		for (let x = wide[0] + 20; x < wide[1]; x += 31) {
			const a = y(x) + ledges[0] + 3,
				b = y(x) + ledges[1] - 3,
				at = a + ((t * 90 + x) % (b - a));
			line(
				[
					[x, a],
					[x, at]
				],
				2,
				foam
			);
		}
		// Écume au pied de la chute.
		for (let i = 0; i < 14; i += 1) {
			const x = wide[0] + ((i + 0.5) / 14) * (wide[1] - wide[0]),
				puff = Math.sin(t * 1.6 + i * 1.7);
			ctx.globalAlpha = 0.45 + 0.15 * puff;
			ctx.beginPath();
			ctx.ellipse(x, valeY(x) - 4, 26 + (i % 3) * 6 + puff * 3, 9 + (i % 2) * 4, 0, Math.PI, 2 * Math.PI);
			ctx.fillStyle = foam;
			ctx.fill();
		}
		ctx.globalAlpha = 1;
		// Arc-en-ciel dans la bruine, sur l'eau qui tombe et de jour : seulement pour qui a pris le chemin du
		// VTT, et une fois devant la chute, comme s'il fallait trouver l'angle.
		const angle = game.low ? smooth((game.x - bank) / 120) * smooth((back - game.x) / 120) : 0,
			bright = angle * (1 - smooth(dusk / 0.6));
		if (bright > 0.01) {
			const mid = (wide[0] + wide[1]) / 2,
				band = 7,
				r = 235;
			ctx.save();
			ctx.beginPath();
			[...lower, ...lower.map(([x]): Point => [x, deep(x)]).reverse()].forEach(([x, py]) => ctx.lineTo(x, py));
			ctx.clip();
			ctx.globalAlpha = 0.45 * bright;
			RAINBOW.forEach((c, i) => {
				ctx.beginPath();
				ctx.arc(mid, deep(mid) + 40, r - i * band, Math.PI, 2 * Math.PI);
				ctx.lineWidth = band + 0.5;
				ctx.strokeStyle = c;
				ctx.stroke();
			});
			ctx.restore();
		}
		// Le pont : deux piles jusqu'au fond, le tablier sous la route et le garde-corps au-dessus du vide.
		for (const k of [1, 2]) {
			const px = from + ((to - from) * k) / 3;
			poly(
				[
					[px - 8, y(px) + 8],
					[px + 8, y(px) + 8],
					[px + 14, valeY(px) + 2],
					[px - 14, valeY(px) + 2]
				],
				mix('#9a8d84', '#22222a', dusk)
			);
		}
		const deck: Point[] = [];
		for (let x = from - 10; x <= to + 10; x += 16) deck.push([x, y(x) + 7]);
		line(deck, 8, col.road);
		const rail: Point[] = [];
		for (let x = from + 70; x <= to - 70; x += 32) {
			line(
				[
					[x, y(x)],
					[x, y(x) - 15]
				],
				2,
				col.road
			);
			rail.push([x, y(x) - 15]);
		}
		line(rail, 2, col.road);
	}
	/** Voile d'eau par-dessus le cycliste, puis la surface ondulée. */
	function water(left: number, right: number, still: number) {
		if (!lakeSeen(left, right)) return;
		const top: Point[] = [],
			floor: Point[] = [];
		for (let x = LAKE.from; x <= LAKE.to; x += 8)
			if (bedY(x) > LAKE.level) {
				top.push([x, waveY(x, still)]);
				floor.push([x, bedY(x)]);
			}
		ctx.globalAlpha = 0.32;
		poly([...top, ...floor.reverse()], '#2d9cc4');
		ctx.globalAlpha = 1;
		line(top, 3, '#2d9cc4');
	}
	/** Arbre du début : plein à l'aller, creux et éclairé quand le monocycle revient vers lui. */
	function hollowTree(x: number, open: number) {
		placed(x, groundY(x), () => {
			poly(
				[
					[-15, 4],
					[-11, -92],
					[11, -92],
					[15, 4]
				],
				'#6b5250'
			);
			disc(-30, -104, 34, col.tree);
			disc(32, -106, 36, col.tree);
			disc(0, -136, 46, col.tree);
			if (open > 0.01) {
				ctx.globalAlpha = open * 0.35;
				disc(0, -22, 40, '#f2b45a');
				ctx.globalAlpha = open;
				ctx.beginPath();
				ctx.ellipse(0, -2, 12, 46, 0, Math.PI, 0);
				ctx.fillStyle = '#2a1f2b';
				ctx.fill();
				ctx.beginPath();
				ctx.ellipse(1, -2, 7, 32, 0, Math.PI, 0);
				ctx.fillStyle = '#f2b45a';
				ctx.fill();
				ctx.globalAlpha = 1;
			}
			// À l'aller : un oiseau qui regarde vers la gauche.
			if (game.grove) return;
			placed(-46, -78, () => {
				line(
					[
						[46, 8],
						[-6, 6]
					],
					4,
					'#6b5250'
				);
				ctx.beginPath();
				ctx.ellipse(0, -2, 9, 6, 0.25, 0, 7);
				ctx.fillStyle = '#d0475a';
				ctx.fill();
				disc(-7, -8, 5, '#d0475a');
				poly(
					[
						[-11, -9],
						[-17, -7],
						[-11, -6]
					],
					'#f2b45a'
				);
				disc(-8, -9, 1, '#202030');
			});
		});
	}
	/** Clairière : le bois, le feu, les animaux rencontrés et les places de ceux qui manquent. */
	function groveBack(left: number, right: number, still: number) {
		const t = still ? game.t : 0;
		for (let x = GROVE.from - 420; x < GROVE.to + 1100; x += 58) {
			if (x < left - 60 || x > right + 60) continue;
			const edge = x < GROVE.from + 60 || x > GROVE.to - 30;
			const tall = (edge ? 190 : 120) + (Math.abs(x) % 7) * 12;
			ctx.globalAlpha = edge ? 1 : 0.55;
			placed(x, groundY(x), () =>
				poly(
					[
						[0, -tall],
						[-34, 0],
						[34, 0]
					],
					col.tree
				)
			);
			ctx.globalAlpha = 1;
		}
		hollowTree(GROVE.to + 24, 1);
		const { fire } = GROVE;
		placed(fire, groundY(fire) - 2, () => {
			ctx.globalAlpha = 0.16;
			disc(0, -20, 190, '#f2b45a');
			disc(0, -14, 90, '#f2b45a');
			ctx.globalAlpha = 1;
			const f = Math.sin(t * 8) * 3;
			poly(
				[
					[-13, 0],
					[0, -34 - f],
					[13, 0]
				],
				'#f2b45a'
			);
			poly(
				[
					[-7, 0],
					[0, -18 + f],
					[7, 0]
				],
				'#d0475a'
			);
			line(
				[
					[-16, 0],
					[16, -5]
				],
				5,
				'#6b5250'
			);
			line(
				[
					[16, 0],
					[-16, -5]
				],
				5,
				'#6b5250'
			);
		});
		// L'ours, tant qu'on n'est pas parti sur son dos (le monocycle, lui, part sanglé dans le dos).
		if (game.vehicle !== 'bear' && game.thrown < 0) placed(GROVE.bear, groundY(GROVE.bear) - 2, () => restingBear(t));
		for (let i = 0; i < 26; i += 1) {
			const x = GROVE.to - 60 - ((i * 173) % (GROVE.to - GROVE.from - 80)) + Math.sin(t * 0.9 + i) * 14;
			ctx.globalAlpha = 0.5 + Math.sin(t * 2 + i * 1.9) * 0.35;
			disc(x, groundY(x) - 40 - ((i * 37) % 110) + Math.sin(t * 1.3 + i * 2) * 8, 2.2, '#ffe27a');
		}
		ctx.globalAlpha = 1;
	}
	function grass(left: number, right: number, still: number) {
		// `at` ne saute jamais : l'herbe reste en place au passage de la plaine à la montagne.
		for (let at = Math.ceil((left + game.pan) / 34) * 34; at - game.pan < right; at += 34) {
			const x = at - game.pan;
			if ((x > CLIFF - 8 && x < FAR + 8) || (x > LAKE.from - 10 && x < LAKE.to + 10)) continue;
			if (game.alp && x > ALP.x + ALP.cable && x < ALP.x + ALP.foot) continue;
			const vale = valeShifts().map((s) => x - s);
			if (vale.some((v) => v > VALE.bridge[0] - 10 && v < VALE.bridge[1] + 10)) continue;
			const local = weatherAt(x).wind,
				lean = local * 10 + (still ? Math.sin(game.t * 5 + at) * (1 + Math.abs(local) * 2) : 0);
			const y = game.alp ? plainY(x) : groundY(x),
				// Sur le chemin de la vallée aussi, à l'abri du vent.
				low = vale.map(valeDepth).find((d) => d > 8);
			for (const [ground, bend] of low ? [[y, lean], [y + low, lean * 0.3]] : [[y, lean]])
				line(
					[
						[x, ground],
						[x + bend, ground - 11]
					],
					2,
					col.tree
				);
		}
	}
	function foldedJet() {
		ctx.fillStyle = '#b84d45';
		ctx.fillRect(-4, -10, 8, 18);
		ctx.fillStyle = '#5d6670';
		ctx.fillRect(-3, 8, 6, 4);
	}
	function foldedKite(burnt: boolean) {
		poly(
			[
				[0, -14],
				[5, 0],
				[0, 14],
				[-5, 0]
			],
			burnt ? '#55555f' : '#d0475a'
		);
		line(
			[
				[0, -16],
				[0, 16]
			],
			1.5,
			'#f7d08a'
		);
	}
	function drawKite(x: number, y: number, tone: string, t: number, handX: number, handY: number) {
		const sway = Math.sin(t * 3) * 8;
		line(
			[
				[handX, handY],
				[(handX + x) / 2 - 6, (handY + y + sway) / 2 + 16],
				[x, y + 20 + sway]
			],
			1.5,
			col.road
		);
		poly(
			[
				[x, y - 26 + sway],
				[x + 18, y + sway],
				[x, y + 24 + sway],
				[x - 18, y + sway]
			],
			tone
		);
		poly(
			[
				[x, y - 26 + sway],
				[x + 18, y + sway],
				[x, y + sway]
			],
			'#f7d08a'
		);
		line(
			[
				[x, y + 24 + sway],
				[x - 10, y + 38 + sway],
				[x - 2, y + 50 + sway],
				[x - 14, y + 62 + sway]
			],
			2,
			tone
		);
	}
	function decorSurface(c: Crossing) {
		decor(c, 0);
		decorLate(c, 0);
	}

	return {
		draw(frame: Frame) {
			({ game, braking, pushing, running, reduced } = frame);
			paint();
		},
		/** Nouveau voyage : rien ne doit rester du précédent. */
		reset() {
			braked = effort = rush = kiteShow = 0;
			facing = 1;
			gusts = [];
			gustAt = panned = 0;
			opened = new Map();
			fallen = new Map();
			crossed = new Map();
			drive = 0;
			ambient = -9;
		},
		/** Cadrage de la dernière image, en pixels CSS : `x` du monde devient `(x - cam) * scale`. */
		viewport() {
			return { ...view };
		},
		/** Sentier ou panneau touché, en pixels du canvas. */
		trailAt(px: number, py: number) {
			const x = px / view.scale + view.cam,
				y = (py - view.oy) / view.scale;
			// En VTT, le bas du poteau porte la flèche de la cascade (`valeAt`).
			const floor = game.vehicle === 'vtt' ? 40 : 0,
				post = Math.abs(x - TRAIL.from + 40) < 60 && y > groundY(x) - 120 && y < groundY(x) - floor;
			return post || (x > TRAIL.from + 60 && x < TRAIL.from + 700 && Math.abs(y - (plainY(x) - altitude(x - TRAIL.from) - 20)) < 50);
		},
		/** Flèche de la cascade, sur le panneau, ou départ du chemin du VTT touchés, en pixels du canvas. */
		valeAt(px: number, py: number) {
			const x = px / view.scale + view.cam,
				y = (py - view.oy) / view.scale,
				arrow = Math.abs(x - TRAIL.from + 40) < 60 && y > groundY(x) - 40 && y < groundY(x) + 10;
			return arrow || (x > VALE.from - 40 && x < VALE.from + 400 && Math.abs(y - (valeY(x) - 20)) < 50);
		},
		/** Entrée de la grotte de glace touchée, en pixels du canvas. */
		grottoAt(px: number, py: number) {
			const u = px / view.scale + view.cam - ALP.x,
				y = (py - view.oy) / view.scale;
			return u > ALP.fork - 20 && u < ALP.fork + 320 && Math.abs(y - (cavernY(u) - 25)) < 60;
		},
		/** Départ du sentier du sous-bois touché, en pixels du canvas. */
		woodsAt(px: number, py: number) {
			const u = px / view.scale + view.cam - ALP.x,
				y = (py - view.oy) / view.scale;
			return u > WOODS.from - 20 && u < WOODS.from + 420 && Math.abs(y - (woodsY(u) - 25)) < 60;
		},
		/** Galerie touchée, en pixels du canvas, ou undefined. */
		galleryAt(px: number, py: number): PathIndex | undefined {
			const c: Crossing | undefined = crossings[game.index];
			if (!c) return undefined;
			const x = px / view.scale + view.cam,
				y = (py - view.oy) / view.scale,
				local = x - c.x;
			let best: PathIndex | undefined,
				distance = 52;
			for (const path of [1, 2] as const) {
				if (local < shapes[path].from || local > shapes[path].from + mouthLength(path) || depthAt(path, local) < 18)
					continue;
				const gap = Math.abs(y - (pathY(c, path, x) - 38));
				if (gap < distance) {
					distance = gap;
					best = path;
				}
			}
			return best;
		}
	};
}

export type Renderer = NonNullable<ReturnType<typeof createRenderer>>;
