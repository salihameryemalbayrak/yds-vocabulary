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


def analyse(segments):
    """segments: [(page, kind, text, q, q_end)] ->
    sentences: [[page, kind, text, q, q_end]], tokens: [[lemma, pos, form, sent_idx]]
    q = soru numarası; q_end = okuma parçasıysa aralığın sonu, değilse None"""
    sentences, tokens = [], []
    texts = [s[2] for s in segments]
    for (page, kind, _, q, q_end), doc in zip(segments, nlp().pipe(texts, batch_size=64)):
        sents = [doc[:]] if kind == "option" else list(doc.sents)
        for sent in sents:
            idx = len(sentences)
            sentences.append([page, kind, sent.text.strip(), q, q_end])
            for t in sent:
                if t.pos_ not in ("NOUN", "VERB", "ADJ", "ADV", "PROPN"):
                    continue
                lemma = t.lemma_.lower()
                form = t.text.lower()
                if not WORD_OK.match(lemma) or len(lemma) < 3:
                    continue
                # Cümle ortasında büyük harfle başlayan kelimeler büyük ihtimalle özel isim
                proper = t.pos_ == "PROPN" or (t.text[:1].isupper() and t.i != sent.start)
                tokens.append([lemma, "PROPN" if proper else t.pos_, form, idx])
    return sentences, tokens
