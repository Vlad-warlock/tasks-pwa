---
trigger: glob
globs: js/ark-*.js, assets/kovcheg/**
description: Стандарти 3D WebGL (Three.js), PBR-освітлення, glTF-бюджету та iOS Safari для «Небесного Ковчега»
---

# 3D WebGL & glTF Rules (`js/ark-*.js`, `assets/kovcheg/**`)

1. **Zero-CDN PBR та Color Management:**
   - Завжди задавати `renderer.outputColorSpace = THREE.SRGBColorSpace` і `renderer.toneMapping = THREE.NeutralToneMapping` (Khronos PBR Neutral) для збереження чистого кольору полум’я, смарагдового/сапфірового скла й золота без висвітлення в білий.
   - Обов’язково створювати легку процедурну `PMREMGenerator` карту оточення (`scene.environment`) без зовнішніх HDR-файлів, щоб металеві матеріали (`metalness >= 0.7`) і скло мали реалістичні відблиски. Одразу робити `dispose()` тимчасової сцени й генератора після побудови PMREM.
2. **Мобільна стабільність (iPhone Safari PWA):**
   - Обмежувати `devicePixelRatio` до `Math.min(window.devicePixelRatio || 1, 1.5)`.
   - Обробляти `webglcontextlost` (`e.preventDefault()`, зупинка `requestAnimationFrame`) та `webglcontextrestored` (перебудова PMREM і відновлення циклу).
   - Підтримувати обертання одним пальцем і pinch-to-zoom двома пальцями; ставити `requestAnimationFrame` на паузу, коли `document.hidden` або режим `off`.
3. **Управління VRAM (`dispose`):**
   - При заміні процедурного фолбеку чи плейсхолдерів на завантажені `.glb` явно вивільняти геометрії (і невикористані матеріали) через `.dispose()`, щоб не тримати зайву пам’ять GPU.
4. **Бюджет `.glb` асетів та кеш:**
   - Кожна споруда в `assets/kovcheg/*.glb`: `<= 12` мешів/draw calls (бажано), `15k–35k` трикутників, `< 2.0 MB`, `export_yup=True`, опора на `Z = 0`.
   - Після додавання або оновлення будь-якого `.glb` файлу додати/оновити його в `APP_SHELL` і підняти `CACHE_NAME` у `sw.js`.
   - Жоден модуль у `js/` не перевищує **500 LOC**; після змін запускати `python audit_suite.py`.
