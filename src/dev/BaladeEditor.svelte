<script lang="ts">
	/**
	 * Éditeur de croquis pour « La balade » (outil de développement). On dessine par-dessus le parcours,
	 * en coordonnées du monde du jeu : vue « Plan » (coupe de tout le voyage, zoom libre) ou vue « Jeu »
	 * (vrai rendu à l'endroit choisi). Les croquis sont gardés dans le navigateur et s'exportent en JSON.
	 */
	import { untrack } from 'svelte';
	import { createRenderer, type Renderer } from '#lib/balade/draw.js';
	import {
		ALP,
		CLIFF,
		FAR,
		GROVE,
		LAKE,
		LENGTH,
		SIGN,
		LIGHTHOUSE,
		TRAIL,
		VALE,
		bedY,
		createGame,
		crossings,
		groundY,
		pathY,
		shapes,
		valeY,
		weatherAt
	} from '#lib/balade/rules.js';

	type Point = [number, number];
	type Item =
		| { kind: 'stroke'; color: string; width: number; points: Point[] }
		| { kind: 'text'; color: string; at: Point; text: string };
	type Tool = 'move' | 'pen' | 'line' | 'text' | 'erase';
	type Mode = 'plan' | 'game';

	const STORE = 'balade-croquis';
	const colors = [
		{ value: '#d0475a', name: 'Rouge' },
		{ value: '#2d6cdf', name: 'Bleu' },
		{ value: '#2f9e44', name: 'Vert' },
		{ value: '#e08a1e', name: 'Orange' },
		{ value: '#202030', name: 'Noir' },
		{ value: '#ffffff', name: 'Blanc' }
	];
	const widths = [
		{ value: 2, name: 'Fin' },
		{ value: 5, name: 'Moyen' },
		{ value: 10, name: 'Épais' }
	];
	const tools: { value: Tool; name: string; key: string }[] = [
		{ value: 'move', name: 'Déplacer', key: 'M' },
		{ value: 'pen', name: 'Crayon', key: 'P' },
		{ value: 'line', name: 'Ligne', key: 'L' },
		{ value: 'text', name: 'Texte', key: 'T' },
		{ value: 'erase', name: 'Gomme', key: 'G' }
	];
	/** Repères du voyage : on y saute depuis la barre. */
	const places: { name: string; x: number }[] = [
		{ name: 'Clairière', x: (GROVE.from + GROVE.to) / 2 },
		{ name: 'Départ', x: 120 },
		{ name: 'Croisement 1', x: crossings[0].x + LENGTH / 2 },
		{ name: 'Lac', x: (LAKE.from + LAKE.to) / 2 },
		{ name: 'Croisement 2', x: crossings[1].x + LENGTH / 2 },
		{ name: 'Panneau du sentier', x: TRAIL.from },
		{ name: 'Vallée de la cascade', x: VALE.pool },
		{ name: 'Croisement 3', x: crossings[2].x + LENGTH / 2 },
		{ name: 'Plaine d’orage', x: 14000 },
		{ name: 'Croisement 4', x: crossings[3].x + LENGTH / 2 },
		{ name: 'Falaise', x: CLIFF },
		{ name: 'Phare', x: LIGHTHOUSE.x },
		{ name: 'Montagne (sentier bonus)', x: ALP.x + ALP.end / 2 }
	];

	let canvas: HTMLCanvasElement | undefined;
	let mode: Mode = $state('plan');
	let tool: Tool = $state('pen');
	let color = $state(colors[0].value);
	let width = $state(widths[1].value);
	let status = $state('');
	let pointer = $state('');
	let count = $state(0);

	let items: Item[] = [];
	let history: Item[][] = [];
	/** Centre de la vue en coordonnées du monde, et pixels par unité en vue « Plan ». */
	let cx = 5000,
		cy = 300,
		zoom = 0.06;
	let draft: Item | null = null;
	let hover: Point | null = null;
	let drag: { x: number; y: number; cx: number; cy: number } | null = null;
	let spaceHeld = false;
	let renderer: Renderer | null = null;
	let frame = 0;

	function load() {
		try {
			const raw = localStorage.getItem(STORE);
			if (raw) items = JSON.parse(raw) as Item[];
		} catch {
			items = [];
		}
		count = items.length;
	}
	function save() {
		count = items.length;
		try {
			localStorage.setItem(STORE, JSON.stringify(items));
		} catch {
			status = 'Sauvegarde impossible dans ce navigateur : pensez à exporter.';
		}
	}
	function commit(next: Item[]) {
		history.push(items);
		if (history.length > 100) history.shift();
		items = next;
		save();
		redraw();
	}
	function undo() {
		const last = history.pop();
		if (!last) return;
		items = last;
		save();
		redraw();
	}

	/** Cadrage courant : monde → pixels CSS du canevas. */
	function frameView() {
		const w = canvas?.clientWidth ?? 0,
			h = canvas?.clientHeight ?? 0;
		if (mode === 'game' && renderer) {
			const v = renderer.viewport();
			return { scale: v.scale, left: v.cam, top: -v.oy / v.scale, w, h };
		}
		return { scale: zoom, left: cx - w / 2 / zoom, top: cy - h / 2 / zoom, w, h };
	}
	const toScreen = (p: Point): Point => {
		const v = frameView();
		return [(p[0] - v.left) * v.scale, (p[1] - v.top) * v.scale];
	};
	const toWorld = (sx: number, sy: number): Point => {
		const v = frameView();
		return [sx / v.scale + v.left, sy / v.scale + v.top];
	};

	function redraw() {
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(paint);
	}

	function sizeCanvas(ctx: CanvasRenderingContext2D) {
		if (!canvas) return;
		const dpr = Math.min(devicePixelRatio || 1, 2),
			w = Math.round(canvas.clientWidth * dpr),
			h = Math.round(canvas.clientHeight * dpr);
		if (canvas.width !== w || canvas.height !== h) {
			canvas.width = w;
			canvas.height = h;
		}
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
	}

	function paint() {
		if (!canvas) return;
		const ctx = canvas.getContext('2d');
		if (!ctx) return;
		if (mode === 'game' && renderer) {
			renderer.draw({ game: gameAt(cx), braking: false, pushing: false, running: false, reduced: true });
			sizeCanvas(ctx);
		} else {
			sizeCanvas(ctx);
			plan(ctx);
		}
		sketch(ctx);
	}

	/** État de jeu minimal pour voir le décor à l'abscisse `x`. */
	function gameAt(x: number) {
		const game = createGame();
		game.x = x;
		game.vehicle = 'vtt';
		game.index = crossings.filter((c) => x > c.x + LENGTH).length;
		game.alp = x > ALP.x - 3000;
		game.grove = x < GROVE.to;
		game.low = x > VALE.from && x < VALE.to;
		return game;
	}

	/** Coupe schématique : sol, lac, galeries, vallée, vide de la falaise, repères et règle. */
	function plan(ctx: CanvasRenderingContext2D) {
		const v = frameView(),
			step = Math.max(2, 3 / v.scale),
			from = v.left,
			to = v.left + v.w / v.scale,
			sx = (x: number) => (x - v.left) * v.scale,
			sy = (y: number) => (y - v.top) * v.scale;
		ctx.fillStyle = '#e8eef0';
		ctx.fillRect(0, 0, v.w, v.h);
		// Pluie et orage : bandes en haut de l'écran.
		for (let px = 0; px < v.w; px += 4) {
			const x = from + px / v.scale,
				wx = weatherAt(x);
			if (x > ALP.x - 3000 || (wx.rain < 0.05 && wx.storm < 0.05)) continue;
			ctx.fillStyle = `rgb(60 70 90 / ${0.08 + 0.25 * wx.storm + 0.1 * wx.rain})`;
			ctx.fillRect(px, 0, 4, v.h);
		}
		// Sol.
		const ground = (x: number) => (x > CLIFF && x < FAR ? Infinity : bedY(x));
		ctx.beginPath();
		let open = false;
		for (let x = from; x <= to + step; x += step) {
			const y = ground(x);
			if (!Number.isFinite(y)) {
				if (open) {
					ctx.lineTo(sx(x), v.h);
					open = false;
				}
				continue;
			}
			if (!open) {
				ctx.moveTo(sx(x), v.h);
				open = true;
			}
			ctx.lineTo(sx(x), sy(y));
		}
		if (open) ctx.lineTo(sx(to + step), v.h);
		ctx.closePath();
		ctx.fillStyle = '#b8a397';
		ctx.fill();
		// Route.
		ctx.beginPath();
		for (let x = from; x <= to; x += step) {
			const y = x > CLIFF && x < FAR ? NaN : groundY(x);
			if (Number.isNaN(y)) ctx.moveTo(sx(x + step), sy(groundY(x + step)));
			else ctx.lineTo(sx(x), sy(y));
		}
		ctx.lineWidth = 2;
		ctx.strokeStyle = '#39304a';
		ctx.stroke();
		// Lac.
		if (to > LAKE.from && from < LAKE.to) {
			ctx.beginPath();
			ctx.moveTo(sx(LAKE.from), sy(LAKE.level));
			for (let x = LAKE.from; x <= LAKE.to; x += 10) ctx.lineTo(sx(x), sy(Math.max(LAKE.level, bedY(x))));
			ctx.closePath();
			ctx.fillStyle = 'rgb(45 156 196 / 0.45)';
			ctx.fill();
		}
		// Galeries des croisements.
		ctx.setLineDash([6, 4]);
		crossings.forEach((c) =>
			([1, 2] as const).forEach((k) => {
				const s = shapes[k];
				if (c.x + s.to < from || c.x + s.from > to) return;
				ctx.beginPath();
				for (let l = s.from; l <= s.to; l += 10) ctx.lineTo(sx(c.x + l), sy(pathY(c, k, c.x + l)));
				ctx.lineWidth = 1.5;
				ctx.strokeStyle = '#6b5a50';
				ctx.stroke();
			})
		);
		// Chemin VTT de la vallée.
		if (to > VALE.from && from < VALE.to) {
			ctx.beginPath();
			for (let x = VALE.from; x <= VALE.to; x += 10) ctx.lineTo(sx(x), sy(valeY(x)));
			ctx.lineWidth = 1.5;
			ctx.strokeStyle = '#2d9cc4';
			ctx.stroke();
		}
		ctx.setLineDash([]);
		// Repères : nom et trait vertical.
		const marks: [number, string][] = [
			[GROVE.from, 'Clairière'],
			[120, 'Départ'],
			[SIGN.x, 'Lac'],
			[TRAIL.near, 'Panneau du sentier'],
			[TRAIL.back, 'Retour du sentier'],
			[VALE.from, 'Vallée VTT'],
			[VALE.pool, 'Cascade, arc-en-ciel'],
			[10050, 'Pluie'],
			[12250, 'Orage'],
			[17350, 'Éclaircie'],
			[CLIFF, 'Falaise'],
			[LIGHTHOUSE.x, 'Phare'],
			[ALP.x, 'Montagne : montée'],
			[ALP.x + ALP.summit, 'Sommet'],
			[ALP.x + ALP.cable, 'Tyrolienne'],
			[ALP.x + ALP.lip, 'Tremplin'],
			[ALP.x + ALP.end, 'Fin du sentier bonus'],
			...crossings.flatMap((c, i): [number, string][] => [
				[c.x, `Croisement ${i + 1}`],
				...c.paths.map((p, k): [number, string] => [c.x + shapes[k].object, p.place])
			])
		];
		ctx.font = '12px system-ui';
		ctx.textBaseline = 'top';
		marks.forEach(([x, name], i) => {
			if (x < from - 400 || x > to) return;
			const y = 8 + (i % 4) * 16;
			ctx.fillStyle = 'rgb(57 48 74 / 0.5)';
			ctx.fillRect(sx(x), y + 14, 1, sy(groundY(x)) - y - 14);
			ctx.fillStyle = '#39304a';
			ctx.fillText(name, sx(x) + 3, y);
		});
		// Règle : graduations régulières, en unités du jeu.
		const tick = [100, 200, 500, 1000, 2000, 5000].find((t) => t * v.scale > 70) ?? 10000;
		ctx.fillStyle = '#39304a';
		ctx.textBaseline = 'bottom';
		for (let x = Math.ceil(from / tick) * tick; x < to; x += tick) {
			ctx.fillRect(sx(x), v.h - 10, 1, 10);
			ctx.fillText(String(x), sx(x) + 3, v.h - 2);
		}
	}

	function sketch(ctx: CanvasRenderingContext2D) {
		const v = frameView();
		const all = draft ? [...items, draft] : items;
		ctx.lineCap = 'round';
		ctx.lineJoin = 'round';
		for (const item of all) {
			if (item.kind === 'stroke') {
				const points = item === draft && tool === 'line' && hover ? [...item.points, hover] : item.points;
				ctx.beginPath();
				points.forEach((p, i) => {
					const [x, y] = toScreen(p);
					if (i) ctx.lineTo(x, y);
					else ctx.moveTo(x, y);
				});
				// L'épaisseur suit le zoom en vue « Plan » : un trait garde sa place dans le monde.
				ctx.lineWidth = Math.max(1, item.width * (mode === 'game' ? 1.5 : Math.min(3, v.scale / 0.25)));
				ctx.strokeStyle = item.color;
				ctx.stroke();
			} else {
				const [x, y] = toScreen(item.at);
				ctx.font = '600 15px system-ui';
				ctx.textBaseline = 'middle';
				ctx.lineWidth = 3;
				ctx.strokeStyle = item.color === '#ffffff' ? '#202030' : '#ffffff';
				ctx.strokeText(item.text, x, y);
				ctx.fillStyle = item.color;
				ctx.fillText(item.text, x, y);
			}
		}
	}

	/** Élément le plus haut sous le pointeur, à 10 px près. */
	function hit(sx: number, sy: number) {
		for (let i = items.length - 1; i >= 0; i -= 1) {
			const item = items[i];
			if (item.kind === 'text') {
				const [x, y] = toScreen(item.at);
				if (sx > x - 6 && sx < x + item.text.length * 9 && Math.abs(sy - y) < 12) return i;
				continue;
			}
			const pts = item.points.map(toScreen);
			for (let k = 0; k < pts.length; k += 1) {
				const a = pts[k],
					b = pts[k + 1] ?? a,
					dx = b[0] - a[0],
					dy = b[1] - a[1],
					len = dx * dx + dy * dy,
					t = len ? Math.max(0, Math.min(1, ((sx - a[0]) * dx + (sy - a[1]) * dy) / len)) : 0;
				if (Math.hypot(sx - a[0] - t * dx, sy - a[1] - t * dy) < 10) return i;
			}
		}
		return -1;
	}

	function finishLine() {
		if (draft?.kind === 'stroke' && draft.points.length > 1) commit([...items, draft]);
		draft = null;
		redraw();
	}

	function onPointerDown(event: PointerEvent) {
		if (!canvas) return;
		canvas.setPointerCapture(event.pointerId);
		const [x, y] = [event.offsetX, event.offsetY],
			at = toWorld(x, y);
		if (tool === 'move' || spaceHeld || event.button === 1) {
			drag = { x, y, cx, cy };
			return;
		}
		if (event.button !== 0) return;
		if (tool === 'pen') draft = { kind: 'stroke', color, width, points: [at] };
		else if (tool === 'line') {
			if (draft?.kind === 'stroke') draft.points.push(at);
			else draft = { kind: 'stroke', color, width, points: [at] };
			if (event.detail > 1) finishLine();
		} else if (tool === 'erase') {
			const i = hit(x, y);
			if (i >= 0) commit(items.filter((_, k) => k !== i));
		} else if (tool === 'text') {
			const text = window.prompt('Texte à placer :')?.trim();
			if (text) commit([...items, { kind: 'text', color, at, text }]);
		}
		redraw();
	}
	function onPointerMove(event: PointerEvent) {
		const [x, y] = [event.offsetX, event.offsetY],
			at = toWorld(x, y);
		pointer = `x ${Math.round(at[0])} · y ${Math.round(at[1])}`;
		if (drag) {
			const v = frameView();
			cx = drag.cx - (x - drag.x) / v.scale;
			if (mode === 'plan') cy = drag.cy - (y - drag.y) / v.scale;
			redraw();
			return;
		}
		if (tool === 'pen' && draft?.kind === 'stroke' && event.buttons & 1) {
			draft.points.push(at);
			redraw();
		} else if (tool === 'line' && draft) {
			hover = at;
			redraw();
		} else if (tool === 'erase' && event.buttons & 1) {
			const i = hit(x, y);
			if (i >= 0) commit(items.filter((_, k) => k !== i));
		}
	}
	function onPointerUp() {
		if (drag) drag = null;
		else if (tool === 'pen' && draft) {
			if (draft.kind === 'stroke' && draft.points.length > 1) commit([...items, draft]);
			draft = null;
		}
	}
	function onWheel(event: WheelEvent) {
		event.preventDefault();
		if (mode === 'game') {
			cx += (event.deltaY + event.deltaX) * 2;
			redraw();
			return;
		}
		const before = toWorld(event.offsetX, event.offsetY);
		zoomBy(Math.exp(-event.deltaY * 0.0015));
		const after = toWorld(event.offsetX, event.offsetY);
		cx += before[0] - after[0];
		cy += before[1] - after[1];
		redraw();
	}
	function zoomBy(f: number) {
		zoom = Math.max(0.005, Math.min(8, zoom * f));
		redraw();
	}
	function goTo(x: number) {
		cx = x;
		cy = groundY(x) + 60;
		if (mode === 'plan') zoom = Math.max(zoom, 0.25);
		redraw();
	}
	function overview() {
		mode = 'plan';
		cx = (GROVE.from + FAR + 800) / 2;
		cy = 330;
		zoom = (canvas?.clientWidth ?? 1200) / (FAR + 800 - GROVE.from);
		redraw();
	}
	function setMode(next: Mode) {
		if (draft) finishLine();
		mode = next;
		if (next === 'plan') cy = groundY(cx) + 60;
		redraw();
	}

	function onKeydown(event: KeyboardEvent) {
		const target = event.target as HTMLElement | null;
		if (target?.closest('input, select, textarea')) return;
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
			event.preventDefault();
			undo();
			return;
		}
		if (event.key === ' ') {
			spaceHeld = true;
			event.preventDefault();
			return;
		}
		if (event.key === 'Enter' || event.key === 'Escape') {
			finishLine();
			return;
		}
		if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
			cx += (event.key === 'ArrowLeft' ? -1 : 1) * (mode === 'game' ? 200 : 80 / zoom);
			redraw();
			return;
		}
		if (event.key === '+' || event.key === '=') zoomBy(1.25);
		else if (event.key === '-') zoomBy(0.8);
		const chosen = tools.find((t) => t.key === event.key.toUpperCase());
		if (chosen && !event.ctrlKey && !event.metaKey) {
			if (draft) finishLine();
			tool = chosen.value;
		}
	}
	function onKeyup(event: KeyboardEvent) {
		if (event.key === ' ') spaceHeld = false;
	}

	function clearAll() {
		if (items.length && window.confirm('Effacer tous les croquis ? (Annuler reste possible.)')) commit([]);
	}
	function exportJson() {
		const data = JSON.stringify({ version: 1, items }, null, 1);
		download(new Blob([data], { type: 'application/json' }), 'croquis-balade.json');
	}
	function exportPng() {
		canvas?.toBlob((blob) => blob && download(blob, `croquis-balade-${Math.round(cx)}.png`));
	}
	function download(blob: Blob, name: string) {
		const a = document.createElement('a');
		a.href = URL.createObjectURL(blob);
		a.download = name;
		a.click();
		setTimeout(() => URL.revokeObjectURL(a.href), 1000);
	}
	async function importJson(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		if (!file) return;
		try {
			const data = JSON.parse(await file.text()) as { items?: Item[] };
			if (Array.isArray(data.items)) commit([...items, ...data.items]);
		} catch {
			status = 'Fichier illisible.';
		}
		event.currentTarget.value = '';
	}

	/** Mise en place du canevas : croquis enregistrés, rendu du jeu, suivi de la taille. */
	function setup(node: HTMLCanvasElement) {
		canvas = node;
		// Sans `untrack`, changer de vue relancerait la mise en place (`goTo` lit `mode`).
		untrack(() => {
			load();
			renderer = createRenderer(node);
			goTo(VALE.pool);
		});
		const observer = new ResizeObserver(redraw);
		observer.observe(node);
		return () => {
			observer.disconnect();
			cancelAnimationFrame(frame);
			canvas = undefined;
		};
	}
</script>

<svelte:window onkeydown={onKeydown} onkeyup={onKeyup} />

<div class="editor">
	<div class="bar" role="toolbar" aria-label="Outils de croquis">
		<fieldset>
			<legend>Vue</legend>
			<button type="button" aria-pressed={mode === 'plan'} onclick={() => setMode('plan')}>Plan</button>
			<button type="button" aria-pressed={mode === 'game'} onclick={() => setMode('game')}>Jeu</button>
		</fieldset>
		<fieldset>
			<legend>Outil</legend>
			{#each tools as t (t.value)}
				<button
					type="button"
					aria-pressed={tool === t.value}
					title={`${t.name} (${t.key})`}
					onclick={() => {
						if (draft) finishLine();
						tool = t.value;
					}}>{t.name}</button
				>
			{/each}
		</fieldset>
		<fieldset>
			<legend>Couleur</legend>
			{#each colors as c (c.value)}
				<button
					type="button"
					class="swatch"
					style:--swatch={c.value}
					aria-pressed={color === c.value}
					aria-label={c.name}
					title={c.name}
					onclick={() => (color = c.value)}
				></button>
			{/each}
		</fieldset>
		<fieldset>
			<legend>Trait</legend>
			{#each widths as wd (wd.value)}
				<button type="button" aria-pressed={width === wd.value} onclick={() => (width = wd.value)}
					>{wd.name}</button
				>
			{/each}
		</fieldset>
		<fieldset>
			<legend>Zoom</legend>
			<button type="button" aria-label="Zoom avant" onclick={() => zoomBy(1.4)} disabled={mode === 'game'}
				>+</button
			>
			<button type="button" aria-label="Zoom arrière" onclick={() => zoomBy(1 / 1.4)} disabled={mode === 'game'}
				>−</button
			>
			<button type="button" onclick={overview}>Tout voir</button>
		</fieldset>
		<label class="jump">
			Aller à
			<select
				onchange={(event) => {
					const x = Number(event.currentTarget.value);
					if (Number.isFinite(x)) goTo(x);
				}}
			>
				<option value="">—</option>
				{#each places as p (p.name)}
					<option value={p.x}>{p.name}</option>
				{/each}
			</select>
		</label>
		<fieldset>
			<legend>Croquis ({count})</legend>
			<button type="button" onclick={undo}>Annuler</button>
			<button type="button" onclick={clearAll}>Tout effacer</button>
			<button type="button" onclick={exportJson}>JSON</button>
			<button type="button" onclick={exportPng}>Image</button>
			<label class="file">Importer<input type="file" accept="application/json" onchange={importJson} /></label>
		</fieldset>
	</div>
	<canvas
		{@attach setup}
		class:move={tool === 'move'}
		aria-label="Parcours du jeu et croquis"
		onpointerdown={onPointerDown}
		onpointermove={onPointerMove}
		onpointerup={onPointerUp}
		onpointerleave={() => (pointer = '')}
		ondblclick={finishLine}
		onwheel={onWheel}
	></canvas>
	<p class="help">
		<span>{pointer}</span>
		<span
			>Molette : zoom (Plan) ou défilement (Jeu) · Espace + glisser : déplacer · ← → : avancer · Ligne : clics, puis
			double-clic ou Entrée · Ctrl+Z : annuler</span
		>
		{#if status}<span role="status">{status}</span>{/if}
	</p>
</div>

<style>
	.editor {
		position: fixed;
		inset: 0;
		display: grid;
		grid-template-rows: auto 1fr auto;
		background: #f4f1ee;
		color: #202030;
		font: 13px/1.3 system-ui, sans-serif;
	}

	.bar {
		display: flex;
		flex-wrap: wrap;
		gap: 6px 14px;
		align-items: end;
		padding: 6px 10px;
		border-bottom: 1px solid #c9c0b8;
		background: #fff;
	}

	fieldset {
		display: flex;
		gap: 3px;
		margin: 0;
		padding: 0;
		border: 0;
	}

	legend {
		padding: 0 0 2px;
		font-size: 11px;
		color: #5d5560;
	}

	button,
	select,
	.file {
		min-height: 30px;
		padding: 3px 9px;
		border: 1px solid #b9b0a8;
		border-radius: 6px;
		background: #fff;
		color: inherit;
		font: inherit;
		cursor: pointer;
	}

	button[aria-pressed='true'] {
		background: #39304a;
		border-color: #39304a;
		color: #fff;
	}

	button:disabled {
		opacity: 0.4;
		cursor: default;
	}

	button:focus-visible,
	select:focus-visible,
	.file:focus-within {
		outline: 2px solid #2d6cdf;
		outline-offset: 2px;
	}

	.swatch {
		width: 30px;
		padding: 0;
		background: var(--swatch);
	}

	.swatch[aria-pressed='true'] {
		background: var(--swatch);
		box-shadow:
			inset 0 0 0 3px #fff,
			0 0 0 2px #39304a;
	}

	.jump {
		display: grid;
		gap: 2px;
		font-size: 11px;
		color: #5d5560;
	}

	.file {
		display: inline-flex;
		align-items: center;
	}

	.file input {
		position: absolute;
		width: 1px;
		height: 1px;
		opacity: 0;
	}

	canvas {
		width: 100%;
		height: 100%;
		min-height: 0;
		touch-action: none;
		cursor: crosshair;
	}

	canvas.move {
		cursor: grab;
	}

	.help {
		display: flex;
		flex-wrap: wrap;
		gap: 4px 18px;
		margin: 0;
		padding: 4px 10px;
		border-top: 1px solid #c9c0b8;
		background: #fff;
		color: #5d5560;
		font-size: 12px;
	}

	.help span:first-child {
		min-width: 9em;
		font-variant-numeric: tabular-nums;
	}
</style>
