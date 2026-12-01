"""İngilizce–Türkçe sözlük: FreeDict eng-tur (açık lisans) indirilir ve JSON'a çevrilir.

Bir kez çalıştırılır:  python pipeline/dictionary.py
Sonuç: data/dict_en_tr.json  ->  {"display": [["gösterme", "teşhir"], ["göstermek", ...]], ...}
(her iç liste bir anlam grubu)
"""
import io
import json
import re
import sys
import tarfile
import urllib.request
import xml.etree.ElementTree as ET

from config import DICT_FILE, DATA_DIR

URL = "https://download.freedict.org/dictionaries/eng-tur/0.3/freedict-eng-tur-0.3.src.tar.xz"
NS = "{http://www.tei-c.org/ns/1.0}"
MAX_SENSES = 5
MAX_TRANS = 5


TAG_RE = re.compile(r"\((?:[^()]{1,12}\.)[^()]{0,10}\)\s*")  # (matb.), (k. dili), (huk.)


EN_FUNCTION = {"the", "of", "with", "to", "into", "for", "by", "on", "one's", "oneself", "someone",
               "something", "from", "out", "up", "off", "away", "an", "is", "be", "at", "it", "and"}


def looks_english(q: str) -> bool:
    """'istisnasız with the exception of hariç' gibi İngilizce deyim içeren çevirileri ayıkla."""
    from wordfreq import zipf_frequency
    words = re.findall(r"[a-zçğıöşü']+", q.lower())
    if sum(w in EN_FUNCTION for w in words) >= 1 and len(words) >= 3:
        return True
    run = 0
    for w in words:
        if zipf_frequency(w, "en") >= 3.0 and zipf_frequency(w, "tr") < 2.5 and not set(w) & set("çğıöşü"):
            run += 1
            if run >= 2:
                return True
        else:
            run = 0
    return False


def clean(q: str) -> str:
    q = TAG_RE.sub("", q.strip())
    # "iri harflerle teşhir etmek. make a display gösteriş yapmak." -> ilk cümle
    q = re.split(r"\.\s", q, maxsplit=1)[0]
    q = q.strip(" .;,")
    if not (0 < len(q) <= 60) or looks_english(q):
        return ""
    return q


def build_from_tei(data: bytes) -> dict:
    out = {}
    for _, el in ET.iterparse(io.BytesIO(data), events=("end",)):
        if el.tag != NS + "entry":
            continue
        orth = el.find(f"{NS}form/{NS}orth")
        if orth is None or not orth.text:
            el.clear()
            continue
        # "easy (1)" -> easy ; "center,centre" -> center + centre ; "color, ing colour" -> color
        keys = [re.sub(r"\s*\(\d+\)\s*$", "", k).strip()
                for k in orth.text.lower().split(",")]
        keys = [k for k in keys if k and re.fullmatch(r"[a-z][a-z' -]*", k) and len(k.split()) <= 3]
        senses = []
        for sense in el.iter(NS + "sense"):
            trans = []
            for qt in sense.iter(NS + "quote"):
                c = clean(qt.text or "")
                if c and c not in trans:
                    trans.append(c)
            if trans:
                senses.append(trans[:MAX_TRANS])
        if senses:
            for word in keys:
                out.setdefault(word, []).extend(senses)
                out[word] = out[word][:MAX_SENSES]
        el.clear()
    return out


def download() -> bytes:
    archive = DATA_DIR / "freedict-eng-tur.tar.xz"
    if archive.exists():
        raw = archive.read_bytes()
    else:
        print("FreeDict eng-tur indiriliyor...", file=sys.stderr)
        req = urllib.request.Request(URL, headers={"User-Agent": "yds-kelime/1.0"})
        raw = urllib.request.urlopen(req, timeout=120).read()
        archive.write_bytes(raw)
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:xz") as tar:
        for m in tar.getmembers():
            if m.name.endswith(".tei") and m.isfile():
                return tar.extractfile(m).read()
    raise RuntimeError("TEI dosyası bulunamadı")


def load() -> dict:
    if not DICT_FILE.exists():
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        d = build_from_tei(download())
        DICT_FILE.write_text(json.dumps(d, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
        print(f"Sözlük hazır: {len(d)} kelime -> {DICT_FILE}", file=sys.stderr)
    return json.loads(DICT_FILE.read_text(encoding="utf-8"))


BRIT = [("isation", "ization"), ("ise", "ize"), ("ising", "izing"), ("yse", "yze"), ("our", "or"),
        ("ourite", "orite"), ("tre", "ter"), ("ogue", "og"), ("ence", "ense"), ("lled", "led"),
        ("lling", "ling"), ("ller", "ler"), ("fulfil", "fulfill"), ("ageing", "aging"), ("aemia", "emia"),
        ("oeuvre", "euver"), ("practise", "practice")]


def spelling_variants(w: str):
    """İngiliz yazımı -> Amerikan yazımı adayları."""
    out = []
    for br, am in BRIT:
        if br in w:
            out.append(w.replace(br, am))
    return out


def lookup(d: dict, lemma: str, forms=()):
    hit = _lookup(d, lemma, forms)
    if hit:
        return hit
    for v in spelling_variants(lemma):
        hit = _lookup(d, v, ())
        if hit:
            return hit
    # -ing / -ed biçimleri: testing -> test, improved -> improve, damaging -> damage
    for suf in ("ing", "ed"):
        if lemma.endswith(suf) and len(lemma) > len(suf) + 2:
            base = lemma[: -len(suf)]
            for cand in (base, base + "e", base[:-1] if len(base) > 2 and base[-1] == base[-2] else None):
                if cand:
                    hit = _lookup(d, cand, ()) or next((d[v] for v in spelling_variants(cand) if v in d), None)
                    if hit:
                        return [[f"{cand} → " + ", ".join(hit[0][:3])]]
    # -ally zarflar: dramatically -> dramatic, genetically -> genetic
    if lemma.endswith("ally") and lemma[:-4] in d:
        return [[t + " (şekilde)" for t in d[lemma[:-4]][0][:3]]]
    # Kişi isimleri: researcher -> research, manufacturer -> manufacture, psychologist -> psychology
    for suf, reps, note in (("er", ("", "e"), "yapan kişi"), ("ist", ("y", ""), "uzman / -cı"),
                            ("ian", ("y", "e"), "uzman / -cı")):
        if lemma.endswith(suf) and len(lemma) > len(suf) + 3:
            base = lemma[: -len(suf)]
            for r in reps:
                cand = base + r
                hit = d.get(cand) or next((d[v] for v in spelling_variants(cand) if v in d), None)
                if hit:
                    return [[f"{cand} → " + ", ".join(hit[0][:3]) + f" ({note})"]]
    return None


def _lookup(d: dict, lemma: str, forms=()):
    if lemma in d:
        return d[lemma]
    for f in forms:
        if f in d:
            return d[f]
    if lemma.endswith("ly"):  # zarf -> sıfat anlamı
        base = lemma[:-2]
        for cand in (base, base + "e", base[:-1] + "y" if base.endswith("i") else None,
                     base + "le" if base.endswith("b") else None):
            if cand and cand in d:
                return [[t + " (şekilde)" for t in d[cand][0][:3]]]
    # Türetilmiş isimler: deterioration -> deteriorate, adjustment -> adjust, awareness -> aware
    for suf, reps in (("ation", ("ate", "e", "")), ("ition", ("ite", "")), ("ion", ("e", "")),
                      ("ment", ("",)), ("ness", ("", "y")), ("ity", ("", "e")), ("ance", ("", "e")),
                      ("ence", ("ent",)), ("al", ("", "e"))):
        if lemma.endswith(suf) and len(lemma) > len(suf) + 3:
            base = lemma[: -len(suf)]
            for r in reps:
                cand = base[:-1] + "y" if (r == "y" and base.endswith("i")) else base + r
                if cand in d:
                    return [[f"{cand} → " + ", ".join(d[cand][0][:3])]]
    return None


if __name__ == "__main__":
    d = load()
    for w in ("display", "exception", "deterioration", "notably", "tremendous"):
        print(w, lookup(d, w))
