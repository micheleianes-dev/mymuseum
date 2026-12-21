#!/usr/bin/env python3
"""Genera le pagine di anteprima m/<slug>/index.html (immagine in evidenza per i link condivisi).
I musei di serie vengono letti da index.html; quelli online da Supabase (solo colonne pubbliche)."""
import html, json, os, re, shutil, sys, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = 'https://museoon.com'
SB = 'https://lbengyhgfgtykjycwbck.supabase.co'
KEY = 'sb_publishable_wGjyNCoSlq0UVkK3qEPrMg_RXiXQHpM'
BISL = {'angelico': 'beato-angelico', 'modigliani': 'amedeo-modigliani', 'tizvec': 'tiziano-vecellio', 'renoir': 'renoir',
        's11': '11-settembre', 'tiziano': 'tiziano-venezia', 'patagonia': 'patagonia'}
PFX = SB + '/storage/v1/object/public/museum-images/'

def esc(s): return html.escape(s or '', quote=True)
def clip(s, n):
    s = re.sub(r'\s+', ' ', s or '').strip()
    return s if len(s) <= n else s[:n - 1].rsplit(' ', 1)[0] + '…'

def page(slug, title, desc, img):
    url = f'{BASE}/m/{slug}/'
    t = esc(title) + ' — Museoon'
    d = esc(clip(desc, 190) or 'Un museo in 3D da visitare su Museoon.')
    return f'''<!doctype html>
<html lang="it"><head><meta charset="utf-8">
<title>{t}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="{d}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Museoon">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{t}">
<meta name="twitter:description" content="{d}">
<meta name="twitter:image" content="{esc(img)}">
<script>location.replace('/#/{slug}')</script>
<noscript><meta http-equiv="refresh" content="0;url=/#/{slug}"></noscript>
</head><body><p><a href="/#/{slug}">Apri il museo «{esc(title)}»</a></p></body></html>
'''

def builtin():
    src = open(os.path.join(ROOT, 'index.html'), encoding='utf8').read()
    out = []
    for m in re.finditer(r"\{k:'visit=(\w+)',t:'((?:[^'\\]|\\.)*)'.*?img:'([^']*)',d:'((?:[^'\\]|\\.)*)'", src):
        k, t, img, d = m.groups()
        un = lambda s: s.replace("\\'", "'")
        if k in BISL:
            out.append((BISL[k], un(t), un(d), f'{BASE}/{img}'))
    return out

def cloud():
    try:
        req = urllib.request.Request(SB + '/rest/v1/museums?select=slug,title,subtitle,thumb&slug=not.is.null&order=updated_at.desc&limit=1000',
                                     headers={'apikey': KEY})
        rows = json.load(urllib.request.urlopen(req, timeout=30))
    except Exception as e:
        print('Supabase non raggiungibile:', e, file=sys.stderr)
        return None
    out = []
    for r in rows:
        s = r.get('slug') or ''
        if not re.fullmatch(r'[a-z0-9-]{1,80}', s): continue
        th = r.get('thumb') if isinstance(r.get('thumb'), str) else ''
        out.append((s, r.get('title') or s, r.get('subtitle') or '', th if th.startswith(PFX) else f'{BASE}/img/og.jpg'))
    return out

def main():
    items = {s: (t, d, i) for s, t, d, i in builtin()}
    online = cloud()
    d_out = os.path.join(ROOT, 'm')
    if online is None:
        # senza rete mantiene le pagine già generate dei musei online
        keep = True
    else:
        keep = False
        for s, t, d, i in online:
            items.setdefault(s, (t, d, i))
    os.makedirs(d_out, exist_ok=True)
    for s, (t, d, i) in items.items():
        os.makedirs(os.path.join(d_out, s), exist_ok=True)
        open(os.path.join(d_out, s, 'index.html'), 'w', encoding='utf8').write(page(s, t, d, i))
    if not keep:
        for n in os.listdir(d_out):
            if n not in items and os.path.isdir(os.path.join(d_out, n)):
                shutil.rmtree(os.path.join(d_out, n))
    print(len(items), 'pagine')

main()
