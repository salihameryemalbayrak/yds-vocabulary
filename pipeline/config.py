"""Ortak yollar ve ayarlar."""
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PDF_DIR = ROOT / "Çıkmışlar"
DATA_DIR = ROOT / "data"
CACHE_DIR = DATA_DIR / "cache"
DICT_FILE = DATA_DIR / "dict_en_tr.json"
EXAMS_OVERRIDE_FILE = DATA_DIR / "exams.json"
OVERRIDES_FILE = DATA_DIR / "overrides.json"
OUT_DIR = ROOT / "docs" / "data"

# Kod değişip önbelleğin geçersiz olması gerektiğinde artır.
PIPELINE_VERSION = 5

# "Çok temel kelime" filtresi kaldırıldı (kullanıcı kararı): hiçbir kelime yaygınlığı yüzünden elenmez.
# Tekrar açmak için bir Zipf değeri verin (ör. 5.3 → people, make, child elenir).
BASIC_ZIPF = None

KEEP_POS = {"NOUN", "VERB", "ADJ", "ADV", "CONJ", "PREP"}
MAX_EXAMPLES = 3
