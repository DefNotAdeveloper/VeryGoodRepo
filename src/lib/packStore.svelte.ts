import { loadFallback, fbSet, type FbCard } from './fallback';
import { loadRarity, fixRarity } from './rarity';
import { buildPack, modelFor, tierFor, configFor, type ModelKey, type OpenedPack, type PoolCard } from './packs';

const API = 'https://api.tcgdex.net/v2/en';
// "2": pools cached before the fallback file existed are missing its cards
const LS = 'packpool4:';
// a new set is filled in over its first days, so a pool is not kept for ever
const MAX_AGE = 3 * 24 * 60 * 60 * 1000;
const LS_INDEX = LS + 'index';

try {
	for (const k of Object.keys(localStorage)) if (k.startsWith('packpool:') || k.startsWith('packpool2:') || k.startsWith('packpool3:')) localStorage.removeItem(k);
	// pools that fell out of the index would otherwise sit in storage for good
	const kept: string[] = JSON.parse(localStorage.getItem(LS_INDEX) ?? '[]');
	for (const k of Object.keys(localStorage))
		if (k.startsWith(LS) && k !== LS_INDEX && !kept.includes(k.slice(LS.length))) localStorage.removeItem(k);
} catch {
	/* no storage, nothing to clean */
}
const KEEP = 6; // how many set pools stay cached
const CONC = 14;

type CachedPool = { at: number; model: ModelKey; cards: PoolCard[]; logo?: string; symbol?: string; series?: string };

// A set is 100-300 cards and each one needs its own request for the rarity, so
// this is the slow part: about a second and a half on a good line. It only ever
// happens once per set because the result is parked in localStorage.
function readCache(setId: string): CachedPool | null {
	try {
		const raw = localStorage.getItem(LS + setId);
		const data = raw ? (JSON.parse(raw) as CachedPool) : null;
		return data && Date.now() - (data.at ?? 0) < MAX_AGE ? data : null;
	} catch {
		return null;
	}
}

function writeCache(setId: string, data: CachedPool) {
	try {
		localStorage.setItem(LS + setId, JSON.stringify(data));
		const idx: string[] = JSON.parse(localStorage.getItem(LS_INDEX) ?? '[]');
		const next = [setId, ...idx.filter((s) => s !== setId)];
		for (const old of next.slice(KEEP)) localStorage.removeItem(LS + old);
		localStorage.setItem(LS_INDEX, JSON.stringify(next.slice(0, KEEP)));
	} catch {
		/* quota or private mode: the pool just gets refetched next time */
	}
}

// The first value that is actually a positive number, because zero here means
// "no data for this variant", not "free".
function firstPositive(vals: unknown[]): number | undefined {
	for (const v of vals) if (typeof v === 'number' && v > 0) return v;
	return undefined;
}

class PackStore {
	setId = $state('');
	setName = $state('');
	logo = $state('');
	series = $state('');
	symbol = $state('');
	model = $state<ModelKey>('modern');
	pool = $state<PoolCard[]>([]);

	loading = $state(false);
	done = $state(0);
	total = $state(0);
	error = $state('');

	pack = $state<OpenedPack | null>(null);
	opened = $state(0);
	godCount = $state(0);
	best = $state<PoolCard | null>(null);

	// Real wrappers put a Pokemon from the set on the front, so the chase card of
	// the set stands in for that artwork.
	get hero(): PoolCard | null {
		if (!this.pool.length) return null;
		let best = this.pool[0];
		for (const c of this.pool) if (c.tier > best.tier) best = c;
		return best;
	}

	get size(): number {
		return configFor(this.model, this.setId).size;
	}
	get progress(): number {
		return this.total ? Math.round((this.done / this.total) * 100) : 0;
	}

	async load(setId: string, setName: string) {
		if (this.setId === setId && this.pool.length) return;
		this.setId = setId;
		this.setName = setName;
		this.pack = null;
		this.error = '';

		let cached = readCache(setId);
		// a Pocket set cached before its id was recognised carries the wrong
		// model and the tiers that came out of it, so it is fetched again
		if (cached && modelFor(setId) === 'pocket' && cached.model !== 'pocket') cached = null;
		if (cached?.cards?.length) {
			this.model = cached.model;
			this.pool = cached.cards;
			this.logo = cached.logo ?? '';
			this.series = cached.series ?? '';
			this.symbol = cached.symbol ?? '';
			return;
		}

		this.loading = true;
		this.done = 0;
		this.total = 0;
		try {
			const [head] = await Promise.all([fetch(`${API}/sets/${encodeURIComponent(setId)}`), loadFallback(), loadRarity()]);
			const fb = fbSet(setId);
			if (!head.ok) throw new Error('set ' + head.status);
			const set = await head.json();
			const model = modelFor(setId, set.releaseDate);
			this.model = model;
			// webp is three to five times smaller than the png for the same logo
			this.logo = set.logo ? `${set.logo}.webp` : (fb?.logo ?? '');
			this.series = set.serie?.id ?? '';
			this.symbol = set.symbol ? `${set.symbol}.webp` : '';

			// TCGdex cards that have art, plus the ones whose art comes from the
			// fallback file. Those still go through TCGdex for rarity, variants and
			// price when it knows the card at all.
			const known = new Set<string>((set.cards ?? []).map((c: { id: string }) => c.id));
			const extra = new Map<string, FbCard>();
			for (const c of fb?.cards ?? []) extra.set(c.id, c);
			const ids: string[] = (set.cards ?? [])
				.filter((c: { id: string; image?: string }) => c.image || extra.has(c.id))
				.map((c: { id: string }) => c.id);
			for (const c of extra.values()) if (!known.has(c.id)) ids.push(c.id);
			this.total = ids.length;

			const out: PoolCard[] = [];
			let i = 0;
			const worker = async () => {
				while (i < ids.length) {
					const k = i++;
					try {
						// a card TCGdex has never heard of is built from the fallback alone
						const f = extra.get(ids[k]);
						const r = known.has(ids[k]) ? await fetch(`${API}/cards/${ids[k]}`) : null;
						const c = r?.ok
							? await r.json()
							: f
								? { id: f.id, name: f.name, localId: f.number, variants: { normal: true } }
								: null;
						const image = c?.image ? `${c.image}/low.webp` : f?.small;
						const rarity =
							fixRarity(
								ids[k],
								c?.rarity && c.rarity !== 'None' ? c.rarity : (f?.rarity ?? c?.rarity)
							) ?? 'None';
						if (c) {
							if (image) {
								const variants = {
									normal: !!c.variants?.normal,
									reverse: !!c.variants?.reverse,
									holo: !!c.variants?.holo
								};
								// cardmarket trend is the closest thing to what a card
								// actually changes hands for in Europe. The variant keys
								// are present but set to 0 on plenty of cards, so a plain
								// ?? chain silently prices a 4 euro rare at nothing.
								const cm = c.pricing?.cardmarket;
								const price = firstPositive([
									cm?.['trend-reverse-holo'],
									cm?.['trend-holo'],
									cm?.trend,
									cm?.avg,
									cm?.['avg-holo'],
									cm?.avg7,
									cm?.avg30
								]);

								out.push({
									id: c.id,
									name: c.name,
									number: c.localId,
									set: set.name,
									setId,
									series: set.serie?.id,
									image,
									rarity,
									tier: tierFor(rarity, variants, model),
									variants,
									price,
									priceUnit: cm?.unit ?? 'EUR'
								});
							}
						}
					} catch {
						/* one missing card does not spoil a 250 card pool */
					}
					this.done++;
				}
			};
			await Promise.all(Array.from({ length: CONC }, worker));

			if (!out.length) throw new Error('no cards with images');
			out.sort((a, b) => (a.number ?? '').localeCompare(b.number ?? '', undefined, { numeric: true }));
			this.pool = out;
			writeCache(setId, {
				at: Date.now(),
				model,
				cards: out,
				logo: this.logo,
				symbol: this.symbol,
				series: this.series
			});
		} catch (e) {
			this.error = e instanceof Error ? e.message : 'failed';
			this.pool = [];
		} finally {
			this.loading = false;
		}
	}

	open() {
		if (!this.pool.length) return;
		const p = buildPack(this.pool, this.setId, this.model);
		this.pack = p;
		this.opened++;
		if (p.god) this.godCount++;
		for (const c of p.cards) {
			if (!this.best || c.tier > this.best.tier) this.best = c;
		}
	}

	clear() {
		this.pack = null;
	}
}

export const packs = new PackStore();
