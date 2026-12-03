"""Fills every hole TCGdex has: card pictures and set logos it lists without art.

TCGdex stays the source of truth. For each card it has no picture for, this
looks in three places, downloads the scan, shrinks it to WebP and stores it in
static/cards/, so the app serves it itself and depends on nobody at runtime:

  1. pokemontcg.io API  - physical sets, also gives a rarity. Flaky, hence the
                          retries and the response cache in scripts/.cache/
  2. scrydex.com pages  - everything pokemontcg.io lacks (trainer kits, newer
                          McDonald's sets, promos). No rarity in the listing.
  3. Limitless CDN      - TCG Pocket, the file name follows from the card id

Output:
  static/fallback.json           index read by src/lib/fallback.ts
  static/cards/<set>/<id>_lg.webp  600 px wide, what a preview shows
  static/cards/<set>/<id>_sm.webp  245 px wide, what a grid shows
  static/cards/_logos/<set>.webp

Run again whenever a new set shows up without art. Files that already exist are
kept, so a second run only fetches what is new:
    python scripts/build-fallback.py
Sets that end up with no picture at all are written into the file as "noArt".
"""
import concurrent.futures as cf, hashlib, io, json, os, re, sys, time
import urllib.error, urllib.parse, urllib.request
from PIL import Image

TCGDEX = 'https://api.tcgdex.net/v2/en'
PTCG = 'https://api.pokemontcg.io/v2'
SX_SITE = 'https://scrydex.com'
SX_IMG = 'https://images.scrydex.com/pokemon'
LIMITLESS = 'https://limitlesstcg.nyc3.cdn.digitaloceanspaces.com/pocket'
UA = {'User-Agent': 'Mozilla/5.0'}
HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = os.path.join(HERE, '..', 'static')
CARDS = os.path.join(STATIC, 'cards')
CACHE = os.path.join(HERE, '.cache')
LG_W, SM_W = 600, 245

def fetch(url, tries=4, pause=1.0):
    err = None
    for i in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=45) as r:
                return r.read()
        except urllib.error.HTTPError as e:
            err = e
            if e.code in (403, 404): return None
        except Exception as e:
            err = e
        time.sleep(pause * (i + 1))
    print('  ! gave up on', url, err, file=sys.stderr)
    return None

def get_json(url, **kw):
    b = fetch(url, **kw)
    try: return json.loads(b) if b else None
    except Exception: return None

def cached(name, make):
    """pokemontcg.io fails a third of the time, so a good answer is kept."""
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, re.sub(r'[^A-Za-z0-9._-]', '_', name) + '.json')
    if os.path.exists(path):
        with open(path, encoding='utf-8') as f: return json.load(f)
    val = make()
    if val is not None:
        with open(path, 'w', encoding='utf-8') as f: json.dump(val, f)
    return val

def norm_name(s):
    s = s.lower().replace('pokémon', 'pokemon').replace('&', 'and')
    s = re.sub(r'\b(the|collection|series)\b', ' ', s)
    return re.sub(r'[^a-z0-9]+', '', s)

def card_name(s):
    s = s.lower().replace('é', 'e').replace('δ', 'delta').replace('★', 'star')
    return re.sub(r'[^a-z0-9]+', '', s)

def same_name(a, b):
    a, b = card_name(a), card_name(b)
    return a == b or (len(a) > 3 and len(b) > 3 and (a in b or b in a))

def norm_num(n):
    n = str(n).strip().upper()
    m = re.match(r'^([A-Z]*)0*(\d+)([A-Z]*)$', n)
    return f'{m.group(1)}{m.group(2)}{m.group(3)}' if m else n

def num_key(c):
    m = re.search(r'\d+', c['number'])
    return (int(m.group()) if m else 0, c['number'])

# TCGdex id -> the id pokemontcg.io and Scrydex share, where names do not match
MANUAL = {
    '30th': 'me55', '30th-c': 'me55c', 'me06': 'me6',
    'sm3.5': 'sm35', 'sm7.5': 'sm75', 'cel25cc': 'cel25c', 'cel25': 'cel25',
    'swsh4.5sv': 'swsh45sv', 'swsh9tg': 'swsh9tg', 'swsh10tg': 'swsh10tg',
    'swsh11tg': 'swsh11tg', 'swsh12tg': 'swsh12tg', 'swsh12.5gg': 'swsh12pt5gg',
    'ecard2': 'ecard2', 'ecard3': 'ecard3', 'sve': 'sve', 'svp': 'svp', 'rc': 'bw11',
    'exu': 'ex10', 'hgssp': 'hsp', 'bog': 'bp', 'ex5.5': 'wb1', 'miscp': 'miscp',
    'mep': 'mep', 'mee': 'mee',
    '2011bw': 'mcd11', '2012bw': 'mcd12', '2014xy': 'mcd14', '2015xy': 'mcd15',
    '2016xy': 'mcd16', '2017sm': 'mcd17', '2018sm': 'mcd18', '2019sm': 'mcd19',
    '2021swsh': 'mcd21', '2022swsh': 'mcd22', '2023sv': 'mcd23', '2024sv': 'mcd24',
    'tk-ex-latia': 'tk1a', 'tk-ex-latio': 'tk1b', 'tk-ex-p': 'tk2a', 'tk-ex-m': 'tk2b',
    'tk-dp-m': 'tk3a', 'tk-dp-l': 'tk3b', 'tk-hs-r': 'tk4a', 'tk-hs-g': 'tk4b',
    'tk-bw-z': 'tk5a', 'tk-bw-e': 'tk5b', 'tk-xy-sy': 'tk6a', 'tk-xy-n': 'tk6b',
    'tk-xy-w': 'tk7a', 'tk-xy-b': 'tk7b', 'tk-xy-latio': 'tk8a', 'tk-xy-latia': 'tk8b',
    'tk-xy-su': 'tk9a', 'tk-xy-p': 'tk9b', 'tk-sm-l': 'tk10a', 'tk-sm-r': 'tk10b',
}
# these live inside a bigger set on the other side and are told apart by number
SLICE = {
    'rc': lambda n: n.upper().startswith('RC'),
    'exu': lambda n: re.fullmatch(r'[A-Z?!]', n.upper()) is not None,
}
GALLERY = re.compile(r'tg$|gg$')
RARITY = {
    'Common': 'Common', 'Uncommon': 'Uncommon', 'Rare': 'Rare', 'Promo': 'Promo',
    'Rare Holo': 'Holo Rare', 'Rare Holo EX': 'Ultra Rare', 'Rare Holo ex': 'Ultra Rare',
    'Rare Holo GX': 'Ultra Rare', 'Rare Holo V': 'Holo Rare V', 'Rare Holo VMAX': 'Holo Rare VMAX',
    'Rare Holo VSTAR': 'Holo Rare VSTAR', 'Rare Holo LV.X': 'Rare Holo LV.X',
    'Rare Holo Star': 'Secret Rare', 'Rare Prime': 'Rare PRIME', 'Rare Prism Star': 'Holo Rare',
    'LEGEND': 'LEGEND', 'Rare BREAK': 'Ultra Rare', 'Rare ACE': 'ACE SPEC Rare',
    'Rare Ultra': 'Ultra Rare', 'Rare Secret': 'Secret Rare', 'Rare Rainbow': 'Secret Rare',
    'Rare Shining': 'Secret Rare', 'Rare Shiny': 'Shiny rare', 'Rare Shiny GX': 'Shiny rare V',
    'Shiny Rare': 'Shiny rare', 'Double Rare': 'Double rare', 'Illustration Rare': 'Illustration rare',
    'Special Illustration Rare': 'Special illustration rare', 'Hyper Rare': 'Hyper rare',
    'Trainer Gallery Rare Holo': 'Illustration rare',
}

def map_rarity(r, tcg_set):
    if not r: return None
    out = RARITY.get(r, r)
    if GALLERY.search(tcg_set):
        # a gallery card is a hit by definition, whatever the printed rarity says
        if out in ('Holo Rare', 'Rare', 'Common', 'Uncommon'): out = 'Illustration rare'
        elif out.startswith('Holo Rare V'): out = 'Ultra Rare'
    return out

def match(missing, pool):
    """Pairs TCGdex cards with a source's cards. A shared number only counts when
    the name agrees too: the classic collections are numbered 1..n on TCGdex but
    keep their original numbers elsewhere, so "4" is a different card on each
    side. Whatever is left is paired by name, in number order when one repeats."""
    idx = {}
    for c in pool: idx.setdefault(norm_num(c['number']), c)
    used, left, pairs = set(), [], []
    for c in missing:
        hit = idx.get(norm_num(c.get('localId', '')))
        if hit and same_name(hit['name'], c['name']) and hit['id'] not in used:
            used.add(hit['id']); pairs.append((c, hit))
        else:
            left.append(c)
    rest = sorted((c for c in pool if c['id'] not in used), key=num_key)
    still = []
    for c in left:
        hit = next((x for x in rest if same_name(x['name'], c['name'])), None)
        if hit: rest.remove(hit); pairs.append((c, hit))
        else: still.append(c)
    return pairs, still

def ptcg_cards(pid):
    def make():
        q = urllib.parse.quote(f'set.id:{pid}')
        for _ in range(6):
            time.sleep(2.2)  # unauthenticated limit is 30 a minute
            r = get_json(f'{PTCG}/cards?q={q}&pageSize=250&select=id,name,number,rarity,images', tries=2, pause=3)
            if r and 'data' in r: return r['data']
        return None
    return cached('ptcg_' + pid, make) or []

def sx_expansions():
    html = (fetch(f'{SX_SITE}/pokemon/expansions') or b'').decode('utf-8', 'ignore')
    return {m.group(2): m.group(0) for m in re.finditer(r'/pokemon/expansions/([a-z0-9-]+)/([a-z0-9.]+)', html)}

def sx_cards(path):
    html = (fetch(SX_SITE + path) or b'').decode('utf-8', 'ignore')
    out, seen = [], set()
    for m in re.finditer(r'data-id="([^"]+)".*?<span class="text-body-12 text-white text-center">([^<]*?) #([^<]+)</span>', html, re.S):
        cid, name, num = m.group(1), m.group(2).replace('&amp;', '&').replace('&#39;', "'").strip(), m.group(3).strip()
        if cid in seen: continue
        seen.add(cid)
        out.append({'id': cid, 'name': name, 'number': num})
    return out

def safe(s): return re.sub(r'[^A-Za-z0-9._-]', '_', s)

PLACEHOLDER = set()

def grab(urls):
    """First url that is a real picture. Scrydex answers 200 with a card back
    for ids it does not have, so the known placeholders are refused."""
    for u in urls:
        b = fetch(u, tries=3)
        if not b or hashlib.sha1(b).hexdigest() in PLACEHOLDER: continue
        try:
            im = Image.open(io.BytesIO(b)); im.load()
            return im
        except Exception:
            continue
    return None

def save(im, path, width, q):
    if im.mode not in ('RGB', 'RGBA'): im = im.convert('RGBA')
    if im.width > width:
        im = im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)
    im.save(path, 'WEBP', quality=q, method=6)

def store_card(job):
    sid, cid, urls = job
    d = os.path.join(CARDS, safe(sid))
    lg, sm = os.path.join(d, safe(cid) + '_lg.webp'), os.path.join(d, safe(cid) + '_sm.webp')
    if os.path.exists(lg) and os.path.exists(sm): return True
    im = grab(urls)
    if im is None: return False
    os.makedirs(d, exist_ok=True)
    save(im, lg, LG_W, 80)
    save(im, sm, SM_W, 78)
    return True

def store_logo(job):
    sid, urls = job
    d = os.path.join(CARDS, '_logos')
    path = os.path.join(d, safe(sid) + '.webp')
    if os.path.exists(path): return True
    im = grab(urls)
    if im is None: return False
    os.makedirs(d, exist_ok=True)
    save(im, path, 420, 86)
    return True

def main():
    for bogus in ('zzzz-999/large', 'zzzz-999/small', 'zzzz-999/medium', 'zzzz-logo/logo'):
        b = fetch(f'{SX_IMG}/{bogus}')
        if b: PLACEHOLDER.add(hashlib.sha1(b).hexdigest())

    sets = get_json(f'{TCGDEX}/sets')
    print(len(sets), 'TCGdex sets')
    with cf.ThreadPoolExecutor(12) as ex:
        details = list(ex.map(lambda s: get_json(f"{TCGDEX}/sets/{urllib.parse.quote(s['id'])}"), sets))

    def ptcg_list():
        for _ in range(6):
            d = get_json(f'{PTCG}/sets?pageSize=250&select=id,name,images', tries=3, pause=3)
            if d and d.get('data'): return d['data']
        return None
    ptcg_sets = cached('ptcg_sets', ptcg_list) or []
    p_by_id = {s['id']: s for s in ptcg_sets}
    p_by_name = {}
    for s in ptcg_sets: p_by_name.setdefault(norm_name(s['name']), s)
    sx = sx_expansions()
    print(len(ptcg_sets), 'pokemontcg.io sets,', len(sx), 'Scrydex expansions')

    rows, jobs, logos, meta, report = {}, [], [], {}, []
    for s, d in zip(sets, details):
        if not d: continue
        sid = s['id']
        cards = d.get('cards') or []
        missing = [c for c in cards if not c.get('image')]
        serie = (d.get('serie') or {}).get('id')
        need_logo = not d.get('logo')
        if not missing and cards and not need_logo: continue
        if need_logo and serie: meta.setdefault(sid, {})['series'] = serie

        found = []  # (tcgdex id, number, name, rarity, [urls])
        if serie == 'tcgp':
            for c in missing:
                n = c.get('localId', '')
                found.append((c['id'], n, c['name'], None, [f'{LIMITLESS}/{sid}/{sid}_{n}_EN.webp', f'{LIMITLESS}/{sid}/{sid}_{n}_EN_SM.webp']))
        else:
            ps = p_by_id.get(MANUAL.get(sid, '')) or p_by_name.get(norm_name(s['name']))
            other = MANUAL.get(sid) or (ps['id'] if ps else None)
            if need_logo:
                urls = ([ps['images']['logo']] if ps and ps.get('images', {}).get('logo') else [])
                if other: urls.append(f'{SX_IMG}/{other}-logo/logo')
                if urls: logos.append((sid, urls))
            # Only cards TCGdex itself lists are filled, under TCGdex's own id.
            # A set it lists with no cards at all is left alone on purpose:
            # inventing ids for it made duplicates. Radiant Collection is empty
            # as "rc" because TCGdex files those 25 cards under bw11, with art.
            if missing:
                left = missing
                if ps:
                    pc = ptcg_cards(ps['id'])
                    if sid in SLICE: pc = [c for c in pc if SLICE[sid](c['number'])]
                    pairs, left = match(missing, pc)
                    for c, hit in pairs:
                        urls = [hit['images'].get('large'), f"{SX_IMG}/{hit['id']}/large", hit['images'].get('small')]
                        found.append((c['id'], c.get('localId', ''), c['name'], map_rarity(hit.get('rarity'), sid), urls))
                if left and other in sx:
                    sc = sx_cards(sx[other])
                    if sid in SLICE: sc = [c for c in sc if SLICE[sid](c['number'])]
                    pairs, left = match(left, sc)
                    for c, hit in pairs:
                        found.append((c['id'], c.get('localId', ''), c['name'], None, [f"{SX_IMG}/{hit['id']}/large", f"{SX_IMG}/{hit['id']}/medium"]))
        for cid, n, name, rar, urls in found:
            jobs.append((sid, cid, [u for u in urls if u]))
            rows.setdefault(sid, []).append([cid, n, name, rar, f'{safe(sid)}/{safe(cid)}'])
        if missing or not cards:
            report.append([sid, s['name'], len(cards) - len(missing), max(len(cards), len(found))])

    print(len(jobs), 'card pictures to have,', len(logos), 'logos')
    with cf.ThreadPoolExecutor(10) as ex:
        ok = list(ex.map(store_card, jobs))
        logo_ok = list(ex.map(store_logo, logos))
    dead = {(j[0], j[1]) for j, good in zip(jobs, ok) if not good}

    out = {}
    for sid in set(rows) | set(meta) | {l[0] for l in logos}:
        e = dict(meta.get(sid, {}))
        keep = [r for r in rows.get(sid, []) if (sid, r[0]) not in dead]
        if keep: e['cards'] = keep
        if e: out[sid] = e
    for (sid, _), good in zip(logos, logo_ok):
        if good: out.setdefault(sid, {})['logo'] = f'/cards/_logos/{safe(sid)}.webp'

    # sets that still have not one usable picture; the pack picker greys them out
    no_art = sorted(sid for sid, _, have, _ in report if have + len(out.get(sid, {}).get('cards', [])) == 0)
    with open(os.path.join(STATIC, 'fallback.json'), 'w', encoding='utf-8') as f:
        json.dump({'v': 2, 'noArt': no_art, 'sets': dict(sorted(out.items()))}, f, ensure_ascii=False, separators=(',', ':'))

    size = files = 0
    for root, _, names in os.walk(CARDS):
        for n in names:
            files += 1; size += os.path.getsize(os.path.join(root, n))
    total = sum(len(e.get('cards', [])) for e in out.values())
    print(f'\n{total} cards in {len(out)} sets, {files} files, {size / 1e6:.1f} MB in static/cards')
    print('pictures that no source had:', len(dead))
    print('\nset: tcgdex + filled / total')
    none = []
    for sid, name, have, tot in report:
        got = len(out.get(sid, {}).get('cards', []))
        if have + got == 0: none.append(sid)
        if have + got < tot or have == 0:
            print(f'  {sid:14} {have:3} + {got:3} / {tot:3}  {name}')
    print('\nstill no art at all:', sorted(none))
    print('logos:', sum(1 for e in out.values() if e.get('logo')))

main()
