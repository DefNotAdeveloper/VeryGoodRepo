// Builds static/rarity.json: one checked rarity label for every card that two
// independent sources agree on (TCGdex and the pokemon-tcg-data repository).
//
//   node scripts/build-rarity.mjs
//
// It also runs by itself before every build ("prebuild" in package.json), so
// each deploy ships a fresh table. It must never be the reason a deploy fails:
// any error, or a result that looks too small, leaves the committed file alone
// and exits cleanly.
//
// Why it exists. The app reads rarities live from TCGdex, and that goes wrong in
// three ways: a brand new set is filled in gradually, so anything read in its
// first days is early data; older eras are filed under a handful of coarse
// labels (every gold star is a plain "Rare"); and gallery subsets carry no hint
// that they are gallery cards at all.
//
// Only cards both sources agree on, or that match an explicit rule below, are
// written. Anything else is left out on purpose, so the app keeps using the live
// TCGdex value for it instead of freezing a guess.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const OUT = join(dirname(dirname(fileURLToPath(import.meta.url))), 'static', 'rarity.json');
const TD = 'https://api.tcgdex.net/v2/en/';
const PT = 'https://raw.githubusercontent.com/PokemonTCG/pokemon-tcg-data/master/';

async function get(url) {
	for (let attempt = 0; ; attempt++) {
		try {
			const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
			if (!res.ok) throw new Error(res.status + ' ' + url);
			return await res.json();
		} catch (e) {
			if (attempt >= 2) throw e;
			await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
		}
	}
}

// runs the jobs a few at a time, keeping the order of the results
async function all(items, job, width = 8) {
	const out = new Array(items.length);
	let next = 0;
	await Promise.all(
		Array.from({ length: width }, async () => {
			while (next < items.length) {
				const i = next++;
				out[i] = await job(items[i]);
			}
		})
	);
	return out;
}

const num = (n) => String(n).replace(/^0+(?=\d)/, '').toUpperCase();
const norm = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/é/g, 'e').replace(/[^a-z0-9]/g, '');

// the same rarity under the two spellings the sources use
const SAME = {
	'rare holo': 'holo rare',
	'rare holo v': 'holo rare v',
	'rare holo vmax': 'holo rare vmax',
	'rare holo vstar': 'holo rare vstar',
	'rare ultra': 'ultra rare',
	'rare secret': 'secret rare',
	'rare shiny': 'shiny rare',
	'rare ace': 'ace spec rare'
};
const key = (r) => {
	const k = (r ?? '').toLowerCase().replace(/_/g, ' ').trim();
	return SAME[k] ?? k;
};

// TCGdex label too coarse -> the finer one the second source carries.
// "tcgdex label|second source label" -> label the app shows
const FINER = {
	'Rare|rare holo ex': 'Rare Holo EX',
	'Ultra Rare|rare holo ex': 'Rare Holo EX',
	'Rare|rare holo gx': 'Rare Holo GX',
	'Ultra Rare|rare holo gx': 'Rare Holo GX',
	'Rare|rare prism star': 'Rare Prism Star',
	'Rare|rare holo star': 'Rare Holo Star',
	'Rare|rare shining': 'Rare Shining',
	'Ultra Rare|rare shining': 'Rare Shining',
	'Ultra Rare|rare break': 'Rare BREAK',
	'Rare|ace spec rare': 'ACE SPEC Rare',
	'Rare|secret rare': 'Secret Rare',
	'Ultra Rare|secret rare': 'Secret Rare',
	'Rare|ultra rare': 'Ultra Rare',
	'Rare|holo rare': 'Holo Rare',
	'Ultra Rare|holo rare': 'Holo Rare',
	'Holo Rare VMAX|holo rare': 'Holo Rare',
	'Ultra Rare|holo rare v': 'Holo Rare V',
	'Ultra Rare|holo rare vmax': 'Holo Rare VMAX',
	'Ultra Rare|holo rare vstar': 'Holo Rare VSTAR',
	'Secret Rare|rare rainbow': 'Rainbow Rare',
	'Shiny rare|rare shiny gx': 'Shiny rare GX',
	'Shiny rare|ultra rare': 'Ultra Rare',
	'None|promo': 'Promo',
	'Common|promo': 'Promo',
	'Rare|promo': 'Promo',
	'Uncommon|promo': 'Promo',
	'Ultra Rare|promo': 'Promo',
	'None|common': 'Common',
	'None|uncommon': 'Uncommon'
};

// gallery subsets: every card is a gallery card, whatever the base label says
const GALLERY = { tg: 'Trainer Gallery', gg: 'Galarian Gallery' };
const GALLERY_KIND = {
	'trainer gallery rare holo': 'Holo Rare',
	'holo rare': 'Holo Rare',
	'holo rare v': 'Holo Rare V',
	'holo rare vmax': 'Holo Rare VMAX',
	'holo rare vstar': 'Holo Rare VSTAR',
	'ultra rare': 'Ultra Rare',
	'secret rare': 'Secret Rare'
};

async function build() {
	const rarities = await get(TD + 'rarities');
	const td = new Map();
	const lists = await all(rarities, (r) => get(TD + 'rarities/' + encodeURIComponent(r)));
	lists.forEach((d, i) => d.cards.forEach((c) => td.set(c.id, rarities[i])));

	const [sets, psets] = await Promise.all([get(TD + 'sets'), get(PT + 'sets/en.json')]);
	const pids = new Set(psets.map((p) => p.id));
	const pnames = new Map(psets.map((p) => [norm(p.name), p.id]));
	const ref = (sid, name) => {
		const short = sid.replace(/^([a-z]+)0(\d)/, '$1$2');
		for (const g of [sid, short, sid.replace('.5', 'pt5'), short.replace('.5', 'pt5')])
			if (pids.has(g)) return g;
		return pnames.get(norm(name));
	};

	const loaded = await all(sets, async (s) => {
		const cards = (await get(TD + 'sets/' + encodeURIComponent(s.id))).cards ?? [];
		const pid = ref(s.id, s.name);
		const other = pid ? await get(PT + 'cards/en/' + pid + '.json') : [];
		return { sid: s.id, cards, other: new Map(other.map((c) => [num(c.number), c])) };
	});

	const out = {};
	const stats = {};
	const bump = (k) => (stats[k] = (stats[k] ?? 0) + 1);
	for (const { sid, cards, other } of loaded) {
		const gallery = Object.entries(GALLERY).find(([k]) => sid.endsWith(k))?.[1];
		const labels = {};
		for (const c of cards) {
			const a = td.get(c.id);
			const p = other.get(num(c.localId));
			if (!a || !p || norm(p.name) !== norm(c.name)) {
				bump('no second source');
				continue;
			}
			const b = key(p.rarity);
			let label;
			if (gallery && GALLERY_KIND[b]) {
				label = gallery + ' ' + GALLERY_KIND[b];
				bump('gallery');
			} else if (key(a) === b) {
				label = a;
				bump('both agree');
			} else if (FINER[a + '|' + b]) {
				label = FINER[a + '|' + b];
				bump('finer label');
			} else {
				bump('sources disagree, left to live data');
				continue;
			}
			if (label === 'Rare Holo') label = 'Holo Rare';
			(labels[label] ??= []).push(c.id.slice(sid.length + 1));
		}
		const names = Object.keys(labels).sort();
		if (names.length) out[sid] = Object.fromEntries(names.map((k) => [k, labels[k].join(',')]));
	}
	return { out, stats };
}

const count = (sets) =>
	Object.values(sets ?? {}).reduce(
		(n, s) => n + Object.values(s).reduce((m, list) => m + list.split(',').length, 0),
		0
	);

try {
	const { out, stats } = await build();
	const fresh = count(out);
	const old = existsSync(OUT) ? count(JSON.parse(readFileSync(OUT, 'utf8')).sets) : 0;
	// a source that answered with half its data must not wipe a good table
	if (fresh < old * 0.95) {
		console.log(`rarity: got ${fresh} cards, the current file has ${old}; keeping the current file`);
	} else {
		writeFileSync(OUT, JSON.stringify({ v: 1, sets: out }));
		console.log(`rarity: ${fresh} cards in ${Object.keys(out).length} sets (was ${old})`, stats);
	}
} catch (e) {
	console.log('rarity: not refreshed, keeping the current file:', e?.message ?? e);
}
