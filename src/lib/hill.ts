/**
 * Sol sur lequel roule le cycliste, dans le repère du paysage (SVG `.land`, 1440 × 320) :
 * sommet là où le vélo s'arrête (`.rider`, HeroScene), vallon, puis remontée un peu plus haut.
 * Somme d'hyperboles, chacune nulle et plate avant son départ : le sol reste lisse, et le CSS
 * de HeroScene calcule le même avec `hypot()`. Changer une valeur impose de revérifier que le
 * sol reste sous la colline proche et dans le dessin.
 */
export const hillCenter = 360;
/** Ordonnée du sommet du sol. */
export const hillTop = 265;
/** Montée avant le sommet, vers la gauche. */
export const hillLeft = { start: hillCenter, radius: 2200 };
/** Descente après le sommet, puis courbure vers le haut, puis adoucissement de la remontée. */
export const hillDown = { start: hillCenter, radius: 2800 };
export const hillUp = { start: 600, radius: 1400 };
export const hillEase = { start: 1120, radius: 2400 };

function bend(distance: number, radius: number) {
	return Math.hypot(radius, Math.max(0, distance)) - radius;
}

/** Descente du sol sous le sommet, à l'abscisse `x` (négative s'il est plus haut). */
export function hillDrop(x: number) {
	return (
		bend(hillLeft.start - x, hillLeft.radius) +
		bend(x - hillDown.start, hillDown.radius) -
		bend(x - hillUp.start, hillUp.radius) +
		bend(x - hillEase.start, hillEase.radius)
	);
}

/** Effet du relief : au creux du vallon, le vélo va environ 1,8 fois plus vite qu'une fois lancé. */
const hillGain = 0.12;
/** Part du trajet pour se lancer depuis l'arrêt (accélération constante, environ 0,6 s). */
const launch = 0.07;

/**
 * Allure du vélo de l'abscisse `from` à `to` : points [temps, avancée], de 0 à 1. Il se lance
 * vite depuis l'arrêt, prend de la vitesse dans la descente et la garde dans la remontée : effort
 * constant, sans ralentissement.
 */
export function hillPace(from: number, to: number, steps = 240): [time: number, progress: number][] {
	const startDrop = hillDrop(from);
	const points: [number, number][] = [[0, 0]];
	let time = 0;
	let speed = 0;
	for (let i = 0; i < steps; i += 1) {
		const progress = (i + 0.5) / steps;
		const drop = hillDrop(from + (to - from) * progress) - startDrop;
		speed = Math.max(speed, Math.sqrt(1 + hillGain * Math.max(0, drop)));
		time += 1 / (speed * Math.sqrt(Math.min(1, progress / launch)));
		points.push([time, (i + 1) / steps]);
	}
	return points.map(([t, progress]) => [t / time, progress]);
}
