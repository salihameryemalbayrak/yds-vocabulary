#!/bin/zsh
# Yeni PDF'leri işle ve uygulamayı güncelle.
# Kullanım: PDF'i Çıkmışlar/ klasörüne at, sonra:  ./update.sh
set -e
cd "$(dirname "$0")"

echo "1) Kelime listesi oluşturuluyor..."
.venv/bin/python pipeline/build.py

echo "\n2) Değişiklikler GitHub'a gönderiliyor..."
git add -A
if git diff --cached --quiet; then
  echo "Değişiklik yok, gönderilecek bir şey yok."
  exit 0
fi
git status --short
if git diff --cached --name-only | grep -qi '\.pdf$'; then
  echo "HATA: PDF dosyası yüklenmek üzere — durduruldu." >&2
  git reset -q
  exit 1
fi
git commit -q -m "Kelime listesini güncelle ($(date '+%Y-%m-%d %H:%M'))"
git push -q
echo "\nTamam. Birkaç dakika içinde uygulama güncellenir."
