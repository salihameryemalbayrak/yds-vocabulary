# Plan ve İlerleme

Durum: ✅ bitti · 🔄 sürüyor · ⬜ bekliyor
Son güncelleme: 2026-12-01 (oturum sonu)

**Güncel durum:** uygulama v24 yayında; 19 sınav, 6.989 kelime, %94 anlam kapsaması, 11 bin+ tam örnek cümle. Testler `tests/` klasöründe (78 kontrol, WebKit + Chrome). Kurallar ve yapı için [CLAUDE.md](CLAUDE.md).

## Amaç
Çıkmış YDS PDF'lerinden (şu an 19 sınav, 2013–2021; 2014 YDS-1 eklendi) geçen kelimeleri çıkarıp:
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
- ✅ ~~Temel kelime eşiği~~ → **kaldırıldı (kullanıcı kararı)**: people, make, however, rather gibi 317 yaygın kelime de listede
- ✅ **Bağlaçlar ve edatlar eklendi (kullanıcı isteği):** because, although, whereas, unless, despite, during, throughout, due… (31 bağlaç, 55 edat)
- ✅ **Çok kelimeli kalıplar (kullanıcı isteği):** `data/phrases.json` (~95 kalıp + Türkçe anlam: in spite of, as long as, provided that, on the other hand…); build cümlelerde ve şıklarda arar, ayrı kelime olarak ekler (81'i sınavlarda bulundu). Yeni kalıp = JSON'a bir satır
- ✅ Yeni gelen yüksek sıralı kelimeler + tüm bağlaç/edatlar için elle anlam (curated.json toplam ~790 kelime)
- ✅ Anlam kapsaması **%94** (6.059/6.443): FreeDict + Wiktionary yedeği (`wiktionary.py`, ters indeks, 735 KB) + İngiliz yazımı/-ing/-ed/-ly kök kuralları + 48 elle anlam (`overrides.json`). **En az 3 sınavda geçen kelimelerin %100'ünün anlamı var**; kalan 384 eksik nadir kelime (uygulamada elle eklenebilir)

- ✅ Anlam sıralaması (`meanings.py`): sözlük sırası + sözcük türü uyumu (fiilde -mek/-mak) + iki sözlük uyuşması; bozuk/eski/çok genel karşılıklar geri düşer. Ana anlam (≤4) + "diğer anlamlar" (≤4)
- ✅ `data/curated.json`: en sık **500** kelime için elle yazılmış YDS anlamları (kalıplarla: according to, in spite of, account for...) (öncelik: overrides > curated > otomatik). Kök düzeltmeleri: specie→species, accord→according
- ⬜ Elle anlam listesini 500'ün ötesine genişletmek (isteğe bağlı); 500'den sonraki otomatik anlamlar kullanılabilir ama gürültülü
- ✅ Kullanıcı kararı: passage/paragraph/dialogue vb. soru kalıbı kelimeleri listede kalacak (overrides.json'dan kullanıcı çıkardı)

### 2. Web uygulaması (`docs/`)
> **Arayüz dili tamamen İngilizce** (kullanıcı İngilizcesini geliştirmek istiyor). Yalnızca kelime anlamları Türkçe.

- ✅ Words: sıklık / geçiş sayısı / A–Z sıralama, arama (İngilizce kelime veya Türkçe anlam), durum / tür / sınav filtresi, sonsuz kaydırma
- ✅ **Durumlar sadeleşti (kullanıcı isteği): yalnızca Known / Unknown.** New/Learning/Learned ve aralıklı tekrar kaldırıldı; eski ilerlemedeki Known'lar korunur
- ✅ **Study (kullanıcı isteği):** aralık seçimi Top 100/200/300/500/750/1000/1500/2000/3000/All (seçilen sıralamaya göre); aralıktaki **bilinmeyen** kelimeler bu sırayla kart olarak gelir. Kartta örnek yok; "Show meaning / Hide meaning" kartın içinde anlamları, örnekleri ve sınav/soru tablosunu açıp kapatır (ayrı "Word details" sayfasına gitmez). "I know it" → Known (Undo var); "Pass" → sıranın sonuna (kullanıcı isteği). Sıra her girişte: önce yeni kelimeler, sonda Passed (shuffle grupların içinde). Butonlar ekranın altına sabit.
- ✅ Quick sort sekmesi kaldırıldı (yeni Study ile aynı işi yapıyordu)
- ✅ **Çoklu sınav seçimi (kullanıcı isteği):** Words'te sınav filtresi artık onay kutulu pencere: All exams / tek sınav / birkaç sınav (seçilenlerden herhangi birinde geçen kelimeler)
- ✅ **İkon pembe (kullanıcı isteği, v24):** icon-v2.svg + PNG'ler; yeni dosya adları iOS önbelleği için
- ✅ **Undo her yerden kaldırıldı (kullanıcı isteği, v23):** Study cevapları ve Known/Unknown butonları bildirim göstermez; anlam silme / Reset onay penceresinden sonra yalnızca kısa mesaj
- ✅ **Güç seviyesi + döngülü Study (kullanıcı isteği):** Known tek durum; her Known kelimenin gücü 1–3 (●○○/●●○/●●●). Study bir döngü: aralıktaki gücü 3'ten az bütün kelimeler sırayla tekrar gelir (önce New, sonra Passed, sonra Known zayıftan güçlüye). "I know it" gücü +1 artırır ve kelime sona gider; 3. "I know it"ten sonra (●●● mastered) bir daha gösterilmez. Known kelimede Pass → Unknown (güç silinir). Döngü aralıktaki herkes ●●● olunca biter. Listede ve kelime sayfasında noktalar; ilerleme alt satırında "z mastered"
- ✅ **New / Passed ayrımı (kullanıcı isteği):** Pass sayısı kaydedilir; kartta küçük "New" ya da "Passed n×" etiketi, ilerlemenin altında "x passed · y new". Known/Unknown aynen; Mark as unknown → New. "Show meaning" küçük ve sakin (ince çerçeve, gri yazı)
- ✅ Study: "I don't know it" → **"Pass"** (artık sıranın sonuna gider); "Show / Hide meaning" belirgin buton (soluk mavi, dönen ok) (kullanıcı isteği)
- ✅ **"In the exams" tablosu varsayılan kapalı (kullanıcı isteği, göz yoruyordu):** kelime sayfasında ve Study'deki anlam bölümünde "Show in the exams ▾" butonu açar/kapatır; Study'de her kartta kapalı başlar
- ✅ **Çoklu tür seçimi (kullanıcı isteği):** Words ve Study'de Type artık sınav seçimi gibi onay kutulu pencere (All types / bir / birkaç tür). Ortak `pickMany` penceresi; eski tekli seçim yeni yapıya taşınır
- ✅ **Sıralama Settings'te (kullanıcı kararı, v15'teki "her şey Settings'e" denemesi geri alındı):** Study'de Type + Range + ilerleme + kart; Words'te Type + Exams. Settings → Order: "Words list" ve "Study cards" sıralamaları ayrı ayrı (ikisi de kaydedilir) + Shuffle study cards
- ✅ Filtre/seçenek kutuları yeniden tasarlandı (kullanıcı isteği): hepsi aynı boyutta, üstte küçük başlık (Type / Exams / Sort, Type / Range / Order), özel ok; kısa olanlar yan yana, Sort/Order tam genişlikte
- ✅ Kelime sayfası: "I know this word" yumuşak yeşil, Known iken "Mark as unknown" yumuşak kırmızı; "+ Add meaning" kesikli çerçeve
- ✅ Study butonları yumuşak tonlara çevrildi (canlı kırmızı/yeşil göz yoruyordu); kelime sayfasında belirgin "← Words" geri butonu (kullanıcı isteği)
- ✅ **Tema (kullanıcı isteği):** Settings → Theme: System / Light / Dark (seçim açılışta uygulanır, beyaz parlama yok)
- ✅ **Ters sıralama (kullanıcı isteği):** Words ve Study'de 6 seçenek: Most / Least frequent, Most / Fewest occurrences, A–Z / Z–A (ör. en nadir kelime başta)
- ✅ **Study'de sözcük türü seçimi (kullanıcı isteği):** All types / noun / verb / adjective / adverb / conjunction / preposition / phrase. Aralık, sıralama ve ilerleme seçili türün içinde hesaplanır; seçim kaydedilir. Aralık menüsünde yalnızca türün kelime sayısından küçük aralıklar + "All N" görünür (hata düzeltmesi: 491 zarf varken Top 3000 çıkıyordu); kayıtlı aralık fazla büyükse All kullanılır, tüm türlere dönünce eski aralık geri gelir
- ✅ Kelime detayı: anlamlar, en fazla 3 örnek cümle (**etiketsiz**), **"In the exams" tablosu: her sınav ve o sınavdaki tüm soru numaraları** (ör. "2014 YDS-2: Q16, Q51, Q51–54 (passage), Q76"). Veri: words.json `a` alanı
- ✅ "I know it" listede, detayda ve kartta; hepsinde Undo
- ✅ **Progress sekmesi kaldırıldı, ilerleme Study'nin üstünde (kullanıcı isteği):** seçili aralık için yüzde + tek bar + Known / Unknown. Günle ilgili her şey (seri, günlük sayılar, grafik, günlük kayıt) yok
- ✅ **Sıralama seçimi (kullanıcı isteği):** Study'de aralığın yanında "Most frequent" (en çok sınavda) / "Most occurrences" (toplamda en çok). Aralıkları, kart sırasını ve ilerlemeyi belirler. Words listesinde de aynı adlar. Settings'te "Shuffle study cards" anahtarı
- ✅ **Anlam düzenleme (kullanıcı isteği):** anlam **basılı tutularak** silinir → "Delete this meaning?" onayı → Undo. × butonu YOK. küçük "+ Add meaning" butonu → pencere (yazı kutusu + Cancel / Add; kapanınca anlam listede görünür, kullanıcı isteği), "Reset to dictionary", "edited" işareti
- ✅ Anlam düzenlemelerini dışa aktar (Settings) → `pipeline/import_edits.py <dosya>` → `overrides.json` → build
- ✅ JSON yedek dışa/içe aktarma, "Reset all progress" (onaylı)
- ✅ PWA: manifest, ikonlar, service worker (çevrimdışı)
- ✅ Test: görünmez Chrome'da 30 otomatik kontrol (eski veriden geçiş, Study akışı ve aralıklar, Undo, kelime sayfası tablosu, basılı tutma, Progress, ayarlar) — hepsi geçti

- ✅ Örnek cümlelerdeki (I)…(V) işaretleri temizlendi (636 örnek; kullanıcı isteği)
- ✅ **Yarım örnek cümleler temizlendi (kullanıcı isteği):** örnek ancak büyük harfle başlayıp nokta/ünlemle biten, boşluksuz, soru kalıbı olmayan tam cümle olabilir (3.899 yarım cümle elendi). Boşluklu soru cümleleri cevap anahtarındaki DOĞRU şıkla doldurularak tam cümleye çevrilir (kelime sorusu, cümle tamamlama, iki boşluklu dil bilgisi). Sonuç: 11.189 tam cümle; 1.061 nadir kelimenin örneği yok (3+ sınavda geçenlerden 51)
- ✅ Hata düzeltmeleri: cevap anahtarı yeni işlenen PDF'te de okunuyor (sayı/yazı anahtar farkı); "(V) Similarly" gibi işaretli cümle başları artık özel isim sanılmıyor (PIPELINE_VERSION 7)
- ✅ Liste sıralama adları: "In most exams" (kaç sınavda geçtiği) / "Most occurrences" (toplam geçiş); "18/18 exams" → "18 exams"
- ✅ Kelime sayfasından "Press and hold…" ve "Other meanings" yazıları kaldırıldı (kullanıcı isteği)
- ✅ Hata kutusu: bir hata olursa ekranda kırmızı kutuda gösterilir (sürüm + sayfa + tarayıcı bilgisiyle); Settings'te "App v3"
- ✅ Service worker dosyaları her seferinde sunucuya sorar (eski/yeni dosya karışmasını önlemek için)
- 🔄 Telefonda (Safari) Study/Progress açılmıyor bildirimi — WebKit (Playwright, iPhone 13) ile canlı sitede ve eski veriyle denendi, hata üretilemedi; kullanıcıdan güncel durum bekleniyor
- ✅ Testler artık hem Chrome hem WebKit'te (Safari motoru) çalışıyor: 23 kontrol, hepsi geçti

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
