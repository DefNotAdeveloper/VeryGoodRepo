// Pack simulation. TCGdex knows every card's rarity and which variants exist,
// which is everything needed to build a real booster; what it cannot tell us is
// how often each one shows up, because The Pokemon Company has never published
// pull rates for anything. Every number below is therefore a community figure,
// and they are all gathered here so they stay easy to argue with.

import type { PokemonCard } from './types';

export interface Variants {
	normal: boolean;
	reverse: boolean;
	holo: boolean;
}

export interface PoolCard extends PokemonCard {
	rarity: string;
	tier: number;
	variants: Variants;
	price?: number; // cardmarket trend, in EUR, at the time the set was read
	priceUnit?: string;
}

export interface PackCard extends PoolCard {
	slot: number;
	asReverse: boolean;
	hit: boolean;
}

export type ModelKey = 'pocket' | 'modern' | 'classic';

export interface OpenedPack {
	cards: PackCard[];
	god: boolean;
	model: ModelKey;
	setId: string;
}

// 0 filler, 6 chase. Every rarity TCGdex reports is mapped, across all eras and
// both games, so an unknown set still produces a sane pack instead of crashing.
export const TIERS: Record<string, number> = {
	None: 0,
	Common: 0,
	'One Diamond': 0,

	Uncommon: 1,
	'Two Diamond': 1,

	Rare: 2,
	'Rare Holo': 2,
	'Holo Rare': 2,
	'Three Diamond': 2,
	Promo: 2,
	'Classic Collection': 2,

	'Double rare': 3,
	'Ultra Rare': 3,
	'Holo Rare V': 3,
	'Holo Rare VMAX': 3,
	'Holo Rare VSTAR': 3,
	'Rare Holo LV.X': 3,
	'Rare PRIME': 3,
	LEGEND: 3,
	'Four Diamond': 3,
	'ACE SPEC Rare': 3,
	'Amazing Rare': 3,
	'Radiant Rare': 3,
	'Full Art Trainer': 3,

	'Illustration rare': 4,
	'One Star': 4,
	'Shiny rare': 4,
	'Shiny rare V': 4,
	'Shiny rare VMAX': 4,
	'Black White Rare': 4,
	'One Shiny': 4,

	'Special illustration rare': 5,
	'Two Star': 5,
	'Shiny Ultra Rare': 5,
	'Secret Rare': 5,
	'Two Shiny': 5,

	'Hyper rare': 6,
	'Mega Hyper Rare': 6,
	Crown: 6,
	'Three Star': 6,

	// labels from static/rarity.json, finer than what TCGdex files them under
	'Rare Holo EX': 3,
	'Rare Holo GX': 3,
	'Rare BREAK': 3,
	'Rare Prism Star': 3,
	'Rare Shining': 4,
	'Rare Holo Star': 5,
	'Rainbow Rare': 5,
	'Shiny rare GX': 5,

	// 30th Celebration and Mega Evolution. Nobody has published pull rates, so
	// these are placed by what the cards trade for.
	'Pikachu Rare': 2,
	'Mega Attack Rare': 5,
	'Futuristic Rare': 5,
	'RGB Rare': 6
};

// A label nobody has mapped yet still has to land somewhere sensible, because
// every new era invents a few. The words in the name are a far better guess
// than a flat "rare".
const GUESS: [RegExp, number][] = [
	[/hyper|crown|gold|rgb/i, 6],
	[/special illustration|secret|rainbow|shiny ultra/i, 5],
	[/illustration|shiny|shining|gallery/i, 4],
	[/ultra|double|full art|vmax|vstar|\b(v|ex|gx)\b|ace spec|prime|break|legend|radiant|amazing|prism/i, 3],
	[/uncommon/i, 1],
	[/common/i, 0]
];

export function tierOf(rarity?: string): number {
	if (!rarity) return 0;
	const known = TIERS[rarity];
	if (known !== undefined) return known;
	// gallery subsets: character art, then full art, then the gold ones
	const gallery = /^(Trainer|Galarian) Gallery (.+)$/.exec(rarity);
	if (gallery) return gallery[2] === 'Holo Rare' ? 4 : gallery[2] === 'Secret Rare' ? 6 : 5;
	for (const [test, tier] of GUESS) if (test.test(rarity)) return tier;
	return 2;
}

// Old sets do not name their holos. TCGdex files every Base Set rare as plain
// "Rare" and only the variants flag separates Charizard from Ninetales, so for
// classic sets the holo flag is what makes a card a hit. Modern sets print a
// holo variant of almost everything, so there the flag means nothing.
export function tierFor(rarity: string | undefined, variants: Variants, model: ModelKey): number {
	const base = tierOf(rarity);
	if (model === 'classic' && variants.holo) return Math.max(base, 3);
	return base;
}

export const TIER_NAMES = [
	'Common',
	'Uncommon',
	'Rare',
	'Ultra',
	'Illustration',
	'Special',
	'Chase'
];

// The symbol printed in the corner of the real card. Physical sets use a circle,
// a diamond and a star; Pocket counts diamonds and stars instead, and tops out
// at a crown. Anything unmapped falls back to its tier.
const SYMBOLS: Record<string, string> = {
	Common: '●',
	None: '●',
	Uncommon: '◆',
	Rare: '★',
	'Rare Holo': '★',
	'Holo Rare': '★',
	Promo: '★',
	'Classic Collection': '★',
	'Double rare': '★★',
	'Ultra Rare': '★★',
	'Holo Rare V': '★★',
	'Holo Rare VMAX': '★★',
	'Holo Rare VSTAR': '★★',
	'Rare Holo LV.X': '★★',
	'Rare PRIME': '★★',
	LEGEND: '★★',
	'ACE SPEC Rare': '★★',
	'Amazing Rare': '★★',
	'Radiant Rare': '★★',
	'Full Art Trainer': '★★',
	'Illustration rare': '★★',
	'Shiny rare': '★★',
	'Shiny rare V': '★★',
	'Shiny rare VMAX': '★★',
	'Black White Rare': '★★',
	'Special illustration rare': '★★★',
	'Shiny Ultra Rare': '★★★',
	'Secret Rare': '★★★',
	'Hyper rare': '★★★',
	'Mega Hyper Rare': '★★★',

	'One Diamond': '◆',
	'Two Diamond': '◆◆',
	'Three Diamond': '◆◆◆',
	'Four Diamond': '◆◆◆◆',
	'One Star': '★',
	'Two Star': '★★',
	'Three Star': '★★★',
	'One Shiny': '✦',
	'Two Shiny': '✦✦',
	Crown: '♛'
};

// What to print under a card. "Reverse holo" only ever describes a common,
// uncommon or rare; a hit keeps its own rarity even if an old pull was saved
// with the reverse flag.
export function rarityLabel(rarity: string | null | undefined, reverse: boolean, tier: number): string {
	return reverse && tier <= 2 ? 'Reverse holo' : (rarity ?? '');
}

export function raritySymbol(rarity?: string): string {
	if (!rarity) return '●';
	const hit = SYMBOLS[rarity];
	if (hit) return hit;
	const t = tierOf(rarity);
	return t <= 0 ? '●' : t === 1 ? '◆' : '★'.repeat(Math.min(3, t - 1));
}

export const TIER_COLORS = [
	'#8a83ad',
	'#6fd3a8',
	'#5aa9e6',
	'#c07bff',
	'#ff8ad1',
	'#ffb454',
	'#ffe066'
];

// TCG Pocket set ids look like A1, A1a, A2b, B1, B2a, P-A. Everything else is
// physical. The B series was missing here, so those sets were opened as ten
// card physical packs with Pocket rarities nobody had weights for.
const POCKET = /^([AB]\d+[a-z]?|P-[AB])$/;

export function modelFor(setId: string, releaseDate?: string): ModelKey {
	if (POCKET.test(setId)) return 'pocket';
	// Scarlet & Violet onward uses the 4/3/2/1 configuration
	const year = releaseDate ? Number(releaseDate.slice(0, 4)) : 0;
	if (setId.startsWith('sv') || year >= 2023) return 'modern';
	return 'classic';
}

type Weights = Record<string, number>;

// Pocket rates are datamined and each column sums to exactly 100, which is a
// good sign they are the real table rather than someone guessing.
const POCKET_SLOT4: Weights = {
	'Two Diamond': 90,
	'Three Diamond': 5,
	'Four Diamond': 1.666,
	'One Star': 2.572,
	'Two Star': 0.5,
	'Three Star': 0.222,
	Crown: 0.04
};
const POCKET_SLOT5: Weights = {
	'Two Diamond': 60,
	'Three Diamond': 20,
	'Four Diamond': 6.664,
	'One Star': 10.288,
	'Two Star': 2,
	'Three Star': 0.888,
	Crown: 0.16
};

// Physical rates are community aggregates and genuinely differ set to set
// (Temporal Forces was far harsher than average), so treat these as a baseline.
const MODERN_HIT: Weights = {
	'Double rare': 13.54,
	'Ultra Rare': 6.0,
	'ACE SPEC Rare': 4.0,
	'Hyper rare': 1.85,
	Rare: 74.61
};

// Base Set era: one rare per pack, holo in roughly one pack in three.
const CLASSIC_HOLO_CHANCE = 1 / 3;

// Illustration rares land in the second reverse slot, not the hit slot.
const MODERN_REVERSE2: Weights = {
	'Illustration rare': 7.52,
	'Special illustration rare': 3.01,
	__reverse: 89.47
};

export const GOD_CHANCE: Record<ModelKey, number> = {
	pocket: 0.0005,
	modern: 0.003,
	classic: 0.001
};

export interface PackConfig {
	model: ModelKey;
	size: number;
	godChance: number;
}

// How many cards a real booster of the set holds, where it is not the usual
// ten. Read off the TCGplayer product text of each booster ("contains 11 cards"
// and so on). Base Set has no count in its listing and goes with its reprint,
// Base Set 2. The two 30th sets come out of the same six card booster, and so
// did Celebrations and its Classic Collection. The nine cards of the EX series
// are from Bulbapedia's booster pack article, which gives it for the e-Card
// series "through the entirety of the EX Series".
const SIZES: Record<string, number> = {
	base1: 11,
	base2: 11,
	base3: 11,
	base4: 11,
	base5: 11,
	gym1: 11,
	gym2: 11,
	neo1: 11,
	neo2: 11,
	neo3: 11,
	neo4: 11,
	lc: 11,
	ecard1: 9,
	ecard2: 9,
	ecard3: 9,
	ex1: 9,
	ex2: 9,
	ex3: 9,
	ex4: 9,
	ex5: 9,
	ex6: 9,
	ex7: 9,
	ex8: 9,
	ex9: 9,
	ex10: 9,
	ex11: 9,
	ex12: 9,
	ex13: 9,
	ex14: 9,
	ex15: 9,
	ex16: 9,
	dc1: 7,
	det1: 4,
	cel25: 4,
	cel25cc: 4,
	'30th': 6,
	'30th-c': 6
};

export function configFor(model: ModelKey, setId = ''): PackConfig {
	if (model === 'pocket') return { model, size: 5, godChance: GOD_CHANCE.pocket };
	const size = SIZES[setId] ?? 10;
	if (model === 'modern') return { model, size, godChance: GOD_CHANCE.modern };
	return { model, size, godChance: GOD_CHANCE.classic };
}

function pickWeighted(w: Weights): string {
	const total = Object.values(w).reduce((a, b) => a + b, 0);
	let r = Math.random() * total;
	for (const [k, v] of Object.entries(w)) {
		r -= v;
		if (r <= 0) return k;
	}
	return Object.keys(w)[0];
}

// The weight tables only name the usual rarities, and a card whose rarity is
// not named there could never be drawn at all: shiny rares in Paldean Fates,
// the Pikachu and RGB rares of the 30th set, the shiny tiers in Pocket, old
// cards filed under "None", anything a future set invents. Those are filed with
// the named rarity of the same tier, so they share its slot. Every tier has a
// name in every model, which is what guarantees no card is left out.
const NAMED: Record<ModelKey, Set<string>> = {
	modern: new Set([
		'Common',
		'Uncommon',
		'Rare',
		'Double rare',
		'Ultra Rare',
		'ACE SPEC Rare',
		'Hyper rare',
		'Illustration rare',
		'Special illustration rare'
	]),
	pocket: new Set([
		'One Diamond',
		'Two Diamond',
		'Three Diamond',
		'Four Diamond',
		'One Star',
		'Two Star',
		'Three Star',
		'Crown'
	]),
	// the classic rare slot goes by tier and holo flag, never by name
	classic: new Set(['Common', 'Uncommon'])
};
const BUCKET: Record<ModelKey, string[]> = {
	modern: [
		'Common',
		'Uncommon',
		'Rare',
		'Double rare',
		'Illustration rare',
		'Special illustration rare',
		'Hyper rare'
	],
	pocket: [
		'One Diamond',
		'Two Diamond',
		'Three Diamond',
		'Four Diamond',
		'One Star',
		'Two Star',
		'Three Star'
	],
	classic: ['Common', 'Uncommon']
};

function byRarity(pool: PoolCard[], model: ModelKey): Record<string, PoolCard[]> {
	const out: Record<string, PoolCard[]> = {};
	for (const c of pool) {
		const key = NAMED[model].has(c.rarity) ? c.rarity : (BUCKET[model][c.tier] ?? c.rarity);
		if (!out[key]) out[key] = [];
		out[key].push(c);
	}
	return out;
}

function one<T>(list: T[]): T | null {
	return list.length ? list[Math.floor(Math.random() * list.length)] : null;
}

// A real booster never contains the same card twice, so every draw skips what is
// already in the pack. Tiny sets can run out of candidates, and there the filter
// is dropped rather than returning nothing.
function fresh(list: PoolCard[], used: Set<string>): PoolCard[] {
	const left = list.filter((c) => !used.has(c.id));
	return left.length ? left : list;
}

// Falls back down the rarity ladder rather than returning nothing, because
// plenty of sets do not contain every rarity the weight table mentions. A tier
// whose cards are all in the pack already is skipped instead of handing one of
// them out twice: Crown Zenith has a single secret rare, and two slots landing
// on it used to put the same Pikachu in the pack twice.
function drawRarity(
	groups: Record<string, PoolCard[]>,
	want: string,
	pool: PoolCard[],
	used: Set<string>
): PoolCard | null {
	const free = (list: PoolCard[]) => one(list.filter((c) => !used.has(c.id)));
	const exact = free(groups[want] ?? []);
	if (exact) return exact;
	const target = tierOf(want);
	for (let t = target; t >= 0; t--) {
		const hit = free(pool.filter((c) => c.tier === t));
		if (hit) return hit;
	}
	return free(pool) ?? one(pool);
}

function drawTier(pool: PoolCard[], min: number, used: Set<string>): PoolCard | null {
	const cands = pool.filter((c) => c.tier >= min);
	const free = (list: PoolCard[]) => one(list.filter((c) => !used.has(c.id)));
	return free(cands) ?? free(pool.filter((c) => c.tier >= min - 1)) ?? one(fresh(pool, used));
}

export function buildPack(pool: PoolCard[], setId: string, model: ModelKey): OpenedPack {
	const cfg = configFor(model, setId);
	const groups = byRarity(pool, model);
	const god = Math.random() < cfg.godChance;
	const picked: { card: PoolCard; asReverse: boolean }[] = [];
	const used = new Set<string>();

	const take = (c: PoolCard | null, asReverse = false) => {
		if (!c) return;
		picked.push({ card: c, asReverse });
		used.add(c.id);
	};

	if (god) {
		// Pocket god packs are one star and above; physical ones are "all hits",
		// which in practice means ultra and above.
		const min = model === 'pocket' ? 4 : 3;
		for (let i = 0; i < cfg.size; i++) take(drawTier(pool, min, used));
	} else if (model === 'pocket') {
		for (let i = 0; i < 3; i++) take(drawRarity(groups, 'One Diamond', pool, used));
		take(drawRarity(groups, pickWeighted(POCKET_SLOT4), pool, used));
		take(drawRarity(groups, pickWeighted(POCKET_SLOT5), pool, used));
	} else if (model === 'modern' && cfg.size < 10) {
		// A short pack: ordinary cards, then the same two deciding slots a full
		// pack ends on. Every 30th Celebration booster holds exactly one Pikachu
		// rare, so that card has a slot of its own and stays out of the others.
		const pika = pool.filter((c) => c.rarity === 'Pikachu Rare');
		const rest = pika.length ? pool.filter((c) => c.rarity !== 'Pikachu Rare') : pool;
		const g = pika.length ? byRarity(rest, model) : groups;
		const plain = cfg.size - 2 - (pika.length ? 1 : 0);
		for (let i = 0; i < plain; i++) take(drawRarity(g, 'Common', rest, used));
		if (pika.length) take(one(pika));
		const second = pickWeighted(MODERN_REVERSE2);
		take(drawRarity(g, second === '__reverse' ? 'Rare' : second, rest, used));
		take(drawRarity(g, pickWeighted(MODERN_HIT), rest, used));
	} else if (model === 'modern') {
		for (let i = 0; i < 4; i++) take(drawRarity(groups, 'Common', pool, used));
		for (let i = 0; i < 3; i++) take(drawRarity(groups, 'Uncommon', pool, used));

		// A promo set has only a handful of cards with a reverse print, and once
		// those are in the pack the slot takes any other card instead of a repeat.
		const reversible = pool.filter((c) => c.variants.reverse);
		// A set with no reverse prints at all (the 30th set) used to fill these
		// two slots from the whole pool and call the result a reverse holo, which
		// handed out its rarest cards far too often and under the wrong label.
		// Without a reverse print to give, the slot is one more ordinary card.
		const reverse = () => {
			const hit = one(reversible.filter((c) => !used.has(c.id)));
			if (hit) return take(hit, true);
			for (let t = 0; t <= 6; t++) {
				const plain = one(pool.filter((c) => c.tier === t && !used.has(c.id)));
				if (plain) return take(plain);
			}
			take(one(pool));
		};
		reverse();

		const second = pickWeighted(MODERN_REVERSE2);
		if (second === '__reverse') reverse();
		else take(drawRarity(groups, second, pool, used));

		take(drawRarity(groups, pickWeighted(MODERN_HIT), pool, used));
	} else {
		// One rare, up to three uncommons, commons for the rest: 7/3/1 in an eleven
		// card Base Set pack. From Legendary Collection on every booster also held
		// one reverse holo, which is read off the cards themselves: a set whose
		// cards have reverse prints gets the slot. Nine card packs (e-Card and EX)
		// made room for it with two uncommons instead of three.
		const reversible = pool.filter((c) => c.variants.reverse);
		const rev = reversible.length ? 1 : 0;
		const unc = rev && cfg.size === 9 ? 2 : Math.max(0, Math.min(3, cfg.size - 1 - rev));
		for (let i = 0; i < cfg.size - 1 - rev - unc; i++) take(drawRarity(groups, 'Common', pool, used));
		for (let i = 0; i < unc; i++) take(drawRarity(groups, 'Uncommon', pool, used));
		if (rev) {
			const hit = one(reversible.filter((c) => !used.has(c.id)));
			if (hit) take(hit, true);
			else take(one(fresh(pool, used)));
		}
		// one rare per pack, holo roughly every third pack, which is what people
		// remember from opening Base Set
		const holos = pool.filter((c) => c.variants.holo);
		const plain = pool.filter((c) => !c.variants.holo && c.tier >= 2);
		const wantHolo = holos.length > 0 && Math.random() < CLASSIC_HOLO_CHANCE;
		const from = wantHolo ? holos : plain.length ? plain : holos;
		take(one(from.filter((c) => !used.has(c.id))) ?? one(fresh(pool, used)));
	}

	const cards: PackCard[] = picked.map((p, i) => ({
		...p.card,
		slot: i,
		asReverse: p.asReverse,
		hit: p.card.tier >= 3
	}));

	return { cards, god, model, setId };
}
