<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import Binder from '$lib/components/Binder.svelte';
	import AddPanel from '$lib/components/AddPanel.svelte';
	import SessionsModal from '$lib/components/SessionsModal.svelte';
	import CardPreview from '$lib/components/CardPreview.svelte';
	import PrintSheet from '$lib/components/PrintSheet.svelte';
	import EditBinder from '$lib/components/EditBinder.svelte';
	import BinderBar from '$lib/components/BinderBar.svelte';
	import PromptModal from '$lib/components/PromptModal.svelte';
	import ProfilePrompt from '$lib/components/ProfilePrompt.svelte';
	import PokeBuddy from '$lib/components/PokeBuddy.svelte';
	import BuddyConfig from '$lib/components/BuddyConfig.svelte';
	import FunFx from '$lib/components/FunFx.svelte';
	import Achievements from '$lib/components/Achievements.svelte';
	import PagesModal from '$lib/components/PagesModal.svelte';
	import { fun } from '$lib/funStore.svelte';
	import { store } from '$lib/binderStore.svelte';
	import { cloud } from '$lib/cloud.svelte';
	import { buddies } from '$lib/buddyStore.svelte';

	let editing = $state(false);
	let configuring = $state(false);
	let sessions = $state(false);
	let achievements = $state(false);
	let pages = $state(false);

	// one place to add future minigames
	const GAMES: { icon: string; label: string; href?: string; act?: () => void }[] = [
		{ icon: '❓', label: "Who's that Pokémon", act: () => fun.openQuiz(buddies.all) },
		{ icon: '🎁', label: 'Unboxing', href: '/game' },
		{ icon: '📦', label: 'Pack opening', href: '/packs' },
		{ icon: '📚', label: 'Card library', href: '/library' },
		{ icon: '⚔️', label: 'Pack battle', href: '/battle' },
		{ icon: '🃏', label: 'Pexeso', href: '/pexeso' },
		{ icon: '🎰', label: 'Slots', href: '/slots' },
		{ icon: '👆', label: 'Pokémon Clicker', href: '/clicker' }
	];

	let gamesOpen = $state(false);
	let gamesTimer: ReturnType<typeof setTimeout>;
	let gamesEl = $state<HTMLDivElement>();

	// a small delay on leave, so cutting the corner does not close it
	// Mouse only. A finger fires an emulated mouseenter right before its click,
	// which opened the menu and then let the click toggle it shut again.
	function gamesEnter(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		clearTimeout(gamesTimer);
		gamesOpen = true;
	}
	function gamesLeave(e: PointerEvent) {
		if (e.pointerType !== 'mouse') return;
		clearTimeout(gamesTimer);
		gamesTimer = setTimeout(() => (gamesOpen = false), 160);
	}
	// there is no "leave" on a touch screen, so a tap anywhere else closes it
	function gamesOutside(e: PointerEvent) {
		if (gamesOpen && gamesEl && !gamesEl.contains(e.target as Node)) gamesOpen = false;
	}
	function runGame(g: (typeof GAMES)[number]) {
		gamesOpen = false;
		g.act?.();
	}

	// trimming needs two clicks, so empty pages never vanish by accident
	let trimArmed = $state(false);
	let trimTimer: ReturnType<typeof setTimeout>;

	function trimClick() {
		clearTimeout(trimTimer);
		if (trimArmed) {
			trimArmed = false;
			store.trimEmptyPages();
			return;
		}
		trimArmed = true;
		trimTimer = setTimeout(() => (trimArmed = false), 4000);
	}
	let prompt = $state<{ mode: 'new' | 'name' } | null>(null);

	onMount(() => {
		// two pages side by side leave pockets the size of a thumbnail on a phone
		if (matchMedia('(max-width: 700px)').matches) store.view = 'single';
		cloud.init();
		buddies.init();
	});

	// auto-save: reading the whole binder makes this effect depend on every change
	$effect(() => {
		JSON.stringify(store.binder);
		cloud.scheduleSave();
	});

	const saveLabel = $derived(
		cloud.status === 'saving'
			? 'Saving...'
			: cloud.status === 'saved'
				? 'Saved'
				: cloud.status === 'error'
					? 'Error'
					: ''
	);

	const pageInfo = $derived.by(() => {
		const n = store.binder.sides.length;
		if (store.view === 'spread') {
			const a = store.index + 1;
			const b = Math.min(store.index + 2, n);
			return a === b ? `Page ${a} / ${n}` : `Pages ${a}-${b} / ${n}`;
		}
		return `Page ${store.index + 1} / ${n}`;
	});
</script>

<svelte:window
	onkeydown={(e) => e.key === 'Escape' && (gamesOpen = false)}
	onpointerdown={gamesOutside}
/>

<svelte:head>
	<title>Pokémon Binder</title>
</svelte:head>

{#if cloud.enabled && !cloud.ready}
	<div class="center">Loading...</div>
{:else}
	<div class="bg-deco" aria-hidden="true">
		<svg class="ball ball-left" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.4">
			<circle cx="50" cy="50" r="46" />
			<path d="M10 50 H35 M65 50 H90" />
			<circle cx="50" cy="50" r="14" />
			<circle cx="50" cy="50" r="5.5" />
		</svg>
		<svg class="ball ball-right" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.4">
			<circle cx="50" cy="50" r="46" />
			<path d="M10 50 H35 M65 50 H90" />
			<circle cx="50" cy="50" r="14" />
			<circle cx="50" cy="50" r="5.5" />
		</svg>
		<svg class="ball ball-top" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.4">
			<circle cx="50" cy="50" r="46" />
			<path d="M10 50 H35 M65 50 H90" />
			<circle cx="50" cy="50" r="14" />
			<circle cx="50" cy="50" r="5.5" />
		</svg>
		<svg class="ball ball-bottom" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.4">
			<circle cx="50" cy="50" r="46" />
			<path d="M10 50 H35 M65 50 H90" />
			<circle cx="50" cy="50" r="14" />
			<circle cx="50" cy="50" r="5.5" />
		</svg>
	</div>

	<header class="topbar">
		<div class="topbar-inner">
			<div class="left">
				<BinderBar
					onNew={() => (prompt = { mode: 'new' })}
					onRename={() => (prompt = { mode: 'name' })}
				/>
				<span class="count">{pageInfo}</span>
				<button
					class="trim"
					class:armed={trimArmed}
					onclick={trimClick}
					onblur={() => (trimArmed = false)}
					disabled={!store.lastEmpty}
					title={trimArmed ? 'Click again to remove empty pages' : 'Remove empty pages'}
					>{trimArmed ? 'Remove empty pages?' : '🧹'}</button
				>
				<button class="trim" onclick={() => (pages = true)} title="Rearrange pages">🗂️</button>
			</div>
			<div class="menu">
				{#if cloud.enabled}
					<span class="save" class:on={saveLabel !== ''}>{saveLabel}</span>
				{/if}
				<button class="holo" class:on={store.holoOn} onclick={() => (store.holoOn = !store.holoOn)}
					>✨ Holo</button
				>
				<button class="holo" onclick={() => (configuring = true)} title="Poopemons">🐾</button>
				<button class="holo" onclick={() => (achievements = true)} title="Achievements">🏆</button>
				
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div class="games" bind:this={gamesEl} onpointerenter={gamesEnter} onpointerleave={gamesLeave}>
					<button
						class="holo game"
						class:on={gamesOpen}
						onclick={() => (gamesOpen = !gamesOpen)}
						aria-expanded={gamesOpen}
					>🎮 Games <span class="caret" class:up={gamesOpen}>▾</span></button
					>
					{#if gamesOpen}
						<div class="gmenu" transition:fly={{ y: -6, duration: 140 }}>
							{#each GAMES as g (g.label)}
								{#if g.href}
									<a class="gitem" href={g.href} onclick={() => (gamesOpen = false)}
										><span>{g.icon}</span> {g.label}</a
									>
								{:else}
									<button class="gitem" onclick={() => runGame(g)}
										><span>{g.icon}</span> {g.label}</button
									>
								{/if}
							{/each}
						</div>
					{/if}
				</div>
				{#if cloud.enabled}
					<button class="holo" onclick={() => (sessions = true)} title="Saved states">💾</button>
				{/if}
				<button class="edit" onclick={() => (editing = true)}>✏️ Edit binder</button>
				<div class="views">
					<button class:active={store.view === 'single'} onclick={() => (store.view = 'single')}
						>Single 3×3</button
					>
					<button class:active={store.view === 'spread'} onclick={() => (store.view = 'spread')}
						>Double 3×3</button
					>
				</div>
			</div>
		</div>
	</header>

	<div class="app">
		<section class="stage">
			<Binder />
		</section>

		<aside class="sidebar">
			<AddPanel />
		</aside>
	</div>

	{#if store.preview}
		<CardPreview
			card={store.preview}
			onClose={() => store.closePreview()}
			onMove={store.previewItem ? () => store.pickPreviewed() : undefined}
			onRemove={store.previewItem ? () => store.removePreviewed() : undefined}
		/>
	{/if}

	{#if editing}
		<EditBinder onClose={() => (editing = false)} />
	{/if}

	{#if configuring}
		<BuddyConfig onClose={() => (configuring = false)} />
	{/if}

	{#if sessions}
		<SessionsModal onClose={() => (sessions = false)} />
	{/if}

	{#if achievements}
		<Achievements onClose={() => (achievements = false)} />
	{/if}

	{#if pages}
		<PagesModal onClose={() => (pages = false)} />
	{/if}

	{#if prompt}
		<PromptModal
			title={prompt.mode === 'new' ? 'New binder' : 'Your name'}
			placeholder={prompt.mode === 'new' ? 'Binder name' : 'Name'}
			value={prompt.mode === 'name' ? cloud.profileName : ''}
			confirmText={prompt.mode === 'new' ? 'Create' : 'Save'}
			onConfirm={(v) => {
				if (prompt?.mode === 'new') cloud.createBinder(v || 'New binder');
				else if (v) cloud.setProfile(v);
				prompt = null;
			}}
			onClose={() => (prompt = null)}
		/>
	{/if}

	{#if cloud.needsProfile}
		<ProfilePrompt />
	{/if}

	<PrintSheet />

	<PokeBuddy />

	<FunFx />
{/if}

<style>
	.center {
		min-height: 100vh;
		display: flex;
		align-items: center;
		justify-content: center;
		opacity: 0.6;
	}

	/* faint Pokéball outlines in the background */
	.bg-deco {
		position: fixed;
		inset: 0;
		z-index: -1;
		overflow: hidden;
		pointer-events: none;
		color: rgba(var(--accent-rgb), 0.18);
	}
	.ball {
		position: absolute;
	}
	.bg-deco :global(circle),
	.bg-deco :global(path) {
		vector-effect: non-scaling-stroke;
	}
	.ball-left {
		left: -45vh;
		top: 50%;
		width: 90vh;
		height: 90vh;
		transform: translateY(-50%);
	}
	.ball-right {
		right: -45vh;
		top: 50%;
		width: 90vh;
		height: 90vh;
		transform: translateY(-50%);
	}
	.ball-top {
		left: 50%;
		top: 5%;
		width: 74px;
		height: 74px;
		transform: translateX(-50%);
	}
	.ball-bottom {
		left: 50%;
		bottom: 5%;
		width: 74px;
		height: 74px;
		transform: translateX(-50%);
	}

	.topbar {
		position: sticky;
		top: 0;
		z-index: 40;
		background: rgba(14, 15, 20, 0.8);
		backdrop-filter: blur(14px);
		border-bottom: 1px solid rgba(255, 255, 255, 0.09);
	}
	.topbar-inner {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		flex-wrap: wrap;
		max-width: 1640px;
		margin: 0 auto;
		padding: 0.45rem 2.25rem;
	}
	.left {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		flex-wrap: wrap;
	}
	.count {
		padding: 0.3rem 0.75rem;
		border-radius: 999px;
		border: 1px solid rgba(var(--accent-rgb), 0.45);
		background: rgba(var(--accent-rgb), 0.14);
		color: #d1f6ef;
		font-size: 0.86rem;
		font-weight: 700;
		letter-spacing: 0.01em;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.trim {
		width: 34px;
		height: 34px;
		border-radius: calc(10px * var(--sq, 1));
		border: 1px solid rgba(var(--accent-rgb), 0.35);
		background: rgba(var(--accent-rgb), 0.12);
		color: #d1f6ef;
		cursor: pointer;
		font-size: 0.95rem;
	}
	.trim:hover:not(:disabled) {
		background: rgba(var(--accent-rgb), 0.22);
	}
	/* armed = one more click actually trims */
	.trim.armed {
		width: auto;
		padding: 0 0.75rem;
		border-color: #f0c85a;
		background: rgba(240, 200, 90, 0.2);
		color: #f3d9a8;
		font-size: 0.78rem;
		font-weight: 700;
		white-space: nowrap;
	}
	.trim.armed:hover:not(:disabled) {
		background: rgba(240, 200, 90, 0.32);
	}
	.trim:disabled {
		opacity: 0.3;
		cursor: default;
		border-color: rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.04);
	}
	.menu {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		flex-wrap: wrap;
	}
	.save {
		font-size: 0.78rem;
		color: #8de0b0;
		opacity: 0;
		transition: opacity 0.2s;
	}
	.save.on {
		opacity: 1;
	}
	.holo {
		padding: 0.5rem 0.9rem;
		border-radius: calc(12px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.12);
		background: rgba(255, 255, 255, 0.04);
		color: #d8d2f0;
		cursor: pointer;
		font-size: 0.85rem;
	}
	/* games live behind one pastel aqua trigger, so new ones just get a line in GAMES */
	.games {
		position: relative;
	}
	.holo.game {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		line-height: 1;
		border-color: rgba(var(--accent-rgb), 0.5);
		background: rgba(var(--accent-rgb), 0.16);
		color: #d1f6ef;
		font-weight: 600;
	}
	.holo.game:hover,
	.holo.game.on {
		background: rgba(var(--accent-rgb), 0.28);
		border-color: var(--accent);
	}
	.caret {
		font-size: 0.7rem;
		opacity: 0.7;
		transition: transform 0.15s;
	}
	.caret.up {
		transform: rotate(180deg);
	}
	.gmenu {
		position: absolute;
		top: calc(100% + 0.4rem);
		right: 0;
		z-index: 50;
		min-width: 210px;
		display: flex;
		flex-direction: column;
		gap: 0.15rem;
		padding: 0.35rem;
		border-radius: calc(12px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.14);
		background: #1b1c23;
		box-shadow: 0 22px 48px rgba(0, 0, 0, 0.6);
	}
	/* bridges the gap to the trigger, so the pointer never falls through it */
	.gmenu::before {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		top: -0.4rem;
		height: 0.4rem;
	}
	.gitem {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		width: 100%;
		padding: 0.5rem 0.65rem;
		border: 0;
		border-radius: calc(9px * var(--sq, 1));
		background: none;
		color: #d8d2f0;
		font-size: 0.86rem;
		text-align: left;
		text-decoration: none;
		cursor: pointer;
		white-space: nowrap;
	}
	.gitem span {
		font-size: 1rem;
		line-height: 1;
	}
	.gitem:hover {
		background: rgba(var(--accent-rgb), 0.2);
		color: #d1f6ef;
	}
	.holo.on {
		background: rgba(var(--accent-rgb), 0.18);
		border-color: var(--accent);
		color: #d1f6ef;
	}
	.edit {
		padding: 0.5rem 0.9rem;
		border-radius: calc(12px * var(--sq, 1));
		border: 1px solid rgba(var(--accent-rgb), 0.35);
		background: rgba(var(--accent-rgb), 0.12);
		color: #d1f6ef;
		cursor: pointer;
		font-size: 0.85rem;
	}
	.edit:hover {
		background: rgba(var(--accent-rgb), 0.22);
		border-color: var(--accent);
	}
	.views {
		display: flex;
		gap: 4px;
		padding: 3px;
		border-radius: calc(10px * var(--sq, 1));
		background: rgba(255, 255, 255, 0.05);
		border: 1px solid rgba(255, 255, 255, 0.08);
	}
	.views button {
		padding: 0.4rem 0.8rem;
		border-radius: calc(7px * var(--sq, 1));
		border: 0;
		background: transparent;
		color: #b9b3d4;
		cursor: pointer;
		font-size: 0.82rem;
	}
	.views button.active {
		background: var(--accent);
		color: var(--on-accent);
	}

	.app {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 340px;
		gap: 2rem;
		align-items: start;
		max-width: 1640px;
		margin: 0 auto;
		padding: 1rem 2.25rem 1rem;
	}
	.stage {
		min-width: 0;
		position: relative;
		isolation: isolate;
	}
	.stage::before {
		content: '';
		position: absolute;
		left: 50%;
		top: 8%;
		width: 78%;
		height: 82%;
		transform: translateX(-50%);
		background: radial-gradient(closest-side, rgba(var(--accent-rgb), 0.16), transparent 70%);
		filter: blur(50px);
		z-index: 0;
		pointer-events: none;
	}
	.stage :global(.binder) {
		position: relative;
		z-index: 1;
	}
	.sidebar {
		position: sticky;
		top: 3.75rem;
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
	}
	@media (max-width: 900px) {
		.topbar-inner {
			padding: 0.7rem 1.25rem;
		}
		.app {
			grid-template-columns: 1fr;
			padding: 1.5rem 1.25rem 3rem;
		}
		.sidebar {
			position: static;
		}
	}

	/* Phone: the bar becomes two rows that scroll sideways instead of wrapping
	   into five, and the page switch goes away because the binder is always
	   one page here. */
	@media (max-width: 700px) {
		.topbar {
			background: rgba(14, 15, 20, 0.97);
			backdrop-filter: none;
		}
		.topbar-inner {
			display: grid;
			gap: 0.35rem;
			padding: 0.4rem 0 0.45rem;
			padding-top: calc(0.4rem + env(safe-area-inset-top));
		}
		.left,
		.menu {
			flex-wrap: nowrap;
			gap: 0.4rem;
			min-width: 0;
			padding: 0 0.6rem;
			overflow-x: auto;
			scrollbar-width: none;
		}
		.left::-webkit-scrollbar,
		.menu::-webkit-scrollbar {
			display: none;
		}
		.left > :global(*),
		.menu > * {
			flex: none;
		}
		.views {
			display: none;
		}
		/* the page counter leads, otherwise it sits off-screen behind Share */
		.count {
			order: -1;
		}
		.save {
			order: 9;
		}
		.holo,
		.edit {
			padding: 0.5rem 0.75rem;
		}
		.games {
			position: static;
		}
		/* a sheet from the bottom edge, where the thumb already is */
		.gmenu {
			position: fixed;
			top: auto;
			left: 0.6rem;
			right: 0.6rem;
			bottom: calc(0.6rem + env(safe-area-inset-bottom));
			z-index: 70;
			padding: 0.5rem;
		}
		.gmenu::before {
			display: none;
		}
		.gitem {
			padding: 0.8rem 0.75rem;
			font-size: 0.95rem;
		}
		.app {
			gap: 1rem;
			padding: 0.6rem 0.6rem calc(5.5rem + env(safe-area-inset-bottom));
		}
		.stage::before {
			display: none;
		}
	}
</style>
