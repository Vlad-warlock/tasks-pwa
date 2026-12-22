---
trigger: glob
globs: *.css, index.html
description: Правила Pilot Cockpit UI, темної теми та версіонування асетів для Tasks PWA v3 PRO
---

# UI & Styling Rules (`*.css` & `index.html`)

1. **Pilot Cockpit & Anti-Slop:**
   - Висока інформаційна щільність (Density 8–9) без зайвих порожніх відступів; нуль стрибків лейауту (CLS = 0).
   - Єдиний токен радіуса скруглення (`var(--radius)`, 4–6px) для кнопок, полів, бейджів, карток і модалок.
   - Без штучних `ALL-CAPS` заголовків (sentence case; uppercase лише для справжніх абревіатур) і без декоративних стрілок `→` на кнопках.
2. **Темна тема на Windows і iOS Safari:**
   - Усі `input`, `select`, `textarea` стилізувати темними токенами (`var(--bg-card)`, `var(--text-main)`, `var(--border-color)`) і `color-scheme: dark;`.
   - Дотримуватись суворого CSP у `index.html` (без інлайн-скриптів і зовнішніх CDN).
3. **Кеш-бастинг:**
   - При зміні будь-якого `.css` файлу синхронно оновлювати query-версію `?v=NN` у `index.html` та `APP_SHELL` у `sw.js` разом із `CACHE_NAME`.
