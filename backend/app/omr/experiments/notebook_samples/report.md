# Daftar namunalari bilan model sozlash — natijalar

Ma'lumot: bitta odam qo'lyozmasi, 3 ta surat.
- 1–2-sahifa: 0–9 va a–d belgilari, har biridan 22–32 ta, **jami 389 ta**. Avtomatik kesilgan, qator bo'yicha yorliqlangan, ko'z bilan tekshirilgan: `preview_page_*.jpg`.
- 3-sahifa: 32 ta "savol + harf" juftligi. 5 tasi noaniq (o'zim ham ikkilandim), **27 tasi baholandi**. Bu sahifa o'qitishda ishlatilmadi.

## Natijalar

| Model | Toza namunalar (joy qoidasi bilan) | Toza namunalar (qoidasiz) | 3-sahifa: harf | 3-sahifa: savol raqami |
|---|---|---|---|---|
| Hozirgi (EMNIST, digits.onnx + letters.onnx) | 88,4% | 65,3% | 92,6% (25/27) | 70,4% |
| Bizning CNN, faqat EMNIST | 81,7% | 76,9% | 96,3% | 55,6% |
| **EMNIST + sizning namunalaringiz** | **93,3%** | 90,5% | **100% (27/27)** | 70,4% |
| Faqat sizning namunalaringiz | 91,8% | — | 96,3% | 66,7% |

"Toza namunalar" ustunlari kross-validatsiyada o'lchandi: har belgining bir qatorida o'qitib, ikkinchi qatorida tekshirildi.

## Savol raqami xatolari: tanish emas, ajratish

- 27 ta juftlikdan 6 tasida raqamlar noto'g'ri bo'laklarga ajratildi:
  - "1a" bitta bo'lak bo'lib qoldi;
  - "50", "20", "96", "99" uchtaga bo'lindi;
  - "7" ikkiga bo'lindi.
- To'g'ri ajratilgan 21 tadan 19 tasini ikkala model ham to'g'ri o'qidi. Ikkala xato ham ilgakli "1" ning "4" deb o'qilishi: "10" → "47"/"67", "19" → "47".

## Xulosa

1. **Joy qoidasi eng katta foyda beradi (+23 ball, o'qitishsiz).** U savol raqami joyida faqat raqamni, javob joyida faqat a–d ni tanlashni anglatadi. Hozirgi modellar uni allaqachon ishlatadi.
2. **Namunalar bilan sozlash foydali.**
   - Toza belgilarda 88% → 93%.
   - 3-sahifadagi harflar 92,6% → 100%.
   - Asosiy tuzalgan xatolar: a↔d, 6↔8, 4↔9.
   - Bu **bitta odamning** qo'lyozmasi uchun. Boshqa o'quvchilarda foyda kamroq bo'ladi: 10–20 kishidan shunday sahifa kerak.
3. **Hozir eng katta muammo — tegib turgan belgilarni ajratish.** Savol raqami xatolarining 6/8 qismi shundan. Keyingi qadam modelni yanada o'qitish emas, ajratishni yaxshilash:
   - tanuvchi model yordamida bir nechta bo'lish variantini sinab, eng ishonchlisini tanlash;
   - ketma-ketlik qoidasini qo'shish: savollar odatda 1, 2, 3… tartibda bo'ladi.
4. **Faqat namunalar bilan (EMNIST'siz) ham 92%.** Lekin EMNIST bilan birga eng barqaror natija chiqdi.

## Fayllar

| Fayl | Vazifasi |
|---|---|
| `segment.py` | Siyohni katak va qizil hoshiyadan ajratadi (rang bo'yicha) |
| `build_dataset.py` | Belgilarni kesib, `dataset/` ga yozadi |
| `pairs.py` | 3-sahifa juftliklarini ajratadi |
| `evaluate.py`, `baseline.py`, `finetune.py` | Baholash va o'qitish |
| `results.json` | Natijalar |
| `model_B.pt` | Sozlangan model |
