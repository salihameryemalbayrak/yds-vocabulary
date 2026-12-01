# Plan ve İlerleme

Durum: ✅ bitti · 🔄 sürüyor · ⬜ bekliyor
Son güncelleme: 2026-12-01

## Amaç
Çıkmış YDS PDF'lerinden (şu an 18 sınav, 2013–2021) geçen kelimeleri çıkarıp:
- sıklığa göre sıralı liste, geçtiği cümle ve sınavlarla,
- Türkçe anlamlarıyla (açık sözlük, çevrimdışı),
- flashcard + aralıklı tekrar + **"Biliyorum"** ile çalışmak, ilerlemeyi görmek.
Telefondan erişilebilir (GitHub Pages, PWA), Claude'a bağlı değil, yeni PDF eklenince otomatik genişler.

## İlerleme

### 1. İşleme hattı
- ✅ Python ortamı (.venv: pymupdf, spacy + en_core_web_sm, wordfreq)
- ✅ `extract.py`: metin çıkarma, Türkçe satır eleme, şık/paragraf ayrımı; 18 sınavın adı + tarihi + 80'lik cevap anahtarı doğru okunuyor
- ✅ PDF adları tek formatta: **`2021 YDS-1.pdf`** (kapaktaki tarih + YDS/N; yoksa İlkbahar=1, Sonbahar=2). `rename.py`; build her çalıştığında yeni PDF'leri otomatik adlandırır, hiçbir dosyanın üzerine yazmaz. Uygulamadaki sınav etiketleri de bu formatta
- ✅ `nlp.py`: cümle bölme + lemma + sözcük türü
- ✅ Örneklerde sayfa yerine **sınav adı + soru numarası** (kullanıcı isteği): satır koordinatlarıyla numara eşleme; 18 sınavda 80/80 soru eşlendi. Okuma/boşluk doldurma parçaları aralıkla gösterilir ("Soru 43–46, okuma parçası"), yalnızca şıkta geçen kelimeler "(şıklarda geçti)". Bilinen istisna: 2018 YDS/3'te 55–58 parçası 54'e bağlanıyor
- ✅ `dictionary.py`: FreeDict eng-tur (33.626 kelime), etiket ve İngilizce deyim temizliği; zarf (-ly) ve türetilmiş isim (deterioration → deteriorate) için kök yedeği
- ✅ `build.py`: önbellekli işleme (2. çalıştırma 0,3 sn), filtreler, sayım, örnek cümle seçimi → `docs/data/words.json` (6.445 kelime)
- ✅ Temel kelime eşiği 5.3'e indirildi; `data/overrides.json` ile soru kalıbı kelimeleri (passage, paragraph...) hariç
- ✅ Anlam kapsaması **%94** (6.059/6.443): FreeDict + Wiktionary yedeği (`wiktionary.py`, ters indeks, 735 KB) + İngiliz yazımı/-ing/-ed/-ly kök kuralları + 48 elle anlam (`overrides.json`). **En az 3 sınavda geçen kelimelerin %100'ünün anlamı var**; kalan 384 eksik nadir kelime (uygulamada elle eklenebilir)

- ✅ Anlam sıralaması (`meanings.py`): sözlük sırası + sözcük türü uyumu (fiilde -mek/-mak) + iki sözlük uyuşması; bozuk/eski/çok genel karşılıklar geri düşer. Ana anlam (≤4) + "diğer anlamlar" (≤4)
- ✅ `data/curated.json`: en sık **500** kelime için elle yazılmış YDS anlamları (kalıplarla: according to, in spite of, account for...) (öncelik: overrides > curated > otomatik). Kök düzeltmeleri: specie→species, accord→according
- ⬜ Elle anlam listesini 500'ün ötesine genişletmek (isteğe bağlı); 500'den sonraki otomatik anlamlar kullanılabilir ama gürültülü
- ✅ Kullanıcı kararı: passage/paragraph/dialogue vb. soru kalıbı kelimeleri listede kalacak (overrides.json'dan kullanıcı çıkardı)

### 2. Web uygulaması (`docs/`)
> **Arayüz dili tamamen İngilizce** (kullanıcı İngilizcesini geliştirmek istiyor). Yalnızca kelime anlamları Türkçe. Durumlar: New / Learning / Learned / Known; kart butonları: Again / Hard / Good / Easy / I know this.

- ✅ Words: sıklık / geçiş sayısı / A–Z sıralama, arama (İngilizce kelime veya Türkçe anlam), durum / tür / sınav filtresi, sonsuz kaydırma
- ✅ Kelime detayı: anlamlar, sınavlar, örnek cümleler (kelime vurgulu, "2017 YDS-2 · Question 3")
- ✅ "I know it" (listede, detayda, kartta; hepsinde Undo) + Quick sort ekranı (I know it / Learn it / Undo)
- ✅ Study: aralıklı tekrar (Again / Hard / Good / Easy, butonlarda sonraki aralık), günlük yeni kelime limiti, "Study 10 more"
- ✅ Progress: durum dağılımı, Top 100/500/1000/2000 kapsaması, bugünkü tekrar, seri (streak), 30 günlük grafik
- ✅ **Anlam düzenleme (kullanıcı isteği):** kelime detayında anlam **basılı tutularak** silinir → "Delete this meaning?" onayı → silindikten sonra birkaç saniye "Undo". × butonu YOK (yanlışlıkla silmeyi önlemek için). "Add meaning" kutusu, "Reset to dictionary", "edited" işareti. Düzenlemeler tarayıcıda saklanır
- ✅ Anlam düzenlemelerini dışa aktar (Settings) → `pipeline/import_edits.py <dosya>` ile `overrides.json`'a ekle → build sonrası tüm cihazlarda kalıcı
- ✅ JSON yedek dışa/içe aktarma (tüm ilerleme + düzenlemeler), "Reset all progress" (onaylı)
- ✅ PWA: manifest, ikonlar, service worker (çevrimdışı; kelime listesi güncellenince otomatik yenilenir). Telefonda test yayından sonra
- ✅ Test: görünmez Chrome'da 31 otomatik kontrol (aralıklı tekrar hesapları, kart akışı, ?day=1 ile ertesi gün, basılı tutma/onay/Undo, anlam ekleme/sıfırlama, liste/Quick sort/Progress) — hepsi geçti; telefon boyutunda ekran görüntüleri kontrol edildi

### 3. Yayın
- ✅ `update.sh` (build + PDF kontrolü + commit + push), `.gitignore` (PDF'ler, .venv, önbellek, indirilen sözlükler hariç)
- ✅ GitHub repo `yds-vocabulary` (herkese açık) + Pages (`main` /docs): https://salihameryemalbayrak.github.io/yds-vocabulary/
- ⬜ Telefonda test

## Aralıklı tekrar nasıl çalışır?
- **Bilemedim** → kart aynı oturumda tekrar gelir.
- **Zor** → kısa aralıkla (ör. ertesi gün) gelir.
- **Bildim** → aralık her seferinde uzar: 1 gün → 3 gün → 1 hafta → 3 hafta...
- **Biliyorum** → kelime tamamen çıkar, bir daha sorulmaz (geri alınabilir).
Aralığı ~3 haftayı geçen kelimeler "Öğrenildi" sayılır.

## Kelime durumları
Yeni → Öğreniliyor → Öğrenildi, ya da doğrudan **Biliyorum**.

## Teknik ayrıntılar
- **Artımlı işleme:** her PDF'in SHA-256'sı `data/cache/` ile karşılaştırılır; yalnızca yeni/değişen PDF işlenir, silinen düşer.
- **Filtre:** stopword, sayı, <3 harf, özel isimler, çok temel kelimeler (wordfreq Zipf ≥ 5.8) elenir; `data/overrides.json` ile elle hariç tutma/anlam düzeltme.
- **Veri:** ilerleme telefonda `localStorage`'da; cihazlar arası taşıma JSON yedekle.
- **Gizlilik/telif:** PDF'ler yayınlanmaz, yalnızca kelime listesi ve kısa örnek cümleler.

## Sonraki sürüm fikirleri
- Quiz modu (YDS kelime sorusu formatı)
- Kelime sorularının doğru cevapları (cevap anahtarı zaten okunuyor) — "bu kelime X sınavında doğru cevaptı"
- Phrasal verb / kalıp çıkarma (ör. "draw on", "account for")
- Cihazlar arası senkron, sesli telaffuz
