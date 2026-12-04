// Checked rarity labels, baked into static/rarity.json by scripts/build-rarity.py.
//
// The live TCGdex value is not safe to show on its own: a new set is filled in
// over its first days, older eras are filed under a few coarse labels, and
// anything read early used to stay cached or saved for good. A card listed here
// has been confirmed by a second source, so its label wins everywhere, including
// over what an old pull stored. A card not listed keeps the live value.

let table: Map<string, string> | null = null;
let job: Promise<void> | null = null;

export function loadRarity(): Promise<void> {
	if (table) return Promise.resolve();
	if (!job) {
		job = fetch('/rarity.json')
			.then((r) => (r.ok ? r.json() : null))
			.then((d: { sets?: Record<string, Record<string, string>> } | null) => {
				const next = new Map<string, string>();
				for (const [setId, labels] of Object.entries(d?.sets ?? {}))
					for (const [label, list] of Object.entries(labels))
						for (const n of list.split(',')) next.set(`${setId}-${n}`, label);
				table = next;
			})
			.catch(() => {
				table = new Map();
			});
	}
	return job;
}

export function fixRarity(id: string | undefined, live?: string | null): string | undefined {
	return (id && table?.get(id)) || live || undefined;
}
