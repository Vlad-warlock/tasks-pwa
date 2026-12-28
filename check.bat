@echo off
setlocal

echo === [1/3] Static Audit (LOC, secrets, SW sync, syntax) ===
python audit_suite.py
if errorlevel 1 exit /b %errorlevel%

echo.
echo === [2/3] Frontend Unit ^& GAS Backend Tests ===
node --test tests/test_frontend_unit.mjs tests/test_weekly_and_sync.mjs tests/test_bot_radar.mjs tests/test_sky_mobile.mjs tests/test_grimoire_ui.mjs tests/test_gas_backend.mjs
if errorlevel 1 exit /b %errorlevel%

echo.
echo === [3/3] Playwright E2E Tests ===
python -m unittest tests/test_e2e_pwa.py -v
if errorlevel 1 exit /b %errorlevel%

echo.
echo ALL CHECKS PASSED.
exit /b 0
