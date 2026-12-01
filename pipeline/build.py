"""Ana komut: PDF'leri (önbellekli) işle, docs/data/words.json üret.

Kullanım:  .venv/bin/python pipeline/build.py
"""
import hashlib
import json
import re
import sys
import time
from collections import Counter, defaultdict

from wordfreq import zipf_frequency

import config as C
from dictionary import load as load_dict, lookup
import wiktionary
from meanings import rank
import pymupdf
from extract import exam_info
from rename import rename_all


def sha256(path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def load_json(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def process_pdf(path, digest):
    """PDF'i işle ya da önbellekten oku."""
    cache_file = C.CACHE_DIR / f"{digest}.json"
    if cache_file.exists():
        data = json.loads(cache_file.read_text(encoding="utf-8"))
        if data.get("v") == C.PIPELINE_VERSION:
            return data, False
    from extract import extract
    from nlp import analyse
    ex = extract(path)
    sentences, tokens = analyse(ex["segments"])
    data = {"v": C.PIPELINE_VERSION, "file": path.name, "exam": ex["exam"], "answers": ex["answers"],
            "sentences": sentences, "tokens": tokens}
    C.CACHE_DIR.mkdir(parents=True, exist_ok=True)
    cache_file.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    return data, True


# "Anlam bütünlüğünü bozan cümle" sorularındaki (I)…(V) numaraları
ROMAN_MARK = re.compile(r"\(\s*(?:I|II|III|IV|V|VI)\s*\)\s*")


def example(text, exam_idx, q, q_end, stem=False):
    """Örnek cümle: t=metin, e=sınav sırası, q=soru no, q2=okuma parçası aralığının sonu, s=şıkta geçti."""
    text = ROMAN_MARK.sub("", text).strip()
    ex = {"t": text, "e": exam_idx, "q": q}
    if q_end:
        ex["q2"] = q_end
    if stem:
        ex["s"] = 1
    return ex


# Metin çıkarma artıkları (tireli kelimelerden kopan önekler vb.) — her zaman elenir
JUNK_WORDS = {"non", "pre", "sens", "dos", "co", "anti", "multi", "self-"}

# spaCy'nin yanlış/elverişsiz kökleri
LEMMA_FIX = {"specie": "species", "accord": "according", "datum": "data", "bacterium": "bacteria"}


def parse_meaning(text: str):
    """'ana1, ana2 | diğer1, diğer2' -> [[ana1, ana2], [diğer1, diğer2]]"""
    groups = [[m.strip() for m in part.split(",") if m.strip()] for part in text.split("|")]
    return [g for g in groups if g]


def readable_json(payload) -> str:
    """Okunabilir ama küçük JSON: her sınav ve her kelime kendi satırında."""
    dump = lambda o: json.dumps(o, ensure_ascii=False, separators=(",", ":"))
    lines = ["{"]
    for k in ("version", "generated"):
        lines.append(f'"{k}":{dump(payload[k])},')
    lines.append('"exams":[')
    lines.append(",\n".join(dump(e) for e in payload["exams"]))
    lines.append('],"words":[')
    lines.append(",\n".join(dump(w) for w in payload["words"]))
    lines.append("]}")
    return "\n".join(lines) + "\n"


def question_refs(docs, occurrences):
    """Kelimenin geçtiği tüm sorular, sınav bazında: [[sınav, [5, [47, 50], 74]], ...]
    Sayı = tek soru; [ilk, son] = okuma/boşluk doldurma parçası aralığı."""
    per = defaultdict(set)
    for ei, si, _ in occurrences:
        _, _, _, q, q_end = docs[ei]["sentences"][si]
        if q:
            per[ei].add((q, q_end or 0))
    out = []
    for ei in sorted(per):
        refs = sorted(per[ei])
        out.append([ei, [[a, b] if b else a for a, b in refs]])
    return out


def good_example(text: str) -> bool:
    n = len(text.split())
    return 7 <= n <= 40 and "----" not in text and not text.endswith("?") and len(text) <= 260


def main():
    t0 = time.time()
    # 0) Yeni eklenen PDF'leri '2021 YDS-1.pdf' formatına adlandır
    rename_all(quiet=True)
    pdfs = sorted(C.PDF_DIR.glob("*.pdf"), key=lambda p: p.name.lower())
    if not pdfs:
        sys.exit(f"PDF bulunamadı: {C.PDF_DIR}")
    exam_over = load_json(C.EXAMS_OVERRIDE_FILE, {})
    overrides = load_json(C.OVERRIDES_FILE, {"meanings": {}, "exclude": []})
    exclude = set(w.lower() for w in overrides.get("exclude", []))
    user_meanings = {k.lower(): v for k, v in overrides.get("meanings", {}).items()}
    curated = {k.lower(): v for k, v in load_json(C.DATA_DIR / "curated.json", {}).items() if not k.startswith("_")}

    # 1) PDF'leri işle
    docs, new_count = [], 0
    for p in pdfs:
        data, is_new = process_pdf(p, sha256(p))
        new_count += is_new
        with pymupdf.open(p) as doc:  # sınav bilgisi her seferinde PDF'ten (hızlı)
            exam = exam_info(doc, p.name)
        exam.pop("name", None)
        exam.update(exam_over.get(p.name, {}))
        exam["file"] = p.name
        data["exam"] = exam
        docs.append(data)
        print(f"  {'işlendi ' if is_new else 'önbellek'}  {exam['label']:<20} {p.name}")
    docs.sort(key=lambda d: d["exam"]["date"])
    exams = [d["exam"] for d in docs]

    # 2) Kelimeleri topla
    count = Counter()
    opt_count = Counter()
    propn = Counter()
    pos = defaultdict(Counter)
    forms = defaultdict(Counter)
    in_exams = defaultdict(set)
    occ = defaultdict(list)  # lemma -> [(exam_idx, sent_idx, form)]
    for ei, d in enumerate(docs):
        sents = d["sentences"]
        for lemma, p, form, si in d["tokens"]:
            lemma = LEMMA_FIX.get(lemma, lemma)
            if p == "PROPN":
                propn[lemma] += 1
                continue
            count[lemma] += 1
            pos[lemma][p] += 1
            forms[lemma][form] += 1
            in_exams[lemma].add(ei)
            if sents[si][1] == "option":
                opt_count[lemma] += 1
            occ[lemma].append((ei, si, form))

    # 2b) Çok kelimeli kalıplar (data/phrases.json): cümlelerde ve şıklarda ara
    phrases = {k.lower(): v for k, v in load_json(C.DATA_DIR / "phrases.json", {}).items() if not k.startswith("_")}
    phrase_re = {ph: re.compile(r"(?<![a-z])" + re.escape(ph) + r"(?![a-z])") for ph in phrases}
    for ei, d in enumerate(docs):
        for si, (_, kind, text, _, _) in enumerate(d["sentences"]):
            low = text.lower().replace("’", "'")
            for ph, rx in phrase_re.items():
                n = len(rx.findall(low))
                if not n:
                    continue
                count[ph] += n
                pos[ph]["PHRASE"] += n
                forms[ph][ph] += n
                in_exams[ph].add(ei)
                if kind == "option":
                    opt_count[ph] += n
                occ[ph].append((ei, si, ph))

    # 3) Filtrele, anlam ekle, örnek seç
    dic = load_dict()
    wikt = {k: [v] for k, v in wiktionary.load().items()}  # aynı biçime çevir
    from_wikt = 0
    words, no_meaning, dropped_basic = [], [], 0
    for lemma, c in count.items():
        if lemma in exclude or lemma in JUNK_WORDS:
            continue
        if propn[lemma] > c:  # çoğunlukla özel isim olarak geçiyor
            continue
        is_phrase = lemma in phrases
        z = 0.0 if is_phrase else zipf_frequency(lemma, "en")
        if C.BASIC_ZIPF and not is_phrase and z >= C.BASIC_ZIPF:
            dropped_basic += 1
            continue
        fs = [f for f, _ in forms[lemma].most_common()]
        if is_phrase:
            meaning = parse_meaning(phrases[lemma])
        else:
            fd = lookup(dic, lemma, fs)
            wk = lookup(wikt, lemma, fs)
            from_wikt += bool(wk and not fd)
            meaning = rank(pos[lemma].most_common(1)[0][0].lower(), fd, wk)
            if z == 0 and not meaning:  # bozuk/var olmayan kelime
                continue
        if lemma in user_meanings:          # 1) kullanıcının düzeltmesi
            meaning = parse_meaning(user_meanings[lemma])
        elif lemma in curated:              # 2) elle yazılmış YDS anlamları
            meaning = parse_meaning(curated[lemma])
        if not meaning:
            no_meaning.append(lemma)

        # Örnekler: her sınavdan en fazla bir tane, kısa ve tam cümleler önce
        examples, used_exams, seen = [], set(), set()
        cands = []
        for ei, si, form in occ[lemma]:
            page, kind, text, q, q_end = docs[ei]["sentences"][si]
            if kind == "text" and good_example(text) and text not in seen:
                seen.add(text)
                cands.append((ei, q, q_end, text))
        cands.sort(key=lambda x: abs(len(x[3].split()) - 18))
        for ei, q, q_end, text in cands:
            if ei in used_exams:
                continue
            used_exams.add(ei)
            examples.append(example(text, ei, q, q_end))
            if len(examples) >= C.MAX_EXAMPLES:
                break
        # Sadece şık olarak geçtiyse: sorunun gövdesini göster
        if not examples:
            for ei, si, form in occ[lemma]:
                sents = docs[ei]["sentences"]
                for j in range(si - 1, max(-1, si - 8), -1):
                    if sents[j][1] == "text" and "----" in sents[j][2]:
                        examples.append(example(sents[j][2], ei, sents[j][3], None, stem=True))
                        break
                if examples:
                    break

        words.append({
            "w": lemma,
            "p": pos[lemma].most_common(1)[0][0].lower(),
            "m": meaning or [],
            "c": c,
            "o": opt_count[lemma],
            "e": sorted(in_exams[lemma]),
            "a": question_refs(docs, occ[lemma]),
            "z": round(z, 2),
            "f": fs[:6],
            "x": examples,
        })

    words.sort(key=lambda w: (-len(w["e"]), -w["c"], w["w"]))
    for i, w in enumerate(words):
        w["r"] = i + 1  # sıklık sırası

    payload = {"exams": exams, "words": words}
    body = json.dumps(payload, ensure_ascii=False, separators=(",", ":"), sort_keys=True)
    version = hashlib.sha256(body.encode()).hexdigest()[:12]
    payload = {"version": version, "generated": time.strftime("%Y-%m-%d %H:%M"), **payload}
    C.OUT_DIR.mkdir(parents=True, exist_ok=True)
    (C.OUT_DIR / "words.json").write_text(readable_json(payload), encoding="utf-8")
    (C.OUT_DIR / "version.json").write_text(json.dumps({"version": version}), encoding="utf-8")
    (C.DATA_DIR / "missing_meanings.txt").write_text("\n".join(sorted(no_meaning)), encoding="utf-8")

    # 4) Önbellekte artık klasörde olmayan PDF'lerin kayıtlarını temizle
    live = {sha256(p) for p in pdfs}
    for f in C.CACHE_DIR.glob("*.json"):
        if f.stem not in live:
            f.unlink()

    covered = len(words) - len(no_meaning)
    size = (C.OUT_DIR / "words.json").stat().st_size / 1024
    print(f"\nPDF: {len(pdfs)} ({new_count} yeni işlendi, {len(pdfs) - new_count} önbellekten)")
    print(f"Kelime: {len(words)}  (çok temel olduğu için elenen: {dropped_basic})")
    print(f"Anlam kapsaması: {covered}/{len(words)} = %{100 * covered / max(1, len(words)):.1f}"
          f"  (Wiktionary yedeğinden: {from_wikt}; eksikler: data/missing_meanings.txt)")
    print(f"Çıktı: docs/data/words.json ({size:.0f} KB), sürüm {version}, {time.time() - t0:.1f} sn")


if __name__ == "__main__":
    main()
