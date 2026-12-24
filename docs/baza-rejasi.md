# SmartCheck: ma'lumotlar bazasi rejasi (Firestore + Cloudflare R2)

*2026-12-23. Holat: 1-bosqich kodi yozildi va lokal emulyatorda tekshirildi; haqiqiy Firebase/R2 kalitlari kutilmoqda.*

## Hozirgi holat

- Sayt (`web/`) to'liq **mock API** da ishlaydi: `web/src/data/api/index.ts` → `mockApi`. Barcha so'rovlar bitta
  `Api` interfeysi orqali o'tadi (~60 ta metod). Shuning uchun haqiqiy bazaga o'tish — shu interfeysni
  yangi `firebaseApi` bilan amalga oshirish; sahifalarga tegish shart emas.
- Eski backend (`backend/app/services/firebase_service.py`) allaqachon `firebase-admin` + Firestore ishlatgan —
  tajriba bor.
- AI tekshiruv natijalari hozir **xotirada 24 soat** turadi (`backend/app/api/ai_check.py`), keyin yo'qoladi.

## Tanlov: nima qayerda saqlanadi

| Ma'lumot | Qayerda | Nega |
|---|---|---|
| Foydalanuvchilar, kirish | **Firebase Auth** | Telegram orqali kirish — backend "custom token" beradi (bepul). |
| Sinflar, vazifalar, natijalar, ✓/✗ belgilari, tutor darslari, bildirishnomalar | **Firestore** | Real vaqtda yangilanadi, xavfsizlik qoidalari rol bo'yicha. |
| Daftar rasmlari, darslik sahifalari, ovoz fayllari | **Cloudflare R2** | Saqlash arzon, rasm ko'rsatish (egress) bepul. Firestore'da faqat fayl kaliti turadi. |

### Narxlar (2026-dekabr holatiga)

- **Firestore bepul kvotasi**: kuniga 50 000 o'qish, 20 000 yozish, 20 000 o'chirish, 1 GiB saqlash.
  Oshsa — Blaze rejasida faqat ortig'i uchun to'lanadi.
- **R2 bepul qismi**: oyiga 10 GB saqlash, 1 mln yozish (Class A), 10 mln o'qish (Class B); egress har doim bepul.
  Ortig'i: $0.015 / GB-oy.
- **Hisob-kitob (1 maktab, 500 o'quvchi)**: haftasiga 3 sahifa × ~400 KB ≈ oyiga 2.5 GB rasm.
  Taxminan 4 oy bepul, keyin oyiga ~$0.05–0.15. Firestore pilot uchun bepul kvotaga sig'adi.
- Firebase Storage o'rniga R2: Firebase Storage yangi loyihalarda Blaze (karta ulash) talab qiladi
  va egress pullik.

## Maxfiylik va qonun

- **O'zbekiston**: 2026-yil martdagi o'zgartirishdan (Qonun №1125) keyin majburiy mahalliy saqlash faqat
  **biometrik va genetik** ma'lumotlarga (va telekom abonent ma'lumotlariga) tegishli. Daftar rasmlari va ismlar
  chet elda saqlanishi mumkin, lekin shartlar bilan. Vazirlar Mahkamasi ro'yxati to'liq tasdiqlanganini
  yuridik maslahatchi bilan tekshirish kerak.
- **Bizning qoidamiz o'zgaradi**: avval "bolalar rasmlari bulutga chiqmaydi" edi. R2 bilan rasmlar bulutda
  *saqlanadi*. AI tahlili esa avvalgidek **faqat lokal** (o'qituvchi kompyuteri rasmni R2'dan vaqtinchalik
  havola orqali oladi).
- Choralar:
  - R2 bucket **yopiq**: rasm faqat 10 daqiqalik imzolangan havola orqali ochiladi;
  - kalitlar faqat serverda (env); brauzerga hech qachon berilmaydi;
  - o'quvchi rasmlari **120 kundan keyin avtomatik o'chiriladi** (R2 lifecycle qoidasi);
  - fayl nomlarida ism yo'q, faqat tasodifiy ID;
  - yuz rasmlari olinmaydi (ular biometrik bo'lib qolishi mumkin).

## Firestore tuzilmasi (qisqa)

```
users/{uid}                 role, name, telegramId, schoolId
schools/{id}
classes/{id}                teacherId, name, grade, subject, studentIds[]
homeworks/{id}              classId, teacherId, problems[], key, deadline
submissions/{id}            homeworkId, studentId, pages[{r2Key, marks[{label, box, at, status}]}],
                            score, percent, detail[], status
checkJobs/{id}              teacherId, classId, stage, done, total
tutorLessons/{id}           studentId, prompt, scenario, status
notifications/{uid}/items/{id}
omrTests/{id}
```

Xavfsizlik qoidalari: o'qituvchi faqat o'z sinflarini, o'quvchi faqat o'zini, ota-ona faqat bog'langan
farzandini ko'radi. Qoidalar Firebase emulyatorida testlar bilan tekshiriladi.

## Rasm yuklash oqimi

1. Brauzer → backend: `POST /api/uploads/presign` (fayl turi, hajmi) → imzolangan PUT havola + `r2Key`.
2. Brauzer rasmni to'g'ridan-to'g'ri R2'ga yuklaydi (server orqali o'tmaydi).
3. `r2Key` Firestore hujjatiga yoziladi.
4. Ko'rsatishda backend 10 daqiqalik GET havola beradi.

Backend uchun `boto3` (S3-mos API) kerak bo'ladi — Apache-2.0 litsenziya, ruxsat etilgan.

## 1-bosqich: nima qilindi (emulyatorda)

- **Sayt** `VITE_DATA=firebase` bilan haqiqiy bazada ishlaydi (`web/src/data/cloud/`), bo'lmasa avvalgidek mock.
  Ulangan: kirish, rol tanlash, sinf yaratish, sinfga kod bilan qo'shilish, vazifa berish, rasm bilan topshirish,
  natija, o'qituvchi bahosi, bildirishnomalar, ota-onani kod bilan bog'lash. Qolganlari hozircha mock'dan.
- **Rasmlar** brauzerda WebP'ga siqiladi (1600 px, ~200 KB) va R2'ga imzolangan havola bilan to'g'ridan-to'g'ri yuklanadi.
- **Backend** `backend/app/cloud/` (omr_server ichida, `/api/cloud/*`): Telegram → Firebase token, rol, sinf,
  qo'shilish, ota-ona, R2 havolalari. Mavjud auth/bot kodi o'zgarmadi.
- **AI worker** (`app/cloud/worker.py`, `CLOUD_WORKER=1`): o'qituvchi kompyuterida topshirilgan ishlarni R2'dan o'qib,
  lokal Qwen bilan tekshiradi va bahoni yozadi. Rasm tashqi AI'ga chiqmaydi.
- **Xavfsizlik qoidalari** `firebase/firestore.rules` + testlar (`cd firebase && npm test`).
  Javob kaliti alohida hujjatda — o'quvchi ko'rmaydi.

## Kirish (2026-12-25)

- Sayt yopiq: birinchi sahifa va kirish/ro'yxatdan o'tishdan boshqa hamma sahifa `Gate` orqali o'tadi (`RoleLayouts.tsx`).
- **Demo hisob**: bitta umumiy login, namunaviy ma'lumotlar, uch rol. Kodda faqat parol xeshi (`web/src/data/demo.ts`).
- **Haqiqiy hisob**: email + parol (Firebase Auth), **serversiz**. Profil, rol, sinf, qo'shilish, ota-onani ulash va siqilgan
  daftar rasmlari to'g'ridan-to'g'ri Firestore'ga yoziladi; hamma ruxsat `firebase/firestore.rules` da (testlar: `firebase/tests`).
  R2 va Render kirish uchun kerak emas. Server faqat Telegram bilan kirish va AI tekshiruvchi (worker) uchun kerak.
- Rasm Firestore'da 900 KB gacha; bepul 1 GB taxminan 4 000 sahifaga yetadi, keyin R2'ga o'tiladi.
- `VITE_DATA=firebase` bo'lmasa ro'yxatdan o'tish "tez orada ochiladi" deb turadi.
- Haqiqiy hisobda hali namuna ma'lumotdan: savollar bazasi, mashqlar, test blanklari, tekshiruv navbati.

### Lokal ishga tushirish (kalitsiz)

```
firebase/dev.sh emulators   # Firebase emulyatori (Java 21 kerak), panel: http://127.0.0.1:4000
firebase/dev.sh s3          # R2 o'rnida moto S3
firebase/dev.sh api         # cloud API + worker, :8100
firebase/dev.sh web         # sayt, http://localhost:5174
```

### Haqiqiyga o'tish

1. Firebase loyihasi (Spark, bepul) → Firestore (eur3) → Authentication → Email/Password → web ilova.
2. `firebase deploy --only firestore` (qoidalar va indekslar). **Qoidalarsiz saytni yoqmang.**
3. Web config `web/.env` ga (maxfiy emas), `VITE_DATA=firebase`.
4. Authentication → Settings → Authorized domains: sayt domeni.
5. Keyinroq, AI avtomatik tekshirishi uchun: service account kaliti faqat worker kompyuterida (`backend/cloud.env.example`).

## Bosqichlar

1. **Siz**: Firebase loyihasi (Spark yetarli) va Cloudflare akkaunti + R2 bucket ochasiz. Kalitlarni Render/Vercel
   env'iga o'zingiz qo'yasiz.
2. Backend: Telegram → Firebase custom token; `uploads/presign`; AI natijalarini xotira o'rniga Firestore'ga yozish.
3. Web: `firebaseApi` — avval kirish, sinflar, vazifa topshirish, natijalar; qolganlari vaqtincha mock'dan.
4. Xavfsizlik qoidalari + emulyator testlari.
5. Tutor darslari va bildirishnomalar.

## Manbalar

- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/)
- [Firestore quotas](https://docs.cloud.google.com/firestore/quotas), [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans)
- [Daryo: Uzbekistan amends personal data law (2026-03)](https://daryo.uz/en/2026/03/29/uzbekistan-amends-personal-data-law-for-domestic-storage-and-regulated-foreign-processing/)
- [Kun.uz: 49 countries for simplified transfers (2026-08)](https://kun.uz/en/news/2026/08/04/uzbekistan-approves-49-countries-for-simplified-personal-data-transfers)
- [DLA Piper: Data protection in Uzbekistan](https://www.dlapiperdataprotection.com/?c=UZ&t=law)
