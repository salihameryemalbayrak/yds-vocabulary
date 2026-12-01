"""Uygulamadan dışa aktarılan anlam düzenlemelerini data/overrides.json'a ekle.

Kullanım:
  .venv/bin/python pipeline/import_edits.py ~/Downloads/yds-meaning-edits-2026-12-01.json --dene
  .venv/bin/python pipeline/import_edits.py ~/Downloads/yds-meaning-edits-2026-12-01.json
Ardından build.py çalıştırılınca düzenlemeler kelime listesine işlenir.
Sadece dosyadaki kelimeler eklenir/güncellenir; overrides.json'daki diğer kayıtlara dokunulmaz.
"""
import json
import sys
from pathlib import Path

from config import OVERRIDES_FILE


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    dry = "--dene" in sys.argv
    if not args:
        sys.exit(__doc__)
    edits = json.loads(Path(args[0]).expanduser().read_text(encoding="utf-8")).get("meanings", {})
    if not isinstance(edits, dict):
        sys.exit("Dosyada 'meanings' bulunamadı.")
    ov = json.loads(OVERRIDES_FILE.read_text(encoding="utf-8")) if OVERRIDES_FILE.exists() else {}
    cur = ov.setdefault("meanings", {})
    added = changed = 0
    for w, m in sorted(edits.items()):
        w = w.lower().strip()
        if cur.get(w) == m:
            continue
        print(f"  {'yeni' if w not in cur else 'güncel'}  {w}: {m or '(anlam yok)'}")
        added += w not in cur
        changed += w in cur
        cur[w] = m
    print(f"{'(deneme) ' if dry else ''}{added} yeni, {changed} güncellenen kelime.")
    if not dry and (added or changed):
        OVERRIDES_FILE.write_text(json.dumps(ov, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        print(f"Kaydedildi: {OVERRIDES_FILE}. Şimdi build.py'yi çalıştır.")


if __name__ == "__main__":
    main()
