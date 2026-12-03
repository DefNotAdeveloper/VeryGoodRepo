// TCGdex lists well over a thousand cards without a picture, and dozens of sets
// without a logo. scripts/build-fallback.py finds those pictures elsewhere
// (pokemontcg.io, Scrydex, the Limitless CDN), shrinks them to WebP and puts
// them in static/cards/, with static/fallback.json as the index. So at runtime
// nothing here leaves our own origin: no flaky API, no 1 MB scans, no hotlinks
// that can disappear.

export interface FbCard {
	id: string;
	setId: string;
	number: string;
	name: string;
	rarity?: string;
	small: string;
	large: string;
}

interface FbSet {
	logo?: string;
	series?: string;
	cards: FbCard[];
}

type RawSet = { logo?: string; series?: string; cards?: [string, string, string, string | null, string][] };

let sets: Record<string, FbSet> = {};
let byId = new Map<string, FbCard>();
let noArtIds: Set<string> | null = null;
let promise: Promise<void> | null = null;

// Sets without a single usable picture, as the build script last found them.
// null until the file is in, so the caller can fall back to its own list.
export function noArtSets(): Set<string> | null {
	return noArtIds;
}

// Every image host has its own way of naming the two sizes. These two are the
// only place that knows, so nothing else may patch urls by hand.
export function bigImage(url?: string): string {
	if (!url) return '';
	if (url.endsWith('_sm.webp')) return url.replace(/_sm\.webp$/, '_lg.webp');
	if (url.includes('/low.webp')) return url.replace('/low.webp', '/high.png');
	if (url.endsWith('/small')) return url.slice(0, -5) + 'large';
	if (url.endsWith('_EN_SM.webp')) return url.replace('_EN_SM.webp', '_EN.webp');
	if (url.includes('images.pokemontcg.io') && url.endsWith('.png') && !url.endsWith('_hires.png'))
		return url.replace(/\.png$/, '_hires.png');
	return url;
}

export function smallImage(url?: string): string {
	if (!url) return '';
	if (url.endsWith('_lg.webp')) return url.replace(/_lg\.webp$/, '_sm.webp');
	if (url.includes('/high.png')) return url.replace('/high.png', '/low.webp');
	if (url.includes('/high.webp')) return url.replace('/high.webp', '/low.webp');
	if (url.endsWith('/large')) return url.slice(0, -5) + 'small';
	if (url.endsWith('_EN.webp')) return url.replace('_EN.webp', '_EN_SM.webp');
	if (url.endsWith('_hires.png')) return url.replace('_hires.png', '.png');
	return url;
}

export function loadFallback(): Promise<void> {
	if (!promise) {
		promise = (async () => {
			try {
				const res = await fetch('/fallback.json');
				if (!res.ok) return;
				const raw: { noArt?: string[]; sets: Record<string, RawSet> } = await res.json();
				if (Array.isArray(raw.noArt)) noArtIds = new Set(raw.noArt);
				const out: Record<string, FbSet> = {};
				const idx = new Map<string, FbCard>();
				for (const [setId, s] of Object.entries(raw.sets ?? {})) {
					const cards = (s.cards ?? []).map(([id, number, name, rarity, file]) => {
						const c: FbCard = {
							id,
							setId,
							number,
							name,
							rarity: rarity ?? undefined,
							small: `/cards/${file}_sm.webp`,
							large: `/cards/${file}_lg.webp`
						};
						idx.set(id, c);
						return c;
					});
					out[setId] = { logo: s.logo, series: s.series, cards };
				}
				sets = out;
				byId = idx;
			} catch {
				/* without the file the app is simply back to what TCGdex has */
			}
		})();
	}
	return promise;
}

// all three read whatever is loaded; call loadFallback() first where it matters
export function fbSet(setId: string): FbSet | undefined {
	return sets[setId];
}
export function fbCard(id: string): FbCard | undefined {
	return byId.get(id);
}
export function fbSearch(name: string, limit = 60): FbCard[] {
	const q = name.trim().toLowerCase();
	if (!q) return [];
	const out: FbCard[] = [];
	for (const c of byId.values()) {
		if (c.name.toLowerCase().includes(q)) {
			out.push(c);
			if (out.length >= limit) break;
		}
	}
	return out;
}
