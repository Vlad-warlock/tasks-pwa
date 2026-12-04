# Архітектура синхронізації Tasks PWA ↔ Obsidian (Варіант 1: Obsidian / GitHub як Single Source of Truth)

Цей документ є самодостатнім техзавданням і точкою входу для нового чату, щоб реалізувати повну синхронізацію задач, щоденника та статистики без конфліктів між **Tasks PWA** і **Obsidian (шаблон Dobrozhyr)**.

---

## 1. Поточний стан і критичні обмеження

### Репозиторії, шляхи та середовище
- **Tasks PWA:** `d:\Google PWA` (remote `https://github.com/Vlad-warlock/tasks-pwa.git`, гілка `main`)
- **Obsidian Vault (Dobrozhyr):** `D:\Obsidian\obsidian-vault` (remote `https://github.com/Vlad-warlock/obsidian-vault.git`, гілка `main`)
- **Obsidian Desktop:** v1.15.1 (`C:\Users\User\AppData\Local\Programs\Obsidian\Obsidian.exe`)
  - Плагін `obsidian-git` уже налаштований: `autoPullOnBoot: true`, `autoPullInterval: 10`, `autoSaveInterval: 10`, `pullBeforePush: true`.
- **Google Apps Script (GAS):**
  - Web App Deployment ID: `AKfycbyw_ULfhXVMDCWcJMB1VKdRyIUe0PDH8ScCIKNfS27ay3Kp1ZGeVSTb2YlMan2AtGHpng` (актуальний деплой `@18`).
- **Що вже працює (Voice-to-PKM міст):**
  - Бекенд: `backend/Obsidian.gs`, `backend/Voice.gs`, `backend/Code.gs`.
  - Фронтенд: `js/obsidian-ui.js`, `js/ai-actions.js`, `js/voice.js`, `js/api.js`, `index.html`.
  - GitHub Fine-grained PAT і конфіг збережені в `ScriptProperties` (`OBSIDIAN_GH_TOKEN`, `OBSIDIAN_GH_REPO`, `OBSIDIAN_GH_FOLDER`, `OBSIDIAN_HUBS`). Тест створення нотатки в `Inbox/` пройшов успішно.

### Критичні правила розробки та деплою
1. **Деплой GAS — ТІЛЬКИ `clasp.cmd push`:**
   - Використовувати `clasp.cmd push` (звичайний `clasp` блокується PowerShell Execution Policy).
   - **НІКОЛИ не запускати `clasp.cmd deploy`** — це скидає OAuth-грант Web App і викликає помилку `У вас нет разрешения на вызов функции "SpreadsheetApp.getActiveSpreadsheet"`. Нову версію Web App після `clasp.cmd push` деплоїть користувач вручну в UI Apps Script (**Manage deployments → Edit → New version → Deploy**).
2. **Ліміт розміру модулів (`<= 500 LOC`):**
   - Жоден файл у `d:\Google PWA\js/` не може перевищувати **500 рядків коду**.
   - `js/app.js` зараз має **499 рядків** — не роздувати його, нову логіку виносити в окремі модулі.
3. **Стек і безпека:**
   - Zero-Build / Zero-CDN, чисті ES6-модулі (`import`/`export`).
   - Весь динамічний текст через `escapeHtml()`, URL — через `safeUrl()` / `safeApiUrl()`.
   - Усі поля вводу з темною темою (`color-scheme: dark`).
   - Не логувати і не розкривати `OBSIDIAN_GH_TOKEN`, `GEMINI_API_KEY`, Telegram-токен і PIN.

---

## 2. Крок 0: 3 швидкі вже узгоджені правки (виконати першими)

1. **`d:\Google PWA\backend\Obsidian.gs`** — у генератор Markdown для нотаток `Inbox/` додати:
   - `date: YYYY-MM-DD` у YAML frontmatter;
   - посилання на щоденну нотатку `[[YYYY-MM-DD]]` у секцію `## Зв'язки` (поруч із `[[Hub]]`).
2. **`D:\Obsidian\obsidian-vault\.gitignore`** — додати `.obsidian/plugins/remember-cursor-position/cursor-positions.json` і видалити файл із Git-індексу (`git rm --cached`), щоб прибрати постійні Git-конфлікти між пристроями.
3. **`D:\Obsidian\obsidian-vault\.obsidian\graph.json`** — додати окремий елемент у `colorGroups` для `path:Inbox` (щоб голосові інбокс-нотатки візуально виділялись у Graph View).

---

## 3. Архітектура Варіанту 1: Obsidian (GitHub) = Single Source of Truth

### Потік даних
```text
Tasks PWA (iPhone / Desktop)
   │  POST (PIN + дія)
   ▼
Google Apps Script (тонкий безпечний проксі)
   ├── Auth/PIN + Rate-Limit (ScriptProperties + CacheService)
   ├── Gemini Voice AI (Voice.gs)
   ├── Telegram / Google Calendar (опціонально)
   └── GitHub REST API (ETag + SHA merge)
   │
   ▼
GitHub repo: Vlad-warlock/obsidian-vault (Єдине джерело правди)
   │  obsidian-git (autoPull/autoSave кожні 10 хв + на старті)
   ▼
Obsidian Desktop / Mobile (Dobrozhyr vault)
```

- **Чому без двосторонньої синхронізації з Google Sheets:** двосторонній синк між Sheets і Markdown породжує дублікати й конфлікти. У Варіанті 1 єдиним джерелом правди стає приватний GitHub-репозиторій vault. Google Sheets перестає бути основною БД (можна залишити опціонально через перемикач провайдера сховища або як архів на час міграції).
- **Оптимізація GitHub API:**
  - Читання: використовувати заголовок `If-None-Match` (`ETag`) + короткий кеш у GAS `CacheService`. Відповідь `304 Not Modified` не витрачає ліміт GitHub API (5000 req/год).
  - Запис: обов'язковий цикл `GET (sha + content)` → non-destructive merge змін → `PUT (sha)` з 1 автоматичним повтором при `409 Conflict` / `422` (якщо користувач або `obsidian-git` щойно запушив зміни).

---

## 4. Етап 1: Щоденник (`Дневник/Ежедневник/YYYY-MM-DD.md`)

### Формат шаблону Dobrozhyr
Реальний шаблон у vault (`Утилиты/Tamplates (шаблоны)/Ежедневная заметка (чистая).md`):
```markdown
---
самоощущение:
желание действовать: false
date: {{date: YYYY-MM-DD}}
---
# Рассуждения
```
У реальних записах трапляються заголовки `# Думки`, `# Рассуждения`, `# Події та емоції`.

### Правила сумісності та мапінг
- **YAML Frontmatter (зберігати всі невідомі поля без втрат):**
  - `date: YYYY-MM-DD`
  - `самоощущение:` — у Dobrozhyr шкала `0–100`, у PWA шкала `1–10`:
    - запис із PWA → `rating * 10` (наприклад, `8 → 80`);
    - читання в PWA → `Math.round(Number(val) / 10)` (якщо `val <= 10`, брати як є).
  - `желание действовать:` — `true` / `false` (можна мапити з чекбокса/прапорця в PWA або зберігати наявне значення з Obsidian).
  - Додаткові поля PWA у frontmatter: `pwa_focus`, `pwa_habits` (список виконаних назв звичок), `pwa_month_focus`.
- **Тіло нотатки (Non-destructive merge):**
  - **НІКОЛИ не затирати** ручні секції користувача (`# Рассуждения`, `# Думки`, `# Події та емоції` та будь-який вільний текст).
  - PWA створює й оновлює виключно власну ізольовану секцію `## Підсумок (PWA)` (блоки `Що вдалося` / `Що заважало`), залишаючи решту тексту недоторканою.
- **Конфіг звичок і фокус місяця:** залишаються у `ScriptProperties` (або дублюються в службовий файл `_meta/pwa-config.json` у vault для перегляду з інших пристроїв).
- **Новий модуль бекенду:** `backend/ObsidianJournal.gs` (читання останніх `N` файлів з `Дневник/Ежедневник/` через GitHub Contents/Trees API + атомарне оновлення файлу дня).

---

## 5. Етап 2: Задачі та Канбан (`Дневник/Задачи/Kanban доски/`)

### Файли дошок і колонки
У vault лежать дошки: `Работа.md`, `Жизнь.md`, `Датируемые.md` (формат `kanban-plugin: board`).
Реальні колонки в `Работа.md` майже повністю збігаються з колонками Tasks PWA:
- `## Sort` ↔ `Sort`
- `## Short` ↔ `Short`
- `## Mid` ↔ `Mid`
- `## Long` ↔ `Long`
- `## Жизнь` ↔ (дошка/сфера `Життя`, окрема секція або файл `Жизнь.md`)
- `***` (розділювач Kanban)
- `## Archive` ↔ `Готово`
- Для статусу `Фокус`: додати підтримку колонки `## Фокус` перед `## Sort` (або мапити `Фокус` у верх списку / тег `#focus`, якщо користувач хоче залишати стандартні колонки Dobrozhyr).

### Формат рядка задачі (сумісність із `obsidian-kanban` + `obsidian-tasks-plugin`)
- **Активна задача:**
  ```markdown
  - [ ] Назва задачі 📅 YYYY-MM-DD ⏫ #Крипта
  	Нотатка або деталі з відступом Tab
  	- [ ] Підпункт чекліста
  ```
  - Сфери (`Крипта`, `Навчання`, `Життя`) — через тег або вибір файлу дошки (`Работа.md` / `Жизнь.md`).
  - Пріоритет (`Високий` / `Середній` / `Низький`) — емодзі Tasks-плагіна (`⏫` / `🔼` / `🔽`) або тег.
  - Час (`HH:mm`), закріплення (`[pin]`), повтори (`[repeat:...]`) — зберігати в підрядках `\t` або тегах так, щоб `obsidian-kanban` відображав їх як опис картки.
- **Виконана задача (критично для статистики Dobrozhyr!):**
  ```markdown
  - [x] Назва задачі ✅ YYYY-MM-DD
  ```
  Переноситься під секцію `## Archive` зі збереженням усіх вкладених `\t`-рядків. Саме маркер `✅ YYYY-MM-DD` підтримує автоматичний підрахунок у статистиці Obsidian.
- **Ідентифікація карток при редагуванні/переміщенні:**
  - Перевірити, чи `obsidian-kanban` зберігає HTML-коментарі в тексті картки, або використовувати детермінований ключ `(board, column, normalizedTitle)` + `expectedTask`-звірку на бекенді.
- **Збереження службових блоків:** парсер обов'язково зберігає без змін `%% kanban:settings %%` внизу файлу та будь-які невідомі колонки/коментарі.
- **Новий модуль бекенду:** `backend/ObsidianTasks.gs`.

---

## 6. Етап 3: Статистика та Аналітика

- **На боці Obsidian:** файл `Дневник/Статистика/Статистика и информация (быстрый доступ).md` побудований на `DataviewJS` + `obsidian-tasks-plugin`. Оскільки PWA писатиме виконані задачі як `- [x] Назва ✅ YYYY-MM-DD` і заповнюватиме YAML `самоощущение` у `Дневник/Ежедневник/`, вся статистика в Obsidian (лічильники за день/тиждень/місяць, стріки, топ-теги) **оновлюватиметься автоматично** без окремого коду.
- **На боці PWA:** `js/analytics.js` отримуватиме ті самі задачі (включно з `## Archive` і датами `✅ YYYY-MM-DD`) та записи щоденника з vault — графіки та показники в обох додатках будуть ідентичними.

---

## 7. План міграції та верифікації

1. **✅ Крок 0:** виконано 3 правки (`Obsidian.gs` з `date:` і `[[YYYY-MM-DD]]`, `.gitignore` + `git rm --cached` для `cursor-positions.json`, група `path:Inbox` у `graph.json`, запушено в vault).
2. **✅ Етап 1 (Щоденник):** реалізовано `backend/ObsidianJournal.gs` і підключено в `Code.gs` (dual-write у Google Sheets як бекап, але vault має пріоритет при читанні в `list`/`saveJournalDay`/`saveJournalMeta`). Очікує ручного деплою в UI Apps Script і перевірки запису в `Дневник/Ежедневник/<today>.md`.
3. **✅ Етап 2 (Задачі):** реалізовано `backend/ObsidianTasks.gs` і підключено в `Code.gs`/`Telegram.gs`/`Voice.gs` (Obsidian як Single Source of Truth: `Работа.md` для `Крипта`/`Навчання` + автостворення `## Фокус`, `Жизнь.md` для `Життя`, `Датируемые.md` архів для аналітики). Додано одноразову кнопку «Імпорт із Sheets» (`migrateSheetsToObsidian`) і підтримку тегів з `/` у `js/notes-meta.js`. Очікує ручного деплою в UI Apps Script і тестування drag-and-drop / завершення картки (`✅ YYYY-MM-DD`).
4. **✅ Етап 3 (Статистика й реліз):** перевірено реальні метрики vault (`18` активних, `334` архівних, макс `26` задач за `2026-04-25`, `27` файлів щоденника / `25` з оцінкою), додано передачу `completedDate` (`✅ YYYY-MM-DD`) для активних виконаних задач у `ObsidianTasks.gs` і `js/analytics.js`, оновлено версію кешу до `v24`, перевірено `<= 500 LOC` та `node --check`.

---

## Стартовий промпт для нового чату

```text
Прочитай d:\Google PWA\GEMINI.md і d:\Google PWA\OBSIDIAN_SYNC_ARCHITECTURE.md.
Починаємо реалізацію Варіанту 1 (Obsidian / GitHub як Single Source of Truth):
спочатку зроби Крок 0 (3 швидкі правки в Obsidian.gs, .gitignore і graph.json), а потім переходь до Етапу 1 (синхронізація щоденника Дневник/Ежедневник/YYYY-MM-DD.md).
Пам'ятай: для GAS — тільки clasp.cmd push (без clasp deploy), модулі js/ <= 500 LOC.
```
