"""İki sözlükten gelen Türkçe karşılıkları puanlayıp sırala.

Puan: sözcük türü uyumu + iki sözlükte de geçme + Türkçede yaygınlık + sözlükteki sıra.
Çıktı: [[ana anlamlar (en fazla 4)], [diğer anlamlar (en fazla 4)]]  (ikinci grup boş olabilir)
"""
import re

from wordfreq import zipf_frequency

VERB_END = re.compile(r"(mek|mak)$")
BAD = re.compile(r"[\"“”:;()\[\]0-9!?/]|\b[A-Z][a-z]+ [a-z]+$|\b(to|ing|of|the|a|an|in|on|with)\b")


def _is_verb(t: str) -> bool:
    return bool(VERB_END.search(t))


def _verbify(t: str) -> str:
    """İsim-fiil -> mastar: 'artma' -> 'artmak', 'büyüme' -> 'büyümek'."""
    if re.search(r"(ma|me)$", t) and not _is_verb(t):
        return t + "k"
    return t


def _ok(t: str) -> bool:
    t = t.strip()
    return 2 < len(t) <= 30 and len(t.split()) <= 4 and not BAD.search(t)


def _common(t: str) -> float:
    words = t.lower().split()
    # Çok kelimeli ifadelerde en nadir kelime belirleyici; "etmek/olmak" gibi yardımcılar hariç
    content = [w for w in words if w not in ("etmek", "olmak", "vermek", "yapmak", "bir")] or words
    return min(zipf_frequency(w, "tr") for w in content)


def rank(pos: str, fd, wk):
    """pos: 'verb'|'noun'|'adj'|'adv'; fd: FreeDict grupları [[..],[..]] ya da None; wk: Wiktionary [[..]] ya da None."""
    groups = (fd or []) + (wk or [])
    # Kök yedeğinden gelen açıklamalar ("deteriorate → bozulmak") olduğu gibi kalsın
    if any("→" in t for g in groups for t in g):
        return [groups[0]] if groups else []
    verb = pos == "verb"
    cands = {}

    def add(t, source, order):
        t = t.strip()
        if not _ok(t):
            return
        if verb:
            t = _verbify(t)
        c = cands.setdefault(t, {"fd": False, "wk": False, "order": 99})
        c[source] = True
        c["order"] = min(c["order"], order)

    for gi, g in enumerate(fd or []):
        for ti, t in enumerate(g):
            add(t, "fd", gi + ti * 0.1)
    for ti, t in enumerate((wk or [[]])[0]):
        add(t, "wk", ti)

    def score(item):
        t, c = item
        s = 0.0
        if verb:
            s += 3 if _is_verb(t) else -2
        elif _is_verb(t):
            s -= 3
        if c["fd"] and c["wk"]:
            s += 3
        elif c["fd"]:
            s += 1
        s -= min(c["order"], 6) * 0.7            # sözlükteki sıra: ana ölçüt
        z = _common(t)
        if z < 2.0:                              # çok nadir / eski kelime (inkişaf, tekâmül)
            s -= 1.5
        elif z > 6.0 and len(t) <= 4:            # aşırı genel kısa kelime (ben, bi, el)
            s -= 2
        if t[:1].isupper():                      # özel isim / Latince ad
            s -= 2
        return s

    ranked = [t for t, _ in sorted(cands.items(), key=lambda kv: -score(kv))]
    if not ranked:  # hepsi elendiyse sözlükteki ilk grubu olduğu gibi kullan
        first = (fd or wk or [[]])[0]
        return [first[:4]] if first else []
    main, rest = ranked[:4], ranked[4:8]
    return [main, rest] if rest else [main]
