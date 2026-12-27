# GEMINI.md — Архітектурна конституція: Tasks PWA v3 PRO (Trello × Cryptan Cockpit)

Цей документ визначає архітектурні правила, схему даних та стандарти розробки мобільного й десктопного менеджера задач **Tasks PWA v3 PRO**.

## 1. Контекст системи та філософія
- **Zero-Build / Zero-CDN / Offline-First**: чистий семантичний HTML5, модульний CSS3 та нативні ES6-модулі (`import`/`export`), без React, npm, збирачів чи зовнішніх CDN. Миттєвий старт на iPhone Safari (`Add to Home Screen`) і ПК з GitHub Pages.
- **Двостороння сумісність із Google Таблицею**: бекенд Google Apps Script (`backend/Code.gs` + `backend/Journal.gs`) працює напряму з аркушем `Задачі` (стовпці `A–I`), не ламаючи формули аркуша `Канбан і Дашборд` (`$C$2:$C$100`, `TODAY()`), переносить закриті задачі в аркуш `Архів` та зберігає щоденник і звички в окремому аркуші `Щоденник` (стовпці `A–G`).
- **Anti-Monolith Rule**: жоден модуль у `/js` не перевищує **500 рядків коду** (`<= 500 LOC`).

## 2. Безпека та цілісність даних
1. **POST-only API**: PIN/пароль ніколи не передається у query-параметрах URL; усі операції (`list`, `create`, `update`, `delete`, `syncCalendar`, `archiveDone`, `saveJournalDay`, `saveJournalMeta`) йдуть через `POST`.
2. **Script Properties + Rate-Limit**: пароль зберігається у `PropertiesService.getScriptProperties()` (не затирається при оновленні коду), а `CacheService` блокує перебір після 10 невдалих спроб на 5 хвилин.
3. **Захист від ін’єкції формул та XSS**: значення з префіксами `=`, `+`, `-`, `@` екрануються апострофом перед записом у Sheets; увесь динамічний текст у DOM проходить через `escapeHtml()`, а посилання — через `safeUrl()` / `safeApiUrl()`.
4. **Конкурентний захист**: `LockService.getScriptLock()` на бекенді + `expectedTask` звірка рядка + персистентна клієнтська черга мутацій (`localStorage`) з підтримкою офлайн-режиму.
5. **Zero-Plaintext у репозиторії**: приватний `Web App URL`, `sheetUrl` та `SECRET_PIN` зберігаються виключно в `localStorage` пристрою користувача (з кнопкою повного очищення в 2 кліки).

## 3. Схема даних (`Задачі`, стовпці A–I)
- **A (1)** `Готово` — boolean чекбокс (синхронізований зі статусом `Готово`).
- **B (2)** `Сфера` — `Крипта` | `Навчання` | `Життя`.
- **C (3)** `Задача` — назва задачі.
- **D (4)** `Статус` — `Sort` | `Short` | `Mid` | `Long` | `Фокус` | `Готово` (автомапінг старих `Беклог → Sort`, `Цей тиждень → Mid`, `В роботі → Фокус`).
- **E (5)** `Пріоритет` — `Високий` | `Середній` | `Низький`.
- **F (6)** `Дедлайн` — справжня дата Sheets (`yyyy-mm-dd`), у JSON передається як `yyyy-MM-dd`.
- **G (7)** `Час` — текст `@` у форматі `HH:mm`.
- **H (8)** `Нотатки` — чистий текст + людиночитабельна розмітка чеклістів (`- [ ]` / `- [x]`), тегів (`#bybit`, `#342`), закріплення (`[pin]`) та повторів (`[repeat:daily|weekly:...|monthly:...|every_n:...]`).
- **I (9)** `В Календарі` — boolean чекбокс синхронізації з Google Calendar.

## 4. Аркуш `Щоденник` (стовпці A–G)
- Налаштування звичок та фокус місяця зберігаються у `ScriptProperties` (`JOURNAL_HABITS`, `JOURNAL_MONTH_FOCUS`) — без службових рядків і JSON у самій таблиці.
- Рядки `2+`: чисті людиночитабельні записи (`Дата yyyy-mm-dd`, `Оцінка 1–10`, `Фокус дня`, `Звички` назвами через кому, `Що вдалося`, `Що заважало`, `Фокус місяця`).

## 5. Структура проєкту
```text
d:\Google PWA\
├── GEMINI.md             # Архітектурна конституція проєкту
├── ROADMAP.md            # Карта реалізованих фіч та беклогу
├── README.md             # Інструкція розгортання Apps Script + GitHub Pages + iPhone
├── index.html            # DOM-каркас + суворий CSP
├── styles.css            # Базові токени Pilot Cockpit, шапка, картки, модалки
├── board-views.css       # Стилі Календаря, Дашборду, чеклістів, таймерів та 3D-відгуку
├── day-view.css          # Стилі вкладки «День», плашки Фокусу та SVG-графіка
├── manifest.json         # PWA-маніфест
├── sw.js                 # Service Worker v8 (network-first для HTML, stale-while-revalidate для статики)
├── backend/
│   ├── Code.gs           # Google Apps Script API v3 PRO (роутер + задачі/календар/архів)
│   ├── Journal.gs        # Модуль аркуша «Щоденник» (фокус, звички, оцінка 1–10)
│   ├── ObsidianJournal.gs  # Синк щоденника з Obsidian vault (Дневник/Ежедневник, GitHub API)
│   └── ObsidianTasks.gs  # Синк задач та Канбан-дошок з Obsidian vault (Работа.md / Жизнь.md)
└── js/
    ├── utils.js          # Словники, escapeHtml/safeUrl, дати, живий відлік <24h, сортування
    ├── notes-meta.js     # Парсер і серіалізатор чеклістів, #тегів, [pin] та [repeat] у Нотатках
    ├── fx.js             # Акордовий Web Audio SoundEngine + тактильний 3D-нахил (FX 3D / Eco)
    ├── timers-dock.js    # Плаваючий док Фокус-таймерів (5–60 хв) + режим «Поверх вікон» (PiP)
    ├── api.js            # POST-клієнт, персистентна офлайн-черга та звірка рядків
    ├── journal-store.js  # Чиста модель, серії звичок (streak) та статистика «Щоденника»
    ├── day-view.js       # Вкладка «День», плашка Фокусу, трекер звичок та історія записів
    ├── analytics.js      # Дашборд-аналітика: SVG-графік, Donut #тегів, рекорди/Топ-5, таблиця місяців
    ├── views.js          # Режими «Календар» (місячна сітка) та «Дашборд прогресу %»
    ├── ui.js             # Рендер Trello-дошки, інлайн +Додати картку, чеклістів та тостів
    ├── modals.js         # Контролер модалок задач, чеклістів, повторів і налаштувань
    └── app.js            # Головний контролер стану, подій, Drag & Drop і хоткеїв
```

## 6. Контекстні правила, аудит та NO-GO
- **Контекстні glob-правила:** `.agents/rules/backend-gas.md` (`backend/**/*.gs`), `.agents/rules/frontend-js.md` (`js/**/*.js, sw.js`), `.agents/rules/frontend-ui.md` (`*.css, index.html`).
- **Консолідований аудит та тести:**
  - `python audit_suite.py` — перевіряє `<= 500 LOC` у `/js`, відсутність секретів/приватних URL, синхронність `sw.js` ↔ `index.html` (CSS та версіоновані `js/*.js?v=`) і синтаксис JS через `node --check`.
  - `node --test tests/test_frontend_unit.mjs tests/test_gas_backend.mjs` — швидкі юніт-тести ES6-модулів та ізольовані in-memory тести `backend/Code.gs` + `backend/Journal.gs`.
  - `python -m unittest discover -s tests -v` — повний прогін (аудит + Node-тести + Playwright E2E: консоль/мережа, форми, XSS, `F5`, подвійний клік, Offline-First, `375x812`). Ручний чекліст: `tests/QA_CHECKLIST.md`.
- **Відомі граблі та NO-GO:**
  - **Кеш iPhone Safari (`sw.js`):** змінив CSS або версіонований `js/app.js?v=` чи додав JS-модуль — обов'язково онови `?v=` в `index.html`, список `APP_SHELL` та `CACHE_NAME` у `sw.js`.
  - **Нуль секретів у репо:** ніколи не хардкодити `script.google.com/macros/s/.../exec`, `SECRET_PIN`, Telegram/GitHub/Gemini токени чи `sheetUrl` у відстежуваних файлах.
  - **Нуль GET для PIN і мутацій:** усі виклики до Apps Script — виключно `POST`; мутації в GAS — лише під `LockService.getScriptLock()` із `expectedTask`.
  - **Екранування формул і DOM:** перед записом у Sheets екранувати префікси `=`, `+`, `-`, `@`; у DOM — жодного сирого динамічного тексту без `escapeHtml()` і жодних посилань без `safeUrl()`.
  - **Zero-Build / Zero-CDN:** не додавати npm-збирачі, фреймворки або зовнішні CDN-скрипти — проєкт має відкриватись напряму з GitHub Pages і працювати офлайн.
