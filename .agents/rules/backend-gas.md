---
trigger: glob
globs: backend/**/*.gs
description: Правила Google Apps Script бекенду для Tasks PWA v3 PRO
---

# Backend Rules (`backend/*.gs`)

1. **POST-only API та безпека:**
   - PIN/пароль і токени ніколи не передаються у query-параметрах URL; усі мутації та читання йдуть через `doPost(e)`.
   - Секрети (`SECRET_PIN`, GitHub/Telegram/Gemini токени) зберігаються виключно у `PropertiesService.getScriptProperties()`.
   - Rate-limit авторизації через `CacheService` (блокування після 10 невдалих спроб на 5 хв).
2. **Конкурентність та цілісність Google Sheets:**
   - Усі мутації таблиці виконуються під `LockService.getScriptLock()` із коректним `releaseLock()` у `finally`.
   - При оновленні/видаленні рядків задач звіряти `expectedTask`, щоб не перезаписати зміщений рядок.
   - Перед записом рядкових значень у клітинки екранувати формульну ін'єкцію (`=`, `+`, `-`, `@` → префікс `'`).
3. **Сумісність із формулами таблиці:**
   - Не ламати колонки `A–I` аркуша `Задачі` (`$C$2:$C$100`, `TODAY()` у `Канбан і Дашборд`).
   - Службові метадані (`JOURNAL_HABITS`, `JOURNAL_MONTH_FOCUS` тощо) тримати в `ScriptProperties`, а не в прихованих JSON-рядках аркуша.
4. **Деплой (`clasp`):**
   - Не комітити приватні `Web App URL`, `spreadsheetId` чи ключі у `.gs` файли.
5. **Перевірка:** після змін у `backend/*.gs` запускати `node --test tests/test_gas_backend.mjs` та `python audit_suite.py`.
