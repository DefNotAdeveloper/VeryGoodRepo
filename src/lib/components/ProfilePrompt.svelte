<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { cloud } from '$lib/cloud.svelte';

	let name = $state('');

	function submit(e: Event) {
		e.preventDefault();
		if (name.trim()) cloud.setProfile(name);
	}
</script>

<div class="backdrop" transition:fade={{ duration: 160 }}>
	<form class="dialog" transition:scale={{ duration: 200, start: 0.94 }} onsubmit={submit}>
		<h2>What is your name?</h2>
		<p>No password, just a name to label your saves and binders.</p>
		<!-- svelte-ignore a11y_autofocus -->
		<input bind:value={name} placeholder="Name" autofocus />
		<button type="submit" disabled={!name.trim()}>Continue</button>
	</form>
</div>

<style>
	.backdrop {
		position: fixed;
		inset: 0;
		z-index: 60;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 1.5rem;
		background: rgba(6, 4, 16, 0.8);
		backdrop-filter: blur(6px);
	}
	.dialog {
		width: min(360px, 100%);
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		padding: 2rem;
		border-radius: calc(16px * var(--sq, 1));
		background: linear-gradient(150deg, #23242e, #16171d);
		box-shadow: 0 40px 90px rgba(0, 0, 0, 0.6);
		color: #ece9f7;
		text-align: center;
	}
	h2 {
		margin: 0;
		font-size: 1.3rem;
		font-weight: 800;
	}
	p {
		margin: 0;
		font-size: 0.85rem;
		opacity: 0.7;
		line-height: 1.5;
	}
	input {
		padding: 0.7rem 0.85rem;
		border-radius: calc(10px * var(--sq, 1));
		border: 1px solid rgba(255, 255, 255, 0.15);
		background: rgba(0, 0, 0, 0.25);
		color: #fff;
		font-size: 0.95rem;
		text-align: center;
	}
	input:focus {
		outline: none;
		border-color: var(--accent);
	}
	button {
		padding: 0.7rem;
		border-radius: calc(10px * var(--sq, 1));
		border: 0;
		background: var(--accent);
		color: var(--on-accent);
		font-weight: 600;
		font-size: 0.95rem;
		cursor: pointer;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
