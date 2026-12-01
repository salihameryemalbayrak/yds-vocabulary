# YDS Kelime Çalışma Uygulaması

Çıkmış YDS sınavı PDF'lerinden kelime listesi çıkaran ve telefonda/tarayıcıda çalışılabilen (PWA, GitHub Pages) bir uygulama. Ayrıntılı plan ve ilerleme: [PLAN.md](PLAN.md).

## Çalışma kuralları (önemli)
- Kullanıcıyla **Türkçe** konuş.
- **Her komut/işlemden önce** ne yapacağını ve nedenini sade Türkçeyle açıkla; özellikle silme, üzerine yazma, internetten indirme, kurulum, git/GitHub işlemlerinden önce.
- Dosya silme veya mevcut veriyi yeniden oluşturma gibi işlemler için önce onay iste.
- Her adım bitince [PLAN.md](PLAN.md)'deki ilerleme listesini güncelle.
- `Çıkmışlar/` içindeki PDF'ler **asla** git'e eklenmez ve yayınlanmaz (telif ÖSYM'de).
- Uygulama Claude'a bağlı olmamalı: çalışma anında yapay zekâ/API çağrısı yok.
- **Web uygulamasının arayüzü tamamen İngilizce** (buton, menü, mesaj); yalnızca kelime anlamları Türkçe. Kullanıcıyla sohbet Türkçe.
- Silme gibi geri dönüşü zor işlemler uygulamada basılı tutma + onay + Undo ile yapılır; tek dokunuşla silme yok.
- **Git commit mesajları İngilizce** yazılır (update.sh'nin otomatik mesajı dahil).

## Klasör yapısı
```
Çıkmışlar/        PDF'ler (girdi; yeni PDF buraya atılır), adlar: '2021 YDS-1.pdf'
pipeline/         Python işleme hattı
  config.py       yollar ve ayarlar (BASIC_ZIPF = None → yaygın kelime filtresi kapalı, PIPELINE_VERSION)
  extract.py      PDF -> metin parçaları + soru numarası (satır koordinatlarından, iki sütun),
                  sınav adı (cevap anahtarı sayfasından), cevaplar
  nlp.py          spaCy ile cümle bölme + lemma; isim/fiil/sıfat/zarf + bağlaç (CONJ) + edat (PREP)
  dictionary.py   FreeDict eng-tur -> data/dict_en_tr.json; lookup() kök/yazım yedekleri
  meanings.py     iki sözlüğün karşılıklarını puanlayıp sıralar (ana + diğer anlamlar)
  wiktionary.py   yedek sözlük: kaikki.org Türkçe girdilerinden ters indeks -> data/dict_wikt_en_tr.json
  rename.py       PDF'leri '<yıl> YDS-<no>.pdf' formatına adlandırır (--dene: önizleme)
  import_edits.py uygulamadan dışa aktarılan anlam düzenlemelerini overrides.json'a ekler
  build.py        ana komut: önce adlandırma, sonra önbellekli işleme, docs/data/words.json üretir
data/             sözlükler, önbellek (cache/), overrides.json (kullanıcının anlam düzeltmesi / hariç tutma),
                  curated.json (sık kelimeler için elle yazılmış anlamlar, 'ana | diğer' biçimi),
                  phrases.json (çok kelimeli bağlaç/kalıplar + anlamları; build bunları metinde arar),
                  exams.json (sınav adı düzeltme, opsiyonel), missing_meanings.txt (rapor)
docs/             GitHub Pages'te yayınlanan web uygulaması (saf HTML/JS, derleme yok)
  index.html, style.css, manifest.json, sw.js (çevrimdışı), icons/
  js/app.js       ekranlar: Words, word detail, Study, Progress, Settings
  js/days.js      gün hesabı (?day=N ile test)
  js/store.js     ilerleme (yalnızca Known kelimeler) + anlam düzenlemeleri localStorage'da ("yds-vocab-v1"), eski veriden geçiş
  data/words.json build çıktısı (her kelime bir satır)
.venv/            Python sanal ortamı
```

## Yayın
- GitHub: https://github.com/salihameryemalbayrak/yds-vocabulary (herkese açık)
- Uygulama: https://salihameryemalbayrak.github.io/yds-vocabulary/ (Pages, `main` dalı, `/docs`)
- Güncelleme: `./update.sh` (PDF yüklenmeye çalışılırsa durur)

## Komutlar
```bash
.venv/bin/python pipeline/dictionary.py     # sözlüğü bir kez oluştur
.venv/bin/python pipeline/build.py          # PDF'leri adlandır + işle, kelime verisini üret
.venv/bin/python pipeline/rename.py --dene  # adlandırma önizlemesi
.venv/bin/python pipeline/extract.py <pdf>  # tek PDF'in çıkarılan metnini göster (hata ayıklama)
python3 -m http.server -d docs              # uygulamayı yerelde dene (?day=3 → 3 gün sonrasını test et)
.venv/bin/python pipeline/import_edits.py <indirilen.json> [--dene]  # anlam düzenlemelerini al
./update.sh                                 # build + git push (yeni PDF sonrası)
```

## Notlar
- PDF'lerin hepsinde metin katmanı var (OCR gerekmiyor). Sınav bilgisi kapaktan okunur (tarih, YDS/N ya da İlkbahar=1/Sonbahar=2); kapakta numara yoksa cevap anahtarı sayfasına bakılır (ör. 2020 Eylül = YDS/1). Yanlışsa `data/exams.json` ile (dosya adına göre) düzeltilir.
- `PIPELINE_VERSION` artırılırsa tüm PDF'ler yeniden işlenir (şu an 7).
- words.json kelime alanları: `w` kelime, `p` tür, `m` anlamlar, `c` geçiş, `o` şıkta geçiş, `e` sınavlar, `a` sınav başına soru numaraları `[[sınav, [5, [47,50], ...]]]` ([ilk,son] = parça), `x` örnekler `{t, e, q, q2?, s?}` (uygulamada örneklerin etiketi gösterilmez), `r` sıklık sırası, `f` biçimler, `z` Zipf.
- Kelime durumları yalnızca **Known / Unknown** (kullanıcı kararı); aralıklı tekrar yok. Known'un içinde **güç** (s = 1..3): Study döngüsünde her "I know it" +1, 3 = mastered (bir daha gösterilmez). Unknown'un içinde New / Passed (Pass sayısı).
- localStorage kartları: `{known: true, at, s}` | `{passed: n, last}`; kayıt yok = New.
- YDS düzeni varsayımı: soru 17–26 boşluk doldurma paragrafları (5'er soru), 43–62 okuma parçaları (4'er soru).
