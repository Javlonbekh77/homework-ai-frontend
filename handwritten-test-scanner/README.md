# Handwritten Test Scanner

Daftarga qo'lda yozilgan test javoblarini ("1a", "10 b", "58. c", "100d") suratdan o'qiydigan to'liq lokal tizim.
Tashqi AI API, bulutli OCR yoki LLM ishlatilmaydi. Asosiy vazifa: har bir savol raqamini o'z harfi bilan
ishonchli juftlash, joylashuv qanday bo'lishidan qat'i nazar (bitta ustun, ko'p ustun, notekis ustunlar,
qatorlab, 100 tagacha savol, aralash tartib).

## O'rnatish (macOS, Apple Silicon)

```bash
cd handwritten-test-scanner
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

Modellar uchun EMNIST byclass fayllari kerak (`emnist-byclass-{train,test}-{images-idx3,labels-idx1}-ubyte.gz`).
Ular ochiq NIST datasetidan olinadi. Joylashuvi `HTS_EMNIST_DIR` muhit o'zgaruvchisi bilan beriladi;
standart joy repo yonidagi `../../.emnist`.

```bash
python -m scripts.build_template_bank   # strict_algorithm: andozalar banki, ~10 s
python -m scripts.train_classifier      # classical_ml: HOG + SVM, ~1.5 daqiqa
```

## Ishga tushirish

```bash
python -m uvicorn app.main:app --host 127.0.0.1 --port 8010
```

Brauzerda http://127.0.0.1:8010 ni oching. Interfeysda 4 ta sahifa bor:
1. **Skanerlash:** rasm yuklash yoki suratga olish, savollar soni (1–100), tanish rejimi.
2. **Ko'rib chiqish:**
   - asl rasm ustida ramkalar; jadvaldagi qatorni bossangiz, rasmdagi joyi belgilanadi;
   - ishonch chiziqlari (son, harf, juftlash);
   - shubhali juftliklarning kesmasi;
   - tuzatish (savol yoki javob), rad etish, qo'lda qo'shish;
   - "+data" tugmasi belgilarni datasetga qo'shadi.
3. **Javob kaliti:** A/B/C/D tugmalari yoki tez kiritish (`ABCD…` yoki `1a 2c 3d`), to'liqlik tekshiruvi.
4. **Natija:** to'g'ri, noto'g'ri, javobsiz va hal qilinmagan savollar soni, foiz, savolma-savol jadval, CSV va JSON eksport.

Telefondan foydalanish uchun serverni `--host 0.0.0.0` bilan ishga tushiring va bir xil Wi-Fi tarmog'ida
kompyuterning IP manzilini oching. Kamera bilan suratga olish uchun brauzer HTTPS talab qilishi mumkin;
galereyadan yuklash har doim ishlaydi.

### Rasmni API orqali yuborish

```bash
curl -F file=@varaq.jpg -F expected_question_count=20 -F recognition_mode=classical_ml -F debug=true \
     http://127.0.0.1:8010/api/recognize
```

| Endpoint | Vazifasi |
|---|---|
| `POST /api/recognize` | rasm, `expected_question_count`, `recognition_mode`, `debug` → tanish natijasi |
| `GET /api/scans/{id}` | xom natija + tuzatishlar + joriy javoblar |
| `GET /api/scans/{id}/annotated`, `/original`, `/crops/{pair_id}` | rasmlar |
| `POST /api/scans/{id}/corrections` | `confirm`, `set`, `reject`, `add` (xom natijadan alohida saqlanadi) |
| `POST /api/scans/{id}/label` | tasdiqlangan juftlik belgilarini datasetga yozish |
| `POST /api/answer-keys`, `GET /api/answer-keys/{id}` | javob kalitlari |
| `POST /api/scans/{id}/grade`, `GET /api/scans/{id}/result` | baholash |

## Qanday ishlaydi

```
rasm → sifat (xiralik, yorug'lik, kontrast) → EXIF burilishi → sahifa chegarasi va perspektiva
     → qiyshiqlik (Hough) → yorug'likni tekislash → siyoh maskasi (3 variant) va katakni olib tashlash
     → segmentatsiya (bo'laklarni birlashtirish, tegib ketganlarni bo'lish) → belgi tanish (14 sinf: 0-9, A-D)
     → juftlash (Hungarian) → raqamlarni songa yig'ish → tekshiruv (1..100, takror, yo'q, diapazon)
     → ishonch va holat → eng yaxshi siyoh varianti → natija (asl rasm koordinatalarida)
```

- **Katak:** katak qadami FFT bilan topiladi. Uzun to'g'ri chiziqlar alohida maska bo'ladi va siyoh chegarasi
  katak chiziqlarining qoralik darajasidan yuqoriga qo'yiladi. Shuning uchun katak ustidan o'tgan "1", "4", "b"
  chiziqlari saqlanadi. Rangga qarab qat'iy chegara qo'yilmaydi.
- **Barcha masofalar median belgi balandligiga (H) nisbatan** o'lchanadi, piksellar qattiq yozilmagan.
- **Juftlash (`core/spatial_association.py`).** Bu eng muhim qism. Har bir "harf nomzodi" bilan "sonning oxirgi
  raqami nomzodi" orasida narx hisoblanadi: bo'shliq, tayanch chiziq farqi, o'lcham, tanuvchining rol ishonchi va
  "o'ng tomonida yaqin belgi bormi" belgisi. Har bir harf uchun "juftsiz qolish" varianti ham bor. Masala butun
  sahifa bo'yicha `scipy.optimize.linear_sum_assignment` bilan yechiladi, keyin ziddiyatlar hal qilinadi.
  Ikkita variant narxi yaqin bo'lsa, juftlik "noaniq" deb belgilanadi. Hech narsa majburan juftlanmaydi.
- **Kontekst.** Belgi qaysi o'rinda turganini (son yoki harf) joylashuv hal qiladi. Aniq belgi esa faqat
  shu guruh ichida tanlanadi: harf o'rnidagi "9"ga o'xshash belgi "a" bo'ladi.
- **Grammatika:** `SON [ajratuvchi] HARF`. Nuqta, chiziqcha va ")" ajratuvchi hisoblanadi. 0, 05, 101 kabi
  sonlar yaroqsiz deb belgilanadi va to'g'rilab yuborilmaydi; o'rniga variantlar taklif qilinadi.
- **Kalit tanishga aralashmaydi.** U faqat `grading_service` ichida ishlatiladi (bu test bilan tekshiriladi).

### Tanish rejimlari

| Rejim | Usul | O'qitilgan model |
|---|---|---|
| `strict_algorithm` | andozalar banki (har sinfga 40 ta haqiqiy EMNIST namunasi + sizning namunalaringiz): piksel korrelyatsiyasi, HOG o'xshashligi, tuzilish (halqalar soni va joyi, skelet uchlari, nisbat) | yo'q |
| `classical_ml` | HOG + Hu momentlari + tuzilish + proyeksiyalar → SVM (RBF) | ha, EMNIST'da |

Ikkalasi ham chuqur neyron tarmoqsiz va to'liq lokal ishlaydi. Ballar kalibrlangan ehtimollik emas:
`classical_ml` uchun bu Platt usulidagi ehtimollik (EMNIST'da moslashtirilgan), `strict_algorithm` uchun
o'xshashlik balli.

### Holatlar va ishonch

Har bir juftlik uchun to'rtta ball hisoblanadi: son, harf, juftlash va segmentatsiya. Holatlar:
`accepted`, `needs_review`, `unreadable`, `duplicate`, `out_of_range`; yo'q savollar `missing_questions` ro'yxatida.

Qabul chegaralari taxmin qilinmagan, o'lchov asosida tanlangan:
`python -m scripts.calibrate_thresholds --mode classical_ml` (benchmark'dan boshqa sahifalarda,
maqsad: qabul qilinganlar aniqligi ≥ 99.5%). Baholash faqat tasdiqlangan javoblar bo'yicha qilinadi.
Hal qilinmagan javob qolsa, natija `"final": false` bo'ladi.

## Benchmark

```bash
python -m scripts.benchmark --mode both --pages 3 --json debug/benchmark.json
python -m scripts.evaluate_recognition --debug     # haqiqiy suratlar: tests/fixtures/real/
```

**Sintetik sahifalar.** Ular EMNIST **test** qismidagi haqiqiy qo'lyozma belgilaridan yig'ilgan; bu belgilar
o'qitishda ishlatilmagan. Sahifalarga katak, chiziq, oq qog'oz, ko'k/qora/binafsha ruchka, burilish va
perspektiva qo'shilgan. Jami 16 holat × 3 sahifa = 48 sahifa, 903 juft.

| Ko'rsatkich | classical_ml | strict_algorithm |
|---|---|---|
| **Aniq juft** (son + harf + juftlash) | **91.5%** | 79.1% |
| Topilgan juftlar | 97.8% | 95.7% |
| Raqam aniqligi | 94.2% | 87.4% |
| Harf aniqligi | 96.6% | 91.7% |
| Ko'p xonali son aniqligi | 92.0% | 81.5% |
| Juftlash aniqligi | 99.2% | 99.3% |
| **Avtomatik qabul qilinganlar aniqligi** | **99.0%** | 99.2% |
| Qamrov (avtomatik qabul) | 76.6% | 41.6% |
| Ko'rib chiqish ulushi | 23.5% | 58.4% |
| Sahifa to'liq aniq | 45.8% | 16.7% |
| Yo'q savollarni topish | 6/6, yolg'on 0 | 6/6, yolg'on 0 |
| Takrorni topish | 3/3 | 3/3 |
| Vaqt (o'rtacha / eng ko'p) | 493 / 1711 ms | 311 / 676 ms |

Belgi tanuvchilar EMNIST test qismida, kontekst ichida (raqam o'rnida faqat raqamlar, harf o'rnida faqat
harflar) quyidagicha ishladi:
- `classical_ml`: raqamlar 98.3%, harflar 98.0%;
- `strict_algorithm`: raqamlar 93.0%, harflar 92.2%.

Benchmark jarayonining eng yuqori xotirasi ~1.3 GB. Uning katta qismi EMNIST test to'plamini yuklashdan
keladi; serverning o'zi ancha kam ishlatadi.

**Haqiqiy suratlar.** Hozircha bitta haqiqiy surat bor (`tests/fixtures/real/real_01.jpg`): 10 juft,
3 ustunli katakli daftar.

| | classical_ml | strict_algorithm |
|---|---|---|
| Aniq juft | 9/10 | 7/10 |
| Avtomatik qabul | 5 ta, xatosi 0 | 4 ta, xatosi 0 |

Xato bo'lgan juft "6a": "6" ustidan qayta yozilgan va "8" deb o'qildi. Tizim natijani jimgina qabul qilmadi:
uni "8 takror" deb ko'rib chiqishga yubordi.

**Muhim:** bitta surat bilan haqiqiy aniqlik haqida xulosa qilib bo'lmaydi. Turli o'quvchilar yozgan kamida
20–30 ta varaq kerak. Ularni `tests/fixtures/real/` ga qo'ying va `labels.csv` ga
(`image,question,answer`) qo'lda yozing.

## Datasetni kengaytirish

- **Veb orqali:** Ko'rib chiqish sahifasida juftlikni tuzating yoki tasdiqlang, keyin "+data" ni bosing.
  Belgilar `dataset/digits/<d>/` va `dataset/letters/{upper,lower}_<x>/` papkalariga yoziladi. Har bir
  namuna yonida yozuvchi nomi bilan `.json` fayl bo'ladi.
- **Terminal orqali:** `python -m scripts.label_characters RASM.jpg --writer oquvchi_07`.
- **Keyin:** `python -m scripts.build_template_bank && python -m scripts.train_classifier`.
  O'qitishda bitta yozuvchining namunalarini chetda qoldirish mumkin: `--exclude-writer oquvchi_07`.
  Shunda yozuvchi bo'yicha ma'lumot sizib ketmaydi.

Faqat foydalanuvchi tasdiqlagan belgilar yoziladi. Tekshirilmagan tanish natijalari hech qachon avtomatik
qo'shilmaydi.

## Testlar

```bash
python -m pytest -q
```

Jami 46 ta test:
- **Joylashuv va juftlash, OCR'siz:** sun'iy to'rtburchaklar bilan sinaladi. Holatlar: A–E joylashuvlari,
  100 ta savol, aralash tartib, yo'q savollar, takrorlar, yolg'iz belgilar, ajratuvchilar, 0 va 101 kabi
  yaroqsiz sonlar, tik siljish.
- **Tasvirni tayyorlash:** katak ustidagi chiziqlar saqlanadi, burilish to'g'rilanadi, nisbat buzilmaydi,
  sifat ogohlantirishlari ishlaydi.
- **To'liq jarayon:** sintetik sahifalar va haqiqiy surat bilan.
- **API:** validatsiya; tanish → tuzatish → kalit → baholash.

## Debug rasmlari

`debug=true` (API) yoki `--debug` (skript) bilan quyidagi rasmlar saqlanadi:
`01_original` → `02_corrected` → `03_ink_mask` → `04_grid_removed` (qizil: olib tashlangan chiziqlar)
→ `05_binary` → `06_components` (ko'k ramka va tanish) → `07_character_groups` → `08_associations`
(juftlash chiziqlari: yashil qabul, sariq ko'rib chiqish, qizil xato) → `09_final_annotated`
(asl rasm koordinatalarida).

## Ma'lum cheklovlar

- **Haqiqiy suratlar juda kam (1 ta).** Chegaralar sintetik sahifalarda kalibrlangan. Haqiqiy daftar yozuvi
  boshqacha bo'lishi mumkin, shuning uchun ko'proq haqiqiy varaq yig'ib, chegaralarni qayta kalibrlash kerak.
- **EMNIST amerikacha yozuv uslubida.** "1" ni bayroqchali yozish, "7" ni chiziqcha bilan yozish kabi
  mahalliy uslub belgilarida ishonch pastroq; mahalliy namunalar qo'shish buni yaxshilaydi.
- **Ustidan qayta yozilgan yoki o'chirilgan belgilar** faqat qisman aniqlanadi (qalin siyoh dog'i bo'yicha).
  Ular ko'pincha takror yoki past ishonch orqali ko'rib chiqishga tushadi.
- **Bir-biriga juda yaqin yoki tegib ketgan ustunlar.** Ular yonma-yon "so'z" bo'lib qolsa, juftlash
  noaniq deb belgilanadi.
- **Qavs ")" ni aniqlash** shaklga asoslangan. Kuchli bukilgan "1" qavs deb olinishi mumkin.
- **`strict_algorithm` sezilarli kuchsizroq.** U ko'proq javobni ko'rib chiqishga yuboradi, lekin qabul
  qilganlarida aniqlik yuqori.
- **100% aniqlik kafolatlanmaydi.** Shubhali javoblar doim inson ko'rib chiqishiga yuboriladi.
