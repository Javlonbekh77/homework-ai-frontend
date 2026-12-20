# SmartCheck — veb-ilova (PWA)

Oʻqituvchi, oʻquvchi va ota-ona uchun SmartCheck ilovasining yangi veb-versiyasi. Hozircha **toʻliq mock maʼlumotlar** bilan ishlaydi: haqiqiy backend, AI, toʻlov va kirish yoʻq. Lekin barcha ekranlar faqat `src/data/api` interfeysi orqali maʼlumot oladi, shuning uchun backend ulash bitta fayl yozishdan iborat (pastda).

> Eski `frontend/` va `backend/` papkalariga tegilmagan.

## Ishga tushirish

Talab: Node 20+.

```bash
cd web
npm install
npm run dev          # http://localhost:5173
```

| Buyruq | Nima qiladi |
| --- | --- |
| `npm run dev` | Dev server (HMR) |
| `npm run build` | `tsc -b` + production build → `dist/` (service worker bilan) |
| `npm run preview` | `dist/` ni http://localhost:4173 da koʻrsatadi (PWA shu yerda tekshiriladi) |
| `npm run lint` | oxlint |
| `npm run typecheck` | Faqat TypeScript tekshiruvi |
| `npm run screenshots` | Asosiy 13 ekranni 375/1440 px, kunduzgi/tungi temada `screenshots/` ga oladi (`preview` ishlab turishi kerak; `BASE_URL`, `ONLY=welcome,parent` bilan sozlanadi) |
| `npm run icons` | `public/icons/*` PWA ikonkalarini qayta chizadi |
| `npm run fonts` | Shriftlarni `@fontsource` dan `public/fonts` ga koʻchirib, `src/design/fonts.css` ni yozadi |

### Demo rejimi

Tepadagi **Demo** tugmasi bilan rolni (oʻqituvchi / oʻquvchi / ota-ona) bir zumda almashtirish, kirish oqimini qaytadan koʻrish yoki `/design` (dizayn tizimi) sahifasini ochish mumkin. Holat `localStorage` ning `sc-ui` kalitida saqlanadi — tozalasangiz ilova boshidan boshlanadi.

Mock kechikishi `VITE_MOCK_LATENCY` bilan sozlanadi: `0` — darhol, `1` — odatiy 300–800 ms (standart), `2` — sekin tarmoq.

### OMR laboratoriya (`/lab/omr`)

Daftar suratidan doiradagi misol raqami va toʻrtburchakdagi javobni AI API'siz oʻqishni sinash sahifasi. Menyuda yoʻq, parol bilan kiriladi va **haqiqiy backend** bilan ishlaydi (`/api/lab/omr/*`, mock emas). Dev rejimida `/api` soʻrovlari `localhost:8000` ga uzatiladi (`API_PROXY` bilan oʻzgartiriladi). Telefondan kamera bilan sinash (cloudflared HTTPS tunnel): [backend/app/omr/README.md](../backend/app/omr/README.md).

## Tuzilishi

```
src/
  app/          router, providerlar, layoutlar, global store (zustand), PWA yangilanish oynasi
  design/       tokenlar (tokens.css), UI komponentlar, Uchqun maskoti, grafiklar (lazy)
  data/
    api/        Api.ts (interfeys) · mockApi.ts · httpApi.ts · index.ts (qaysi biri ishlatiladi)
    mock/       mock maʼlumotlar (deterministik generator)
    hooks.ts    TanStack Query hooklari — ekranlar faqat shulardan foydalanadi
    types.ts    backend sxemalariga mos turlar (snake_case)
  features/     auth · billing · teacher/* · student/* · parent · notifications · design
  i18n/uz.ts    barcha matnlar (oʻzbek lotin, oʻ/gʻ — U+02BB)
```

## Cloudflare Pages’ga deploy

**Dashboard orqali:** Workers & Pages → Create → Pages → Git’ni ulang va quyidagilarni kiriting:

| Maydon | Qiymat |
| --- | --- |
| Production branch | `main` (yoki `feature/web-app`) |
| Root directory | `web` |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Environment variable | `NODE_VERSION=20` (+ kerak boʻlsa `VITE_API_BASE_URL`) |

**CLI orqali:**

```bash
cd web
npm run build
npx wrangler pages deploy dist --project-name smartcheck-web
```

- SPA yoʻnalishlari: `dist/` da `404.html` yoʻq, shuning uchun Pages barcha nomaʼlum yoʻllarga `index.html` ni qaytaradi (SPA rejimi) — `_redirects` kerak emas.
- `public/_headers`: `assets/` va `fonts/` bir yilga keshlanadi (nomlarida hash/versiya bor), `sw.js` va `index.html` — keshlanmaydi, shunda yangi versiya darhol keladi va foydalanuvchiga “Yangilash” oynasi chiqadi.

## Vercel’ga deploy

`vercel.json` tayyor (Vite, `dist`, SPA yoʻnalishlari, kesh sarlavhalari). Vercel’da **Add New → Project → repo’ni tanlang**. Agar repo ildizi shu papka boʻlsa — hech narsa sozlash shart emas; agar butun monorepo boʻlsa, **Root Directory = `web`** qiling. Backend uchun `VITE_API_BASE_URL` ni Environment Variables’ga qoʻshing.

## Backendni ulash

1. `src/data/api/httpApi.ts` da `createHttpApi()` ni `Api` interfeysining hamma metodlari bilan toʻldiring. `http()` yordamchisi tayyor: `VITE_API_BASE_URL` (standart `/api`), JSON/FormData, `x-user-id` sarlavhasi va xato matnini (`detail`) chiqarish.
2. `src/data/api/index.ts` da: `export const api: Api = createHttpApi();`
3. `.env.local` ga `VITE_API_BASE_URL=https://api.example.uz/api` yozing (yoki Pages’da environment variable).

Ekranlar, hooklar va turlar oʻzgarmaydi. Turlar (`data/types.ts`) mavjud backend Pydantic sxemalarining maydon nomlarida yozilgan (`ai_generated_answer_key`, `approved_answer_key`, `max_score`, `deadline`, `status: correct | incorrect | missing | uncertain` va h.k.). Yangi rol `parent` va baʼzi maydonlar (XP, nishonlar, streak, toʻlovlar) — backendda hali yoʻq **kengaytmalar**.

Asosiy moslik:

| `Api` metodi | Backend endpoint |
| --- | --- |
| `signIn` | `POST /api/auth/telegram` |
| `getTeacherDashboard` | `GET /api/teacher/dashboard` |
| `getClasses`, `createClass` | `GET/POST /api/classes/` |
| `getClassStudents` | `GET /api/classes/{id}/students` |
| `analyzeSource` | `POST /api/homeworks/{id}/analyze-source` (multipart) |
| `publishHomework` | `POST /api/homeworks` → `approve-answer-key` → `publish` |
| `getReviewQueue`, `reviewItem` | `GET/POST /api/homework-reviews/uncertain…` |
| `getQuestions`, `generateVariant` | `/api/question-bank/questions…` |
| `getStudentTasks`, `submitTask` | `GET /api/student/homeworks`, `POST /api/homeworks/{id}/submit` |
| `sendTutorMessage` | `POST /api/student/tutor/chat` |
| `getClassAiSummary` | `POST /api/tutor/class-summary` |

Backendda hali yoʻq metodlar (fon tekshiruvi `startCheckJob/getJob`, ota-ona, bildirishnomalar, toʻlov, XP) uchun mock javoblarning shakli — tayyor shartnoma: backend shu shaklda qaytarsa, front oʻzgarmaydi.

## Sifat

- TypeScript strict, `any` yoʻq; `oxlint` toza.
- Har bir ekranda yuklanish (skeleton), boʻsh va xato holatlari bor.
- `prefers-reduced-motion` hurmat qilinadi; bosish maydonlari ≥ 44 px.
- Lighthouse (production build, `vite preview`):

| Sahifa | Mobil (sekin 4G simulyatsiyasi) | Desktop | Accessibility | Best practices |
| --- | --- | --- | --- | --- |
| `/welcome`, `/pricing` | 100 | 100 | 100 | 100 |
| `/teacher`, `/student`, `/parent` | 87–89 | 99 | 100 | 100 |

Rol sahifalarida mobil ballni asosan birinchi ekran uchun zarur React yadrosi (≈105 KB gzip) va lazy sahifa chunki zanjiri belgilaydi. CLS = 0, TBT < 60 ms.
