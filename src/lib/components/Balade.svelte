<script lang="ts">
	import { tick, untrack } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { createRenderer, type Renderer } from '#lib/balade/draw.js';
	import {
		allPaths,
		emptyNotebook,
		loadNotebook,
		loadTapMode,
		saveNotebook,
		saveTapMode,
		total,
		type Notebook
	} from '#lib/balade/notebook.js';
	import {
		ALP,
		CLIFF,
		SIGN,
		beat,
		bonus,
		canClimb,
		canDive,
		choose,
		chooseTrail,
		createGame,
		crossings,
		galloping,
		groundY,
		nextPath,
		owns,
		reversible,
		shapeOf,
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
		canRide,
		canTurnBack,
		describePath,
		followSign,
		openPaths,
		passAnimal,
		pathNames,
		rideBear,
		startWalk,
		takePath,
		turnBack,
		walkEnding,
		walkX
	} from '#lib/balade/stages.js';

	let { homeHref }: { homeHref: string } = $props();

	type Screen = 'start' | 'pause' | 'end' | 'book' | 'walk' | 'erase';
	type Control = 'brake' | 'push' | 'lift';

	/** Écran affiché par-dessus le paysage ; null pendant le jeu. */
	let screen = $state<Screen | null>(null);
	/** Écran à retrouver en fermant le carnet. */
	let previousScreen = $state<Screen>('start');
	/** Commandes effacées : on joue au clavier et la souris ne bouge pas. */
	let idle = $state(false);
	let touch = $state(false);
	let tapMode = $state(false);
	let reduced = $state(false);
	let toast = $state('');
	/** Annonces pour lecteur d'écran seulement : ce que l'image montre avant l'action. */
	let notice = $state('');
	let status = $state('Vélo');
	let downLabel = $state('↓ Descendre');
	let flying = $state(false);
	let picked = $state(false);
	/** Le panneau est en vue : le bouton central choisit le sentier. */
	let climbing = $state(false);
	let pressed = $state<Record<Control, boolean>>({ brake: false, push: false, lift: false });
	let walk = $state.raw(startWalk());
	// Remplacé à chaque ajout, jamais modifié sur place.
	let notebook = $state.raw<Notebook>(emptyNotebook());
	const animalCount = $derived(notebook.meets.size);
	const placeCount = $derived([...notebook.places].filter((place) => !bonus.some((b) => b.place === place)).length);
	let endTitle = $state('');
	/** Ceux qui partagent le feu du camp, dit en toutes lettres. */
	let campfire = $state('');
	/** Dernier voyage fait « À mon rythme » : « Recommencer » y revient. */
	let walked = $state(false);

	// État du jeu hors réactivité : il change à chaque image.
	let game: Game = createGame();
	let renderer: Renderer | null = null;
	let fresh = 0;
	let last = 0;
	let frame = 0;
	let toastTimer = 0;
	let reversing = false;
	let lastBrake = -1000;
	let felt = -9;
	let nearCrossing = -1;
	let nearAnimal = -1;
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
			meets: notebook.meets,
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
		climbing = canClimb(game);
		const diving = canDive(game);
		picked = game.pick > 0 || game.dive || (climbing && game.climb);
		pressed = { brake: braking, push: pushing, lift: active('lift') };
		const next = nextPath(game);
		const target = next ? crossings[game.index].paths[next] : undefined;
		const extra = target?.extra && !owns(game, target.extra) ? target.extra : undefined;
		downLabel = flying
			? '↑ Monter'
			: climbing
				? game.climb
					? '↑ Annuler'
					: '↑ Monter'
			: diving
				? game.dive
					? '↓ Annuler'
					: '↓ Grotte'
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

	/** Décrit à temps ce que l'image annonce : objets d'un croisement, animal endormi. */
	function announceAhead() {
		if (game.alp) {
			const local = game.x - ALP.x;
			if (local > ALP.fork + 500 && local < ALP.zone && nearAnimal !== -2) {
				nearAnimal = -2;
				notice = 'Un animal dort devant : freiner pour le rencontrer.';
			}
			return;
		}
		if (game.index >= crossings.length) return;
		const crossing = crossings[game.index];
		const local = game.x - crossing.x;
		if (local > -700 && nearCrossing !== game.index) {
			nearCrossing = game.index;
			notice = `Croisement. ${([0, 2, 1] as const)
				.map((path) => `${pathNames[path]} : ${vehicles[crossing.paths[path].vehicle].name}`)
				.join('. ')}.`;
		}
		const shape = shapeOf(crossing, game.path);
		if (local > Math.max(shape.object, shape.zone - 420) && local < shape.zone && nearAnimal !== game.index) {
			nearAnimal = game.index;
			notice = 'Un animal dort devant : freiner pour le rencontrer.';
		}
	}

	function say(text: string) {
		toast = text;
		window.clearTimeout(toastTimer);
		toastTimer = window.setTimeout(() => (toast = ''), 2600);
	}

	function remember(kind: 'places' | 'meets', name: string) {
		if (notebook[kind].has(name)) return false;
		const next = { ...notebook, [kind]: new Set([...notebook[kind], name]) };
		saveNotebook(next);
		notebook = next;
		return true;
	}

	function rememberGrove() {
		if (notebook.grove) return;
		const next = { ...notebook, grove: true };
		saveNotebook(next);
		notebook = next;
	}

	function mountBear() {
		walk = rideBear(walk);
		showWalk();
	}

	function visitGrove() {
		rememberGrove();
		walk = turnBack(walk, notebook.meets);
		showWalk();
	}

	/** Un lieu ou une rencontre est acquis aussitôt : quitter en chemin ne fait rien perdre. */
	function handle(event: GameEvent) {
		switch (event.type) {
			case 'place':
				if (remember('places', event.place)) fresh += 1;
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
			case 'met': {
				const isNew = remember('meets', event.meet);
				game.friends = notebook.meets.size;
				say(isNew ? `${event.meet} : nouvelle rencontre` : `${event.meet} : content de vous revoir`);
				break;
			}
			case 'fork':
				say(touch ? 'Un panneau : toucher « Monter » pour le sentier' : 'Un panneau : ↑ pour le sentier');
				break;
			case 'grotto':
				say(touch ? 'Une grotte : toucher « Grotte » pour descendre' : 'Une grotte : ↓ pour descendre');
				break;
			case 'sign':
				say(`« ${SIGN.text} »`);
				break;
			case 'grove':
				rememberGrove();
				say('Une clairière secrète…');
				notice = animalCount
					? `Clairière secrète. Autour d’un feu : ${[...notebook.meets].join(', ')}.`
					: 'Clairière secrète. Un feu entouré de places vides : aucun animal rencontré pour l’instant.';
				break;
			case 'fled':
				say(
					reversible(game)
						? `${event.meet} : parti… Deux fois ← pour faire demi-tour`
						: `${event.meet} : parti, trop vite…`
				);
				break;
			case 'back':
				say(`${event.meet} : de retour. Plus doucement, cette fois`);
				break;
			case 'stylish':
				say(event.hazard === 'tronc' ? 'Par-dessus le tronc !' : 'Le verre ne lui fait rien !');
				break;
			case 'careful':
				say(event.hazard === 'tronc' ? 'Tronc franchi doucement' : 'Verre évité doucement');
				break;
			case 'mishap':
				say(event.hazard === 'verre' ? 'Crevaison ! Un coup de pompe…' : 'Aïe, le tronc ! On se relève…');
				break;
			case 'end':
				finish(game.ending);
				break;
			case 'charging':
				say(messages.charging);
				navigator.vibrate?.(touch && !reduced ? [30, 40, 30] : 0);
				break;
			case 'flight':
				unlatch();
				say(messages.flight);
				break;
			default:
				say(messages[event.type]);
		}
	}

	type SimpleEvent = Exclude<
		GameEvent['type'],
		'place' | 'met' | 'fled' | 'back' | 'sign' | 'fork' | 'grotto' | 'grove' | 'stylish' | 'careful' | 'mishap' | 'end'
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
		snore: 'Un œil énorme s’ouvre, puis se referme…',
		swim: 'L’ours nage',
		camp: 'L’autre rive attendra…',
		shore: 'Félicitations ! Vous voilà sur l’autre rive'
	};

	const titles: Record<Exclude<Ending, ''>, string> = {
		jet: 'L’autre rive !',
		leap: 'Un ours a sauté la falaise !',
		swim: 'Un ours a traversé la brume !'
	};

	function finish(ending: Ending) {
		const found = fresh ? `${fresh} ${fresh > 1 ? 'lieux découverts' : 'lieu découvert'} !` : 'Belle balade !';
		const company = [...new Set(game.meets)];
		campfire = !ending && company.length ? `Autour du feu : ${company.join(', ')}.` : '';
		endTitle = ending ? titles[ending] : found;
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
		game = createGame(notebook.meets.size);
		fresh = 0;
		nearCrossing = nearAnimal = -1;
		toast = notice = '';
		unlatch();
		renderer?.reset();
		syncControls(false, false);
		play();
	}

	function pause() {
		if (running()) void show('pause');
	}

	function openBook() {
		if (screen && screen !== 'book' && screen !== 'erase') previousScreen = screen;
		void show('book');
	}

	function erase() {
		const blank = emptyNotebook();
		saveNotebook(blank);
		notebook = blank;
		game = createGame();
		walk = startWalk();
		previousScreen = 'start';
		openStart();
	}

	function openStart() {
		game = createGame(notebook.meets.size);
		renderer?.reset();
		void show('start');
	}

	// --- À mon rythme
	function showWalk() {
		game = createGame(notebook.meets.size);
		const { index, path, vehicle, hasKite, hasJet, places, meets } = walk;
		Object.assign(game, { index, path: path ?? 0, vehicle, hasKite, hasJet, places, taken: places, meets, x: walkX(walk), v: 0 });
		void show('walk');
	}

	function beginWalk() {
		walked = true;
		fresh = 0;
		walk = startWalk();
		renderer?.reset();
		showWalk();
	}

	function pickPath(path: PathIndex) {
		walk = takePath(walk, path);
		if (remember('places', walk.places[walk.places.length - 1])) fresh += 1;
		showWalk();
	}

	function climbMountain(cavern: boolean) {
		walk = followSign(walk, cavern);
		if (remember('places', walk.places[walk.places.length - 1])) fresh += 1;
		remember('meets', walk.meets[walk.meets.length - 1]);
		showWalk();
	}

	function meetAnimal(slow: boolean) {
		walk = passAnimal(walk, slow);
		if (slow) remember('meets', walk.meets[walk.meets.length - 1]);
		showWalk();
	}

	function crossVoid(chosen?: Ending) {
		const ending = chosen ?? walkEnding(walk);
		game.ending = ending;
		if (ending) {
			game.phase = 'shore';
			game.x = CLIFF + 2660;
			game.y = groundY(game.x);
			game.rest = 4;
		} else {
			game.phase = 'camp';
		}
		finish(ending);
	}

	function onDialogCancel(event: Event) {
		event.preventDefault();
		if (screen === 'pause') play();
		else if (screen === 'erase') openBook();
		else if (screen === 'book') closeBook();
	}

	/** Le navigateur peut fermer un dialogue malgré tout (retour système, Échap répété). */
	function onDialogClose() {
		if (screen === 'pause') play();
		else if (screen) void show(screen);
	}

	function closeBook() {
		void show(previousScreen);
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
		else if (canDive(game) && renderer?.grottoAt(event.offsetX, event.offsetY)) choose(game);
		else if (renderer?.trailAt(event.offsetX, event.offsetY)) chooseTrail(game);
	}

	function onTapMode() {
		saveTapMode(tapMode);
		release();
		unlatch();
	}

	const setup: Attachment<HTMLCanvasElement> = (canvas) => {
		renderer = createRenderer(canvas);
		notebook = loadNotebook();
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
		// Sans suivi : sinon la mise en place se relancerait à chaque changement du carnet.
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

	<p class="sr">{status}. Animaux rencontrés : {animalCount}.</p>
	<p class="sr" role="status">{notice}</p>
	<p class={['toast', { empty: !toast }]} role="status">{toast}</p>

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
			onclick={(event) => toggle(event, 'brake')}>← Freiner</button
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
			>Accélérer →</button
		>
	</div>

	{#snippet links()}
		<div class="links">
			{#if screen === 'start'}
				<button type="button" onclick={reduced ? begin : beginWalk}>{reduced ? 'Commencer' : 'À mon rythme'}</button>
			{:else if screen === 'pause'}
				<button type="button" onclick={openStart}>Recommencer</button>
			{/if}
			<button type="button" onclick={openBook}>Carnet</button>
			<a href={homeHref}>Quitter</a>
		</div>
	{/snippet}

	<dialog
		class={{ low: screen === 'walk', card: screen === 'start' || screen === 'pause' || screen === 'end' }}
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
			<dl class="score">
				<div><dt>Lieux</dt><dd>{placeCount}/{total}</dd></div>
				<div><dt>Animaux</dt><dd>{animalCount}</dd></div>
			</dl>
			{#if campfire}<p class={{ sr: !walked }}>{campfire}</p>{/if}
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
						{walk.hasJet ? 'S’envoler en jetpack' : 'Camper face à l’autre rive'}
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
							{describePath(walk, path, notebook.places)}
						</button>
					{/each}
				{:else}
					<button class="action primary" type="button" onclick={() => meetAnimal(true)}>Ralentir</button>
					{#if walk.vehicle !== 'bear'}
						<button class="action" type="button" onclick={() => meetAnimal(false)}>Passer vite</button>
					{/if}
					{#if canTurnBack(walk)}
						<button class="action" type="button" onclick={visitGrove}>Faire demi-tour</button>
						{#if notebook.grove && canRide(walk, notebook.meets)}
							<button class="action" type="button" onclick={mountBear}>Monter sur l’ours de la clairière</button>
						{/if}
					{/if}
				{/if}
				<a class="action" href={homeHref}>Quitter</a>
			</div>
		{:else if screen === 'book'}
			<h2 id="balade-title" class="ds-h2" tabindex="-1" data-focus>Carnet de voyage</h2>
			<p>Lieux {placeCount}/{total}, animaux rencontrés : {animalCount}.{notebook.stored ? '' : ' Ce navigateur ne garde pas le carnet.'}</p>
			<ul class="stamps">
				{#each allPaths as path, index (path.place)}
					{@const known = notebook.places.has(path.place)}
					{@const met = notebook.meets.has(path.meet)}
					<li class={{ known }}>
						<span class="stamp-name">{known ? path.place : 'Lieu inconnu'}</span>
						<span class="stamp-detail">
							{#if met}
								{path.meet}
							{:else}
								{pathNames[index % 3]}, croisement {Math.floor(index / 3) + 1}
							{/if}
						</span>
					</li>
				{/each}
				{#each bonus as path (path.place)}
					{#if notebook.places.has(path.place)}
						<li class="known">
							<span class="stamp-name">{path.place}</span>
							<span class="stamp-detail">{notebook.meets.has(path.meet) ? path.meet : 'Bonus'}</span>
						</li>
					{/if}
				{/each}
				{#if notebook.grove}
					<li class="known">
						<span class="stamp-name">La clairière</span>
						<span class="stamp-detail">Lieu secret</span>
					</li>
				{/if}
			</ul>
			<div class="actions">
				<button class="action primary" type="button" onclick={closeBook}>Fermer</button>
				<button class="action" type="button" onclick={() => show('erase')}>Effacer le carnet</button>
			</div>
		{:else if screen === 'erase'}
			<h2 id="balade-title" class="ds-h3">Effacer le carnet ?</h2>
			<p>Les lieux et les rencontres seront perdus. Cette action est définitive.</p>
			<div class="actions">
				<button class="action primary" type="button" data-focus onclick={openBook}>Garder</button>
				<button class="action" type="button" onclick={erase}>Effacer</button>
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
		overflow: auto;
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
	.score,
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

	.score {
		margin: 0;
	}

	.score div {
		display: grid;
		justify-items: center;
	}

	.score dt {
		order: 1;
		color: var(--text-secondary);
		font-size: var(--text-body-s-size);
	}

	.score dd {
		margin: 0;
		font: 600 1.5rem / 1.2 var(--font-heading);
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

	.stamps {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(8.5rem, 1fr));
		gap: var(--spacing-2);
		padding: 0;
		list-style: none;
	}

	.stamps li {
		display: flex;
		flex-direction: column;
		padding: var(--spacing-2) var(--spacing-3);
		border: 1px dashed var(--border-strong);
		border-radius: var(--radius-md);
	}

	.stamps .known {
		border-style: solid;
		background: var(--surface-subtle);
	}

	.stamp-name {
		font-weight: 600;
	}

	.stamp-detail {
		color: var(--text-secondary);
		font-size: var(--text-body-s-size);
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
