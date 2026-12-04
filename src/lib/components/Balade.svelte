<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { createRenderer, type Renderer } from '#lib/balade/draw.js';
	import { loadTapMode, saveTapMode } from '#lib/balade/tap-mode.js';
	import {
		CLIFF,
		SIGN,
		beat,
		canClimb,
		canDive,
		canValley,
		canWoods,
		choose,
		chooseTrail,
		createGame,
		crossings,
		galloping,
		groundY,
		nextPath,
		owns,
		reversible,
		step,
		vehicles,
		type Ending,
		type Game,
		type GameEvent,
		type PathIndex
	} from '#lib/balade/rules.js';
	import {
		atCliff,
		bearAtCliff,
		canFollowSign,
		canTurnBack,
		describePath,
		followSign,
		openPaths,
		pathNames,
		rideBear,
		rideOn,
		startWalk,
		takePath,
		turnBack,
		walkEnding,
		walkX
	} from '#lib/balade/stages.js';

	let { homeHref }: { homeHref: string } = $props();

	type Screen = 'start' | 'pause' | 'end' | 'walk';
	type Control = 'brake' | 'push' | 'lift';

	/** Écran affiché par-dessus le paysage ; null pendant le jeu. */
	let screen = $state<Screen | null>(null);
	/** Commandes effacées : on joue au clavier et la souris ne bouge pas. */
	let idle = $state(false);
	let touch = $state(false);
	let tapMode = $state(false);
	let reduced = $state(false);
	let toast = $state('');
	/** Ce que dit la pancarte du lac s'affiche sur une planche, pour ne pas la confondre avec une consigne. */
	let toastSign = $state(false);
	/** Annonces pour lecteur d'écran seulement : ce que l'image montre avant l'action. */
	let notice = $state('');
	let status = $state('Vélo');
	let downLabel = $state('↓ Descendre');
	let flying = $state(false);
	/** En deltaplane, les boutons disent le geste : ralentir, cabrer, piquer. */
	let gliding = $state(false);
	let picked = $state(false);
	/** Le panneau est en vue : le bouton central choisit le sentier. */
	let climbing = $state(false);
	let pressed = $state<Record<Control, boolean>>({ brake: false, push: false, lift: false });
	let walk = $state.raw(startWalk());
	/** Clairière trouvée pendant ce voyage « À mon rythme ». */
	let groveSeen = $state(false);
	let endTitle = $state('');
	let endNote = $state('');
	/** Dernier voyage fait « À mon rythme » : « Recommencer » y revient. */
	let walked = $state(false);

	// État du jeu hors réactivité : il change à chaque image.
	let game: Game = createGame();
	let renderer: Renderer | null = null;
	let last = 0;
	let frame = 0;
	let toastTimer = 0;
	let reversing = false;
	let lastBrake = -1000;
	let felt = -9;
	let nearCrossing = -1;
	const held: Record<Control, boolean> = { brake: false, push: false, lift: false };
	const latched: Record<Control, boolean> = { brake: false, push: false, lift: false };

	let dialog: HTMLDialogElement | undefined;
	let scene: HTMLDivElement | undefined;
	let quietTimer = 0;

	const quiet = $derived(idle && !touch && !tapMode && screen === null);

	const controls: Record<string, Control> = { ArrowLeft: 'brake', ArrowRight: 'push', ArrowUp: 'lift' };
	const running = () => screen === null && renderer !== null;

	function active(control: Control) {
		return held[control] || latched[control];
	}

	function release() {
		held.brake = held.push = held.lift = false;
		reversing = false;
	}

	function unlatch() {
		reversing = false;
		latched.brake = latched.push = latched.lift = false;
	}

	/** Deux appuis rapprochés sur le frein, en monocycle : marche arrière tant que le second dure. */
	function pressBrake() {
		const now = performance.now();
		reversing = reversible(game) && now - lastBrake < 350;
		lastBrake = now;
	}

	/** Mode par appui : un appui pour agir, un autre pour arrêter. Freiner et accélérer s'excluent. */
	function flip(control: Control) {
		if (control === 'lift' && game.phase !== 'flight') {
			chooseTrail(game);
			return;
		}
		let on = !latched[control];
		// Les fenêtres du rythme sont plus larges dans ce mode.
		if (control === 'push') beat(game, true);
		if (control === 'brake') {
			const wasReversing = reversing && latched.brake;
			pressBrake();
			// L'appui qui suit une marche arrière l'arrête.
			if (wasReversing) reversing = false;
			on = reversing || (on && !wasReversing);
		}
		if (control !== 'lift') latched.brake = latched.push = false;
		latched[control] = on;
	}

	function paint() {
		renderer?.draw({
			game,
			braking: active('brake') && game.v > 0 && !reversing,
			pushing: active('push'),
			running: running(),
			reduced
		});
	}

	function schedule() {
		if (!frame) frame = requestAnimationFrame(loop);
	}

	function loop(now: number) {
		frame = 0;
		if (!running()) {
			paint();
			return;
		}
		let dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
		last = now;
		const braking = active('brake');
		const pushing = active('push') && !braking;
		for (; dt > 0; dt -= 1 / 120) step(game, Math.min(dt, 1 / 120), braking, pushing, active('lift'), reversing && braking);
		for (const event of game.events.splice(0)) handle(event);
		// Au galop, le téléphone vibre à chaque choc : un repère qui ne passe pas par l'image.
		if (game.groundAt !== felt) {
			felt = game.groundAt;
			if (touch && !reduced && galloping(game)) navigator.vibrate?.(12);
		}
		syncControls(braking, pushing);
		announceAhead();
		paint();
		// Pendant une pause ou à la fin, plus rien ne bouge : la boucle s'arrête.
		if (running()) schedule();
	}

	/** Montre les commandes un moment : au départ, ou quand la souris bouge. */
	function reveal(duration = 3000) {
		idle = false;
		window.clearTimeout(quietTimer);
		quietTimer = window.setTimeout(() => (idle = true), duration);
	}

	function onPointer(event: PointerEvent) {
		touch = event.pointerType !== 'mouse';
		reveal();
	}

	function syncControls(braking: boolean, pushing: boolean) {
		flying = game.phase === 'flight';
		gliding = flying && game.vehicle === 'glider';
		climbing = canClimb(game);
		const diving = canDive(game),
			wooded = canWoods(game),
			vale = canValley(game);
		picked = game.pick > 0 || game.valley || game.dive || game.woodsPick || (climbing && game.climb);
		pressed = { brake: braking, push: pushing, lift: active('lift') };
		const next = nextPath(game);
		const target = next ? crossings[game.index].paths[next] : undefined;
		const extra = target?.extra && !owns(game, target.extra) ? target.extra : undefined;
		downLabel = gliding
			? '↑ Cabrer'
			: flying
			? '↑ Monter'
			: climbing
				? game.climb
					? '↑ Annuler'
					: '↑ Monter'
			: vale
				? game.valley
					? '↓ Annuler'
					: '↓ Cascade'
			: diving
				? game.dive
					? '↓ Annuler'
					: '↓ Grotte'
			: wooded
				? game.woodsPick
					? '↓ Annuler'
					: '↓ Sous-bois'
			: game.pick
				? '↓ Annuler'
				: target
					? `↓ ${vehicles[target.vehicle].name}${extra === 'jet' ? ' + jetpack' : extra === 'kite' ? ' + cerf-volant' : ''}`
					: '↓ Descendre';
		status =
			vehicles[game.vehicle].name +
			(game.hasKite ? ' + cerf-volant' : '') +
			(game.hasJet && game.vehicle !== 'jet' ? ' + jetpack' : '');
	}

	/** Décrit à temps ce que l'image annonce : les objets d'un croisement. */
	function announceAhead() {
		if (game.alp || game.index >= crossings.length) return;
		const crossing = crossings[game.index];
		const local = game.x - crossing.x;
		if (local > -700 && nearCrossing !== game.index) {
			nearCrossing = game.index;
			notice = `Croisement. ${([0, 2, 1] as const)
				.map((path) => `${pathNames[path]} : ${vehicles[crossing.paths[path].vehicle].name}`)
				.join('. ')}.`;
		}
	}

	function say(text: string, sign = false) {
		toast = text;
		toastSign = sign;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => (toast = ''), 2600);
	}

	function mountBear() {
		walk = rideBear(walk);
		showWalk();
	}

	function visitGrove() {
		groveSeen = true;
		walk = turnBack(walk);
		showWalk();
	}

	function handle(event: GameEvent) {
		switch (event.type) {
			case 'place':
				// Le tremplin et la grotte s'annoncent déjà d'eux-mêmes.
				if (game.alp) break;
				say(
					event.vehicle === 'mono'
						? `${event.place} · Monocycle. Deux fois ← : demi-tour`
						: event.vehicle === 'bear'
							? `${event.place} · à dos d’ours`
							: `${event.place} · ${vehicles[event.vehicle].name}`
				);
				break;
			case 'fork':
				say(touch ? 'Un panneau : toucher « Monter » pour le sentier' : 'Un panneau : ↑ pour le sentier');
				break;
			case 'grotto':
				say(touch ? 'Une grotte : toucher « Grotte » pour descendre' : 'Une grotte : ↓ pour descendre');
				break;
			case 'woods':
				say(touch ? 'Un sentier dans le sous-bois : toucher « Sous-bois »' : 'Un sentier dans le sous-bois : ↓ pour le prendre');
				break;
			case 'sign':
				say(SIGN.text, true);
				break;
			case 'grove':
				say('Une clairière secrète…');
				notice = 'Clairière secrète. Un feu y brûle, et quelque chose d’énorme dort au fond.';
				break;
			case 'cave':
				// La voûte parle d'elle-même ; seul le lecteur d'écran a besoin de mots.
				notice = 'Une grotte. Le bruit fait trembler les stalactites : lâcher l’accélération les calme.';
				break;
			case 'bong':
				notice = 'Bong ! Une stalactite est tombée.';
				break;
			case 'dash':
			case 'ring':
				break;
			// Les secrets n'ont rien à dire à l'écran : seul le lecteur d'écran décrit ce qui se passe.
			case 'stir':
				notice = event.who === 'bat' ? 'La chauve-souris ouvre un œil.' : 'L’aigle ouvre un œil.';
				break;
			case 'befriend':
				notice =
					event.who === 'bat'
						? 'La chauve-souris se décroche de la voûte, tourne autour de vous et s’en va.'
						: 'L’aigle s’envole du drapeau, plane au-dessus de vous, puis plonge dans le vide.';
				break;
			case 'flee':
				notice = event.who === 'bat' ? 'Effrayée, la chauve-souris s’enfuit.' : 'Effrayé, l’aigle s’enfuit.';
				break;
			case 'hive':
				notice =
					event.mood === 'wary'
						? 'Une ruche pend au-dessus du sentier : les abeilles vous ont remarqué. Aller doucement les garde calmes.'
						: event.mood === 'angry'
							? 'Les abeilles attaquent ! On fuit à toute allure.'
							: event.mood === 'raided'
								? 'L’ours plonge la patte dans la ruche, sous les abeilles furieuses, et y reste.'
							: 'Au pas sous la ruche : les abeilles vous saluent.';
				break;
			case 'carved':
				notice = 'Des mots sont gravés dans la glace : « Là où tout commence, quelque chose dort. »';
				break;
			// L'obstacle et la chute se voient : seul le lecteur d'écran a besoin de mots.
			case 'stylish':
				notice = event.hazard === 'tronc' ? 'Par-dessus le tronc !' : 'Le verre ne lui fait rien !';
				break;
			case 'careful':
				notice = event.hazard === 'tronc' ? 'Tronc franchi doucement.' : 'Verre évité doucement.';
				break;
			case 'mishap':
				notice = event.hazard === 'verre' ? 'Crevaison ! Un coup de pompe…' : 'Aïe, le tronc ! On se relève…';
				break;
			case 'end':
				finish(game.ending);
				break;
			case 'charging':
				say(messages.charging);
				navigator.vibrate?.(touch && !reduced ? [30, 40, 30] : 0);
				break;
			case 'glide':
				unlatch();
				say(touch ? 'Visez la cible : Cabrer pour monter, Piquer pour descendre' : 'Visez la cible : ↑ pour cabrer, → pour piquer');
				break;
			case 'flight':
				unlatch();
				say(messages.flight);
				break;
			default:
				if (described(event.type)) notice = messages[event.type];
				else say(messages[event.type]);
		}
	}

	/**
	 * Ce que l'image montre déjà n'a pas besoin de texte à l'écran : on l'annonce au lecteur d'écran seulement.
	 * L'orage et le vent qui tourne restent affichés pour qui porte le cerf-volant : ils lui disent quoi faire.
	 */
	const scenery = new Set<SimpleEvent>([
		'open',
		'clear',
		'skim',
		'surf',
		'dive',
		'cloud',
		'summit',
		'kicker',
		'cavern',
		'home',
		'leave',
		'leap',
		'splash',
		'swim',
		'thrown'
	]);
	function described(type: SimpleEvent) {
		return scenery.has(type) || ((type === 'storm' || type === 'tailwind') && !game.hasKite);
	}

	type SimpleEvent = Exclude<
		GameEvent['type'],
		'place' | 'sign' | 'cave' | 'bong' | 'dash' | 'ring' | 'carved' | 'hive' | 'stir' | 'befriend' | 'flee' | 'glide' | 'fork' | 'grotto' | 'woods' | 'grove' | 'stylish' | 'careful' | 'mishap' | 'end'
	>;
	const messages: Record<SimpleEvent, string> = {
		kite: 'Cerf-volant ! Il s’ouvre vent dans le dos, avec →',
		open: 'Le cerf-volant s’ouvre !',
		jet: 'Un jetpack ! Il servira plus loin',
		surge: 'Élan d’orage !',
		charge: 'Le nuage s’assombrit…',
		crackle: 'Ça crépite ! Lâcher →',
		struck: 'Foudroyé ! Le cerf-volant doit refroidir',
		headwind: 'Vent de face : les galeries sont à l’abri',
		tailwind: 'Le vent tourne dans le dos',
		rain: 'La pluie : ça freine moins bien',
		storm: 'L’orage approche',
		clear: 'Éclaircie',
		skim: 'L’hoverboard file sur l’eau',
		surf: 'Le skateboard surfe sur son élan !',
		dive: 'Plongée au fond du lac',
		trail: 'Le sentier : prendre de l’élan avant les raidillons',
		cloud: 'Au-dessus des nuages',
		summit: 'Le sommet !',
		zip: 'La grande tyrolienne ! ← pour ralentir',
		skis: 'Des skis ! → pour le schuss',
		kicker: 'Le tremplin !',
		cavern: 'Une grotte de glace',
		home: 'La neige s’arrête : retour vers la plaine',
		mist: 'La brume renvoie vers le haut',
		flight: 'À vous de voler : ↑ pour monter',
		leave: 'Retour sur la route',
		gallop: 'Au galop ! Appuyer sur → quand il touche le sol',
		unison: 'À l’unisson !',
		charging: 'Le vide ! Appuyer quand il touche le rocher',
		leap: 'Il saute !',
		short: 'Trop court…',
		splash: 'L’ours nage dans la brume',
		mount: 'L’ours s’est réveillé. En route, sur son dos !',
		swim: 'L’ours nage',
		sniff: 'L’ours s’arrête et renifle…',
		thrown: 'Sous une ruche, l’ours se dresse : vous glissez de son dos. Étourdi, vous repartez en monocycle.',
		shore: 'Félicitations ! Vous voilà sur l’autre rive'
	};

	const titles: Record<Exclude<Ending, ''>, string> = {
		jet: 'L’autre rive !',
		leap: 'Un ours a sauté la falaise !',
		swim: 'Un ours a traversé la brume !',
		glide: 'L’autre rive !'
	};

	/** L'état dans lequel on arrive : ni score ni échec. */
	function condition(hits: number) {
		if (!hits) return 'Arrivé en pleine forme !';
		if (hits === 1) return 'Arrivé un peu cabossé !';
		return hits < 4 ? 'Arrivé cabossé !' : 'En miettes, mais arrivé !';
	}

	function finish(ending: Ending) {
		endTitle = condition(game.hits.length);
		// Le grand saut de l'ours mérite d'être dit aussi.
		const aimed = game.landing === 2 ? 'Pile dans la cible !' : game.landing === 1 ? 'Dans la cible !' : '',
			ringed = game.rings.every((ring) => ring > 0) ? 'Tous les cercles !' : '';
		endNote =
			ending === 'leap' || ending === 'swim' ? titles[ending] : [ringed, aimed].filter(Boolean).join(' ');
		void show('end');
	}

	/** Ouvre un écran : le dialogue natif rend le reste inerte et garde le focus à l'intérieur. */
	async function show(next: Screen) {
		screen = next;
		release();
		last = 0;
		await tick();
		if (dialog && !dialog.open) dialog.showModal();
		dialog?.querySelector<HTMLElement>('[data-focus]')?.focus();
		schedule();
	}

	function play() {
		screen = null;
		release();
		last = 0;
		dialog?.close();
		// Le focus va à la scène et non à un bouton : aucun contour ne s'affiche pendant le jeu.
		scene?.focus({ preventScroll: true });
		reveal();
		schedule();
	}

	function begin() {
		walked = false;
		game = createGame();
		nearCrossing = -1;
		toast = notice = '';
		unlatch();
		renderer?.reset();
		syncControls(false, false);
		play();
	}

	function pause() {
		if (running()) void show('pause');
	}

	function openStart() {
		game = createGame();
		renderer?.reset();
		void show('start');
	}

	// --- À mon rythme
	function showWalk() {
		game = createGame();
		const { index, path, vehicle, hasKite, hasJet, places } = walk;
		Object.assign(game, { index, path: path ?? 0, vehicle, hasKite, hasJet, places, taken: places, x: walkX(walk), v: 0 });
		void show('walk');
	}

	function beginWalk() {
		walked = true;
		groveSeen = false;
		walk = startWalk();
		renderer?.reset();
		showWalk();
	}

	function pickPath(path: PathIndex) {
		walk = takePath(walk, path);
		showWalk();
	}

	function climbMountain(cavern: boolean) {
		walk = followSign(walk, cavern);
		showWalk();
	}

	function goOn() {
		walk = rideOn(walk);
		showWalk();
	}

	function crossVoid(chosen?: Ending) {
		const ending = chosen ?? walkEnding(walk);
		game.ending = ending;
		game.phase = 'shore';
		game.x = CLIFF + 2660;
		game.y = groundY(game.x);
		game.rest = 4;
		finish(ending);
	}

	function onDialogCancel(event: Event) {
		event.preventDefault();
		if (screen === 'pause') play();
	}

	/** Le navigateur peut fermer un dialogue malgré tout (retour système, Échap répété). */
	function onDialogClose() {
		if (screen === 'pause') play();
		else if (screen) void show(screen);
	}

	function onKeydown(event: KeyboardEvent) {
		if (!running() || event.altKey || event.ctrlKey || event.metaKey) return;
		const control = controls[event.key];
		// Les boutons reviennent avant d'être parcourus au clavier.
		if (event.key === 'Tab') reveal(6000);
		// Dès qu'on joue au clavier, les boutons n'ont plus d'utilité à l'écran.
		if (control || event.key === 'ArrowDown') {
			touch = false;
			idle = true;
		}
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			if (!event.repeat) choose(game);
		} else if (control) {
			event.preventDefault();
			if (!tapMode) {
				if (control === 'brake' && !event.repeat) pressBrake();
				if (control === 'push' && !event.repeat) beat(game);
				if (control === 'lift' && !event.repeat) chooseTrail(game);
				held[control] = true;
			}
			else if (!event.repeat) flip(control);
		} else if (event.key === 'Escape') {
			event.preventDefault();
			pause();
		}
	}

	function onKeyup(event: KeyboardEvent) {
		const control = controls[event.key];
		if (control) held[control] = false;
	}

	function press(event: PointerEvent & { currentTarget: HTMLButtonElement }, control: Control) {
		if (tapMode || !running()) return;
		if (control === 'brake') pressBrake();
		if (control === 'push') beat(game);
		held[control] = true;
		try {
			event.currentTarget.setPointerCapture(event.pointerId);
		} catch {
			// Pointeur déjà relâché : `pointerup` suffira.
		}
	}

	/** Un clic sans pointeur (clavier, lecteur d'écran) bascule toujours la commande. */
	function toggle(event: MouseEvent, control: Control) {
		if (running() && (tapMode || event.detail === 0)) flip(control);
	}

	function onDown(event: MouseEvent) {
		if (!running()) return;
		if (flying) toggle(event, 'lift');
		else if (climbing) chooseTrail(game);
		else choose(game);
	}

	function onCanvasPress(event: PointerEvent) {
		if (!running()) return;
		const path = renderer?.galleryAt(event.offsetX, event.offsetY);
		if (path) choose(game, path);
		else if (canValley(game) && renderer?.valeAt(event.offsetX, event.offsetY)) choose(game);
		else if (canDive(game) && renderer?.grottoAt(event.offsetX, event.offsetY)) choose(game);
		else if (canWoods(game) && renderer?.woodsAt(event.offsetX, event.offsetY)) choose(game);
		else if (renderer?.trailAt(event.offsetX, event.offsetY)) chooseTrail(game);
	}

	function onTapMode() {
		saveTapMode(tapMode);
		release();
		unlatch();
	}

	const setup: Attachment<HTMLCanvasElement> = (canvas) => {
		renderer = createRenderer(canvas);
		tapMode = loadTapMode();
		const root = document.documentElement;
		const syncMotion = () => {
			reduced = root.hasAttribute('data-reduced-motion');
			schedule();
		};
		const motion = new MutationObserver(syncMotion);
		motion.observe(root, { attributes: true, attributeFilter: ['data-reduced-motion'] });
		const resize = new ResizeObserver(schedule);
		resize.observe(canvas);
		const onVisibility = () => {
			if (document.hidden) pause();
		};
		document.addEventListener('visibilitychange', onVisibility);
		syncMotion();
		// Sans suivi : sinon la mise en place se relancerait à chaque changement d'état.
		untrack(openStart);
		return () => {
			motion.disconnect();
			resize.disconnect();
			document.removeEventListener('visibilitychange', onVisibility);
			cancelAnimationFrame(frame);
			window.clearTimeout(toastTimer);
			window.clearTimeout(quietTimer);
			frame = 0;
			renderer = null;
		};
	};

	const bindDialog: Attachment<HTMLDialogElement> = (node) => {
		dialog = node;
		return () => (dialog = undefined);
	};

	const bindScene: Attachment<HTMLDivElement> = (node) => {
		scene = node;
		return () => (scene = undefined);
	};
</script>

<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} onblur={release} />

<div
	class={['balade', { quiet }]}
	role="group"
	aria-label="Jeu"
	tabindex="-1"
	onpointermove={onPointer}
	onpointerdown={onPointer}
	onfocusin={(event) => event.target !== event.currentTarget && reveal(6000)}
	{@attach bindScene}
>
	<canvas aria-hidden="true" onpointerdown={onCanvasPress} {@attach setup}></canvas>

	<div class="top">
		<a class="control" href={homeHref}>Quitter</a>
		<button class="control" type="button" onclick={pause}>Pause</button>
	</div>

	<p class="sr">{status}.</p>
	<p class="sr" role="status">{notice}</p>
	<p class={['toast', { empty: !toast, sign: toastSign }]} role="status">
		{#if toast && toastSign}<span class="sr">Pancarte : </span>{/if}{toast}
	</p>

	<div class={['controls', { unused: screen === 'walk', tap: tapMode }]}>
		<button
			class="control"
			type="button"
			aria-pressed={pressed.brake}
			onpointerdown={(event) => press(event, 'brake')}
			onpointerup={() => (held.brake = false)}
			onpointercancel={() => (held.brake = false)}
			onlostpointercapture={() => (held.brake = false)}
			oncontextmenu={(event) => event.preventDefault()}
			onclick={(event) => toggle(event, 'brake')}>{gliding ? '← Ralentir' : '← Freiner'}</button
		>
		<button
			class="control"
			type="button"
			aria-pressed={flying ? pressed.lift : picked}
			onpointerdown={(event) => flying && press(event, 'lift')}
			onpointerup={() => (held.lift = false)}
			onpointercancel={() => (held.lift = false)}
			onlostpointercapture={() => (held.lift = false)}
			oncontextmenu={(event) => event.preventDefault()}
			onclick={onDown}>{downLabel}</button
		>
		<button
			class="control"
			type="button"
			aria-pressed={pressed.push}
			onpointerdown={(event) => press(event, 'push')}
			onpointerup={() => (held.push = false)}
			onpointercancel={() => (held.push = false)}
			onlostpointercapture={() => (held.push = false)}
			oncontextmenu={(event) => event.preventDefault()}
			onclick={(event) => toggle(event, 'push')}
			>{gliding ? 'Piquer →' : 'Accélérer →'}</button
		>
	</div>

	{#snippet links()}
		<div class="links">
			{#if screen === 'start'}
				<button type="button" onclick={reduced ? begin : beginWalk}>{reduced ? 'Commencer' : 'À mon rythme'}</button>
			{:else if screen === 'pause'}
				<button type="button" onclick={openStart}>Recommencer</button>
			{/if}
			<a href={homeHref}>Quitter</a>
		</div>
	{/snippet}

	<dialog
		class={{
			low: screen === 'walk',
			card: screen === 'start' || screen === 'pause' || screen === 'end',
			arrival: screen === 'end'
		}}
		aria-labelledby="balade-title"
		oncancel={onDialogCancel}
		onclose={onDialogClose}
		{@attach bindDialog}
	>
		{#if screen === 'start'}
			<h2 id="balade-title" class="ds-h2">La balade</h2>
			<ul class="keys">
				<li><kbd>←</kbd> Freiner</li>
				<li><kbd>↑</kbd> Monter</li>
				<li><kbd>↓</kbd> Descendre</li>
				<li><kbd>→</kbd> Accélérer</li>
			</ul>
			<button class="action primary wide" type="button" data-focus onclick={reduced ? beginWalk : begin}>
				{reduced ? 'À mon rythme' : 'Commencer'}
			</button>
			{@render links()}
		{:else if screen === 'pause'}
			<h2 id="balade-title" class="ds-h2">Pause</h2>
			<button class="action primary wide" type="button" data-focus onclick={play}>Reprendre</button>
			<label class="option">
				<input type="checkbox" bind:checked={tapMode} onchange={onTapMode} />
				<span>Appuyer sans maintenir</span>
			</label>
			{@render links()}
		{:else if screen === 'end'}
			<h2 id="balade-title" class="ds-h2" tabindex="-1" data-focus>{endTitle}</h2>
			{#if endNote}<p>{endNote}</p>{/if}
			<button class="action primary wide" type="button" onclick={walked ? beginWalk : begin}>Recommencer</button>
			{@render links()}
		{:else if screen === 'walk'}
			<h2 id="balade-title" class="ds-h3" tabindex="-1" data-focus>
				{atCliff(walk) ? 'La falaise' : walk.path === null ? `Croisement ${walk.index + 1}` : crossings[walk.index].paths[walk.path].place}
			</h2>
			<p>{walk.story}</p>
			<div class="actions column">
				{#if atCliff(walk)}
					<button class="action primary" type="button" onclick={() => crossVoid()}>
						{walk.hasJet ? 'S’envoler en jetpack' : 'Planer en deltaplane'}
					</button>
					{#if bearAtCliff(walk)}
						<button class="action" type="button" onclick={() => crossVoid('leap')}>Sauter la falaise à dos d’ours</button>
						<button class="action" type="button" onclick={() => crossVoid('swim')}>Foncer sans prendre d’appui</button>
					{/if}
				{:else if walk.path === null}
					{#if canFollowSign(walk)}
						<button class="action" type="button" onclick={() => climbMountain(false)}>
							Suivre le panneau, et prendre le tremplin
						</button>
						<button class="action" type="button" onclick={() => climbMountain(true)}>
							Suivre le panneau, et descendre doucement
						</button>
					{/if}
					{#each openPaths(walk) as path (path)}
						<button class="action" type="button" onclick={() => pickPath(path)}>
							{describePath(walk, path)}
						</button>
					{/each}
				{:else}
					<button class="action primary" type="button" onclick={goOn}>Continuer</button>
					{#if canTurnBack(walk)}
						<button class="action" type="button" onclick={visitGrove}>Faire demi-tour</button>
						{#if groveSeen}
							<button class="action" type="button" onclick={mountBear}>Monter sur l’ours de la clairière</button>
						{/if}
					{/if}
				{/if}
				<a class="action" href={homeHref}>Quitter</a>
			</div>
		{/if}
	</dialog>
</div>

<style>
	.balade {
		position: fixed;
		inset: 0;
		overflow: hidden;
		background: var(--surface-subtle);
	}

	canvas {
		display: block;
		width: 100%;
		height: 100%;
		touch-action: none;
	}

	.top,
	.controls {
		position: absolute;
		inset-inline: max(var(--spacing-4), env(safe-area-inset-left)) max(var(--spacing-4), env(safe-area-inset-right));
		display: flex;
		justify-content: space-between;
		gap: var(--spacing-3);
		pointer-events: none;
	}

	.top {
		top: calc(var(--spacing-3) + env(safe-area-inset-top));
	}

	.controls {
		bottom: calc(var(--spacing-3) + env(safe-area-inset-bottom));
	}

	.controls.unused {
		visibility: hidden;
	}

	.control {
		pointer-events: auto;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 2.75rem;
		padding: var(--spacing-2) var(--spacing-3);
		/* Voile discret posé sur le paysage : il ne suit pas le thème, comme la lumière du jeu. */
		border: 1px solid transparent;
		border-radius: var(--radius-md);
		background: rgb(32 32 48 / 0.65);
		color: #fcf7f8;
		-webkit-tap-highlight-color: transparent;
		font: 600 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-align: center;
		text-decoration: none;
		cursor: pointer;
		user-select: none;
		-webkit-user-select: none;
		touch-action: none;
	}

	.controls .control {
		flex: 0 1 12rem;
		min-width: 0;
		min-height: 3.75rem;
		padding-inline: var(--spacing-1);
	}

	/* L'appui ne change pas l'aspect du bouton : le cycliste le montre. Le mode par appui, lui, a
	   besoin d'un état visible, car la commande reste active une fois le doigt levé. */
	.tap .control[aria-pressed='true'] {
		border-color: #fcf7f8;
	}

	.top,
	.controls {
		transition: opacity 400ms ease;
	}

	.quiet .top,
	.quiet .controls {
		opacity: 0;
	}

	.quiet .control {
		pointer-events: none;
	}

	.quiet canvas {
		cursor: none;
	}

	/* Au clavier, atteindre un bouton le fait réapparaître. */
	.quiet .top:has(:focus-visible),
	.quiet .controls:has(:focus-visible) {
		opacity: 1;
	}

	:global([data-reduced-motion]) :is(.top, .controls) {
		transition: none;
	}

	.balade:focus {
		outline: none;
	}

	.control:focus-visible {
		outline: 3px solid #fcf7f8;
		outline-offset: 2px;
	}

	.action:focus-visible,
	.links > :focus-visible,
	input:focus-visible {
		outline: 3px solid var(--action-focus);
		outline-offset: 2px;
	}

	.toast {
		position: absolute;
		top: calc(4.5rem + env(safe-area-inset-top));
		left: 50%;
		translate: -50% 0;
		width: max-content;
		max-width: calc(100% - 2rem);
		margin: 0;
		padding: var(--spacing-2) var(--spacing-4);
		border-radius: var(--radius-md);
		background: #202030;
		color: #fcf7f8;
		font: 500 var(--text-body-m-size) / var(--text-body-m-line) var(--font-sans);
		text-align: center;
		pointer-events: none;
	}

	/* La pancarte du lac : une planche sur son poteau, aux couleurs de celle du dessin. */
	.toast.sign {
		border: 2px solid #5d4030;
		border-radius: 3px;
		background: repeating-linear-gradient(180deg, #7a583d 0 0.55rem, #725238 0.55rem 0.6rem);
		color: #f6ead8;
		font-style: italic;
		rotate: -1.5deg;
	}

	.toast.sign::after {
		position: absolute;
		top: 100%;
		left: 50%;
		width: 5px;
		height: 0.9rem;
		translate: -50% 2px;
		background: #5d4030;
		content: '';
	}

	/* Masqué sans quitter l'arbre d'accessibilité : une zone `status` doit exister avant son texte. */
	.toast.empty {
		opacity: 0;
	}

	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: 0;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	dialog {
		width: min(100% - 2rem, 32rem);
		max-height: calc(100dvh - 2rem);
		margin: auto;
		padding: var(--spacing-5);
		/* Défilement vertical seulement : un débord d'une fraction de pixel ferait apparaître une barre horizontale. */
		overflow: hidden auto;
		border: 1px solid var(--border-default);
		border-radius: var(--radius-lg, var(--radius-md));
		background: var(--surface-elevated);
		color: var(--text-primary);
		font: 400 var(--text-body-m-size) / var(--text-body-m-line) var(--font-sans);
	}

	dialog.card {
		width: min(100% - 2rem, 21rem);
		padding: var(--spacing-6);
		text-align: center;
	}

	dialog.card[open] {
		display: grid;
		gap: var(--spacing-4);
	}

	dialog.card > * {
		margin: 0;
	}

	/* À l'arrivée, l'écran de fin se pose en haut : le cycliste, rapproché, reste visible en bas. */
	dialog.card.arrival {
		margin-block: max(var(--spacing-4), 6dvh) auto;
	}

	dialog.card.arrival::backdrop {
		background: transparent;
	}

	dialog::backdrop {
		background: rgb(32 32 48 / 0.45);
	}

	/* À mon rythme : le paysage reste visible au-dessus de l'étape. */
	dialog.low {
		margin-bottom: 1rem;
	}

	dialog.low::backdrop {
		background: transparent;
	}

	h2,
	dialog p,
	dialog ul {
		margin: 0 0 var(--spacing-3);
	}

	h2:focus {
		outline: none;
	}

	.keys,
	.links {
		display: flex;
		justify-content: center;
		gap: var(--spacing-5);
	}

	.keys {
		/* Quatre touches tiennent sur une ligne de téléphone, sinon sur deux (ci-dessous). */
		gap: min(var(--spacing-5), 2vw);
		padding: 0;
		list-style: none;
		color: var(--text-secondary);
		font-size: var(--text-body-s-size);
	}

	@media (width < 22rem) {
		.keys {
			display: grid;
			grid-template-columns: repeat(2, max-content);
			gap: var(--spacing-2) var(--spacing-5);
		}
	}

	.keys li {
		display: grid;
		justify-items: center;
		gap: var(--spacing-1);
	}

	kbd {
		display: grid;
		place-items: center;
		width: 2.25rem;
		height: 2.25rem;
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-md);
		color: var(--text-primary);
		font: 600 var(--text-body-m-size) / 1 var(--font-sans);
	}

	.wide {
		width: 100%;
	}

	.links {
		flex-wrap: wrap;
		column-gap: var(--spacing-5);
		row-gap: 0;
	}

	.links > * {
		min-height: 2.75rem;
		display: inline-flex;
		align-items: center;
		padding: 0 var(--spacing-1);
		border: 0;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--text-secondary);
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-decoration: none;
		cursor: pointer;
	}

	.links > :hover {
		color: var(--text-primary);
		text-decoration: underline;
		text-underline-offset: 0.2em;
	}

	.option {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: var(--spacing-2);
		min-height: 2.75rem;
		cursor: pointer;
	}

	.option input {
		width: 1.25rem;
		height: 1.25rem;
		flex: none;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--spacing-2);
		margin-top: var(--spacing-3);
	}

	.actions.column {
		flex-direction: column;
	}

	.action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 2.75rem;
		padding: var(--spacing-2) var(--spacing-4);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-md);
		background: var(--surface-default);
		color: var(--text-primary);
		font: 500 var(--text-label-m-size) / var(--text-label-m-line) var(--font-sans);
		text-decoration: none;
		cursor: pointer;
	}

	.column .action {
		justify-content: flex-start;
		text-align: left;
	}

	.action.primary {
		border-color: transparent;
		background: var(--action-primary);
		color: var(--text-inverse);
	}

	/* Téléphone à l'horizontale : les commandes prennent moins de hauteur. */
	@media (max-height: 26rem) {
		.controls .control {
			min-height: 2.75rem;
		}

		.toast {
			top: calc(var(--spacing-3) + env(safe-area-inset-top));
			max-width: calc(100% - 14rem);
		}
	}
</style>
