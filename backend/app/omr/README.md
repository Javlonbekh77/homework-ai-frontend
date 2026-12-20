# OMR laboratoriya — daftar suratidan javoblarni AI API'siz o'qish

Doiraga olingan **misol raqami** va to'rtburchakka olingan **javob**ni OpenCV + kichik CNN (ONNX) bilan o'qiydi.
Sinov sahifasi: web ilovadagi `/lab/omr` (menyuda yo'q, parol bilan).

| Fayl | Nima |
| --- | --- |
| `reader.py` | `read_page(image)` — shakllarni topish, belgilarni o'qish, doira ↔ to'rtburchak bog'lash |
| `digits.py` | MNIST uslubidagi normalizatsiya + `models/digits.onnx` (onnxruntime, torch kerak emas) |
| `router.py` | `GET /api/lab/omr/ping`, `POST /api/lab/omr/read`, `POST /api/lab/omr/samples` |
| `evaluate.py` | sintetik sahifalarda o'lchash |
| `proto.py` | asl prototip (`--model cnn\|svm` bilan solishtirish) |
| `training/` | modelni qayta o'qitish (torch) |
| `data/` | saqlangan kesmalar (git'ga kirmaydi, URL orqali berilmaydi) |

## Telefondan sinash (lokal + HTTPS tunnel)

Telefonda kamera (`getUserMedia`) faqat **HTTPS** sahifada ishlaydi. Shuning uchun lokal serverni
[cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/do-more-with-tunnels/trycloudflare/)
"quick tunnel" orqali vaqtinchalik `https://…trycloudflare.com` manziliga chiqaramiz. Akkaunt kerak emas.

```
telefon ──HTTPS──▶ trycloudflare.com ──▶ localhost:5173 (Vite) ──/api──▶ localhost:8000 (FastAPI)
```

Frontend va backend bitta manzilda bo'ladi (Vite `/api` ni backend'ga uzatadi), shuning uchun CORS yoki
ikkinchi tunnel kerak emas.

### 1. Bir martalik tayyorgarlik

```bash
brew install cloudflared            # macOS (Linux/Windows: yuqoridagi havoladan)
```

Python 3.11+ va Node 20+ kerak.

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
```

```bash
cd web
npm install
```

### 2. Backend (1-terminal)

```bash
cd backend
LAB_PASSWORD='uzun-va-tasodifiy-parol' .venv/bin/python main.py
```

Server `http://localhost:8000` da ishlaydi. Lokalda Firebase kalitlari bo'lmasa, logda
"Firebase initialization failed" chiqadi — lab uchun bu muhim emas.

Tekshirish:

```bash
curl -H "X-Lab-Password: uzun-va-tasodifiy-parol" http://localhost:8000/api/lab/omr/ping
```

### 3. Frontend (2-terminal)

```bash
cd web
TUNNEL=1 npm run dev
```

`TUNNEL=1` jonli yangilanish (HMR) tunnel orqali ham ishlashi uchun. Backend boshqa portda bo'lsa:
`API_PROXY=http://localhost:9000 TUNNEL=1 npm run dev`.

### 4. Tunnel (3-terminal)

```bash
cloudflared tunnel --url http://localhost:5173
```

Bir necha soniyadan keyin logda manzil chiqadi, masalan `https://red-fox-1234.trycloudflare.com`.

### 5. Telefonda

1. Telefonda `https://<manzil>.trycloudflare.com/lab/omr` ni oching (iPhone'da Safari, Android'da Chrome).
2. Parolni kiriting.
3. Kameraga ruxsat bering → daftar sahifasini ramkaga joylang → **Suratga olish**. Yoki **Galereyadan tanlash**.
4. Jadvalda "To'g'ri javob" ustunini to'ldiring (yoki **Hammasini to'g'ri deb belgilash** va xatolarini tuzating),
   ishonch chegarasini suring, **Saqlash** bosing.

Saqlangan kesmalar `backend/app/omr/data/samples/<read_id>/` ga tushadi (har bir belgi: `.png` + `.json`).

### Xavfsizlik

- Tunnel ishlab turgan paytda manzil **internetda ochiq**. Kuchli `LAB_PASSWORD` qo'ying va sinovdan keyin
  cloudflared'ni `Ctrl+C` bilan to'xtating. Har safar yangi manzil beriladi.
- Backend bitta IP'dan 10 ta noto'g'ri paroldan keyin 5 daqiqa bloklaydi. `LAB_PASSWORD` o'rnatilmagan bo'lsa,
  lab endpointlari umuman o'chiq (503).
- Rasm 8 MB (`OMR_MAX_BYTES`) va 40 Mpx dan oshmasligi kerak. Yuborilgan rasm faqat server xotirasida 2 soat
  turadi; kesmalar `OMR_DATA_DIR` ga yoziladi va hech qanday URL orqali berilmaydi.
- Parol brauzerda faqat `sessionStorage` da (tab yopilsa unutiladi).

### Muammolar

| Belgi | Sabab va yechim |
| --- | --- |
| "Kamera faqat HTTPS orqali ishlaydi" | Sahifa `http://192.168…` orqali ochilgan. Tunnel manzilidan oching. |
| "Kameraga ruxsat berilmadi" | iPhone: Sozlamalar → Safari → Kamera → Ruxsat. Android Chrome: manzil satridagi qulf → Ruxsatlar. |
| "Serverga ulanib bo'lmadi" | Backend ishlamayapti yoki boshqa portda (`API_PROXY`). |
| "Serverda laboratoriya o'chirilgan" | Backend `LAB_PASSWORD` siz ishga tushgan. |
| `Blocked request. This host is not allowed` | Vite eski konfiguratsiya bilan ishlayapti — `npm run dev` ni qayta ishga tushiring. |
| Sahifa ochiladi, lekin o'zgarishlar avtomatik yangilanmaydi | `TUNNEL=1` siz ishga tushgan — bu faqat qulaylik, lab ishlayveradi. |
| Doira topilmadi | Sahifa ramkaga to'liq tushsin, yorug' joyda, tik qarab, soyasiz oling. Doira va to'rtburchak yopiq chizilsin. |

## Aniqlikni o'lchash va modelni qayta o'qitish

```bash
cd backend
.venv/bin/python -m app.omr.evaluate --photo --pages 30
.venv/bin/python -m pytest app/omr/tests -q
```

Hozirgi natija (`--photo --pages 30`, 180 misol): doira 100%, bog'landi 95%, misol raqami 98%, javob 93%.
Eski SVM bilan: misol raqami 79%, javob 58% (`python proto.py --photo --pages 30 --model svm`, `app/omr` ichida).

Lab orqali haqiqiy daftar namunalari yig'ilgach:

```bash
cd backend
.venv/bin/pip install -r app/omr/training/requirements-train.txt
.venv/bin/python -m app.omr.training.train_digits --epochs 4
```

Skript MNIST + sklearn + sintetik minus + `data/samples/` dagi tasdiqlangan kesmalarni birga o'qitadi va
`models/digits.onnx` ni yangilaydi. Backend'ni qayta ishga tushiring.

macOS'da python.org Python bilan MNIST yuklanmasa (`CERTIFICATE_VERIFY_FAILED`):
`export SSL_CERT_FILE=$(.venv/bin/python -m certifi)` (avval `pip install certifi`).

## Productionda

- Backend (Railway/Render): `LAB_PASSWORD` environment variable qo'shing. `OMR_DATA_DIR` ni doimiy diskka
  yo'naltiring, aks holda qayta deployda saqlangan namunalar yo'qoladi.
- Web (Vercel/Cloudflare Pages): `VITE_API_BASE_URL=https://<backend>/api`. Sahifa: `https://<sayt>/lab/omr`.
  Backend'da CORS barcha manbalarga ochiq, `X-Lab-Password` sarlavhasi ruxsat etilgan.
