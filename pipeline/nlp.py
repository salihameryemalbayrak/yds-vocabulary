"""Metin parçalarını cümlelere böl, kelimeleri lemmaya indir."""
import re
import spacy

_nlp = None


def nlp():
    global _nlp
    if _nlp is None:
        _nlp = spacy.load("en_core_web_sm", disable=["ner"])
        _nlp.max_length = 2_000_000
    return _nlp


WORD_OK = re.compile(r"^[a-z][a-z\-]*[a-z]$")
ROMAN_MARK = re.compile(r"\(\s*(?:I|II|III|IV|V|VI)\s*\)\s*")
# spaCy türü -> bizim tür adımız. Bağlaçlar ve edatlar da toplanır (YDS'de ayrı soru tipi).
POS_MAP = {"NOUN": "NOUN", "VERB": "VERB", "ADJ": "ADJ", "ADV": "ADV", "PROPN": "PROPN",
           "SCONJ": "CONJ", "CCONJ": "CONJ", "ADP": "PREP"}


def analyse(segments):
    """segments: [(page, kind, text, q, q_end)] ->
    sentences: [[page, kind, text, q, q_end]], tokens: [[lemma, pos, form, sent_idx]]
    q = soru numarası; q_end = okuma parçasıysa aralığın sonu, değilse None"""
    sentences, tokens = [], []
    # "(I) … (V)" cümle numaralarını çözümlemeden önce sil (yoksa sonraki büyük harfli kelime özel isim sanılır)
    texts = [ROMAN_MARK.sub("", s[2]) for s in segments]
    for (page, kind, _, q, q_end), doc in zip(segments, nlp().pipe(texts, batch_size=64)):
        sents = [doc[:]] if kind == "option" else list(doc.sents)
        for sent in sents:
            idx = len(sentences)
            sentences.append([page, kind, sent.text.strip(), q, q_end])
            for t in sent:
                pos = POS_MAP.get(t.pos_)
                if not pos:
                    continue
                lemma = t.lemma_.lower()
                form = t.text.lower()
                min_len = 2 if pos in ("CONJ", "PREP") else 3   # as, if, or, so, of, by...
                if not WORD_OK.match(lemma) or len(lemma) < min_len:
                    continue
                # Cümle ortasında büyük harfle başlayan kelimeler büyük ihtimalle özel isim
                # İlk harfli kelime cümle başıdır: "(V) Similarly, ..." gibi işaretlerden sonra gelen büyük harf özel isim değil
                first_alpha = next((x.i for x in sent if x.is_alpha), sent.start)
                proper = t.pos_ == "PROPN" or (t.text[:1].isupper() and t.i != first_alpha)
                tokens.append([lemma, "PROPN" if proper else pos, form, idx])
    return sentences, tokens
