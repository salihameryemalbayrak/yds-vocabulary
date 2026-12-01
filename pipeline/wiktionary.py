"""Yedek sözlük: kaikki.org Wiktionary Türkçe girdilerinden ters (İngilizce -> Türkçe) indeks.

Türkçe girdiler İngilizce açıklamalarla gelir: keşfetmek -> "to explore, discover".
Bunu tersine çevirip explore -> [keşfetmek, ...] yaparız. 460 MB'lık dosya diske kaydedilmez,
indirilirken satır satır işlenir. Sonuç: data/dict_wikt_en_tr.json
"""
import json
import re
import sys
import urllib.request
from collections import defaultdict

from wordfreq import zipf_frequency

from config import DATA_DIR

URL = "https://kaikki.org/dictionary/Turkish/kaikki.org-dictionary-Turkish.jsonl"
OUT = DATA_DIR / "dict_wikt_en_tr.json"
POS_TR = {"verb": "fiil", "noun": "isim", "adj": "sıfat", "adv": "zarf"}
SKIP_TAGS = {"obsolete", "archaic", "dialectal", "rare", "slang", "vulgar", "proscribed"}
MAX_PER_WORD = 6


def gloss_terms(gloss: str):
    """'to explore, discover (something)' -> [('explore', True), ('discover', False)]"""
    g = re.sub(r"\([^)]*\)", "", gloss)
    parts = [p.strip() for p in re.split(r"[;,]", g)]
    parts = [p for p in parts if p]
    out = []
    for i, p in enumerate(parts):
        p = re.sub(r"^(to|a|an|the)\s+", "", p.lower()).strip(" .")
        if re.fullmatch(r"[a-z][a-z' -]*", p) and 1 <= len(p.split()) <= 3:
            out.append((p, len(parts) == 1))
    return out


def build():
    index = defaultdict(dict)  # en -> {tr: score}
    req = urllib.request.Request(URL, headers={"User-Agent": "yds-kelime/1.0"})
    n = 0
    with urllib.request.urlopen(req, timeout=300) as resp:
        for raw in resp:
            n += 1
            if n % 50000 == 0:
                print(f"  {n} girdi okundu...", file=sys.stderr)
            e = json.loads(raw)
            if e.get("lang_code") != "tr" or e.get("pos") not in POS_TR:
                continue
            tr = e.get("word", "").strip()
            if not tr or " " in tr and len(tr.split()) > 3:
                continue
            if any(t.get("tags") and "form-of" in t.get("tags", []) for t in e.get("senses", [])):
                continue
            base = zipf_frequency(tr.split()[0].lower(), "tr")
            for si, sense in enumerate(e.get("senses", [])):
                if SKIP_TAGS & set(sense.get("tags", [])):
                    continue
                for gloss in sense.get("glosses", [])[:1]:
                    for en, exact in gloss_terms(gloss):
                        # Skor: Türkçe kelimenin yaygınlığı + açıklamanın tek kelime olması + ilk anlam olması
                        score = base + (1.5 if exact else 0) + (0.5 if si == 0 else 0)
                        label = tr
                        if index[en].get(label, -1) < score:
                            index[en][label] = score
    out = {}
    for en, trs in index.items():
        best = sorted(trs.items(), key=lambda kv: -kv[1])[:MAX_PER_WORD]
        out[en] = [t for t, _ in best]
    OUT.write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    print(f"Wiktionary yedek sözlüğü: {len(out)} İngilizce kelime -> {OUT}", file=sys.stderr)
    return out


def load():
    if not OUT.exists():
        return build()
    return json.loads(OUT.read_text(encoding="utf-8"))


if __name__ == "__main__":
    d = load()
    for w in ("crucial", "explore", "relationship", "behavior", "sophisticated", "ask", "advantage"):
        print(w, d.get(w))
