<script lang="ts">
	import type { BinderSide, PlacedItem } from '$lib/types';
	import { store } from '$lib/binderStore.svelte';
	import Card from './Card.svelte';

	let { side }: { side: BinderSide } = $props();

	let hoverKey = $state<string | null>(null);

	const empties = $derived.by(() => {
		const occ = new Set<string>();
		for (const it of side.items) {
			for (let r = it.row; r < it.row + it.rowSpan; r++) {
				for (let c = it.col; c < it.col + it.colSpan; c++) occ.add(`${r}-${c}`);
			}
		}
		const cells: { row: number; col: number }[] = [];
		for (let r = 0; r < 3; r++) {
			for (let c = 0; c < 3; c++) if (!occ.has(`${r}-${c}`)) cells.push({ row: r, col: c });
		}
		return cells;
	});

	// geometry: each pocket is a third of the page in both axes (page is 3:4, so cells ~ card shape)
	function pos(row: number, col: number, rowSpan = 1, colSpan = 1) {
		return `left:${(col * 100) / 3}%; top:${(row * 100) / 3}%; width:${(colSpan * 100) / 3}%; height:${(rowSpan * 100) / 3}%;`;
	}

	function onDragStart(e: DragEvent, item: PlacedItem) {
		store.startDrag(item.id, side.id);
		if (e.dataTransfer) {
			e.dataTransfer.setData('text/plain', item.id);
			e.dataTransfer.effectAllowed = 'move';
		}
	}

	function drop(row: number, col: number) {
		hoverKey = null;
		if (store.searchDrag) store.dropSearchCard(side.id, row, col);
		else store.dropOn(side.id, row, col);
	}

	const touch = typeof matchMedia === 'function' && matchMedia('(hover: none)').matches;

	function place(row: number, col: number) {
		const p = store.picked;
		if (!p) return;
		store.picked = null;
		store.startDrag(p.id, p.sideId);
		store.dropOn(side.id, row, col);
	}

	// One tap always does the obvious thing: a card opens its preview, exactly
	// as a click does. A finger cannot drag, so on touch that preview carries
	// Move and Remove; Move picks the card up and the next tap on a pocket puts
	// it down (swapping if the pocket is taken). Uploaded images have no
	// preview, so a tap picks them up directly and shows their tools.
	function tapItem(item: PlacedItem) {
		const p = store.picked;
		if (touch && p) {
			if (p.id === item.id) store.picked = null;
			else place(item.row, item.col);
			return;
		}
		if (item.card) {
			store.openPreview(item.card);
			if (touch) store.previewItem = { id: item.id, sideId: side.id };
		} else if (touch) {
			store.picked = { id: item.id, sideId: side.id };
		}
	}

	function toggleWide(e: MouseEvent, item: PlacedItem) {
		e.stopPropagation();
		store.setSpan(side.id, item.id, item.rowSpan, item.colSpan === 1 ? 2 : 1);
	}
	function toggleTall(e: MouseEvent, item: PlacedItem) {
		e.stopPropagation();
		store.setSpan(side.id, item.id, item.rowSpan === 1 ? 2 : 1, item.colSpan);
	}
	function toggleFlip(e: MouseEvent, item: PlacedItem) {
		e.stopPropagation();
		store.toggleFlip(side.id, item.id);
	}
	function remove(e: MouseEvent, item: PlacedItem) {
		e.stopPropagation();
		if (store.picked?.id === item.id) store.picked = null;
		store.removeItem(side.id, item.id);
	}
</script>

<div class="page">
	{#each empties as cell (cell.row + '-' + cell.col)}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="cell empty"
			class:hover={hoverKey === cell.row + '-' + cell.col}
			class:target={!!store.picked}
			style={pos(cell.row, cell.col)}
			onclick={() => place(cell.row, cell.col)}
			ondragover={(e) => {
				e.preventDefault();
				hoverKey = cell.row + '-' + cell.col;
			}}
			ondragleave={() => (hoverKey = null)}
			ondrop={(e) => {
				e.preventDefault();
				drop(cell.row, cell.col);
			}}
		></div>
	{/each}

	{#each side.items as item (item.id)}
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div
			class="cell item grabbable"
			class:dragged={store.dragItemId === item.id}
			class:picked={store.picked?.id === item.id}
			style={pos(item.row, item.col, item.rowSpan, item.colSpan)}
			draggable={true}
			ondragstart={(e) => onDragStart(e, item)}
			ondragend={() => store.clearDrag()}
			ondragover={(e) => {
				e.preventDefault();
				hoverKey = item.row + '-' + item.col;
			}}
			ondragleave={() => (hoverKey = null)}
			ondrop={(e) => {
				e.preventDefault();
				drop(item.row, item.col);
			}}
		>
			{#if item.type === 'card' && item.card}
				<button class="tap" onclick={() => tapItem(item)} aria-label={item.card.name}>
					<Card card={item.card} showHolo={store.holoOn} />
				</button>
			{:else if item.type === 'image' && item.imageUrl}
				<img
					class="img"
					class:flip={item.flip}
					src={item.imageUrl}
					alt=""
					draggable="false"
					onclick={() => tapItem(item)}
				/>
			{/if}

			<div class="tools">
				{#if item.type === 'image'}
					<button title="Span 2 pockets wide" onclick={(e) => toggleWide(e, item)}>↔</button>
					<button title="Span 2 pockets tall" onclick={(e) => toggleTall(e, item)}>↕</button>
					<button
						class:on={item.flip}
						title="Mirror horizontally"
						onclick={(e) => toggleFlip(e, item)}>🪞</button
					>
				{/if}
				<button class="del" title="Remove" onclick={(e) => remove(e, item)}>✕</button>
			</div>
		</div>
	{/each}
</div>

<style>
	.page {
		position: relative;
		aspect-ratio: 3 / 4;
		background: var(--b-page, linear-gradient(160deg, #0b0c11, #070809));
		border-radius: calc(12px * var(--sq, 1));
		box-shadow: inset 0 0 45px rgba(0, 0, 0, 0.8);
	}
	.cell {
		position: absolute;
		padding: 0.5rem;
		transition:
			left 0.28s cubic-bezier(0.22, 1, 0.36, 1),
			top 0.28s cubic-bezier(0.22, 1, 0.36, 1);
	}
	.empty::after {
		content: '';
		position: absolute;
		inset: 0.5rem;
		border: 1px dashed rgba(255, 255, 255, 0.16);
		border-radius: calc(8px * var(--sq, 1));
		background: rgba(0, 0, 0, 0.22);
		transition:
			border-color 0.15s,
			background 0.15s;
	}
	.empty.hover::after {
		border-color: rgba(120, 220, 255, 0.85);
		background: rgba(120, 220, 255, 0.12);
	}
	.grabbable {
		cursor: grab;
	}
	.grabbable:active {
		cursor: grabbing;
	}
	.dragged {
		opacity: 0.35;
	}
	.tap {
		display: block;
		width: 100%;
		height: 100%;
		padding: 0;
		margin: 0;
		border: 0;
		background: none;
		cursor: pointer;
	}
	.img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		border-radius: calc(6px * var(--sq, 1));
	}
	.img.flip {
		transform: scaleX(-1);
	}
	.tools {
		position: absolute;
		top: 0.7rem;
		right: 0.7rem;
		display: flex;
		gap: 0.25rem;
		z-index: 3;
		opacity: 0;
		transition: opacity 0.15s ease;
	}
	.cell.item:hover .tools {
		opacity: 1;
	}
	.tools button {
		width: 24px;
		height: 24px;
		border: 0;
		border-radius: calc(6px * var(--sq, 1));
		font-size: 0.85rem;
		line-height: 1;
		color: #fff;
		background: rgba(20, 12, 40, 0.85);
		cursor: pointer;
	}
	.tools button:hover {
		background: rgba(60, 40, 110, 0.95);
	}
	.tools button.on {
		background: rgba(var(--accent-rgb), 0.85);
		color: var(--on-accent);
	}
	.tools .del:hover {
		background: rgba(180, 40, 60, 0.95);
	}

	/* the card tilt claims every touch for itself, which made the binder a
	   dead zone for scrolling; here a vertical swipe scrolls the page again */
	.tap :global(.card) {
		touch-action: pan-y;
	}

	/* a pocket that will take the picked-up card */
	.empty.target::after {
		border-color: rgba(var(--accent-rgb), 0.6);
		background: rgba(var(--accent-rgb), 0.08);
	}
	.cell.picked {
		z-index: 4;
		outline: 2px solid var(--accent);
		outline-offset: -3px;
		border-radius: calc(10px * var(--sq, 1));
	}
	/* hover sticks to the last thing touched, so on touch the tools follow the
	   picked item instead, and get a size a finger can hit */
	@media (hover: none) {
		.cell.item:hover .tools {
			opacity: 0;
			pointer-events: none;
		}
		.cell.item.picked .tools {
			opacity: 1;
			pointer-events: auto;
		}
		.tools button {
			width: 30px;
			height: 30px;
		}
	}
	@media (max-width: 700px) {
		.cell {
			padding: 0.25rem;
		}
		.empty::after {
			inset: 0.25rem;
		}
		.tools {
			top: 0.4rem;
			right: 0.4rem;
		}
	}
</style>
