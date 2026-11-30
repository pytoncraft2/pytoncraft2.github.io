/**
 * Dessin de « La balade » sur un canvas 2D : lit l'état du jeu sans jamais le modifier. Les
 * couleurs reprennent la palette de jour et de nuit du paysage d'accueil (`--scene-*`), mais la
 * lumière suit l'avancée du voyage et non le thème du site.
 */
import {
	CHARGE,
	CLIFF,
	EDGE,
	FAR,
	FLIGHT,
	GROVE,
	LAKE,
	LEAP,
	LANDING,
	SHOW,
	SIGN,
	WORD,
	ZIP,
	arcY,
	bedY,
	createGame,
	crossings,
	defaults,
	depthAt,
	galloping,
	groundY,
	groveSpot,
	inLake,
	onCable,
	owns,
	pathY,
	riderY,
	shapeOf,
	shapes,
	sheltered,
	smooth,
	surfing,
	weatherAt,
	wetness,
	type AnimalState,
	type Crossing,
	type Game,
	type PathIndex,
	type VehicleId
} from './rules.js';

type Point = readonly [number, number];

/** État affiché : `reduced` fige les mouvements d'ambiance, sans effet sur les règles. */
export type Frame = {
	game: Game;
	meets: ReadonlySet<string>;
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
const sparks = ['#f2b45a', '#ff8a9a', '#8fe3ff', '#9be3b4', '#fcf7f8'];
const starNames = crossings.flatMap((c) => c.paths.map((p) => p.meet));
// 0-3 roue arrière, 4-7 roue avant, 8 pédalier, 9 selle, 10 direction, 11 guidon ; 12 et 13, moyeux sans étoile.
const bike: readonly Point[] = [
	[-82, 20],
	[-56, -6],
	[-30, 20],
	[-56, 46],
	[30, 20],
	[56, -6],
	[82, 20],
	[56, 46],
	[-4, 24],
	[-22, -32],
	[38, -32],
	[54, -44],
	[-56, 20],
	[56, 20]
];
const bikeLines: readonly Point[] = [
	[12, 8],
	[12, 9],
	[9, 8],
	[9, 10],
	[8, 10],
	[10, 13],
	[10, 11]
];
const starOrder = [1, 9, 6, 4, 2, 10, 8, 0, 5, 7, 11, 3];
const starOf = (name: string) => starOrder[starNames.indexOf(name)];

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
	bear: 110
};

/** Rend null si le navigateur ne fournit pas de contexte 2D. */
export function createRenderer(canvas: HTMLCanvasElement) {
	const context = canvas.getContext('2d');
	if (!context) return null;
	const ctx = context;
	let game: Game = createGame();
	let meets: ReadonlySet<string> = new Set();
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
		/** Épaule et tête du cycliste, posées par le dessin du corps : les bras du hourra s'y calent. */
		shoulder: Point = [0, 0],
		face: Point = [0, 0],
		rush = 0,
		kiteShow = 0,
		ambient = -9;
	/** Rafales en cours, nées au hasard là où souffle le vent. */
	let gusts: Gust[] = [];
	let gustAt = 0;
	let rising: { star: number; at: number }[] = [];

	let col: Palette = day;
	const line = (points: readonly Point[], width: number, color: string) => {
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
	const poly = (points: readonly Point[], color: string) => {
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
	function bend(hx: number, hy: number) {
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
					if (!cheering)
						line(
							[
								body(6 + low, -50 + low),
								body(12 + low / 2, kind === 'route' ? -38 : -41),
								kind === 'route' ? [25.5, -34] : [19, -37]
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
				if (!cheering) line([body(-13, -54 + sway), body(sway, -57), body(13, -54 - sway)], 3.5, col.rider);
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
				if (!cheering) line([body(-9, hip - 10), body(4, hip - 17), body(16, hip - 11)], 3.5, col.rider);
				head(...body(6, hip - 27));
			}
		} else if (kind === 'scoot') {
			const kick = Math.sin(spin / 40);
			disc(-21, -6, 6, col.bike);
			disc(21, -6, 6, col.bike);
			line(
				[
					[-22, -9],
					[15, -9],
					[20, -8]
				],
				3.5,
				'#4f9d69'
			);
			line(
				[
					[21, -7],
					[15, -44]
				],
				3,
				'#4f9d69'
			);
			line(
				[
					[11, -45],
					[19, -44]
				],
				3,
				'#4f9d69'
			);
			if (withRider) {
				const hip = -35 + crouch * 5;
				leg(-4, hip, -10 - kick * 8, -10 - Math.max(0, kick) * 5, 14, 14);
				leg(-4, hip, 2, -11, 13, 13);
				const body = bend(-4, hip);
				shoulder = body(1, hip - 17);
				line([[-4, hip], body(1, hip - 19)], 3.5, col.rider);
				if (!cheering) line([body(1, hip - 17), body(8, hip - 9), [14, -44]], 3.5, col.rider);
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
							[15, y - 30]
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
		const nod = Math.sin(pace) * (reach ? 2 : 0.5);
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
			if (game.phase !== 'shore') line([body(2, hip - 17), body(10, hip - 8), [19, hip - 2]], 3.5, col.rider);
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
	/** Dans la clairière : endormi on dirait une colline ; réveillé, il attend, couché. */
	function restingBear(t: number) {
		const awake = game.friends >= GROVE.wake,
			near = Math.abs(game.x - GROVE.bear) < 260;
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
		if (awake || (near && game.snored)) {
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
	function animal(name: string, state: AnimalState, t: number) {
		const tones: Record<string, string> = {
			Héron: '#9fb3c4',
			Hérisson: '#7a6350',
			Salamandre: '#e0a13a',
			Chouette: '#b79a78',
			Blaireau: '#8d8d92',
			Taupe: '#6d5b66',
			Renard: '#d0743c',
			Loutre: '#6b4b3a',
			Cerf: '#9a6b42',
			Chat: '#e0b88a'
		};
		if (state === 'fled') ctx.translate(Math.min(1, t) * 190, -Math.min(1, t) * 25);
		if (name === 'Lucioles') {
			for (let i = 0; i < 9; i += 1)
				disc(-40 + i * 10, -22 - ((i * 13) % 34), 2.6, state === 'fled' ? '#6b6250' : '#ffe27a');
		} else if (name === 'Chauve-souris') {
			const y = state === 'asleep' || state === 'met' ? -48 : -40;
			poly(
				y === -48
					? [
							[-5, -66],
							[5, -66],
							[3, -44],
							[-3, -44]
						]
					: [
							[-20, y - 8],
							[0, y],
							[20, y - 8],
							[9, y + 8],
							[-9, y + 8]
						],
				'#9b7fb8'
			);
			disc(0, y + 6, 5, '#9b7fb8');
		} else {
			const tone = tones[name],
				up = state === 'alert' || state === 'fled';
			ctx.beginPath();
			ctx.ellipse(0, -9, 20, 10, 0, 0, 7);
			ctx.fillStyle = tone;
			ctx.fill();
			const hx = up ? 19 : 17,
				hy = up ? -23 : -9;
			disc(hx, hy, 8, tone);
			poly(
				[
					[hx - 6, hy - 4],
					[hx - 4, hy - (up ? 17 : 10)],
					[hx, hy - 6]
				],
				tone
			);
			poly(
				[
					[hx + 1, hy - 6],
					[hx + 4, hy - (up ? 17 : 10)],
					[hx + 7, hy - 3]
				],
				tone
			);
			line(
				[
					[-18, -8],
					[-28, name === 'Cerf' ? -12 : -4]
				],
				5,
				tone
			);
			if (name === 'Cerf') {
				line(
					[
						[hx - 2, hy - 7],
						[hx - 8, hy - 24],
						[hx - 14, hy - 27]
					],
					2,
					tone
				);
				line(
					[
						[hx + 3, hy - 7],
						[hx + 8, hy - 24],
						[hx + 14, hy - 27]
					],
					2,
					tone
				);
			}
			disc(hx + 3, hy - 1, 1.3, '#202030');
		}
		ctx.font = '700 18px system-ui';
		ctx.textAlign = 'center';
		ctx.lineWidth = 3;
		ctx.strokeStyle = '#202030';
		ctx.fillStyle = '#ffffff';
		const mark = { asleep: 'z z z', alert: '!', met: '★', fled: '' }[state];
		ctx.strokeText(mark, 4, -46);
		ctx.fillText(mark, 4, -46);
	}
	function placed(x: number, y: number, draw: () => void, angle = 0) {
		ctx.save();
		ctx.translate(x, y);
		ctx.rotate(angle);
		draw();
		ctx.restore();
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
		if (p.place === 'Rivière souterraine') {
			const o: Point[] = [];
			for (let l = 690; l < 1290; l += 15) o.push([c.x + l, pathY(c, k, c.x + l) - 1]);
			line(o, 8, '#3fa7d6');
		}
		if (p.place === 'Grande conduite')
			each(420, 1540, 70, () =>
				line(
					[
						[0, 0],
						[0, -74]
					],
					3,
					'#7d8a94'
				)
			);
		if (p.place === 'Village troglodyte')
			each(730, 1270, 72, () => {
				ctx.fillStyle = '#f2b45a';
				ctx.fillRect(-9, -54, 18, 22);
				line(
					[
						[0, -54],
						[0, -32]
					],
					2,
					'#6b5250'
				);
			});
		if (p.place === 'Grotte claire')
			each(430, 1520, 48, (l) =>
				poly(
					[
						[-9, -77],
						[9, -77],
						[0, -77 + 14 + (l % 4) * 4]
					],
					'#6b5f68'
				)
			);
	}
	function decorLate(c: Crossing, k: PathIndex) {
		const p = c.paths[k];
		const each = (from: number, to: number, gap: number, draw: (l: number) => void) => {
			for (let l = from; l < to; l += gap) placed(c.x + l, pathY(c, k, c.x + l), () => draw(l));
		};
		if (p.place === 'Port') {
			const g = (l: number) => groundY(c.x + l),
				foot = (l: number) => pathY(c, 0, c.x + l),
				sea: Point[] = [],
				deck: Point[] = [],
				rope: Point[] = [];
			for (let l = ZIP.from + 10; l <= ZIP.to - 30; l += 15) sea.push([c.x + l, g(l) - 4]);
			for (let l = ZIP.pier; l <= ZIP.from; l += 15) deck.push([c.x + l, foot(l)]);
			for (let l = ZIP.from; l <= ZIP.to; l += 15) rope.push([c.x + l, foot(l) - 90]);
			for (const l of [1060, 1190, 1480])
				placed(c.x + l, g(l) - 4, () => {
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
			for (let l = ZIP.pier + 30; l <= ZIP.from; l += 30)
				line(
					[
						[c.x + l, foot(l)],
						[c.x + l, g(l)]
					],
					4,
					'#6b5250'
				);
			line(deck, 5, '#a8743c');
			for (const l of [ZIP.from, ZIP.to])
				line(
					[
						[c.x + l, foot(l) - 96],
						[c.x + l, g(l)]
					],
					6,
					'#6b5250'
				);
			line(
				[
					[c.x + 1430, foot(1430) + 4],
					[c.x + 1430, g(1430)]
				],
				5,
				'#6b5250'
			);
			line(rope, 2, col.road);
		}
		if (p.place === 'Racines géantes')
			each(720, 1300, 60, (l) =>
				line(
					[
						[0, -78],
						[12, -52],
						[4 + (l % 3) * 4, -26]
					],
					6,
					'#6b5250'
				)
			);
		if (p.place === 'Lac de cristal')
			each(440, 1520, 64, (l) =>
				poly(
					[
						[-8, 0],
						[0, -24 - (l % 5) * 6],
						[8, 0]
					],
					'#8fd0e8'
				)
			);
		if (p.place === 'Crête aux étoiles')
			each(520, 1800, 90, (l) => disc(0, -110 - (l % 7) * 14, 2.5, '#ffe27a'));
		if (p.place === 'Vieux tunnel')
			each(720, 1300, 66, () => {
				ctx.beginPath();
				ctx.arc(0, -40, 34, Math.PI, 0);
				ctx.lineWidth = 4;
				ctx.strokeStyle = '#8a6a58';
				ctx.stroke();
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
	function paint(now: number) {
		const w = canvas.clientWidth,
			h = canvas.clientHeight,
			dpr = Math.min(devicePixelRatio || 1, 2);
		if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
			canvas.width = Math.round(w * dpr);
			canvas.height = Math.round(h * dpr);
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
		// La nuit tombe jusqu'à la falaise ; l'aube se lève pendant l'envol.
		// Dans la clairière, il fait toujours nuit.
		const dusk = game.grove
			? 1
			: smooth((game.x / CLIFF - 0.42) / 0.48) *
				(1 -
					0.3 *
						smooth(
							(game.x - CLIFF - (game.phase === 'stars' || game.ending === 'stars' ? 1500 : 300)) /
								(game.phase === 'stars' || game.ending === 'stars' ? 1300 : 2300)
						));
		col = blend(dusk);
		const scale = Math.min(w / Math.max(800, Math.min(1250, w)), h / 560),
			ahead = w / scale;
		const cam = game.x - ahead * (0.2 - rush * 0.08 - drive * 0.03 + (1 - facing) * 0.15 * (reduced ? 0 : 1)),
			framing = Math.min(h * 0.5 - 265 * scale, h - 92 - 460 * scale),
			// En l'air, la caméra monte juste assez pour garder la tête à l'écran.
			tall = game.vehicle === 'bear' ? 150 : 85,
			oy = airborneOrShore() ? Math.max(framing, 26 - (game.y - tall) * scale) : framing;
		view = { scale, cam, oy };
		// Vitesse ressentie : la caméra prend de l'avance (sauf en mouvement réduit).
		const fast = Math.max(0, Math.min(1, (game.v / defaults.cruise - 1.1) / 0.8));
		rush += ((reduced ? 0 : fast) - rush) * 0.04;
		const still = reduced ? 0 : 1,
			horizon = oy + 265 * scale;
		const sky = ctx.createLinearGradient(0, 0, 0, horizon);
		sky.addColorStop(0, col.top);
		sky.addColorStop(1, col.low);
		ctx.fillStyle = sky;
		ctx.fillRect(0, 0, w, h);
		const weather = weatherAt(game.x),
			under = sheltered(game);
		const sunset = 4 * dusk * (1 - dusk);
		if (sunset > 0.02) {
			const glow = ctx.createLinearGradient(0, horizon * 0.2, 0, horizon);
			glow.addColorStop(0, 'rgb(240 150 110 / 0)');
			glow.addColorStop(1, `rgb(240 150 110 / ${0.6 * sunset})`);
			ctx.fillStyle = glow;
			ctx.fillRect(0, 0, w, horizon);
		}
		disc(w * 0.72, horizon * (0.25 + dusk * 0.9), 36 * scale, '#f2b45a');
		if (dusk > 0.5) {
			ctx.globalAlpha = dusk * 2 - 1;
			disc(w * 0.82, horizon * 0.3, 24 * scale, '#e8eef0');
			for (let i = 0; i < 40; i += 1)
				disc(((i * 0.618034) % 1) * w, ((i * i * 0.414214) % 1) * horizon * 0.6, 1, '#ffffff');
			ctx.globalAlpha = 1;
		}
		if (game.phase !== 'shore') constellation(w, horizon, dusk, still, now);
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
		ridge(horizon, 190 * scale, 130 * scale, cam * 0.08 * still, col.far, w, h);
		ridge(horizon, 110 * scale, 210 * scale, cam * 0.18 * still, col.mid, w, h);
		ridge(horizon, 60 * scale, 170 * scale, cam * 0.35 * still, col.near, w, h);
		if (game.phase === 'shore') fireworks(w, horizon, still);

		// L'impact secoue le paysage un court instant.
		const jolt = game.ending === 'leap' && still ? Math.max(0, 1 - (game.t - game.groundAt) / 0.45) : 0;
		ctx.translate(0, oy + Math.sin(game.t * 60) * 7 * jolt);
		ctx.scale(scale, scale);
		ctx.translate(-cam, 0);
		const left = cam - 40,
			right = cam + ahead + 40,
			bottom = (h - oy) / scale + 10,
			surface: Point[] = [];
		for (let x = left; x <= right; x += 12) surface.push([x, x > CLIFF && x < FAR ? bottom + 60 : bedY(x)]);
		crossings.forEach((c) => decorSurface(c));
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
				poly(
					[...floor, ...floor.map(([x, y]): Point => [x, y - 79]).reverse()],
					chosen ? mix(day.cave, night.cave, dusk * 0.7) : col.cave
				);
				decor(c, k);
				decorLate(c, k);
				line(floor, chosen ? 5 : 2.5, chosen ? '#f2b45a' : col.road);
			})
		);
		ctx.restore();
		line(surface, 4, col.road);
		if (right > CLIFF - 400) {
			if (game.phase === 'camp')
				placed(CLIFF - 215, groundY(CLIFF - 215) - 2, () => {
					poly(
						[
							[-46, 0],
							[0, -58],
							[46, 0]
						],
						'#d0643c'
					);
					poly(
						[
							[-12, 0],
							[0, -32],
							[12, 0]
						],
						'#39304a'
					);
					ctx.globalAlpha = 0.25;
					disc(-90, -10, 34, '#f2b45a');
					ctx.globalAlpha = 1;
					const f = still ? Math.sin(game.rest * 8) * 3 : 0;
					poly(
						[
							[-100, 0],
							[-90, -24 - f],
							[-80, 0]
						],
						'#f2b45a'
					);
					poly(
						[
							[-95, 0],
							[-90, -12 + f],
							[-85, 0]
						],
						'#d0475a'
					);
				});
			// L'autre rive : un phare allumé, visible depuis la falaise quand l'écran le permet.
			placed(FAR + 420, groundY(FAR + 420), () => {
				poly(
					[
						[-12, 0],
						[-8, -110],
						[8, -110],
						[12, 0]
					],
					'#e8e2e4'
				);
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
		crossings.forEach((c, i) =>
			([0, 1, 2] as const).forEach((k) => {
				const p = c.paths[k],
					s = shapeOf(c, k),
					y = (l: number) => pathY(c, k, c.x + l) - 2;
				if (c.x + s.to < left || c.x > right) return;
				const here = i === game.index && game.path === k;
				if (p.hazard)
					placed(c.x + s.hazard, y(s.hazard), () => {
						if (p.hazard === 'tronc') {
							disc(0, -10, 11, '#7a543c');
							disc(0, -10, 7, '#c89b72');
							disc(0, -10, 3, '#7a543c');
						} else
							for (let g = -3; g <= 3; g += 1)
								poly(
									[
										[g * 7 - 4, 0],
										[g * 7 + 1, -9 - (Math.abs(g) % 2) * 6],
										[g * 7 + 4, 0]
									],
									'#bdf3ff'
								);
					});
				if (!game.taken.includes(p.place))
					placed(c.x + s.object, y(s.object), () => {
						ctx.globalAlpha = 0.35;
						disc(0, -22, 33, '#ffe7a8');
						ctx.globalAlpha = 1;
						drawVehicle(p.vehicle, 0, false, 0, 0);
					});
				if (p.extra && !owns(game, p.extra))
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
				const met = game.meets.includes(p.meet);
				const state = met ? 'met' : here && game.x > c.x + s.object ? game.animal : 'asleep';
				if (c.x + s.zone + 130 > left)
					placed(c.x + s.zone + 130, y(s.zone + 130), () =>
						animal(p.meet, state, Math.max(0, (game.x - c.x - s.zone - 100) / 170))
					);
			})
		);
		const airborne = airborneOrShore();
		if (right > LEAP.rock - 120 && left < LEAP.rock + 120) rock(still);
		starRoad(left, right, still, now);
		const wet = wetness(game),
			cable = onCable(game),
			y = airborne ? game.y : riderY(game, game.x),
			slope =
				game.phase === 'stars'
					? Math.atan((arcY(game.x + 14) - arcY(game.x - 14)) / 28)
					: airborne || cable
						? 0
						: Math.atan((riderY(game, game.x + 14) - riderY(game, game.x - 14)) / 28);
		lakeBed(left, right, still);
		const tilt = game.vehicle === 'hover' ? slope * 0.35 : game.vehicle === 'jet' ? 0 : slope;
		const since = game.t - game.changed,
			leap = game.t - game.jumped;
		let hop = leap < 0.7 ? Math.sin((leap / 0.7) * Math.PI) * 24 : 0;
		if (since < 0.6) {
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

		// Le corps répond aussitôt à la commande : c'est lui, et non le bouton, qui montre l'effort.
		braked += ((braking ? 1 : 0) - braked) * 0.15;
		effort += ((pushing && !braking ? 1 : 0) - effort) * 0.15;
		const wanted = game.stopped ? 0.3 : rush * 0.1 + effort * 0.08 - braked * 0.16;
		// Très léger tassement : la roue avant s'enfonce au freinage, l'arrière à l'accélération. L'autre
		// reste posée, et l'enfoncement ne dépasse pas l'épaisseur du trait de route (4).
		const rolling = game.phase === 'ride' && !game.stopped && wet < 0.2 && !surfing(game);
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
		// Surf : les roues passent sous la surface et la planche flotte dessus. L'enfoncement vient en
		// entrant dans l'eau et s'efface pendant que le skateboard coule.
		const afloat =
			game.surfTo && game.lake
				? smooth((game.x - LAKE.from - 55) / 80) * (1 - smooth((game.x - game.surfTo) / 140))
				: 0;
		hop -= afloat * 8;
		if (game.kiteOpen && still) hop += 4 + Math.sin(game.t * 6) * 4;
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
				if (cable) hanging(game.vehicle, still ? game.t : 0);
				else {
					ctx.save();
					ctx.translate(pivot, base ? 0 : Math.abs(sink));
					ctx.rotate(pitch);
					ctx.translate(-pivot, 0);
					drawVehicle(
						game.vehicle,
						// Retourné, le dessin est en miroir : la roue et les pédales tournent alors en sens inverse.
						facing < 0 ? -game.spin : game.spin,
						true,
						still ? game.t : 0,
						wet > 0.2 || game.phase === 'shore'
							? 0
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
					const m = { verre: 'pssst…', tronc: 'ouille', foudre: 'bzzz', '': '' }[game.stopKind];
					ctx.strokeText(m, 0, -88);
					ctx.fillText(m, 0, -88);
				}
			},
			flip
				? tilt + flip * Math.PI * 2
				: game.phase === 'flight'
					? Math.max(-0.2, Math.min(0.35, (game.v - 150) / 700 + game.vy / 1400))
					: game.phase === 'leap'
						? -0.3 + ((game.x - EDGE) / (LANDING - EDGE)) * 0.6 + game.vy * 0.18
						: tilt
		);
		if (game.phase === 'swim') mist(left, right, bottom, still, 0.45);
		if (game.hasJet && !airborne) placed(game.x - 13, y - hop - 42, foldedJet, -0.2);
		water(left, right, still);
		// Replié, le cerf-volant tient sur le dos ; ouvert, il se déplie au bout de sa ficelle.
		kiteShow += ((game.kiteOpen ? 1 : 0) - kiteShow) * (still ? 0.12 : 1);
		if (game.hasKite) {
			const bx = game.x - 9,
				by = y - hop - 47;
			if (kiteShow < 0.5) placed(bx, by, () => foldedKite(game.burn > 0), -0.5);
			if (kiteShow > 0.02) {
				const kx = game.x + 8 + 87 * kiteShow,
					ky = y - hop - 56 - 109 * kiteShow;
				ctx.globalAlpha = Math.min(1, kiteShow * 1.5);
				drawKite(kx, ky, '#d0475a', still ? game.t : 0, game.x + 8, y - hop - 56);
				ctx.globalAlpha = 1;
			}
			if (game.kiteOpen && game.charge - CHARGE.wait > CHARGE.crackle) {
				for (let i = 1; i < 5; i += 1) {
					const px = game.x + 8 + (i * 87) / 5,
						py = y - 56 - (i * 109) / 5,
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
		blow(weather.wind, ahead, still === 1 && !under);

		// Objets encore hors de l'écran : icônes au bord droit, pour choisir en connaissance de cause.
		if (
			lower &&
			!game.path &&
			!lower.paths.some((p) => game.places.includes(p.place)) &&
			game.x > lower.x - 700 &&
			game.x < lower.x + shapes[1].from
		) {
			([0, 1, 2] as const)
				.filter((i) => lower.x + shapes[i].object > cam + ahead - 20 && (i !== 2 || game.x < lower.x))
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
				const lx = game.x - 34 - ((i * 53 + game.x * 1.4) % 150),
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
		// Poussière soulevée par l'effort, au sol et à sec seulement.
		const grounded =
			game.phase === 'ride' && !cable && wet < 0.2 && game.vehicle !== 'hover' && !surfing(game);
		if (running && still && effort > 0.05 && grounded && !game.stopped) {
			for (let i = 0; i < 4; i += 1) {
				const f = (game.t * 2.4 + i / 4) % 1;
				ctx.globalAlpha = effort * 0.5 * (1 - f);
				const dx = game.x - (game.vehicle === 'bear' ? 66 : 24) - f * 34;
				disc(dx, riderY(game, dx) - 5 - f * 10 - (i % 2) * 3, 2 + f * 3.5, col.road);
			}
			ctx.globalAlpha = 1;
		}
		// Traits de freinage, posés eux aussi sur le sol derrière le cycliste.
		if (running && braking && !game.stopped && game.phase === 'ride' && !cable) {
			for (const d of [12, 22, 32]) {
				const bx = game.x - 30 - d,
					by = riderY(game, bx);
				line(
					[
						[bx, by - 4],
						[bx - 6, by - 8 - d / 5]
					],
					2,
					col.road
				);
			}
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
		risingStars(w, horizon, scale, cam, oy, now, still);
	}
	const starSize = (w: number, horizon: number) => Math.min(w / 400, horizon / 300, 1.9);
	/** Place d'une étoile à l'écran. */
	function starAt(i: number, w: number, horizon: number): Point {
		const size = starSize(w, horizon);
		return [w * 0.5 + bike[i][0] * size, horizon * 0.24 + bike[i][1] * size * 0.9];
	}
	/** Étoiles gagnées, visibles le soir ; au camp, les manquantes apparaissent en creux. */
	function constellation(w: number, horizon: number, dusk: number, still: number, now: number) {
		const camp = game.phase === 'camp',
			alpha = camp ? 1 : smooth((dusk - 0.35) / 0.4),
			owned = new Set([...meets].map(starOf)),
			lit = (i: number): boolean =>
				i === 12 ? [0, 1, 2, 3].every(lit) : i === 13 ? [4, 5, 6, 7].every(lit) : owned.has(i);
		const waiting = (i: number) => still && rising.some((s) => s.star === i && now - s.at < 1800);
		if (alpha > 0.01) {
			ctx.globalAlpha = alpha * (meets.size === 12 ? 0.7 : 0.4);
			for (const [a, b] of bikeLines)
				if (lit(a) && lit(b) && !waiting(a) && !waiting(b))
					line([starAt(a, w, horizon), starAt(b, w, horizon)], 1.5, '#ffe7a8');
			// Quart de roue entre deux étoiles voisines.
			[
				[0, 12],
				[4, 13]
			].forEach(([first, hub]) =>
				[0, 1, 2, 3].forEach((q) => {
					const a = first + q,
						b = first + ((q + 1) % 4);
					if (!lit(a) || !lit(b) || waiting(a) || waiting(b)) return;
					const [cx, cy] = starAt(hub, w, horizon);
					ctx.beginPath();
					ctx.ellipse(
						cx,
						cy,
						26 * starSize(w, horizon),
						26 * 0.9 * starSize(w, horizon),
						0,
						Math.PI + (q * Math.PI) / 2,
						Math.PI + ((q + 1) * Math.PI) / 2
					);
					ctx.lineWidth = 1.5;
					ctx.strokeStyle = '#ffe7a8';
					ctx.stroke();
				})
			);
			for (let i = 0; i < 12; i += 1) {
				const [x, y] = starAt(i, w, horizon);
				if (lit(i) && !waiting(i)) {
					ctx.globalAlpha = alpha * 0.25;
					disc(x, y, 9, '#ffe27a');
					ctx.globalAlpha = alpha;
					disc(x, y, 3.6 + (still ? Math.sin(now / 700 + i) * 0.5 : 0), '#fff3c4');
				} else if (camp) {
					ctx.globalAlpha = 0.6;
					ctx.beginPath();
					ctx.arc(x, y, 3.6, 0, 7);
					ctx.lineWidth = 1.3;
					ctx.strokeStyle = '#aacccc';
					ctx.stroke();
				}
			}
			ctx.globalAlpha = 1;
		}
	}
	/** Lueur qui monte de la rencontre vers sa place dans le ciel, de jour comme de nuit. */
	function risingStars(
		w: number,
		horizon: number,
		scale: number,
		cam: number,
		oy: number,
		now: number,
		still: number
	) {
		rising = rising.filter((s) => now - s.at < 1800);
		if (!still) return;
		for (const s of rising) {
			const f = smooth((now - s.at) / 1800),
				[x, y] = starAt(s.star, w, horizon);
			const sx = (game.x + 40 - cam) * scale,
				sy = oy + (riderY(game, game.x) - 60) * scale;
			const px = sx + (x - sx) * f,
				py = sy + (y - sy) * f - Math.sin(f * Math.PI) * 40;
			ctx.globalAlpha = 0.35;
			disc(px, py, 13, '#f2b45a');
			ctx.globalAlpha = 1;
			disc(px, py, 5, '#ffe27a');
			disc(px, py, 2.5, '#fffbe8');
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
	/** La route descend du ciel et prolonge le chemin au-dessus du vide. */
	function starRoad(left: number, right: number, still: number, now: number) {
		const reveal = game.phase === 'ride' ? smooth((game.x - EDGE + 1100) / 1000) : 1;
		if (!game.hasStars || reveal < 0.01 || right < EDGE) return;
		const drop = (1 - reveal) * 160 * still,
			points: Point[] = [];
		for (let x = EDGE; x <= LANDING; x += 20) points.push([x, arcY(x) - drop]);
		ctx.globalAlpha = reveal * 0.3;
		line(points, 16, '#ffe27a');
		ctx.globalAlpha = reveal * 0.8;
		line(points, 2.5, '#ffe7a8');
		points.forEach(([x, y], i) => {
			if (i % 2 || x < left || x > right) return;
			ctx.globalAlpha = reveal * (0.65 + (still ? Math.sin(now / 500 + i * 1.7) * 0.25 : 0.25));
			disc(x, y + ((i * 7) % 13) - 4, 2 + (i % 3) * 0.8, '#fff3c4');
		});
		ctx.globalAlpha = 1;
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
		gusts = gusts.filter((g) => now >= g.at && now - g.at < g.life);
		if (!visible) return;
		for (const g of gusts) drawGust(g, (now - g.at) / g.life);
	}
	/** `f` : avancée de la rafale, de 0 à 1. La tête file devant, la queue la rattrape. */
	function drawGust(g: Gust, f: number) {
		const y = groundY(g.x) - g.up,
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
	const airborneOrShore = () => game.phase !== 'ride' && game.phase !== 'camp';
	/** Cycliste suspendu au câble, 90 au-dessus de ses pieds, véhicule rangé sur le dos. */
	function hanging(kind: VehicleId, t: number) {
		const sway = Math.sin(t * 2.6) * 4 - game.v * 0.03;
		ctx.save();
		ctx.translate(-13 + sway * 0.5, -38);
		ctx.rotate(1.35);
		ctx.scale(0.75, 0.75);
		drawVehicle(kind, 0, false, 0, 0);
		ctx.restore();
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
	function lakeBed(left: number, right: number, still: number) {
		if (!lakeSeen(left, right)) return;
		const t = still ? game.t : 0,
			shape: Point[] = [];
		for (let x = LAKE.from; x <= LAKE.to; x += 10) if (bedY(x) > LAKE.level) shape.push([x, bedY(x)]);
		poly(
			[[shape[0][0], LAKE.level], ...shape, [shape[shape.length - 1][0], LAKE.level]],
			mix('#bfe6ee', '#1a4a66', 0.1)
		);
		ctx.globalAlpha = 0.25;
		for (let i = 0; i < 5; i += 1) {
			const x = LAKE.from + 300 + i * 95;
			poly(
				[
					[x, LAKE.level],
					[x + 26, LAKE.level],
					[x - 8, bedY(x) - 6],
					[x - 50, bedY(x) - 6]
				],
				'#ffffff'
			);
		}
		ctx.globalAlpha = 1;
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
	/** Voile d'eau par-dessus le cycliste, puis la surface ondulée. */
	function water(left: number, right: number, still: number) {
		if (!lakeSeen(left, right)) return;
		const top: Point[] = [],
			floor: Point[] = [];
		for (let x = LAKE.from; x <= LAKE.to; x += 8)
			if (bedY(x) > LAKE.level) {
				top.push([x, LAKE.level + Math.sin(x / 26 + (still ? game.t * 2.4 : 0)) * 2.5]);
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
			// Le seul indice, à l'aller : un oiseau qui regarde vers la gauche.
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
		const fire = (groveSpot(5) + groveSpot(6)) / 2;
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
		starNames.forEach((name, i) => {
			const x = groveSpot(i);
			if (x < left - 60 || x > right + 60) return;
			placed(x, groundY(x) - 2, () => {
				if (meets.has(name)) {
					const loud = Math.abs(game.v) > defaults.calmMono && Math.abs(game.x - x) < 190;
					animal(name, loud ? 'alert' : 'asleep', 0);
				} else {
					ctx.beginPath();
					ctx.ellipse(0, -3, 22, 5, 0, 0, 7);
					ctx.setLineDash([4, 5]);
					ctx.lineWidth = 1.5;
					ctx.strokeStyle = '#aacccc';
					ctx.stroke();
					ctx.setLineDash([]);
				}
			});
		});
		// L'ours, ou le monocycle laissé à sa place quand on est parti sur son dos.
		placed(GROVE.bear, groundY(GROVE.bear) - 2, () =>
			game.vehicle === 'bear' ? placed(-60, 0, () => drawVehicle('mono', 0, false, 0, 0)) : restingBear(t)
		);
		for (let i = 0; i < 26; i += 1) {
			const x = GROVE.to - 60 - ((i * 173) % (GROVE.to - GROVE.from - 80)) + Math.sin(t * 0.9 + i) * 14;
			ctx.globalAlpha = 0.5 + Math.sin(t * 2 + i * 1.9) * 0.35;
			disc(x, groundY(x) - 40 - ((i * 37) % 110) + Math.sin(t * 1.3 + i * 2) * 8, 2.2, '#ffe27a');
		}
		ctx.globalAlpha = 1;
	}
	function grass(left: number, right: number, still: number) {
		for (let x = Math.ceil(left / 34) * 34; x < right; x += 34) {
			if ((x > CLIFF - 8 && x < FAR + 8) || (x > LAKE.from - 10 && x < LAKE.to + 10)) continue;
			const local = weatherAt(x).wind,
				lean = local * 10 + (still ? Math.sin(game.t * 5 + x) * (1 + Math.abs(local) * 2) : 0);
			const y = groundY(x);
			line(
				[
					[x, y],
					[x + lean, y - 11]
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
		draw(frame: Frame, now: number) {
			({ game, meets, braking, pushing, running, reduced } = frame);
			paint(now);
		},
		/** Nouveau voyage : rien ne doit rester du précédent. */
		reset() {
			braked = effort = rush = kiteShow = 0;
			facing = 1;
			gusts = [];
			gustAt = 0;
			drive = 0;
			ambient = -9;
			rising = [];
		},
		/** Une étoile quitte l'animal et monte dans le ciel. */
		raise(meet: string, now: number) {
			rising.push({ star: starOf(meet), at: now });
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
				if (local < shapes[path].from || local > shapes[path].to || depthAt(path, local) < 18) continue;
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
