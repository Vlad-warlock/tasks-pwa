---
trigger: glob
globs: js/**/*.js, sw.js
description: Правила модульного ES6-фронтенду та Service Worker для Tasks PWA v3 PRO
---

# Frontend JS Rules (`js/` & `sw.js`)

1. **Zero-Build / Zero-CDN / Anti-Monolith:**
   - Чисті нативні ES6-модулі (`import`/`export`), без бандлерів, npm-залежностей і зовнішніх CDN.
   - Жоден модуль у `js/` не повинен перевищувати **500 LOC**.
2. **XSS та безпечні посилання:**
   - Увесь динамічний/користувацький текст у шаблонних рядках DOM обов'язково пропускати через `escapeHtml()`.
   - Усі динамічні URL у `href`/`src` пропускати через `safeUrl()` / `safeApiUrl()`.
   - Ніколи не зберігати приватні `Web App URL`, `sheetUrl` чи `SECRET_PIN` у коді — лише `localStorage` пристрою.
3. **Конкурентність та офлайн-стійкість:**
   - Мутації до бекенду йдуть через персистентну чергу (`api.js`), а швидкі повторні дії та гарячі клавіші захищаються `in-flight lock` або debounce.
   - Не використовувати блокуючі `window.prompt()` — замість них інлайн-редагування або неблокуючі модалки.
4. **Service Worker (`sw.js`):**
   - Після додавання нового JS/CSS файлу додати його в `APP_SHELL` у `sw.js` і підняти версію `CACHE_NAME` (та `?v=` у `index.html` для CSS), інакше iPhone Safari віддаватиме старий кеш.
5. **Перевірка:** після змін у `js/` запускати `python audit_suite.py`.
