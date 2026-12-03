<script lang="ts">
	import { store } from '$lib/binderStore.svelte';
	import BinderPage from './BinderPage.svelte';
	import BlackHole from './BlackHole.svelte';
	import MilkyWay from './MilkyWay.svelte';

	const isSpread = $derived(store.view === 'spread');
	const left = $derived(store.binder.sides[store.index]);
	const right = $derived(isSpread ? store.binder.sides[store.index + 1] : undefined);

	// shift each channel of a hex colour, keeping the original gradient shape
	function shade(hex: string, amt: number): string {
		const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
		if (!m) return hex;
		const n = parseInt(m[1], 16);
		const clamp = (v: number) => Math.max(0, Math.min(255, v));
		const r = clamp(((n >> 16) & 255) + amt);
		const g = clamp(((n >> 8) & 255) + amt);
		const b = clamp((n & 255) + amt);
		return `#${((1 << 24) | (r << 16) | (g << 8) | b).toString(16).slice(1)}`;
	}

	const spreadStyle = $derived.by(() => {
		const parts: string[] = [];
		if (store.binder.inside) {
			// rebuild the same gradient from the picked colour (lighter top, darker bottom)
			const c = store.binder.inside;
			parts.push(`--b-inside:linear-gradient(160deg, ${shade(c, 15)}, ${shade(c, -15)})`);
			// page behind the cards: a darker shade, so cards stand out and depth remains
			parts.push(`--b-page:linear-gradient(160deg, ${shade(c, -30)}, ${shade(c, -60)})`);
		}
		if (store.binder.outline) parts.push(`--b-outline:${store.binder.outline}`);
		return parts.join(';');
	});
</script>

<div class="binder">
	<div class="side">
		<a class="skybtn" href="/sky" title="UNIVERSE" aria-label="UNIVERSE">
			<BlackHole size={30} />
		</a>
		<a class="skybtn" href="/solar" title="SOLAR SYSTEM" aria-label="SOLAR SYSTEM">
			<MilkyWay size={30} />
		</a>
		<button
			class="nav"
			onclick={() => store.prev()}
			disabled={!store.canPrev}
			aria-label="Previous page">‹</button
		>
	</div>

	{#key store.index}
		<div class="spread" class:single={!isSpread} class:paired={!!right} style={spreadStyle}>
			{#if left}<div class="half"><BinderPage side={left} /></div>{/if}
			{#if right}<div class="half"><BinderPage side={right} /></div>{/if}
		</div>
	{/key}

	<button class="nav" onclick={() => store.nextOrAdd()} aria-label="Next page (adds one at the end)"
		>›</button
	>

	<p class="touchhint">
		{store.picked
			? 'Now tap the pocket it should go to. Tap it again to cancel.'
			: 'Tap a card to zoom, move or remove it.'}
	</p>
</div>

<style>
	.binder {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		width: 100%;
	}
	.spread {
		position: relative;
		display: flex;
		align-items: flex-start;
		justify-content: center;
		gap: 1.75rem;
		flex: 1;
		min-width: 0;
		/* height-driven: fill the viewport height, capped by available width -> as big as fits with no scroll */
		max-width: min(100%, max(300px, calc((100dvh - 150px) * 1.5 + 76px)));
		padding: 1.5rem;
		border-radius: calc(24px * var(--sq, 1));
		background:
			linear-gradient(180deg, rgba(255, 255, 255, 0.05), transparent 20%),
			var(--b-inside, linear-gradient(160deg, #121319, #0a0b0e));
		border: 1px solid var(--b-outline, rgba(255, 255, 255, 0.08));
		box-shadow:
			0 45px 100px rgba(0, 0, 0, 0.6),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
		/* subtle flash + fade whenever the page changes */
		animation: page-flash 0.22s ease-out;
	}
	.half {
		width: calc((100% - 1.75rem) / 2);
		min-width: 0;
	}
	.spread.single {
		max-width: min(100%, max(220px, calc((100dvh - 150px) * 0.75 + 48px)));
		margin: 0 auto;
	}
	.spread.single .half {
		width: 100%;
	}
	/* binder rings only when two pages are shown */
	.spread.paired::before {
		content: '';
		position: absolute;
		left: 50%;
		top: 5%;
		bottom: 5%;
		width: 16px;
		transform: translateX(-50%);
		z-index: 5;
		background: repeating-linear-gradient(
			to bottom,
			rgba(255, 255, 255, 0.25) 0 7px,
			transparent 7px 26px
		);
		border-radius: calc(8px * var(--sq, 1));
		opacity: 0.5;
		pointer-events: none;
	}

	@keyframes page-flash {
		0% {
			opacity: 0.5;
			filter: brightness(1.45);
		}
		100% {
			opacity: 1;
			filter: brightness(1);
		}
	}

	/* the left gutter carries the sky button on top and the page arrow below it */
	.side {
		flex: none;
		align-self: stretch;
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		width: 44px;
	}
	.side .nav {
		width: 100%;
		flex: 1;
		align-self: auto;
	}
	.skybtn {
		flex: none;
		height: 44px;
		display: grid;
		place-items: center;
		border-radius: calc(14px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.1);
		background: radial-gradient(circle at 50% 45%, #100a24, #06040f 70%);
		text-decoration: none;
		transition: border-color 0.2s;
	}
	.skybtn:hover {
		border-color: rgba(255, 175, 95, 0.7);
	}

	/* tall, elongated side buttons */
	.nav {
		flex: none;
		align-self: stretch;
		width: 56px;
		border: 1px solid rgba(255, 255, 255, 0.1);
		border-radius: calc(16px * var(--sq, 1));
		font-size: 2rem;
		line-height: 1;
		color: #fff;
		background: rgba(255, 255, 255, 0.04);
		cursor: pointer;
		transition:
			background 0.2s,
			border-color 0.2s;
	}
	.nav:hover:not(:disabled) {
		background: rgba(var(--accent-rgb), 0.16);
		border-color: var(--accent);
	}
	.nav:disabled {
		opacity: 0.25;
		cursor: default;
	}

	/* only where there is no mouse to drag with */
	.touchhint {
		display: none;
		flex-basis: 100%;
		margin: 0;
		text-align: center;
		font-size: 0.78rem;
		color: #9a96b4;
	}
	@media (hover: none) {
		.binder {
			flex-wrap: wrap;
		}
		.touchhint {
			display: block;
		}
	}

	/* Phone: the page takes the full width and the arrows move underneath it,
	   instead of two tall bars squeezing it from both sides. */
	@media (max-width: 700px) {
		.binder {
			display: grid;
			grid-template-columns: 1fr 1fr;
			grid-template-areas:
				'page page'
				'side next'
				'hint hint';
			gap: 0.5rem;
		}
		.spread,
		.spread.single {
			grid-area: page;
			max-width: min(100%, max(220px, calc((100dvh - 250px) * 0.75 + 20px)));
			width: 100%;
			margin: 0 auto;
			gap: 0.6rem;
			padding: 0.6rem;
			box-shadow:
				0 18px 40px rgba(0, 0, 0, 0.5),
				inset 0 1px 0 rgba(255, 255, 255, 0.08);
		}
		.side {
			grid-area: side;
			flex-direction: row;
			width: auto;
			gap: 0.4rem;
		}
		.skybtn {
			width: 46px;
			height: 46px;
		}
		.side .nav,
		.binder > .nav {
			height: 46px;
			font-size: 1.6rem;
		}
		.binder > .nav {
			grid-area: next;
			width: auto;
		}
		.touchhint {
			grid-area: hint;
		}
	}
</style>
