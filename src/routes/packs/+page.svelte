<script lang="ts">
	import { onMount } from 'svelte';
	import { fade, fly, scale } from 'svelte/transition';
	import { listSets, type CardSet } from '$lib/cardApi';
	import { packs } from '$lib/packStore.svelte';
	import { TIER_COLORS, TIER_NAMES, raritySymbol, rarityLabel, type PackCard } from '$lib/packs';
	import Card from '$lib/components/Card.svelte';
	import { loadLook, eraColor, NO_ART as BAKED_NO_ART, type Look } from '$lib/setLook';
	import { library } from '$lib/libraryStore.svelte';
	import { cloud } from '$lib/cloud.svelte';
	import { bigImage as bigUrl, noArtSets } from '$lib/fallback';

	// The build script writes the current list into fallback.json; the one baked
	// into setLook.ts is only what is used if that file fails to load.
	let NO_ART = $state<Set<string>>(BAKED_NO_ART);

	let sets = $state<CardSet[]>([]);
	let query = $state('');
	let mode = $state<'stack' | 'instant'>('stack');
	let idx = $state(0);
	let leaving = $state(false);
	let preview = $state<PackCard | null>(null);
	let flash = $state<number>(-1);

	onMount(async () => {
		// without this the profile name is still empty here, so pulls were filed
		// under "Unknown" while the library read them under the real name
		await cloud.init();
		// the lifetime totals in the header are the library's own numbers. Loading
		// them once and refreshing after each pack is far cheaper than a realtime
		// subscription, which would reload the whole collection ten times a pack.
		library.load();
		sets = await listSets();
		NO_ART = noArtSets() ?? BAKED_NO_ART;
		const saved = localStorage.getItem('packmode');
		if (saved === 'instant' || saved === 'stack') mode = saved;
	});

	function money(v: number, unit = 'EUR'): string {
		return v.toLocaleString('en-GB', {
			style: 'currency',
			currency: unit,
			maximumFractionDigits: v >= 500 ? 0 : 2
		});
	}

	$effect(() => {
		localStorage.setItem('packmode', mode);
	});

	// A handful of sets are a single promo card, which cannot make a pack of ten,
	// so they are shown but marked rather than quietly dropped.
	const MIN_POOL = 20;


	let filtered = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return sets;
		return sets.filter((s) => s.name.toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
	});

	// The mode is frozen the moment a pack is torn open. Flipping the switch used
	// to re-run a pack that was already open: instant showed the summary, then
	// switching to one by one found idx back at 0 and dealt the same ten cards
	// again, and going the other way left the opened pack stuck on screen.
	let packMode = $state<'stack' | 'instant'>('stack');

	let pack = $derived(packs.pack);
	let cards = $derived(pack?.cards ?? []);
	let remaining = $derived(cards.slice(idx));
	let finished = $derived(!!pack && (packMode === 'instant' || idx >= cards.length));

	let look = $state<Look | null>(null);

	function choose(s: CardSet) {
		if (NO_ART.has(s.id)) return;
		look = null;
		packs.load(s.id, s.name);
		loadLook(s.id, s.logo).then((l) => {
			if (packs.setId === s.id) look = l;
		});
	}

	// the wrapper is tinted from the logo when one exists, era colour otherwise
	let wrapStyle = $derived(
		look
			? `--base:${look.base}; --accent:${look.accent}; --ink:${look.ink}`
			: `--base:#241a4e; --accent:${eraColor(packs.series)}; --ink:${eraColor(packs.series)}`
	);

	// The wrapper artwork is the chase card of the set. A full art card is all
	// illustration, a framed one keeps it in a window in the upper half, so the
	// two are scaled differently; either way only the picture is left showing.
	// The top rarity is often a gold card, which is a flat sheet of yellow as
	// wrapper art, so an illustration rare is preferred when the set has one.
	function artScore(c: { tier: number; rarity?: string }): number {
		const r = c.rarity ?? '';
		if (/special illustration/i.test(r)) return c.tier + 10;
		if (/illustration|gallery|immersive|art rare/i.test(r)) return c.tier + 8;
		if (/hyper|gold|rainbow/i.test(r)) return c.tier - 3;
		return c.tier;
	}
	let artStyle = $derived.by(() => {
		let h = packs.pool[0];
		for (const c of packs.pool) if (c.image && artScore(c) > artScore(h)) h = c;
		if (!h?.image) return '';
		const img = h.image.replace(/\/low\.webp$/, '/high.webp');
		const full = h.tier >= 4;
		return `--art:url(${img}); --az:${full ? 150 : 215}; --cy:${full ? 30 : 31}; --f0:${full ? 44 : 47}%; --f1:${full ? 56 : 53}%`;
	});

	// idle -> tearing (the crimp rips off) -> revealing (cards come out)
	let phase = $state<'idle' | 'tearing' | 'revealing'>('idle');
	const TEAR_MS = 760; // rip 440ms, then the wrapper is tossed away by 760ms

	function open() {
		if (phase !== 'idle') return;
		phase = 'tearing';
		packMode = mode;
		setTimeout(() => {
			packs.open();
			idx = 0;
			leaving = false;
			phase = 'revealing';
			warm(packs.pack?.cards[0]);
			warm(packs.pack?.cards[1]);
			if (packs.pack) {
				// both writes are queued in the store, so the reload only runs once
				// the cloud actually has this pack in it
				Promise.all([
					library.record(packs.pack.cards),
					library.recordOpen(
						packs.setId,
						packs.setName,
						packs.logo,
						packs.pack.cards,
						packs.pack.god
					)
				]).then(() => library.load());
			}
			const best = Math.max(0, ...(packs.pack?.cards ?? []).map((c) => c.tier));
			if (packs.pack?.god) flashNow(6);
			else if (packMode === 'instant' && best >= 4) flashNow(best);
			else if (packMode === 'stack') {
				const first = packs.pack?.cards[0];
				if (first && first.tier >= 4) flashNow(first.tier);
			}
		}, TEAR_MS);
	}

	function again() {
		packs.clear();
		phase = 'idle';
	}

	// Leaving mid-reveal used to strand phase on 'revealing', and since open()
	// refuses to run unless it is idle, the next pack simply would not open and
	// the page had to be reloaded.
	function backToSets() {
		packs.setId = '';
		packs.pool = [];
		packs.pack = null;
		look = null;
		phase = 'idle';
		idx = 0;
		leaving = false;
	}

	// space alone drives the whole loop: open, step through, open the next
	function space() {
		if (preview) return;
		if (!packs.setId || packs.loading) return;
		if (!pack) open();
		else if (!finished) next();
		else again();
	}

	function flashNow(t: number) {
		flash = t;
		setTimeout(() => (flash = -1), 900);
	}

	// the top card flies off, then the index moves so the next one flips in
	function next() {
		if (leaving || idx >= cards.length) return;
		leaving = true;
		setTimeout(() => {
			idx++;
			leaving = false;
			warm(cards[idx + 1]);
			const c = cards[idx];
			if (c && c.tier >= 4) flashNow(c.tier);
		}, 260);
	}

	// low.webp is 245x337, which is a blurry mess once a card is shown 300px wide
	// on a high density screen. high.png is 600x825 but also 350kB, so it is only
	// used for the card actually being looked at, warmed a step ahead of time.
	function bigImage(c: PackCard): string {
		return bigUrl(c.image);
	}

	function warm(c?: PackCard) {
		if (!c?.image) return;
		const img = new Image();
		img.src = bigImage(c);
	}

	function tierLabel(t: number): string {
		return TIER_NAMES[t] ?? 'Card';
	}
</script>

<svelte:head><title>Pack opening</title></svelte:head>

<svelte:window
	onkeydown={(e) => {
		if (e.key === 'Escape' && preview) preview = null;
		else if (e.key === ' ') {
			e.preventDefault();
			space();
		}
	}}
/>

<div class="wrap">
	{#if flash >= 0}
		<div class="flash" style="--c:{TIER_COLORS[flash]}" transition:fade={{ duration: 220 }}></div>
	{/if}

	<header class="pagehead">
		<div class="navrow">
			<a class="btn" href="/">← Binder</a>
			<a class="btn" href="/game">Unboxing</a>
			<a class="btn lib" href="/library">📚 Library</a>
			{#if packs.setId}
				<button class="btn" onclick={backToSets}>Change set</button>
			{/if}
		</div>

		<div class="bar">
			<div class="modes">
				<button class:on={mode === 'stack'} onclick={() => (mode = 'stack')}>
					<span>🂠</span> One by one
				</button>
				<button class:on={mode === 'instant'} onclick={() => (mode = 'instant')}>
					<span>⚡</span> All at once
				</button>
			</div>
			{#if pack && mode !== packMode}
				<span class="hint">applies to the next pack</span>
			{/if}

			<!-- lifetime totals, out of the way in the corner: they are a running
			     tally, not something you read while a pack is being opened -->
			{#if library.rows.length}
				<div class="life">
					<span><b>{library.totalHits}</b> hits</span>
					<span><b>{library.totalCards}</b> cards</span>
					<span><b>{library.totalPacks}</b> packs</span>
					<span><b>{money(library.totalValue)}</b> value</span>
					<span class:god={library.totalGods > 0}><b>{library.totalGods}</b> god packs</span>
				</div>
			{/if}
		</div>

		<!-- the run counter and the lifetime totals live up here, so they stay in one
		     place whether the pack is sitting closed or already torn open -->
		{#if packs.setId && !packs.loading && !packs.error}
			<div class="board" style={wrapStyle}>
				<div class="setline">
					<strong>{packs.setName}</strong>
					<span>{packs.model} · {packs.size} cards</span>
				</div>
				<div class="opened">
					<b>{packs.opened}</b>
					<i>opened</i>
					{#if packs.godCount}<em>{packs.godCount} god</em>{/if}
				</div>
				{#if library.writeError}
					<p class="werr">{library.writeError}</p>
				{/if}
			</div>
		{/if}
	</header>

	{#if !packs.setId}
		<section class="picker" in:fade={{ duration: 150 }}>
			<h1>Pick a set</h1>
			<div class="searchrow">
				<input class="search" placeholder="Search sets..." bind:value={query} />
				<span class="tally">
					{filtered.length}{filtered.length !== sets.length ? ' / ' + sets.length : ''} sets
				</span>
			</div>
			<div class="setgrid">
				{#each filtered as s (s.id)}
					<button
						class="setbtn"
						class:small={(s.total ?? 0) < MIN_POOL}
						class:dead={NO_ART.has(s.id)}
						style="--e:{eraColor(s.series)}"
						disabled={NO_ART.has(s.id)}
						title={NO_ART.has(s.id) ? 'This set has no card images' : s.name}
						onclick={() => choose(s)}
					>
						<span class="logowrap">
							{#if s.logo}
								<img src={s.logo} alt="" loading="lazy" decoding="async" draggable="false" />
							{:else}
								<span class="noLogo">{s.id}</span>
							{/if}
						</span>
						<strong>{s.name}</strong>
						<span class="setmeta">{s.id} · {s.total ?? '?'} cards</span>
						{#if NO_ART.has(s.id)}
							<em class="dead">no images</em>
						{:else if (s.total ?? 0) < MIN_POOL}
							<em>tiny pool</em>
						{/if}
					</button>
				{/each}
			</div>
			{#if !filtered.length}
				<p class="note">Nothing matches that.</p>
			{/if}
		</section>
	{:else if packs.loading}
		<section class="mid" in:fade={{ duration: 150 }}>
			<div class="loader">
				<div class="ring"></div>
				<strong>Reading {packs.setName}</strong>
				<span>{packs.done} / {packs.total} cards</span>
				<div class="pbar"><i style="width:{packs.progress}%"></i></div>
				<p class="note">Every card is checked once for its rarity, then the set is cached.</p>
			</div>
		</section>
	{:else if packs.error}
		<section class="mid"><p class="err">Could not load that set: {packs.error}</p></section>
	{:else if !pack}
		<section class="mid" in:fade={{ duration: 150 }}>
			<svg width="0" height="0" style="position:absolute" aria-hidden="true">
				<filter id="packcrk" x="0" y="0" width="100%" height="100%" color-interpolation-filters="sRGB">
					<feTurbulence type="fractalNoise" baseFrequency="0.011 0.019" numOctaves="3" seed="7" />
					<feDiffuseLighting surfaceScale="9" diffuseConstant="1.05" lighting-color="#fff">
						<feDistantLight azimuth="225" elevation="54" />
					</feDiffuseLighting>
				</filter>
				<clipPath id="packpouch" clipPathUnits="objectBoundingBox">
					<path
						d="M.022 0H.978L.984.062C.99.085 1 .1 1 .125V.89C1 .91.99.925.984.94L.978 1H.022L.016.94C.01.925 0 .91 0 .89V.125C0 .1.01.085.016.062Z"
					/>
				</clipPath>
			</svg>
			{#snippet wrapper(flap: boolean)}
				<span class="shape" class:flap>
					<span class="foil">
						{#if artStyle}
							<span class="win"><span class="blur"></span><span class="art"></span></span>
						{/if}
						<span class="tint"></span>
						<img class="brand" src="/pokemon-logo.webp" alt="Pokémon Trading Card Game" draggable="false" />
						<!-- the Base Set logo is the Pokémon logo itself, which is already on top -->
						{#if packs.logo && packs.setId !== 'base1'}
							<img class="plogo" src={packs.logo} alt={packs.setName} draggable="false" />
						{:else}
							<span class="plabel">{packs.setName}</span>
						{/if}
						<span class="pcount"><b>{packs.size}</b> game cards</span>
						<span class="crk"></span>
						<span class="shine"></span>
						<span class="shade"></span>
					</span>
					<span class="crimp crimp-a"></span>
					<span class="crimp crimp-b"></span>
				</span>
			{/snippet}
			<button
				class="pack"
				class:tearing={phase === 'tearing'}
				style="{wrapStyle}; {artStyle}"
				onclick={open}
				disabled={phase !== 'idle'}
			>
				{@render wrapper(false)}
				<!-- the strip that tears off is a copy of the front cut down to the crimp,
				     because the print under the crimp belongs to the body -->
				{#if phase === 'tearing'}{@render wrapper(true)}{/if}
			</button>
			<p class="tap">{phase === 'tearing' ? 'Tearing...' : 'Tap to open'}</p>
			{#if packs.best}
				<p class="bestline">
					Best so far: <b style="color:{TIER_COLORS[packs.best.tier]}">{packs.best.name}</b>
					· {packs.best.rarity}
				</p>
			{/if}
		</section>
	{:else if packMode === 'stack' && !finished}
		<section class="table" in:fade={{ duration: 150 }}>
			<div class="counter">{idx + 1} <i>/ {cards.length}</i></div>

			<!-- the wrapper is gone by now; cards come out of where it was, so they
			     arrive from the right and are drawn up and to the left -->
			<div class="slot">
				{#each remaining.slice(0, 3).reverse() as c, i (c.slot)}
					{@const depth = Math.min(remaining.length, 3) - 1 - i}
					{@const isTop = depth === 0}
					<!-- the glow belongs to the top card only. Rendering it on the ones
					     underneath lit the stack up and gave the hit away before you had
					     turned to it. -->
					<button
						class="card"
						class:top={isTop}
						class:leaving={isTop && leaving}
						class:hit={isTop && c.hit}
						style="--c:{TIER_COLORS[c.tier]}; --d:{depth}; z-index:{i}"
						onclick={() => isTop && next()}
						disabled={!isTop}
					>
						{#if isTop && c.hit}<span class="beam"></span>{/if}
						<span class="cardbox">
							<Card
								card={{ ...c, image: isTop ? bigImage(c) : c.image }}
								interactive={isTop}
								forceHolo={c.tier >= 2 || c.asReverse}
							/>
						</span>
						{#if isTop}
							<span class="tag" style="--c:{TIER_COLORS[c.tier]}">
								<b>{raritySymbol(c.rarity)}</b>
								{rarityLabel(c.rarity, c.asReverse, c.tier)}
							</span>
						{/if}
					</button>
				{/each}
			</div>

			<p class="tap">
				{#if remaining[0]?.asReverse}<b class="revtag">reverse holo</b> ·{/if}
				Tap the card<span class="kbd">, or press Space</span>
			</p>
		</section>
	{:else}
		<section class="summary" in:fade={{ duration: 180 }}>
			{#if pack.god}
				<div class="godbar" in:scale={{ duration: 300 }}>GOD PACK</div>
			{/if}
			<div class="grid">
				{#each cards as c, i (c.slot)}
					<button
						class="cell"
						class:hit={c.hit}
						style="--c:{TIER_COLORS[c.tier]}"
						in:fly={{ y: 14, duration: 220, delay: packMode === 'instant' ? i * 55 : 0 }}
						onclick={() => (preview = c)}
					>
						<img src={c.image} alt={c.name} loading="lazy" />
						<span class="meta">
							<b>{c.name}</b>
							<i style="color:{TIER_COLORS[c.tier]}">
								<em>{raritySymbol(c.rarity)}</em>
								{rarityLabel(c.rarity, c.asReverse, c.tier)}
							</i>
						</span>
						{#if c.hit}<span class="corner" style="background:{TIER_COLORS[c.tier]}"></span>{/if}
					</button>
				{/each}
			</div>
			<div class="again">
				<button class="btn primary" onclick={again}>Open another</button>
				<span class="tally">
					{cards.filter((c) => c.hit).length} hit{cards.filter((c) => c.hit).length === 1 ? '' : 's'}
					· best {tierLabel(Math.max(...cards.map((c) => c.tier)))}
				</span>
			</div>
		</section>
	{/if}

	{#if preview}
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="modal" onclick={() => (preview = null)} transition:fade={{ duration: 150 }}>
			<div class="sheet" onclick={(e) => e.stopPropagation()}>
				<!-- same component the binder uses, so the preview tilts and shines
				     exactly like a card in a page does -->
				<div class="bigcard">
					<Card
						card={{ ...preview, image: bigImage(preview) }}
						forceHolo={preview.tier >= 2 || preview.asReverse}
					/>
				</div>
				<div class="info">
					<strong>{preview.name}</strong>
					<span style="color:{TIER_COLORS[preview.tier]}">
						<em>{raritySymbol(preview.rarity)}</em>
						{rarityLabel(preview.rarity, preview.asReverse, preview.tier)}
					</span>
					<span class="dim">#{preview.number} · {preview.set}</span>
				</div>
				<button class="close" onclick={() => (preview = null)}>✕</button>
			</div>
		</div>
	{/if}
</div>

<style>
	/* soft aurora over a very dark base, plus a faint grid so the empty middle of
	   the page does not read as a flat black rectangle */
	.wrap {
		position: relative;
		min-height: 100dvh;
		padding: 1rem clamp(0.7rem, 3vw, 2rem) 3rem;
		color: #ddd8f2;
		background:
			radial-gradient(58% 42% at 14% -6%, rgba(150, 96, 255, 0.26), transparent 68%),
			radial-gradient(52% 38% at 88% 6%, rgba(56, 150, 232, 0.2), transparent 70%),
			radial-gradient(46% 34% at 74% 96%, rgba(226, 88, 168, 0.16), transparent 72%),
			linear-gradient(180deg, #0a0716, #0c0819 46%, #060410);
	}
	.wrap::before {
		content: '';
		position: fixed;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background-image:
			linear-gradient(rgba(255, 255, 255, 0.028) 1px, transparent 1px),
			linear-gradient(90deg, rgba(255, 255, 255, 0.028) 1px, transparent 1px);
		background-size: 46px 46px;
		mask-image: radial-gradient(circle at 50% 30%, #000 10%, transparent 72%);
	}
	.wrap > * {
		position: relative;
		z-index: 1;
	}

	.flash {
		position: fixed;
		inset: 0;
		z-index: 30;
		pointer-events: none;
		background: radial-gradient(circle at 50% 45%, var(--c), transparent 62%);
		opacity: 0.5;
	}

	.pagehead {
		max-width: 1100px;
		margin: 0 auto 1.2rem;
	}
	.navrow {
		display: flex;
		gap: 0.5rem;
		margin-bottom: 0.8rem;
	}
	.btn {
		padding: 0.42rem 0.8rem;
		border-radius: calc(10px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.05);
		color: #cfc9ea;
		text-decoration: none;
		font-size: 0.85rem;
		cursor: pointer;
	}
	.btn:hover {
		border-color: rgba(255, 175, 95, 0.7);
	}
	/* the library is the thing you actually want to reach from here, so it does not
	   look like the two navigation links beside it */
	.btn.lib {
		border-color: rgba(150, 200, 255, 0.6);
		background: linear-gradient(180deg, rgba(90, 169, 230, 0.28), rgba(60, 110, 200, 0.12));
		color: #dbeeff;
		font-weight: 600;
	}
	.btn.lib:hover {
		border-color: #9ecbff;
		box-shadow: 0 0 16px rgba(120, 180, 255, 0.35);
	}
	.btn.primary {
		background: linear-gradient(180deg, rgba(255, 170, 80, 0.25), rgba(255, 120, 40, 0.12));
		border-color: rgba(255, 175, 95, 0.75);
		color: #fff;
		font-weight: 600;
	}
	.bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
	}
	.modes {
		display: flex;
		gap: 0.3rem;
		margin-right: 0.4rem;
	}
	/* one pill, two halves, so it reads as a switch rather than two loose buttons */
	.modes {
		padding: 3px;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.1);
		background: rgba(255, 255, 255, 0.04);
		gap: 2px;
	}
	.modes button {
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.44rem 0.95rem;
		border-radius: 999px;
		border: 0;
		background: transparent;
		color: #9a93bd;
		cursor: pointer;
		font-size: 0.84rem;
		transition:
			background 0.18s,
			color 0.18s;
	}
	.modes button span {
		font-size: 0.95rem;
	}
	.modes button:hover {
		color: #d8d2f0;
	}
	.modes button.on {
		background: linear-gradient(180deg, rgba(255, 170, 80, 0.3), rgba(255, 120, 40, 0.14));
		color: #ffd6a8;
		box-shadow: inset 0 0 0 1px rgba(255, 175, 95, 0.55);
	}

	.picker {
		max-width: 1100px;
		margin: 0 auto;
	}
	h1 {
		margin: 0;
		font-size: clamp(1.5rem, 4vw, 2.2rem);
		background: linear-gradient(100deg, #fff 10%, #cfc0ff 55%, #8ec7ff);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
	}
	.searchrow {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		margin-bottom: 1rem;
	}
	.search {
		flex: 1;
		max-width: 420px;
		padding: 0.6rem 0.9rem;
		border-radius: calc(12px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.04);
		color: inherit;
	}
	.searchrow .tally {
		font-size: 0.8rem;
		color: #8f88b4;
		white-space: nowrap;
	}
	.setbtn.small {
		opacity: 0.62;
	}
	.setbtn em {
		font-style: normal;
		font-size: 0.66rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #d38a6a;
	}
	.setgrid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
		gap: 0.6rem;
	}
	.setbtn {
		display: grid;
		gap: 0.2rem;
		justify-items: center;
		text-align: center;
		padding: 0.7rem 0.7rem 0.75rem;
		border-radius: calc(14px * var(--sq, 1));
		border: 1px solid color-mix(in srgb, var(--e) 26%, transparent);
		background:
			radial-gradient(120% 70% at 50% 0%, color-mix(in srgb, var(--e) 16%, transparent), transparent 70%),
			rgba(255, 255, 255, 0.03);
		color: inherit;
		cursor: pointer;
		transition:
			border-color 0.18s,
			transform 0.18s;
	}
	.setbtn:hover {
		border-color: var(--e);
		transform: translateY(-2px);
	}
	/* logos vary wildly in aspect, so a fixed box keeps the grid even */
	.logowrap {
		display: grid;
		place-items: center;
		width: 100%;
		height: 52px;
		margin-bottom: 0.15rem;
	}
	.logowrap img {
		max-width: 100%;
		max-height: 52px;
		object-fit: contain;
		filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.5));
	}
	.noLogo {
		font-size: 0.9rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--e);
	}
	.setbtn strong {
		font-size: 0.85rem;
		color: var(--e);
		line-height: 1.25;
	}
	.setmeta {
		font-size: 0.7rem;
		color: #8f88b4;
	}

	.hint {
		font-size: 0.74rem;
		color: #8f88b4;
	}

	/* one panel holding the set, the run counter and the lifetime totals, tinted by
	   the set so it belongs to the pack sitting under it */
	.board {
		display: grid;
		justify-items: center;
		gap: 0.5rem;
		width: max-content;
		max-width: 100%;
		margin: 0.9rem auto 0;
		padding: 0.8rem 1.3rem 0.9rem;
		border-radius: calc(20px * var(--sq, 1));
		border: 1px solid color-mix(in srgb, var(--accent) 28%, rgba(255, 255, 255, 0.08));
		background:
			radial-gradient(
				130% 150% at 50% -40%,
				color-mix(in srgb, var(--accent) 15%, transparent),
				transparent 70%
			),
			rgba(255, 255, 255, 0.03);
	}
	.life {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.3rem;
		margin-left: auto;
	}
	.life span {
		display: inline-flex;
		align-items: baseline;
		gap: 0.32rem;
		padding: 0.24rem 0.62rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.08);
		background: rgba(255, 255, 255, 0.035);
		font-size: 0.66rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: #8f88b4;
	}
	.life b {
		font-size: 0.88rem;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0;
		text-transform: none;
		color: #ddd8f2;
	}
	.life span.god {
		border-color: rgba(255, 224, 102, 0.45);
		background: rgba(255, 224, 102, 0.1);
		color: #cbb87d;
	}
	.life span.god b {
		color: #ffe066;
	}
	.werr {
		margin: 0.2rem 0 0;
		font-size: 0.72rem;
		color: #ff9a8a;
	}

	.mid {
		max-width: 1100px;
		margin: 0.9rem auto 0;
		display: grid;
		place-items: center;
		gap: 0.7rem;
	}
	.setline {
		display: grid;
		justify-items: center;
		gap: 0.1rem;
		text-align: center;
	}
	.setline strong {
		font-size: 1.5rem;
		font-weight: 700;
		letter-spacing: 0.01em;
		color: var(--ink, #e6dffb);
	}
	.setline span {
		font-size: 0.74rem;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #8f88b4;
	}
	/* the counter sits directly over the pack, which is where the eye already is */
	.opened {
		display: inline-flex;
		align-items: baseline;
		gap: 0.4rem;
		padding: 0.3rem 0.9rem;
		border-radius: 999px;
		border: 1px solid rgba(255, 255, 255, 0.1);
		background: rgba(255, 255, 255, 0.04);
	}
	.opened b {
		font-size: 1.05rem;
		font-variant-numeric: tabular-nums;
		color: #ffc180;
	}
	.opened i {
		font-style: normal;
		font-size: 0.7rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #8f88b4;
	}
	.opened em {
		font-style: normal;
		margin-left: 0.35rem;
		padding: 0.1rem 0.5rem;
		border-radius: 999px;
		background: rgba(255, 224, 102, 0.16);
		color: #ffe066;
		font-size: 0.72rem;
	}
	.loader {
		display: grid;
		place-items: center;
		gap: 0.5rem;
		text-align: center;
	}
	.ring {
		width: 42px;
		height: 42px;
		border-radius: 50%;
		corner-shape: round;		border: 3px solid rgba(255, 255, 255, 0.12);
		border-top-color: #ffb45f;
		animation: spin 0.9s linear infinite;
	}
	.pbar {
		width: min(320px, 70vw);
		height: 5px;
		border-radius: 99px;
		background: rgba(255, 255, 255, 0.1);
		overflow: hidden;
	}
	.pbar i {
		display: block;
		height: 100%;
		background: linear-gradient(90deg, #ffd08a, #ff9d3c);
		transition: width 0.2s;
	}
	.note {
		margin: 0.3rem 0 0;
		font-size: 0.78rem;
		color: #7d769f;
	}
	.err {
		color: #ff9a8a;
	}

	/* Foil wrapper built after a real booster: the print runs to both cut edges,
	   the seals are only a faint band of pressed ticks over it. Sizes are in cqw
	   so the whole thing scales with the pack's width. */
	.pack {
		position: relative;
		width: min(268px, 72vw);
		padding: 0;
		border: 0;
		background: transparent;
		color: inherit;
		font: inherit;
		cursor: pointer;
		aspect-ratio: 66 / 118;
		container-type: inline-size;
		filter: drop-shadow(0 22px 22px rgba(0, 0, 0, 0.55));
		transition: transform 0.18s;
		-webkit-tap-highlight-color: transparent;
	}
	.pack:hover:not(:disabled) {
		transform: translateY(-5px) scale(1.02);
	}
	.pack:disabled {
		cursor: default;
	}
	.shape {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-rows: 7% 1fr 6.2%;
		clip-path: url(#packpouch);
	}
	.foil {
		grid-area: 1 / 1 / -1 / 2;
		position: relative;
		overflow: hidden;
		background: linear-gradient(
			165deg,
			color-mix(in srgb, var(--accent) 34%, var(--base)),
			var(--base) 52%,
			color-mix(in srgb, var(--base) 72%, #000)
		);
	}
	.foil > *,
	.win > * {
		position: absolute;
	}
	.win {
		inset: 0;
		overflow: hidden;
	}
	.blur {
		inset: -14%;
		background: var(--art) 50% 28% / cover no-repeat;
		filter: blur(6cqw) saturate(1.3) brightness(0.78);
	}
	/* The card is placed by its subject: --cy is where the illustration's centre
	   sits on the card, 80cqw where that point lands on the wrapper. The mask
	   fades out the name bar above the picture and the rules text below it. */
	.art {
		left: 50%;
		width: calc(var(--az) * 1cqw);
		aspect-ratio: 63 / 88;
		top: calc(80cqw - var(--cy) * var(--az) * 0.01397cqw);
		transform: translateX(-50%);
		background: var(--art) center / 100% 100% no-repeat;
		-webkit-mask-image: linear-gradient(transparent 12.5%, #000 19%, #000 var(--f0), transparent var(--f1));
		mask-image: linear-gradient(transparent 12.5%, #000 19%, #000 var(--f0), transparent var(--f1));
	}
	.tint {
		inset: 0;
		background: linear-gradient(
			180deg,
			rgba(0, 0, 0, 0.3),
			transparent 22%,
			transparent 56%,
			color-mix(in srgb, var(--base) 70%, transparent) 70%,
			color-mix(in srgb, var(--base) 92%, #000) 86%
		);
	}
	.brand {
		top: 8.5%;
		left: 17%;
		width: 66%;
		height: 17%;
		object-fit: contain;
		filter: drop-shadow(0 0.8cqw 1.4cqw rgba(0, 0, 0, 0.65));
	}
	.plogo {
		top: 63%;
		left: 7%;
		width: 86%;
		height: 19%;
		object-fit: contain;
		filter: drop-shadow(0 0.8cqw 1.6cqw rgba(0, 0, 0, 0.75));
	}
	.plabel {
		top: 63%;
		left: 6%;
		right: 6%;
		height: 19%;
		display: grid;
		place-items: center;
		text-align: center;
		font-size: 10.5cqw;
		font-weight: 800;
		font-style: italic;
		line-height: 0.95;
		text-transform: uppercase;
		color: #fff;
		text-shadow: 0 0.6cqw 2.4cqw rgba(0, 0, 0, 0.85);
	}
	.pcount {
		top: 84.5%;
		left: 0;
		right: 0;
		text-align: center;
		font-size: 4.5cqw;
		font-weight: 600;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: rgba(255, 255, 255, 0.9);
		text-shadow: 0 0.3cqw 1.6cqw rgba(0, 0, 0, 0.8);
	}
	.pcount b {
		margin-right: 0.25em;
		font-size: 1.5em;
		font-weight: 800;
		font-style: italic;
		letter-spacing: 0;
		color: var(--accent);
	}
	/* crinkle, moving glint and edge shading: what makes it read as filled foil */
	.crk {
		inset: 0;
		filter: url(#packcrk);
		mix-blend-mode: overlay;
		opacity: 0.3;
		pointer-events: none;
	}
	.shine {
		inset: -40% -120%;
		background: linear-gradient(70deg, transparent 42%, rgba(255, 255, 255, 0.24) 50%, transparent 58%);
		animation: sweep 3.4s ease-in-out infinite;
		pointer-events: none;
	}
	.shade {
		inset: 0;
		pointer-events: none;
		background:
			linear-gradient(
				90deg,
				rgba(0, 0, 0, 0.5),
				transparent 6%,
				rgba(255, 255, 255, 0.14) 12%,
				transparent 21%,
				transparent 79%,
				rgba(255, 255, 255, 0.12) 89%,
				rgba(0, 0, 0, 0.55)
			),
			linear-gradient(180deg, rgba(0, 0, 0, 0.55), transparent 5%, transparent 94%, rgba(0, 0, 0, 0.6));
	}
	.crimp {
		grid-column: 1;
		position: relative;
		z-index: 2;
		overflow: hidden;
	}
	.crimp-a {
		grid-row: 1;
		background: color-mix(in srgb, color-mix(in srgb, var(--base) 80%, #000) 48%, transparent);
	}
	.crimp-b {
		grid-row: 3;
		background: color-mix(in srgb, color-mix(in srgb, var(--base) 92%, #000) 48%, transparent);
	}
	/* Each tick is a soft ridge, light on one side and dark on the other, with no
	   hard edge. Hard one pixel lines turned into uneven light and dark bands as
	   soon as the pack was scaled on hover; a gradient resamples cleanly. */
	.crimp::after {
		--p: 1.7cqw;
		content: '';
		position: absolute;
		inset: 18% 0 30%;
		background: repeating-linear-gradient(
			90deg,
			transparent 0,
			rgba(255, 255, 255, 0.3) calc(var(--p) * 0.22),
			rgba(0, 0, 0, 0.2) calc(var(--p) * 0.5),
			transparent calc(var(--p) * 0.74),
			transparent var(--p)
		);
	}
	.crimp-b::after {
		inset: 30% 0 18%;
	}
	.setbtn.dead {
		opacity: 0.34;
		cursor: not-allowed;
	}
	.setbtn.dead:hover {
		transform: none;
		border-color: color-mix(in srgb, var(--e) 26%, transparent);
	}
	em.dead {
		color: #b0788a;
	}

	/* the rip, then the wrapper itself is tossed to the right and gone, so the
	   cards are never sharing the screen with an empty husk */
	.pack.tearing .flap {
		clip-path: inset(0 0 93% 0);
		transform-origin: 50% 3.5%;
		animation: rip 0.44s cubic-bezier(0.3, 0.1, 0.2, 1) forwards;
	}
	.pack.tearing .shape:not(.flap) {
		clip-path: inset(7% 0 0 0);
		animation: toss 0.46s cubic-bezier(0.4, 0, 0.7, 1) 0.3s forwards;
	}
	.pack.tearing {
		pointer-events: none;
	}
	.bestline {
		margin: 0;
		font-size: 0.85rem;
		color: #9a93bd;
	}

	.table {
		max-width: 1100px;
		margin: 1.4rem auto 0;
		display: grid;
		justify-items: center;
		gap: 0.7rem;
	}
	/* the rarity pill hangs below the card, so the hint needs to clear it */
	.table .tap {
		margin-top: 2.4rem;
	}
	.counter {
		font-size: 1.3rem;
		font-weight: 700;
		color: #ffc180;
		font-variant-numeric: tabular-nums;
	}
	.counter i {
		font-style: normal;
		font-size: 0.8rem;
		color: #7d769f;
	}

	.slot {
		position: relative;
		width: min(300px, 76vw);
		aspect-ratio: 63 / 88;
	}

	.card {
		position: absolute;
		inset: 0;
		padding: 0;
		border: 0;
		border-radius: calc(14px * var(--sq, 1));
		background: transparent;
		overflow: visible;
		transform: translate(calc(var(--d) * 9px), calc(var(--d) * 5px))
			scale(calc(1 - var(--d) * 0.04));
		transition:
			transform 0.26s ease,
			opacity 0.26s ease;
	}
	/* the card art sits above the glow; before this the beam painted over the
	   artwork because it came later in the markup */
	.cardbox {
		position: relative;
		z-index: 1;
		display: block;
		width: 100%;
		height: 100%;
	}
	.tag {
		position: absolute;
		left: 50%;
		bottom: -2.1rem;
		z-index: 2;
		transform: translateX(-50%);
		display: inline-flex;
		align-items: center;
		gap: 0.4rem;
		padding: 0.22rem 0.7rem;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--c) 55%, transparent);
		background: rgba(8, 5, 20, 0.75);
		font-size: 0.76rem;
		white-space: nowrap;
		color: #cfc9ea;
	}
	.tag b {
		color: var(--c);
		letter-spacing: 0.06em;
	}
	/* no fly-in: the card is already sitting there, exactly as it would be in your
	   hand. Clicking slides it up and to the left and the one underneath moves
	   forward on its own transition. */
	.card.top {
		cursor: pointer;
	}
	.card.leaving {
		transform: translate(-78%, -46%) rotate(-13deg) scale(0.92);
		opacity: 0;
		transition:
			transform 0.3s cubic-bezier(0.36, 0, 0.66, -0.2),
			opacity 0.3s ease-in;
	}
	/* glow around the card, never on top of it */
	.card.hit .cardbox::after {
		content: '';
		position: absolute;
		inset: -3px;
		border-radius: calc(15px * var(--sq, 1));
		box-shadow:
			0 0 0 2px var(--c),
			0 0 30px color-mix(in srgb, var(--c) 70%, transparent);
		pointer-events: none;
	}
	.revtag {
		color: #9ecbff;
		font-weight: 600;
	}
	.beam {
		position: absolute;
		inset: -18%;
		z-index: 0;
		border-radius: 50%;
		corner-shape: round;		background: radial-gradient(circle, var(--c), transparent 62%);
		opacity: 0.3;
		pointer-events: none;
		animation: pulse 1.6s ease-in-out infinite;
	}
	.tap {
		margin: 0.8rem 0 0;
		font-size: 0.8rem;
		color: #7d769f;
	}

	.summary {
		max-width: 1100px;
		margin: 0 auto;
	}
	.godbar {
		margin: 0 auto 1rem;
		width: max-content;
		padding: 0.5rem 1.6rem;
		border-radius: 999px;
		font-weight: 800;
		letter-spacing: 0.22em;
		color: #1a1206;
		background: linear-gradient(90deg, #ffe066, #ffb454, #ffe066);
		box-shadow: 0 0 30px rgba(255, 210, 90, 0.55);
	}
	.grid {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(132px, 1fr));
		gap: 0.6rem;
	}
	.cell {
		position: relative;
		padding: 0;
		border-radius: calc(12px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.1);
		background: rgba(255, 255, 255, 0.03);
		color: inherit;
		cursor: pointer;
		overflow: hidden;
		text-align: left;
	}
	.cell img {
		width: 100%;
		display: block;
		aspect-ratio: 63 / 88;
		object-fit: contain;
	}
	.cell.hit {
		border-color: var(--c);
		box-shadow: 0 0 18px color-mix(in srgb, var(--c) 55%, transparent);
	}
	.meta {
		display: block;
		padding: 0.4rem 0.5rem 0.5rem;
	}
	.meta b {
		display: block;
		font-size: 0.78rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta i {
		display: block;
		font-style: normal;
		font-size: 0.7rem;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.meta em {
		font-style: normal;
		letter-spacing: 0.06em;
	}
	.corner {
		position: absolute;
		top: 0;
		right: 0;
		width: 0.85rem;
		height: 0.85rem;
		border-bottom-left-radius: 10px;
	}
	.again {
		display: flex;
		align-items: center;
		gap: 0.8rem;
		margin-top: 1.1rem;
	}
	.tally {
		font-size: 0.82rem;
		color: #9a93bd;
	}

	.modal {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: grid;
		place-items: center;
		padding: 1rem;
		background: rgba(3, 2, 8, 0.82);
	}
	/* an explicit width, not a max: the modal centres with place-items, which sizes
	   its child to the content, and Card has no intrinsic width to give it */
	.sheet {
		position: relative;
		display: grid;
		gap: 0.7rem;
		width: min(430px, 88vw, calc((100dvh - 9rem) * 0.63));
	}
	.bigcard {
		width: 100%;
	}
	.info em {
		font-style: normal;
		letter-spacing: 0.06em;
		margin-right: 0.3rem;
	}
	.info {
		display: grid;
		gap: 0.15rem;
		text-align: center;
	}
	.info strong {
		font-size: 1.05rem;
	}
	.dim {
		font-size: 0.78rem;
		color: #8f88b4;
	}
	.close {
		position: absolute;
		top: -0.6rem;
		right: -0.6rem;
		width: 2rem;
		height: 2rem;
		border-radius: 50%;
		corner-shape: round;		border: 1px solid rgba(255, 255, 255, 0.18);
		background: #14102a;
		color: #fff;
		cursor: pointer;
	}

	@keyframes spin {
		to {
			transform: rotate(360deg);
		}
	}
	@keyframes sweep {
		0%,
		100% {
			transform: translateX(-40%);
		}
		50% {
			transform: translateX(40%);
		}
	}
	@keyframes rip {
		0% {
			transform: translate(0, 0) rotate(0);
			opacity: 1;
		}
		35% {
			transform: translate(4%, -1%) rotate(-7deg);
			opacity: 1;
		}
		100% {
			transform: translate(70%, -11%) rotate(38deg);
			opacity: 0;
		}
	}
	@keyframes toss {
		0% {
			transform: translate(0, 0) rotate(0);
			opacity: 1;
		}
		100% {
			transform: translate(150%, 18%) rotate(16deg);
			opacity: 0;
		}
	}
	@keyframes pulse {
		0%,
		100% {
			opacity: 0.25;
		}
		50% {
			opacity: 0.5;
		}
	}

	@media (hover: none) {
		.kbd {
			display: none;
		}
	}

	/* Phone. Four nav buttons, the mode switch and five totals wrapped into
	   five rows and pushed the card below the fold. Every group is now a single
	   line that scrolls sideways, the set board lies flat, and the card is
	   sized from the height that is left so the whole of it is visible. */
	@media (max-width: 700px) {
		.pagehead {
			margin-bottom: 0.5rem;
		}
		.navrow,
		.life {
			flex-wrap: nowrap;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.navrow::-webkit-scrollbar,
		.life::-webkit-scrollbar {
			display: none;
		}
		.navrow {
			margin-bottom: 0.5rem;
		}
		.navrow > *,
		.life > * {
			flex: none;
			white-space: nowrap;
		}
		.life {
			order: 3;
			width: 100%;
			margin-left: 0;
			justify-content: flex-start;
		}
		.board {
			display: flex;
			align-items: center;
			justify-content: space-between;
			flex-wrap: wrap;
			gap: 0.3rem 0.8rem;
			width: 100%;
			margin-top: 0.5rem;
			padding: 0.45rem 0.8rem;
		}
		.setline {
			justify-items: start;
			text-align: left;
		}
		.setline strong {
			font-size: 1.05rem;
		}
		.mid {
			margin-top: 0.6rem;
		}
		.pack {
			width: min(268px, 72vw, calc((100dvh - 330px) * 66 / 118));
		}
		.table {
			margin-top: 0.4rem;
			gap: 0.4rem;
		}
		.table .tap {
			margin-top: 2.2rem;
		}
		.counter {
			font-size: 1.05rem;
		}
		.slot {
			width: max(170px, min(300px, 76vw, calc((100dvh - 340px) * 63 / 88)));
		}
	}

	/* Phone, part two: the switch is two full-width halves a thumb can hit, the
	   opened pack is three cards across, and "Open another" rides the bottom
	   edge instead of waiting under ten cards. */
	@media (max-width: 700px) {
		.modes {
			width: 100%;
			margin-right: 0;
		}
		.modes button {
			flex: 1;
			justify-content: center;
			padding: 0.65rem 0.5rem;
			font-size: 0.9rem;
		}
		.grid {
			grid-template-columns: repeat(3, minmax(0, 1fr));
			gap: 0.35rem;
		}
		.meta {
			padding: 0.25rem 0.3rem 0.3rem;
		}
		.meta b {
			font-size: 0.66rem;
		}
		.meta i {
			font-size: 0.56rem;
		}
		.again {
			position: sticky;
			bottom: 0;
			z-index: 5;
			flex-direction: row-reverse;
			justify-content: space-between;
			margin: 0.6rem -0.6rem 0;
			padding: 0.6rem 0.8rem calc(0.6rem + env(safe-area-inset-bottom));
			border-top: 1px solid rgba(255, 255, 255, 0.1);
			background: rgba(10, 8, 22, 0.96);
		}
		.again .btn {
			padding: 0.75rem 1.4rem;
			font-size: 1rem;
			font-weight: 700;
		}
	}
</style>
