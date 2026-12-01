# YDS Kelime Çalışma Uygulaması

Çıkmış YDS İngilizce sınavı PDF'lerinden (şu an 19 sınav, 2013–2021) kelime listesi çıkaran ve telefonda çalışılan bir PWA. Uygulama GitHub Pages'te yayında, Claude'a bağlı değil. İlerleme geçmişi ve yapılan her değişiklik: [PLAN.md](PLAN.md).

- Uygulama: https://salihameryemalbayrak.github.io/yds-vocabulary/
- Repo (herkese açık): https://github.com/salihameryemalbayrak/yds-vocabulary (`main`, Pages kaynağı `/docs`)

## Çalışma kuralları (önemli)
- Kullanıcıyla **Türkçe** konuş. **Web uygulamasının arayüzü tamamen İngilizce** (buton, menü, mesaj); yalnızca kelime anlamları Türkçe.
- **Her komut/işlemden önce** ne yapacağını ve nedenini sade Türkçeyle açıkla (silme, üzerine yazma, indirme, kurulum, git/GitHub öncesi özellikle).
- Dosya silme / mevcut veriyi yeniden oluşturma için önce onay iste. Kullanıcının dosyalarına (`data/overrides.json`) sormadan dokunma.
- **Git commit mesajları İngilizce**; sonuna `Co-Authored-By` satırı. Her değişiklikten sonra commit + push (yayın bu şekilde güncellenir).
- `Çıkmışlar/` içindeki PDF'ler **asla** git'e eklenmez/yayınlanmaz (`.gitignore` + `update.sh` kontrolü).
- Uygulamada geri dönüşü zor işlemler: basılı tutma + onay penceresi; tek dokunuşla silme yok. **Hiçbir yerde Undo yok** (kullanıcı kararı; bildirimlerde geri al butonu ekleme).
- Renkler yumuşak/göz yormayan tonlarda (kullanıcı canlı kırmızı/yeşil istemedi). "Show meaning" gibi yardımcı butonlar küçük ve sakin; kelimenin önüne geçmez.
- Her değişiklikten sonra: `APP_VERSION` (`docs/js/app.js`) ve `CACHE` (`docs/sw.js`) birlikte artırılır (şu an **v24**), testler çalıştırılır, PLAN.md güncellenir.

## Kullanıcının verdiği kalıcı kararlar
- Durumlar yalnızca **Known / Unknown**. Known'un içinde **güç** 1–3 (●○○/●●○/●●●), Unknown'un içinde **New / Passed n×**. Ayrı kategori yok; aralıklı tekrar (SRS) yok, günlük istatistik/seri/grafik yok.
- **Study bir döngü:** seçili aralıktaki (Type + Range) gücü 3'ten az bütün kelimeler; sıra New → Passed → Known (zayıftan güçlüye). "I know it" → güç +1, sona gider; 3. "I know it" (mastered) → bir daha gösterilmez. "Pass" → Unknown/Passed, sona gider (Known kelimede Pass gücü siler; bar geri düşebilir — kullanıcı "iyi böyle" dedi). Study'de cevaptan sonra bildirim/Undo yok. Döngü herkes ●●● olunca biter.
- Study sayfası: Type (çoklu seçim penceresi) + Range (yalnızca türün kelime sayısından küçük Top N + "All N") + ilerleme (yüzde, bar, Known/Unknown, "x passed · y new · z mastered") + kart. Kart ön yüzünde örnek yok; "Show meaning" anlamları + örnekleri + kapalı "Show in the exams" tablosunu kartın içinde açar.
- **Order** (sıralama) Settings'te: "Words list" ve "Study cards" ayrı; 6 seçenek: Most/Least frequent (kaç sınavda), Most/Fewest occurrences (toplam geçiş), A–Z/Z–A. Shuffle (grup içinde).
- Words: arama (İngilizce ya da Türkçe anlam), All/Unknown/Known, Type ve Exams çoklu seçim pencereleri, "I know it" butonu, Known'da güç noktaları.
- Kelime sayfası: "← Words" butonu, anlamlar (basılı tut → sil onayı), "+ Add meaning" (kesikli buton → pencere), "I know this word" (yumuşak yeşil) / "Mark as unknown" (yumuşak kırmızı), en fazla 3 örnek cümle (etiketsiz), kapalı "Show in the exams" (sınav + tüm soru numaraları).
- Settings: Order, Theme (System/Light/Dark), anlam düzenlemelerini dışa aktar, yedek al/yükle, Reset (onaylı), "App vN".
- Kelime listesi: isim/fiil/sıfat/zarf + bağlaç + edat + `data/phrases.json`'daki çok kelimeli kalıplar. "Çok temel kelime" filtresi KAPALI (`BASIC_ZIPF = None`). Soru kalıbı kelimeleri (passage vb.) listede kalıyor (kullanıcı kararı).
- Örnek cümleler yalnızca **tam cümle** (büyük harfle başlar, ./! ile biter, boşluk/soru kalıbı yok). Boşluklu soru cümleleri cevap anahtarındaki **doğru şıkla** doldurularak tam cümleye çevrilir. ~1.080 nadir kelimenin örneği yok (kabul edildi).
- PDF adları: `<yıl> YDS-<no>.pdf` (kapaktaki YDS/N; yoksa İlkbahar=1, Sonbahar=2). Yeni PDF'ler build sırasında otomatik adlandırılır.

## Klasör yapısı
```
Çıkmışlar/        PDF'ler (girdi; gitignore). Yeni PDF buraya atılır → ./update.sh
pipeline/         Python işleme hattı (.venv: pymupdf, spacy + en_core_web_sm, wordfreq, playwright)
  config.py       yollar, PIPELINE_VERSION (şu an 7), BASIC_ZIPF=None, MAX_EXAMPLES=3
  extract.py      PDF → metin parçaları + soru no (satır koordinatları, iki sütun), parça aralıkları,
                  sınav bilgisi (kapak + cevap anahtarı), cevap anahtarı {soru: harf}
  nlp.py          spaCy: cümle, lemma, tür (NOUN/VERB/ADJ/ADV/CONJ/PREP/PROPN); (I)…(V) işaretleri önce silinir
  build.py        ANA KOMUT: adlandır → önbellekli işle → filtre/sayım/anlam/örnek → docs/data/words.json
  dictionary.py   FreeDict eng-tur → data/dict_en_tr.json; lookup() kök/İngiliz yazımı/-ing/-ly yedekleri
  wiktionary.py   yedek sözlük (kaikki.org, ters indeks) → data/dict_wikt_en_tr.json
  meanings.py     iki sözlüğün karşılıklarını puanlar (ana ≤4 + diğer ≤4)
  rename.py       PDF adlandırma (--dene = önizleme; üzerine yazmaz)
  import_edits.py uygulamadan dışa aktarılan anlam düzenlemelerini overrides.json'a ekler
data/             curated.json (~790 elle yazılmış YDS anlamı, 'ana | diğer'), phrases.json (kalıplar),
                  overrides.json (KULLANICININ: exclude + meanings; en yüksek öncelik), missing_meanings.txt,
                  cache/ ve dict_*.json (gitignore, yeniden üretilebilir)
docs/             GitHub Pages uygulaması (saf HTML/CSS/JS, derleme yok)
  index.html      tema bayrağı açılışta uygulanır; sekmeler: Words / Study / Settings
  icons/          pembe ikon (icon-v2.svg + PNG'ler). İkon değişirse dosya adını değiştir (iOS önbelleği)
  js/app.js       tüm ekranlar ve mantık (routes, pickMany, buildQueue, drawStudy, renderWord…)
  js/store.js     localStorage "yds-vocab-v1" + migrate() (eski sürüm verilerini dönüştürür)
  js/days.js      tarih yardımcıları
  sw.js           çevrimdışı; ağ öncelikli + no-cache (eski/yeni dosya karışmasın)
  data/words.json build çıktısı (her kelime bir satır)
tests/            test.html (uygulamayı iframe'de açıp ~78 kontrol) + run_tests.py (WebKit + Chrome)
update.sh         build + PDF kontrolü + commit "Update word list (<tarih>)" + push
```

## Veri biçimleri
- **words.json** kelime: `w` kelime, `p` tür (noun/verb/adj/adv/conj/prep/phrase), `m` anlamlar `[[ana…],[diğer…]]`, `c` toplam geçiş, `o` şıkta geçiş, `e` sınav indeksleri, `a` sınav başına sorular `[[sınav, [5, [47,50]]]]` ([ilk,son] = okuma/boşluk parçası), `x` örnekler `{t, e, q, q2?}`, `r` sıklık sırası (kaç sınav → toplam geçiş), `f` biçimler, `z` Zipf.
- **localStorage kartları:** `{known: true, at, s: 1..3}` | `{passed: n, last}`; kayıt yok = New. Ayarlar: `range, rank, listSort, types[], shuffle, theme`. `meanings` = kullanıcının anlam düzenlemeleri. Yeni alan eklenirse `store.js` `migrate()` güncellenmeli.
- **Anlam önceliği:** overrides.json > curated.json > phrases.json (kalıplar) > otomatik (FreeDict + Wiktionary, meanings.py).

## Komutlar
```bash
./update.sh                                          # yeni PDF / overrides değişikliği sonrası: build + commit + push
.venv/bin/python pipeline/build.py                   # sadece build (yayınlamadan kontrol)
.venv/bin/python pipeline/rename.py --dene           # adlandırma önizlemesi
.venv/bin/python pipeline/extract.py "Çıkmışlar/2017 YDS-2.pdf" 60   # çıkarılan metni incele
.venv/bin/python pipeline/import_edits.py <dosya.json> [--dene]       # uygulamadaki anlam düzenlemelerini al
# Testler (proje kökünden):
python3 -m http.server 8766 --bind 127.0.0.1 &  &&  .venv/bin/python tests/run_tests.py
```

## Bilinen durumlar / tuzaklar
- Cevap anahtarı anahtarları önbellekten `"1"`, yeni işlenmiş PDF'te `1` olabilir → ikisini de oku (`build.answer_sentence`).
- YDS düzeni varsayımı: soru 17–26 boşluk doldurma paragrafları (5'er), 43–62 okuma parçaları (4'er). 2018 YDS-3'te 55–58 parçası 54'e bağlanıyor (bilinen istisna).
- Kullanıcı bir kez telefonda (Safari) Study/Progress açılmıyor dedi; WebKit'te üretilemedi, sonra kendiliğinden düzeldi. Hata olursa uygulama kırmızı kutuda gösteriyor (sürüm + sayfa + tarayıcı).
- Testlerde iframe tıklamaları kodla yapılır; Playwright `click` Undo bildirimine takılabilir → `evaluate(...click())` kullan.
- `timeout` komutu macOS'ta yok.
