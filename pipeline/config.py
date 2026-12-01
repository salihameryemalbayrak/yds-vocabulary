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
PIPELINE_VERSION = 4

# wordfreq Zipf ölçeği: >= bu değerdeki kelimeler "çok temel" sayılıp elenir
# (ör. find=5.8, important=5.4, child=5.3 elenir; increase=5.1, significant=5.0 kalır).
BASIC_ZIPF = 5.3

KEEP_POS = {"NOUN", "VERB", "ADJ", "ADV"}
MAX_EXAMPLES = 3
