<script lang="ts">
	import type { Attachment } from 'svelte/attachments';
	import { hillDown, hillDrop, hillEase, hillLeft, hillTop, hillUp } from '#lib/hill.js';

	type Star = {
		x: number;
		y: number;
		r: number;
		opacity: number;
		twinkle: boolean;
		duration: number;
		delay: number;
	};

	/** Générateur pseudo-aléatoire déterministe : même ciel au pré-rendu et à l’hydratation. */
	function seeded(seed: number) {
		let value = seed;
		return () => {
			value = (value * 16807) % 2147483647;
			return (value - 1) / 2147483646;
		};
	}

	function round(value: number) {
		return Math.round(value * 10) / 10;
	}

	function createStars(count: number): Star[] {
		const random = seeded(11);
		const result: Star[] = [];

		while (result.length < count) {
			const x = random() * 1440;
			const y = random() * 420;
			// Pas d’étoile derrière le texte du hero (zone gauche, sous l’en-tête).
			if (x < 900 && y > 30 && y < 380) {
				continue;
			}

			result.push({
				x: round(x),
				y: round(y),
				r: round(0.6 + random() * 1.2),
				opacity: round(0.45 + random() * 0.5),
				twinkle: result.length % 3 === 0,
				// Un seul scintillement, terminé avant 5 s (au plus 1,4 + 3,5 s).
				duration: round(2 + random() * 1.5),
				delay: round(random() * 1.4)
			});
		}

		return result;
	}

	const stars = createStars(46);

	const groundPoints = Array.from({ length: 49 }, (_, i) => `${i * 30} ${(hillTop + hillDrop(i * 30)).toFixed(2)}`);
	const groundPath = `M${groundPoints.join(' L')} L1440 320 L0 320 Z`;

	let inView = $state(true);

	const watchVisibility: Attachment<HTMLElement> = (node) => {
		const observer = new IntersectionObserver(([entry]) => {
			inView = entry.isIntersecting;
		});
		observer.observe(node);
		return () => observer.disconnect();
	};
</script>

<div class={['scene', { offscreen: !inView }]} aria-hidden="true" {@attach watchVisibility}>
	<!-- Tout le décor, agrandi vers le vélo en bas de l'accueil (voir contact-bubble.ts). -->
	<div class="zoom">
		<div class="sky"></div>

		<svg class="sky-layer" viewBox="0 0 1440 640" preserveAspectRatio="xMidYMin slice" focusable="false">
			<defs>
				<linearGradient id="hero-scene-trail" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="-110" y2="0">
					<stop offset="0" stop-color="#ffffff" stop-opacity="0.95" />
					<stop offset="1" stop-color="#ffffff" stop-opacity="0" />
				</linearGradient>
			</defs>

			<g class="night">
				{#each stars as star, index (index)}
					<circle
						class={['star', { twinkle: star.twinkle }]}
						cx={star.x}
						cy={star.y}
						r={star.r}
						opacity={star.opacity}
						style:--duration="{star.duration}s"
						style:--delay="{star.delay}s"
					/>
				{/each}

				<g transform="translate(1260 60) rotate(152)">
					<g class="meteor">
						<line x1="0" y1="0" x2="-110" y2="0" stroke="url(#hero-scene-trail)" stroke-width="2" stroke-linecap="round" />
						<circle r="1.8" fill="#ffffff" />
					</g>
				</g>
			</g>

			<g class="day">
				<g class="cloud" transform="translate(940 70)">
					<rect x="-46" y="0" width="112" height="24" rx="12" />
					<circle cx="-10" cy="2" r="18" />
					<circle cx="22" cy="-4" r="24" />
				</g>
				<g class="cloud" transform="translate(1290 420) scale(0.8)">
					<rect x="-46" y="0" width="112" height="24" rx="12" />
					<circle cx="-10" cy="2" r="18" />
					<circle cx="22" cy="-4" r="24" />
				</g>
				<g class="cloud" transform="translate(620 470) scale(0.6)">
					<rect x="-46" y="0" width="112" height="24" rx="12" />
					<circle cx="-10" cy="2" r="18" />
					<circle cx="22" cy="-4" r="24" />
				</g>
			</g>
		</svg>

		<!-- data-horizon-y : base du vélo au sommet de la crête (voir hill.ts), lue par la frise et la bulle de contact. Le trait des pneus (1,25 sous la base) se pose sur le sol. -->
		<svg
			class="land"
			viewBox="0 0 1440 320"
			preserveAspectRatio="xMidYMax slice"
			focusable="false"
			data-horizon-y={hillTop - 1}
			style:--left-start="{hillLeft.start}px"
			style:--left-radius="{hillLeft.radius}px"
			style:--down-start="{hillDown.start}px"
			style:--down-radius="{hillDown.radius}px"
			style:--up-start="{hillUp.start}px"
			style:--up-radius="{hillUp.radius}px"
			style:--ease-start="{hillEase.start}px"
			style:--ease-radius="{hillEase.radius}px"
		>
			<defs>
				<linearGradient id="hero-scene-beam" gradientUnits="userSpaceOnUse" x1="20" y1="0" x2="100" y2="0">
					<stop offset="0" stop-color="var(--scene-lamp)" stop-opacity="0.5" />
					<stop offset="1" stop-color="var(--scene-lamp)" stop-opacity="0" />
				</linearGradient>
				<mask id="hero-scene-moon-mask" maskUnits="userSpaceOnUse">
					<rect x="960" y="40" width="100" height="100" fill="#ffffff" />
					<circle cx="1024" cy="82" r="22" fill="#000000" />
				</mask>
			</defs>

			<!-- Astre : le soleil se couche et la lune se lève quand le thème passe en sombre. -->
			<g class="layer astre-rise" style:--depth-offset="16px">
				<g class="astre sun">
					<circle cx="1010" cy="92" r="62" fill="var(--scene-sun-glow)" />
					<circle cx="1010" cy="92" r="38" fill="var(--scene-sun)" />
				</g>
				<g class="astre moon">
					<circle cx="1010" cy="92" r="52" fill="var(--scene-moon-glow)" />
					<circle cx="1010" cy="92" r="28" fill="var(--scene-moon)" mask="url(#hero-scene-moon-mask)" />
				</g>
			</g>

			<g class="layer" style:--depth-offset="12px">
				<path
					fill="var(--scene-far)"
					d="M0 210 L120 150 L210 185 L330 110 L440 170 L560 122 L690 180 L800 136 L930 175 L1050 105 L1180 165 L1300 130 L1440 172 L1440 317 L0 317 Z"
				/>
				<path fill="var(--scene-snow)" d="M330 110 L303.6 126.5 L316 122 L326 128 L338 121 L354.2 123.2 Z" />
				<path fill="var(--scene-snow)" d="M1050 105 L1023.6 120.4 L1036 117 L1046 123 L1060 116 L1078.6 118.2 Z" />
			</g>

			<g class="day">
				<g class="flock">
					<!-- Chaque oiseau est dessiné autour de son corps (0, 0) : seules les ailes bougent. -->
					<path class="bird" transform="translate(12 0)" d="M-12 -5 Q-6 -7 0 0 Q6 -7 12 -5" />
					<g transform="translate(40 -14) scale(0.83)">
						<path class="bird bird-b" d="M-12 -5 Q-6 -7 0 0 Q6 -7 12 -5" />
					</g>
					<g transform="translate(52 8) scale(0.67)">
						<path class="bird bird-c" d="M-12 -5 Q-6 -7 0 0 Q6 -7 12 -5" />
					</g>
				</g>
			</g>

			<g class="layer" style:--depth-offset="7px">
				<path
					fill="var(--scene-mid)"
					d="M0 230 C160 190 300 200 420 220 C560 245 700 195 860 200 C1010 205 1120 240 1260 225 C1350 215 1400 205 1440 210 L1440 317 L0 317 Z"
				/>
			</g>

			<g class="layer" style:--depth-offset="3px">
				<path
					fill="var(--scene-near)"
					d="M0 250 C120 222 250 214 370 236 C450 251 520 252 620 248 C760 244 840 248 960 240 C1080 232 1200 230 1300 239 C1360 243 1400 240 1440 234 L1440 317 L0 317 Z"
				/>

				<g fill="var(--scene-tree-shade)">
					<path d="M1246 178 L1226 238 L1266 238 Z" />
					<path d="M1278 200 L1264 240 L1292 240 Z" />
				</g>

				<!-- À droite du cycliste arrêté : le feuillage ne touche ni son casque ni son bras levé. -->
				<g transform="translate(60 5)">
					<rect x="415" y="196" width="10" height="52" rx="3" fill="var(--scene-trunk)" />
					<circle cx="420" cy="178" r="34" fill="var(--scene-tree)" />
					<circle cx="394" cy="194" r="24" fill="var(--scene-tree-shade)" />
					<circle cx="448" cy="192" r="26" fill="var(--scene-tree)" />
				</g>
			</g>

			<g class="layer">
				<path fill="var(--scene-ground)" d={groundPath} />
			</g>

			<g transform="translate(0 {hillTop - 1})">
				<g class="rider">
					<!-- Hauteur et inclinaison sur la crête, selon la position du vélo. -->
					<g class="rider-slope">
						<!-- Faisceau du phare avant, dont la pointe part de la lampe. -->
						<polygon class="night beam" points="19,-33 100,-17 100,0" fill="url(#hero-scene-beam)" />
						<!-- Côté opposé, derrière le cadre : manivelle, pédale et jambe. -->
						<g class="pedals far" fill="none" stroke="var(--scene-bike)" stroke-linecap="round" transform="translate(-2 -12)">
							<g class="crank" transform="rotate(0)">
								<line x2="4.5" y2="0" stroke-width="1.8" />
								<g transform="translate(4.5 0)">
									<line class="pedal" x1="-2.2" x2="2.2" y1="0" y2="0" stroke-width="1.8" transform="rotate(0)" />
								</g>
							</g>
						</g>
						<g class="leg far" fill="none" stroke="var(--scene-rider)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(-8 -35)">
							<g class="thigh" transform="rotate(36.93)">
								<line x2="14.87" y2="0" />
								<g class="slide">
									<line x2="14.87" y2="0" />
									<g transform="translate(14.87 0)">
										<g class="shin" transform="rotate(73.84)">
											<line x2="12.37" y2="0" />
											<g class="slide">
												<line x2="12.37" y2="0" />
												<g transform="translate(12.37 0)">
													<line class="foot" x2="5.2" y2="0" stroke-width="3" transform="rotate(-92.77)" />
												</g>
											</g>
										</g>
									</g>
								</g>
							</g>
						</g>
						<g fill="none" stroke="var(--scene-bike)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
							<circle cx="-20" cy="-11" r="11" />
							<circle cx="20" cy="-11" r="11" />
							<!-- Rayons : 12 par roue (6 diamètres tous les 30°), moyeu au centre. -->
							<g class="spokes" stroke-width="0.8">
								<path d="M-29.5 -11H-10.5M-28.23 -15.75L-11.77 -6.25M-24.75 -19.23L-15.25 -2.77M-20 -20.5V-1.5M-15.25 -19.23L-24.75 -2.77M-11.77 -15.75L-28.23 -6.25" />
								<circle cx="-20" cy="-11" r="1.6" fill="var(--scene-bike)" />
							</g>
							<g class="spokes" stroke-width="0.8">
								<path d="M10.5 -11H29.5M11.77 -15.75L28.23 -6.25M15.25 -19.23L24.75 -2.77M20 -20.5V-1.5M24.75 -19.23L15.25 -2.77M28.23 -15.75L11.77 -6.25" />
								<circle cx="20" cy="-11" r="1.6" fill="var(--scene-bike)" />
							</g>
							<polyline points="-20,-11 -2,-12 -8,-30 -20,-11" />
							<polyline points="-8,-30 14,-31 -2,-12" />
							<polyline points="14,-31 20,-11" />
							<polyline points="14,-31 17,-37 22,-37" />
							<line x1="-12" y1="-32" x2="-4" y2="-32" />
						</g>
						<!-- Phare avant, sur le tube de direction (allumé la nuit). -->
						<rect x="15.5" y="-35" width="4" height="3.4" rx="1.2" fill="var(--scene-bike)" />
						<circle class="night" cx="19" cy="-33.3" r="1.7" fill="var(--scene-lamp)" />
						<!-- Feu arrière, sur le hauban : visible seulement la nuit. -->
						<circle class="night" cx="-11" cy="-25.3" r="3.8" fill="var(--scene-rear-glow)" />
						<rect class="night" x="-12.3" y="-26.5" width="2.6" height="2.4" rx="0.8" fill="var(--scene-rear)" />
						<!--
							Côté visible, devant le cadre. À l'arrêt, le pied passe de la pédale au sol : de la
							selle, la jambe est un peu courte, chaque segment est donc doublé d'une copie qui
							coulisse le long de son axe (.slide). Les attributs `transform` fixent la pose sans
							les fonctions trigonométriques du CSS.
						-->
						<circle cx="-2" cy="-12" r="2.6" fill="var(--scene-bike)" />
						<g class="pedals near" fill="none" stroke="var(--scene-bike)" stroke-linecap="round" transform="translate(-2 -12)">
							<g class="crank" transform="rotate(180)">
								<line x2="4.5" y2="0" stroke-width="1.8" />
								<g transform="translate(4.5 0)">
									<line class="pedal" x1="-2.2" x2="2.2" y1="0" y2="0" stroke-width="1.8" transform="rotate(-180)" />
								</g>
							</g>
						</g>
						<g class="leg near" fill="none" stroke="var(--scene-rider)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(-8 -35)">
							<g class="thigh" transform="rotate(57.56)">
								<line x2="14.87" y2="0" />
								<g class="slide">
									<line x2="14.87" y2="0" />
									<g transform="translate(14.87 0)">
										<g class="shin" transform="rotate(82.45)">
											<line x2="12.37" y2="0" />
											<g class="slide">
												<line x2="12.37" y2="0" />
												<g transform="translate(12.37 0)">
													<line class="foot" x2="5.2" y2="0" stroke-width="3" transform="rotate(-122.0)" />
												</g>
											</g>
										</g>
									</g>
								</g>
							</g>
						</g>
						<g fill="none" stroke="var(--scene-rider)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round">
							<!-- Bras qui reste sur le guidon (épaule, coude, main), derrière le buste. -->
							<polyline points="6,-50 11,-41 19,-37" />
							<polyline points="-8,-35 6,-52" />
						</g>
						<circle cx="10" cy="-60" r="6.5" fill="var(--scene-rider)" />
						<path d="M2.4,-61 A7.7,7.7 0 0 1 17.8,-61.6 L19.5,-60.4 Z" fill="var(--scene-helmet)" />
						<!--
							Bras qui fait coucou : même forme que le bras du guidon, avec lequel il se confond au
							repos. Il tourne à l'épaule (.wave-arm) et l'avant-bras se déplie au coude
							(.wave-forearm). Dessiné après la tête pour passer devant le casque.
						-->
						<g fill="none" stroke="var(--scene-rider)" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" transform="translate(6 -50)">
							<g class="wave-arm">
								<polyline points="0,0 5,9" />
								<g transform="translate(5 9)">
									<polyline class="wave-forearm" points="0,0 8,4" />
								</g>
							</g>
						</g>
					</g>
				</g>
			</g>
		</svg>
	</div>
</div>


<style>
	/* Décor pleine largeur, derrière le contenu du hero (qui fournit --hero-scene-band). */
	.scene {
		--band: var(--hero-scene-band, 16rem);
		position: absolute;
		z-index: -1;
		top: calc(-1 * var(--spacing-8));
		bottom: 0;
		left: 50%;
		width: 100vw;
		translate: -50% 0;
		overflow: hidden;
		pointer-events: none;
	}

	@media (min-width: 64rem) and (pointer: fine) {
		.scene {
			margin-left: calc(var(--dock-gutter) / -2);
		}
	}

	/*
	 * Bas de l'accueil (section Contact affichée) : le décor s'agrandit vers le vélo
	 * (`--zoom-origin`, posé par contact-bubble.ts) et le cycliste fait coucou.
	 */
	.zoom {
		position: absolute;
		inset: 0;
		transform-origin: var(--zoom-origin, 25% 100%);
	}

	@media (min-width: 64rem) and (pointer: fine) {
		:global(html[data-section='contact']) .zoom {
			scale: var(--zoom-scale, 1.6);
		}
	}

	@media (min-width: 64rem) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
		.sky-layer {
			--depth-offset: 20px;
		}

		.sky-layer,
		.layer {
			transition: translate 900ms cubic-bezier(0.4, 0, 0.2, 1);
		}

		:global(html[data-section='contact']:not([data-reduced-motion])) :is(.sky-layer, .layer) {
			translate: 0 var(--depth-offset, 0px);
		}
	}

	/*
	 * Pédalage : l'angle du pédalier (--crank) découle de la position du vélo, donc sans animation
	 * propre ; un tour pour trois tours de roue environ. Au sommet où il s'arrête, les pédales
	 * sont à l'horizontale, celle du côté opposé devant, prête à pousser. Chaque jambe suit sa pédale : hanche (-8, -35) et cheville connues,
	 * la cuisse (--a) et le tibia (--b) donnent l'angle du genou. --ground (0 à 1) amène le pied
	 * du côté visible de la pédale au sol.
	 */
	.rider-slope {
		--ground: 1;
		--crank: calc(180deg + 1740deg * tan(atan2(var(--x) - var(--left-start), 1000px)));
	}

	/* Sur la frise du Profil, il roule : pied sur la pédale. */
	:global(html[data-section='profil'] .hero .rider) .rider-slope {
		--ground: 0;
	}

	@supports (rotate: atan2(sin(1deg), hypot(1, 1))) {
		.pedals,
		.leg {
			--angle: var(--crank);
			--down: var(--ground);
		}

		.far {
			--angle: calc(var(--crank) + 180deg);
			--down: 0;
		}

		.crank,
		.pedal,
		.thigh,
		.shin,
		.foot,
		.slide {
			transform-box: view-box;
			transform-origin: 0 0;
		}

		.crank {
			transform: rotate(var(--angle));
		}

		.pedal {
			transform: rotate(calc(-1 * var(--angle)));
		}

		.leg {
			--a: calc(14.87 + 3.65 * var(--down));
			--b: calc(12.37 + 3.65 * var(--down));
			/* Cheville depuis la hanche : au-dessus de la pédale, ou près du sol. */
			--dx: calc((3 + 4.5 * cos(var(--angle))) * (1 - var(--down)) + 3.85 * var(--down));
			--dy: calc((20.5 + 4.5 * sin(var(--angle))) * (1 - var(--down)) + 34.03 * var(--down));
			--reach: hypot(var(--dx), var(--dy));
			--thigh: calc(
				atan2(var(--dy), var(--dx)) -
					acos((var(--a) * var(--a) + var(--reach) * var(--reach) - var(--b) * var(--b)) / (2 * var(--a) * var(--reach)))
			);
			--knee: calc(
				180deg -
					acos((var(--a) * var(--a) + var(--b) * var(--b) - var(--reach) * var(--reach)) / (2 * var(--a) * var(--b)))
			);
		}

		.thigh {
			transform: rotate(var(--thigh));
		}

		.shin {
			transform: rotate(var(--knee));
		}

		.slide {
			transform: translateX(calc(3.65px * var(--down)));
		}

		/* Pied légèrement incliné sur la pédale, presque à plat au sol à l'arrêt. */
		.foot {
			transform: rotate(calc(18deg + -10deg * var(--down) - var(--thigh) - var(--knee)));
		}
	}

	/* Bras qui fait coucou : rotations autour de l'épaule et du coude (origine de leur groupe). */
	.wave-arm,
	.wave-forearm {
		transform-box: view-box;
		transform-origin: 0 0;
	}

	.sky {
		position: absolute;
		/* Arrêté derrière le sol, comme les plans du relief (y = 317) : coupés au bord de la scène, ils y laissaient un filet. */
		inset: 0 0 4px;
		background: linear-gradient(
			to bottom,
			var(--scene-sky-top) 0%,
			var(--scene-sky-top) 20%,
			var(--scene-sky-horizon) 100%
		);
		transition:
			--scene-sky-top 900ms ease,
			--scene-sky-horizon 900ms ease;
	}

	.sky-layer,
	.land {
		position: absolute;
		left: 0;
		display: block;
		width: 100%;
	}

	.sky-layer {
		top: 0;
		height: 100%;
	}

	/* Légèrement débordante pour éviter un liseré de ciel dessous. */
	.land {
		bottom: -2px;
		height: calc(var(--band) + 2px);
	}

	/* Hero sur une colonne : le texte occupe toute la largeur, le ciel reste uni derrière. */
	@media (max-width: 63.99rem) {
		.sky-layer {
			mask-image: linear-gradient(to bottom, transparent 50%, #000 72%);
		}
	}

	/* Jour / nuit */
	.day,
	.night {
		transition: opacity 900ms ease;
	}

	.night {
		opacity: 0;
	}

	:global(html[data-theme='dark']) .night {
		opacity: 1;
	}

	:global(html[data-theme='dark']) .day {
		opacity: 0;
	}

	.astre {
		transition:
			transform 1400ms cubic-bezier(0.45, 0, 0.25, 1),
			opacity 1400ms ease;
	}

	.moon,
	:global(html[data-theme='dark']) .sun {
		transform: translateY(190px);
		opacity: 0;
	}

	:global(html[data-theme='dark']) .moon {
		transform: none;
		opacity: 1;
	}

	/* Éléments */
	.star {
		fill: var(--scene-star);
	}

	.cloud {
		fill: var(--scene-cloud);
	}

	.bird {
		fill: none;
		stroke: var(--scene-bike);
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.flock {
		transform: translate(640px, 58px);
	}

	.meteor {
		opacity: 0;
	}

	/* Position d’arrivée du cycliste, au quart du paysage (aussi le décor fixe). */
	.rider {
		--rider-x: 360px;
		transform: translateX(360px);
	}

	/*
	 * Le vélo suit la crête : --rider-x et --rider-shift répètent les déplacements horizontaux
	 * de .rider et de son parent (voir aussi CareerRoute). Même courbe que hillDrop (hill.ts).
	 */
	.rider-slope {
		--x: calc(var(--rider-x) + var(--rider-shift));
		/* Un terme par courbe de hill.ts : distance depuis son départ, puis hypoténuse. */
		--left-d: max(0px, var(--left-start) - var(--x));
		--left-h: hypot(var(--left-radius), var(--left-d));
		--down-d: max(0px, var(--x) - var(--down-start));
		--down-h: hypot(var(--down-radius), var(--down-d));
		--up-d: max(0px, var(--x) - var(--up-start));
		--up-h: hypot(var(--up-radius), var(--up-d));
		--ease-d: max(0px, var(--x) - var(--ease-start));
		--ease-h: hypot(var(--ease-radius), var(--ease-d));
		translate: 0
			calc(
				(var(--left-h) - var(--left-radius)) + (var(--down-h) - var(--down-radius)) -
					(var(--up-h) - var(--up-radius)) + (var(--ease-h) - var(--ease-radius))
			);
		/* Somme des pentes (tangentes), et non des angles. */
		rotate: atan(
			tan(atan2(var(--down-d), var(--down-h))) - tan(atan2(var(--left-d), var(--left-h))) -
				tan(atan2(var(--up-d), var(--up-h))) + tan(atan2(var(--ease-d), var(--ease-h)))
		);
	}

	.spokes {
		transform-box: fill-box;
		transform-origin: center;
	}

	/*
	 * Animations : uniquement transform et opacity. Chaque élément bouge une seule fois et
	 * s’arrête avant 5 s à la place qu’il occupe dans le décor fixe (WCAG 2.2.2).
	 * Le relief, l’arbre et les nuages restent fixes : le paysage est complet dès la
	 * première image et seuls l’astre, le ciel nocturne, les oiseaux et le cycliste s’animent.
	 */
	@media (prefers-reduced-motion: no-preference) {
		.astre-rise {
			animation: astre-rise 1800ms cubic-bezier(0.2, 0.7, 0.2, 1) 200ms both;
		}

		.twinkle {
			animation: twinkle var(--duration) ease-in-out var(--delay) both;
		}

		.meteor {
			animation: meteor 900ms ease-in 3s both;
		}

		/*
		 * Vol à vitesse constante depuis la gauche du soleil, puis ralentissement
		 * progressif (voir @keyframes fly) ; posé avant 5 s.
		 */
		.flock {
			animation: fly 4.4s linear both;
		}

		/*
		 * Battement d’ailes par morphose du tracé, pendant le vol seulement : un nombre pair
		 * d’allers-retours finit ailes déployées. Sans support de `d` en CSS, vol plané.
		 */
		.bird {
			animation: flap 440ms ease-in-out 10 alternate;
		}

		.bird-b {
			animation-delay: -180ms;
		}

		.bird-c {
			animation-delay: -340ms;
		}

		/* Passage unique du cycliste, qui ralentit et s’arrête au quart avant 5 s (WCAG 2.2.2). */
		.rider,
		.spokes {
			animation: ride 3s cubic-bezier(0.35, 0.63, 0.55, 1) 400ms both;
		}

		.spokes {
			animation-name: roll;
		}

		/* Pied sur la pédale pendant l'arrivée, puis posé à l'arrêt (3,1 à 3,5 s). */
		.rider-slope {
			animation: foot-down 400ms cubic-bezier(0.3, 0, 0.2, 1) 3.1s backwards;
			transition: --ground 300ms ease;
		}

		/*
		 * Déjà jouées dans la session (retour arrière, nouvelle visite de l’accueil) :
		 * décor fixe directement (`data-scene-played`, posé avant le rendu par `index.astro`).
		 */
		:global(html[data-scene-played]) .scene * {
			animation: none;
		}

		.zoom {
			transition: scale 900ms cubic-bezier(0.4, 0, 0.2, 1);
		}

		/*
		 * Coucou, à chaque arrivée en bas de page pendant le zoom : le bras quitte le guidon
		 * (où il se confond avec l’autre bras, et reste en mouvement réduit), se lève, fait six
		 * allers-retours, puis redescend (fini en 3,3 s). Chaque étape ne s'applique qu'une fois commencée (`forwards`), la suivante prenant le relais.
		 * Plus précis que la règle des animations déjà jouées, qui ne le concerne pas.
		 */
		:global(html[data-section='contact']) .scene .wave-arm {
			animation:
				raise 450ms cubic-bezier(0.3, 0, 0.2, 1) 600ms both,
				wave 300ms ease-in-out 1050ms 6 alternate forwards,
				lower 450ms ease-in-out 2850ms forwards;
		}

		/* L'avant-bras se déplie pendant la montée et se replie à la descente. */
		:global(html[data-section='contact']) .scene .wave-forearm {
			animation:
				unfold 450ms cubic-bezier(0.3, 0, 0.2, 1) 600ms both,
				fold 450ms ease-in-out 2850ms forwards;
		}

		/* Hors écran : suspension, l’animation reprend là où elle s’était arrêtée. */
		.offscreen,
		.offscreen * {
			animation-play-state: paused;
		}
	}

	@keyframes astre-rise {
		from {
			transform: translateY(150px);
		}
	}

	@keyframes twinkle {
		50% {
			opacity: 0.15;
		}
	}

	@keyframes meteor {
		0% {
			transform: translateX(0);
			opacity: 0;
		}

		18% {
			opacity: 1;
		}

		100% {
			transform: translateX(340px);
			opacity: 0;
		}
	}

	/*
	 * Départ juste à gauche du halo du soleil (bord gauche à x = 948 ; la nuée s’étend jusqu’à
	 * +60 px de son origine), pour ne pas croiser l’astre pendant son lever. Ligne droite
	 * jusqu’à la place de la nuée dans le décor fixe. 60 % du temps à vitesse constante (75 % du trajet), puis une décélération constante
	 * (courbe quadratique) dont la vitesse de départ égale celle du vol (pente initiale : 2),
	 * pour éviter une cassure et un freinage sec.
	 */
	@keyframes fly {
		from {
			transform: translate(880px, 53px);
			animation-timing-function: linear;
		}

		60% {
			transform: translate(700px, 56.75px);
			animation-timing-function: cubic-bezier(0.33, 0.67, 0.67, 1);
		}
	}

	@keyframes flap {
		from {
			d: path('M-12 -5 Q-6 -7 0 0 Q6 -7 12 -5');
		}

		to {
			d: path('M-10 5 Q-5 -2 0 1 Q5 -2 10 5');
		}
	}

	@keyframes ride {
		from {
			--rider-x: -140px;
			transform: translateX(-140px);
		}
	}

	/* Du pied sur la pédale au pied à terre. */
	@keyframes foot-down {
		from {
			--ground: 0;
		}
	}

	/* 500 px parcourus pour une roue de 69 px de circonférence : environ 7,25 tours. */
	@keyframes roll {
		from {
			transform: rotate(-2610deg);
		}
	}

	/*
	 * Bras du coucou dessiné comme le bras du guidon (0°). Levé : bras tourné à −169° à
	 * l’épaule, avant-bras déplié de 48° au coude ; il bat ensuite jusqu’à −199°.
	 * Les deux extrémités sont explicites : une extrémité omise prendrait la valeur laissée
	 * par les animations précédentes de la liste (le bras ne redescendrait pas).
	 */
	@keyframes raise {
		from {
			transform: rotate(0deg);
		}

		to {
			transform: rotate(-169deg);
		}
	}

	@keyframes lower {
		from {
			transform: rotate(-169deg);
		}

		to {
			transform: rotate(0deg);
		}
	}

	@keyframes wave {
		from {
			transform: rotate(-169deg);
		}

		to {
			transform: rotate(-199deg);
		}
	}

	@keyframes unfold {
		from {
			transform: rotate(0deg);
		}

		to {
			transform: rotate(48deg);
		}
	}

	@keyframes fold {
		from {
			transform: rotate(48deg);
		}

		to {
			transform: rotate(0deg);
		}
	}
</style>
