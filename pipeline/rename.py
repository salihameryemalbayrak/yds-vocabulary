"""Çıkmışlar/ klasöründeki PDF'leri tek formata adlandır: '2021 YDS-1.pdf'.

Kullanım:
  .venv/bin/python pipeline/rename.py --dene   # sadece ne yapılacağını göster
  .venv/bin/python pipeline/rename.py          # adlandır
build.py her çalıştığında bunu otomatik yapar. Hiçbir dosyanın üzerine yazılmaz:
hedef ad zaten varsa ya da iki dosya aynı sınavsa dosyaya dokunulmaz, uyarı verilir.
"""
import sys
from collections import defaultdict

import pymupdf

from config import PDF_DIR
from extract import exam_info


def plan():
    """[(dosya, hedef_ad, bilgi)]"""
    out = []
    for p in sorted(PDF_DIR.glob("*.pdf"), key=lambda p: p.name.lower()):
        with pymupdf.open(p) as doc:
            info = exam_info(doc, p.name)
        out.append((p, info["name"], info))
    return out


def rename_all(dry_run=False, quiet=False):
    items = plan()
    by_target = defaultdict(list)
    for p, target, _ in items:
        by_target[target].append(p)
    changed = 0
    for p, target, info in items:
        if p.name == target:
            continue
        if len(by_target[target]) > 1:
            others = ", ".join(x.name for x in by_target[target] if x != p)
            print(f"  ! {p.name}: '{target}' ile aynı sınav görünüyor ({others}) — dokunulmadı")
            continue
        dest = p.with_name(target)
        if dest.exists():
            print(f"  ! {p.name}: '{target}' zaten var — dokunulmadı")
            continue
        print(f"  {'(deneme) ' if dry_run else ''}{p.name}  →  {target}   [{info['date']}]")
        if not dry_run:
            p.rename(dest)
        changed += 1
    if not quiet or changed:
        print(f"{'Adlandırılacak' if dry_run else 'Adlandırılan'} dosya: {changed}")
    return changed


if __name__ == "__main__":
    rename_all(dry_run="--dene" in sys.argv)
