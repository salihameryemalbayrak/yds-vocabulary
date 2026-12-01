"""PDF -> temizlenmiş metin parçaları + sınav bilgisi."""
import re
import pymupdf
from wordfreq import zipf_frequency

TR_CHARS = set("çğıöşüÇĞİÖŞÜ")
WORD_RE = re.compile(r"[A-Za-zÇĞİÖŞÜçğıöşü']+")
ANSWER_RE = re.compile(r"\b(\d{1,2})\s*\.\s*([A-E])\b")

MONTHS = {
    "OCAK": 1, "ŞUBAT": 2, "MART": 3, "NİSAN": 4, "MAYIS": 5, "HAZİRAN": 6,
    "TEMMUZ": 7, "AĞUSTOS": 8, "EYLÜL": 9, "EKİM": 10, "KASIM": 11, "ARALIK": 12,
}

JUNK_LINE = re.compile(
    r"^(\d{1,2}\.|[A-E]\)|ÖSYM|OSYM\d*|Go on to the next page\.?|\d{1,3}|"
    r"Diğer sayfaya geçiniz\.?|TEST OF ENGLISH|This test consists of \d+ questions\.?|.*YDS\s*[/ ].*(İNGİLİZCE|ENGLISH|English).*)$"
)
INSTRUCTION = re.compile(
    r"\d{1,2}\s*[-–]\s*\d{1,2}\s*:\s*[^.]*?(question|passage|sentence|word|expression|"
    r"dialogue|translation|paragraph|blank|space|choose|for these)[^.]*\.",
    re.I | re.S,
)


def is_turkish(line: str) -> bool:
    words = WORD_RE.findall(line)
    if not words:
        return False
    tr_char_words = sum(1 for w in words if TR_CHARS & set(w))
    if tr_char_words / len(words) >= 0.2:
        return True
    en = sum(zipf_frequency(w.lower(), "en") for w in words)
    tr = sum(zipf_frequency(w.lower(), "tr") for w in words)
    return tr > en + 0.5 * len(words)


def is_option_line(line: str) -> bool:
    """Kelime sorularındaki tek satırlık şıklar (ör. 'exception', 'drew on')."""
    words = line.split()
    return 0 < len(words) <= 4 and not re.search(r"[.?!,;:]$", line) and not line[0].isdigit()


def exam_info(doc, filename: str = "") -> dict:
    """Sınav yılı, kaçıncı YDS olduğu ve tarihi. Önce ilk sayfa (kapak), eksik kalırsa cevap anahtarı.
    Numara kuralı: sayfada 'YDS/N' varsa N; yoksa İlkbahar=1, Sonbahar=2.
    Döner: {label: '2021 YDS-1', year, no, date: 'YYYY-MM-DD', name: '2021 YDS-1.pdf'}"""
    cover = " ".join(doc[0].get_text().split())
    key = " ".join(" ".join(doc[i].get_text().split()) for i in range(max(0, len(doc) - 2), len(doc)))
    year = no = None
    date = None
    for text in (cover, key):
        m = re.search(r"(\d{1,2})\s+(OCAK|ŞUBAT|MART|NİSAN|MAYIS|HAZİRAN|TEMMUZ|AĞUSTOS|EYLÜL|EKİM|KASIM|ARALIK)\s+(\d{4})", text)
        if m and not date:
            date = (int(m.group(3)), MONTHS[m.group(2)], int(m.group(1)))
        m = re.search(r"(\d{2})-(\d{2})-(\d{4})", text)
        if m and not date:
            date = (int(m.group(3)), int(m.group(2)), int(m.group(1)))
        m = re.search(r"YDS\s*/\s*(\d)", text)
        if m and not no:
            no = int(m.group(1))
        if not no:
            if re.search(r"İlkbahar|İLKBAHAR", text):
                no = 1
            elif re.search(r"Sonbahar|SONBAHAR", text):
                no = 2
    if date:
        year = date[0]
    else:
        m = re.search(r"(20\d\d)", cover + " " + filename)
        year = int(m.group(1)) if m else 0
        date = (year, 0, 0)
    if not no:  # son çare: tarihten tahmin
        no = 1 if date[1] and date[1] <= 6 else 2
    label = f"{year} YDS-{no}"
    return {"label": label, "year": year, "no": no, "date": "%04d-%02d-%02d" % date, "name": f"{label}.pdf"}


def parse_answers(doc) -> dict:
    text = " ".join(doc[-1].get_text().split())
    return {int(n): a for n, a in ANSWER_RE.findall(text) if 1 <= int(n) <= 80}


LABEL_RE = re.compile(r"^(\d{1,2})\.$")
PUA_RE = re.compile(r"[\ue000-\uf8ff]")


def page_lines(page):
    """Sayfadaki satırlar okuma sırasında: [(sütun, y, x, metin)]. Sayfa iki sütunlu."""
    mid = page.rect.width / 2
    out = []
    for b in page.get_text("dict")["blocks"]:
        for ln in b.get("lines", []):
            t = "".join(sp["text"] for sp in ln["spans"])
            t = PUA_RE.sub("", t).replace("\u00a0", " ").strip()
            if t:
                x0, y0 = ln["bbox"][0], ln["bbox"][1]
                out.append((0 if x0 < mid - 10 else 1, y0, x0, t))
    out.sort(key=lambda r: (r[0], round(r[1]), r[2]))
    return out


def question_of(labels, col, y):
    """Satırın ait olduğu soru: aynı sütunda üstteki en yakın numara.
    Üstünde numara yoksa (okuma parçası) alttaki ilk numara, passage=True."""
    above = [(ly, n) for ly, n in labels[col] if ly <= y + 3]
    if above:
        return max(above)[1], False
    below = [(ly, n) for ly, n in labels[col] if ly > y]
    if below:
        return min(below)[1], True
    return None, False


def extract(path) -> dict:
    """Döner: {exam, answers, segments: [(page, kind, text, soru_no, okuma_parcasi_mi)]};
    kind = 'text' | 'option'."""
    doc = pymupdf.open(path)
    info = exam_info(doc, path.name)
    answers = parse_answers(doc)
    segments = []
    last_q = None
    for pno in range(1, len(doc)):
        page = doc[pno]
        if len(ANSWER_RE.findall(page.get_text())) > 20:  # cevap anahtarı sayfası
            continue
        lines = page_lines(page)
        labels = {0: [], 1: []}
        for col, y, x, t in lines:
            m = LABEL_RE.match(t)
            if m and 1 <= int(m.group(1)) <= 80:
                labels[col].append((y, int(m.group(1))))
        para = []
        cur = [None, False]  # o anki paragrafın (soru, okuma parçası)

        def flush():
            if para:
                t = " ".join(para)
                t = INSTRUCTION.sub(" ", t)
                t = re.sub(r"\s+", " ", t).strip()
                if len(t.split()) >= 3:
                    segments.append((pno + 1, "text", t, cur[0], cur[1]))
                para.clear()

        for col, y, x, ln in lines:
            if JUNK_LINE.match(ln) or is_turkish(ln):
                flush()
                continue
            q, passage = question_of(labels, col, y)
            if q is None:
                q, passage = last_q, False
            last_q = q
            if para and (q, passage) != tuple(cur):
                flush()
            cur[0], cur[1] = q, passage
            if is_option_line(ln) and (not para or re.search(r"[.?!]$", para[-1])):
                flush()
                segments.append((pno + 1, "option", ln, q, passage))
                continue
            if para and para[-1].endswith("-") and ln[:1].islower():
                joined = para[-1][:-1] + ln.split()[0]
                last = joined.split()[-1]
                if zipf_frequency(re.sub(r"\W", "", last.lower()), "en") > 1.0:
                    para[-1] = para[-1][:-1] + ln
                else:
                    para[-1] = para[-1] + ln
            else:
                para.append(ln)
        flush()
    # Okuma parçaları: soru aralığını bul (parçadan sonraki soruların sonuncusu, bir sonraki parçaya kadar)
    out = []
    for i, (page, kind, text, q, passage) in enumerate(segments):
        q_end = None
        if passage and q:
            q_end = q
            # YDS düzeni: boşluk doldurma paragrafı (soru < 43) 5 soru, okuma parçası 4 soru;
            # sorular parçayla aynı ya da bir sonraki sayfada
            span = 4 if q < 43 else 3
            for s in segments[i + 1:]:
                if (s[4] and s[3] != q) or s[0] > page + 1:
                    break
                if s[3] and s[3] > q_end and s[3] - q <= span:
                    q_end = s[3]
        out.append((page, kind, text, q, q_end))
    return {"exam": info, "answers": answers, "segments": out}


if __name__ == "__main__":
    import sys
    from pathlib import Path
    r = extract(Path(sys.argv[1]))
    print(r["exam"], len(r["answers"]), "answers")
    for s in r["segments"][: int(sys.argv[2]) if len(sys.argv) > 2 else 40]:
        print(s)
