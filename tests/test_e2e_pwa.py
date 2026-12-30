import functools
import http.server
import json
import socketserver
import threading
import unittest
from pathlib import Path

from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
TEST_PIN = "test-pin-1234"


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format, *args):
        pass


class ThreadedHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    daemon_threads = True


class MockGasState:
    def __init__(self):
        self.next_row = 3
        self.requests = []
        self.tasks = [
            {
                "row": 2,
                "done": False,
                "sphere": "Навчання",
                "task": "Початкова задача",
                "status": "Фокус",
                "priority": "Середній",
                "deadline": "2099-01-15",
                "time": "12:00",
                "notes": "Базовий опис #e2e",
                "inCalendar": False,
            }
        ]
        self.journal = {"habits": [], "monthFocus": {}, "monthReview": {}, "entries": {}}
        self.rules = {"categories": ["Режим і тіло"], "items": []}
        self.kovcheg = {}

    def handle_post(self, route):
        body = json.loads(route.request.post_data or "{}")
        action = body.get("action", "list")
        self.requests.append(action)

        if body.get("pin") != TEST_PIN:
            return route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({"ok": False, "error": "Unauthorized"}),
            )

        if action == "list":
            payload = {
                "ok": True,
                "sheetUrl": "https://docs.google.com/spreadsheets/d/mock/edit",
                "hasGeminiKey": False,
                "aiMemories": [],
                "telegram": {"hasToken": False, "chatId": "", "enabled": False},
                "obsidian": {"enabled": False},
                "tasks": self.tasks,
                "archived": [],
                "journal": self.journal,
                "rules": self.rules,
                "kovcheg": self.kovcheg,
            }
        elif action == "create":
            row = self.next_row
            self.next_row += 1
            self.tasks.append(
                {
                    "row": row,
                    "done": body.get("status") == "Готово",
                    "sphere": body.get("sphere", "Життя"),
                    "task": body.get("task", ""),
                    "status": body.get("status", "Sort"),
                    "priority": body.get("priority", "Середній"),
                    "deadline": body.get("deadline", ""),
                    "time": body.get("time", ""),
                    "notes": body.get("notes", ""),
                    "inCalendar": bool(body.get("addToCalendar")),
                }
            )
            payload = {"ok": True, "row": row, "tasks": self.tasks}
        elif action == "update":
            row = int(body.get("row", -1))
            for t in self.tasks:
                if t["row"] == row:
                    for key in ("done", "sphere", "task", "status", "priority", "deadline", "time", "notes"):
                        if key in body:
                            t[key] = body[key]
                    break
            payload = {"ok": True, "tasks": self.tasks}
        elif action == "delete":
            row = int(body.get("row", -1))
            self.tasks = [t for t in self.tasks if t["row"] != row]
            payload = {"ok": True, "tasks": self.tasks}
        elif action == "listPlanning":
            payload = {"ok": True, "items": [], "folder": "Inbox", "hubs": []}
        else:
            payload = {"ok": True, "tasks": self.tasks}

        return route.fulfill(
            status=200,
            content_type="application/json",
            body=json.dumps(payload),
        )


class TestPwaE2E(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        handler = functools.partial(QuietHandler, directory=str(REPO_ROOT))
        cls.server = ThreadedHTTPServer(("127.0.0.1", 0), handler)
        cls.port = cls.server.server_address[1]
        cls.base_url = f"http://127.0.0.1:{cls.port}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

        cls.pw = sync_playwright().start()
        cls.browser = cls.pw.chromium.launch()

    @classmethod
    def tearDownClass(cls):
        cls.browser.close()
        cls.pw.stop()
        cls.server.shutdown()
        cls.server.server_close()

    def _new_app_page(self, viewport=None, seed_config=True, initial_view="board"):
        mock = MockGasState()
        context = self.browser.new_context(viewport=viewport or {"width": 1280, "height": 840})
        if seed_config:
            cfg = json.dumps(
                {
                    "url": f"{self.base_url}/mock-gas",
                    "pin": TEST_PIN,
                    "sheetUrl": "https://docs.google.com/spreadsheets/d/mock/edit",
                }
            )
            context.add_init_script(
                f"localStorage.setItem('tasks_pwa_config_v1', {json.dumps(cfg)});"
                + (f"localStorage.setItem('tasks_pwa_last_view', {json.dumps(initial_view)});" if initial_view else "")
            )

        page = context.new_page()
        console_errors = []
        page_errors = []
        bad_responses = []

        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda err: page_errors.append(str(err)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}")
            if r.status >= 400 and "mock-gas" not in r.url
            else None,
        )
        page.route("**/mock-gas", mock.handle_post)
        page.goto(self.base_url, wait_until="load")
        page.wait_for_selector("#board .task-card", timeout=10000)
        return context, page, mock, console_errors, page_errors, bad_responses

    def test_no_console_or_network_errors_across_views(self):
        ctx, page, _, console_err, page_err, bad_resp = self._new_app_page()
        try:
            for view in ("board", "day", "planning", "rules", "calendar", "dashboard", "kovcheg"):
                tab = page.locator(f'#viewSwitcher [data-view="{view}"]')
                if tab.is_visible():
                    tab.click()
                else:
                    page.locator(f'#stealthSidebar [data-sb-view="{view}"]').click()
                page.wait_for_timeout(150)

            self.assertEqual(console_err, [], f"Console errors: {console_err}")
            self.assertEqual(page_err, [], f"Uncaught page errors: {page_err}")
            self.assertEqual(bad_resp, [], f"HTTP 4xx/5xx errors: {bad_resp}")
        finally:
            ctx.close()

    def test_form_validation_task_modal(self):
        ctx, page, mock, *_ = self._new_app_page()
        try:
            page.click("#btnTopAdd")
            page.wait_for_selector("#taskModal:not([hidden])")

            # Empty title rejected
            page.click("#btnSaveTask")
            self.assertIn("Введіть назву задачі", page.locator("#toastStack").inner_text())
            self.assertFalse(page.locator("#taskModal").is_hidden())

            # Calendar checked without deadline rejected
            page.fill("#fieldTask", "Тест валідації")
            page.check("#fieldAddToCalendar")
            page.click("#btnSaveTask")
            self.assertIn("Вкажіть дедлайн", page.locator("#toastStack").inner_text())
            self.assertFalse(page.locator("#taskModal").is_hidden())

            # Weekly repeat with 0 weekdays checked rejected
            page.uncheck("#fieldAddToCalendar")
            page.select_option("#fieldRepeatType", "weekly")
            page.click("#btnSaveTask")
            self.assertIn("Оберіть хоча б один день тижня", page.locator("#toastStack").inner_text())
            self.assertFalse(page.locator("#taskModal").is_hidden())
            self.assertNotIn("create", mock.requests)
        finally:
            ctx.close()

    def test_crud_xss_and_f5_persistence(self):
        ctx, page, mock, console_err, page_err, _ = self._new_app_page()
        xss_title = '<img src=x onerror="window.__xss=1"> Тест XSS'
        try:
            page.click("#btnTopAdd")
            page.fill("#fieldTask", xss_title)
            page.fill("#fieldNotes", "Нотатка з <script>window.__xss=2</script>")
            page.click("#btnSaveTask")
            page.wait_for_selector("#taskModal", state="hidden")

            self.assertIsNone(page.evaluate("window.__xss"))
            self.assertIn(xss_title, page.locator("#board").inner_text())

            # Reload (F5) after queue flushes and verify persistence from server/cache
            page.wait_for_function("() => JSON.parse(localStorage.getItem('tasks_pwa_queue_v1') || '[]').length === 0")
            page.reload(wait_until="load")
            page.wait_for_selector("#board .task-card", timeout=10000)
            self.assertIn(xss_title, page.locator("#board").inner_text())
            self.assertIsNone(page.evaluate("window.__xss"))

            # Edit created task
            page.locator("#board .task-card", has_text="Тест XSS").click()
            page.wait_for_selector("#taskModal:not([hidden])")
            page.fill("#fieldTask", "Оновлена задача E2E")
            page.click("#btnSaveTask")
            page.wait_for_selector("#taskModal", state="hidden")
            self.assertIn("Оновлена задача E2E", page.locator("#board").inner_text())

            # Two-click delete inside modal + verify undo removes it after server sync
            page.locator("#board .task-card", has_text="Оновлена задача E2E").click()
            page.wait_for_selector("#taskModal:not([hidden])")
            page.click("#btnDeleteTask")
            self.assertIn("Точно видалити", page.locator("#btnDeleteTask").inner_text())
            page.click("#btnDeleteTask")
            page.wait_for_selector("#taskModal", state="hidden")
            self.assertNotIn("Оновлена задача E2E", page.locator("#board").inner_text())
            self.assertEqual(console_err, [])
            self.assertEqual(page_err, [])
        finally:
            ctx.close()

    def test_double_click_submit_protection(self):
        ctx, page, mock, *_ = self._new_app_page()
        try:
            page.click("#btnTopAdd")
            page.wait_for_selector("#taskModal:not([hidden])")
            page.fill("#fieldTask", "Подвійний клік тест")

            # Dispatch two synchronous clicks on submit in the same frame before modal closes
            page.evaluate(
                """() => {
                    const btn = document.getElementById('btnSaveTask');
                    btn.click();
                    btn.click();
                }"""
            )
            page.wait_for_timeout(300)
            create_calls = [a for a in mock.requests if a == "create"]
            created_matches = [t for t in mock.tasks if t["task"] == "Подвійний клік тест"]
            self.assertEqual(len(create_calls), 1, f"Expected 1 create request on double-click, got {len(create_calls)}")
            self.assertEqual(len(created_matches), 1, f"Expected 1 task created on double-click, got {len(created_matches)}")
        finally:
            ctx.close()

    def test_offline_first_queue_and_reload(self):
        ctx, page, mock, _, page_err, _ = self._new_app_page()
        try:
            # Wait for Service Worker to become active and cache index.html
            sw_ready = page.evaluate(
                """async () => {
                    if (!('serviceWorker' in navigator)) return false;
                    const reg = await navigator.serviceWorker.ready;
                    if (!reg || !reg.active) return false;
                    for (let i = 0; i < 40; i++) {
                        const hit = await caches.match('./index.html');
                        if (hit) return true;
                        await new Promise((r) => setTimeout(r, 150));
                    }
                    return false;
                }"""
            )
            self.assertTrue(sw_ready, "Service Worker failed to activate and cache index.html")

            # Reload once so SW controls the page
            page.reload(wait_until="load")
            page.wait_for_selector("#board .task-card", timeout=10000)

            # Go offline
            ctx.set_offline(True)
            page.evaluate("window.dispatchEvent(new Event('offline'))")

            page.click("#btnTopAdd")
            page.fill("#fieldTask", "Офлайн задача")
            page.click("#btnSaveTask")
            page.wait_for_selector("#taskModal", state="hidden")

            self.assertIn("Офлайн задача", page.locator("#board").inner_text())
            self.assertFalse(page.locator("#offlineBanner").is_hidden())
            self.assertIn("у черзі змін: 1", page.locator("#offlineBannerText").inner_text())
            queued = page.evaluate("() => JSON.parse(localStorage.getItem('tasks_pwa_queue_v1') || '[]')")
            self.assertEqual(len(queued), 1)

            # Reload while offline — should load from SW cache + localStorage
            page.reload(wait_until="domcontentloaded")
            page.wait_for_selector("#board .task-card", timeout=10000)
            self.assertIn("Офлайн задача", page.locator("#board").inner_text())

            # Restore online & verify queue flushes to mock server
            ctx.set_offline(False)
            page.evaluate("window.dispatchEvent(new Event('online'))")
            page.wait_for_timeout(500)

            self.assertIn("create", mock.requests)
            self.assertTrue(any(t["task"] == "Офлайн задача" for t in mock.tasks))
            queued_after = page.evaluate("() => JSON.parse(localStorage.getItem('tasks_pwa_queue_v1') || '[]')")
            self.assertEqual(len(queued_after), 0)
            self.assertEqual(page_err, [])
        finally:
            ctx.close()

    def test_mobile_375x812_no_horizontal_overflow(self):
        ctx, page, *_ = self._new_app_page(viewport={"width": 375, "height": 812})
        try:
            overflow_issues = []
            views = ["board", "day", "planning", "rules", "calendar", "dashboard", "kovcheg"]
            for view in views:
                page.evaluate(
                    """(v) => {
                        const btn = document.querySelector(`[data-view="${v}"], [data-more-view="${v}"]`);
                        if (btn) btn.click();
                    }""",
                    view,
                )
                page.wait_for_timeout(200)
                metrics = page.evaluate(
                    "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
                )
                if metrics["sw"] > metrics["iw"] + 1:
                    overflow_issues.append(f"{view}: scrollWidth={metrics['sw']} > innerWidth={metrics['iw']}")

            # Switch back to board and check open task modal on mobile
            page.evaluate("() => document.querySelector('[data-view=\"board\"]')?.click()")
            page.wait_for_timeout(150)
            page.click("#btnAdd")
            page.wait_for_selector("#taskModal:not([hidden])")
            modal_metrics = page.evaluate(
                "() => ({ sw: document.documentElement.scrollWidth, iw: window.innerWidth })"
            )
            if modal_metrics["sw"] > modal_metrics["iw"] + 1:
                overflow_issues.append(
                    f"taskModal: scrollWidth={modal_metrics['sw']} > innerWidth={modal_metrics['iw']}"
                )

            self.assertEqual(overflow_issues, [], f"Mobile 375x812 horizontal overflow: {overflow_issues}")
        finally:
            ctx.close()

    def test_board_quick_focus_and_sidebar_order(self):
        ctx, page, mock, _, page_err, _ = self._new_app_page()
        try:
            nav_views = page.evaluate(
                "() => Array.from(document.querySelectorAll('#stealthSidebar [data-sb-view]')).map(el => el.dataset.sbView)"
            )
            self.assertEqual(nav_views, ["day", "board", "planning", "calendar", "rules", "dashboard", "kovcheg"])
            self.assertEqual(page.locator("#sbMoreGroup").count(), 0)

            # 1-click quick-focus toggles card between Фокус and Short without opening modal
            card = page.locator('#board .column[data-column="Фокус"] .task-card').first
            row_id = card.get_attribute("data-row")
            card.hover()
            card.locator('[data-action="quick-focus"]').click()
            page.wait_for_timeout(200)
            self.assertTrue(page.locator("#taskModal").is_hidden())
            short_card = page.locator(f'#board .column[data-column="Short"] .task-card[data-row="{row_id}"]')
            self.assertEqual(short_card.count(), 1)
            short_card.hover()
            short_card.locator('[data-action="quick-focus"]').click()
            page.wait_for_timeout(200)
            self.assertTrue(page.locator("#taskModal").is_hidden())
            self.assertEqual(
                page.locator(f'#board .column[data-column="Фокус"] .task-card[data-row="{row_id}"]').count(),
                1,
            )

            # Sphere badge visible when "Усі" is active, hidden when filtering by a specific sphere
            self.assertGreater(page.locator("#board .task-card .badge-sphere").count(), 0)
            page.locator('#stealthSidebar [data-sb-sphere="Крипта"]').click()
            page.wait_for_timeout(150)
            self.assertEqual(page.locator("#board .task-card .badge-sphere").count(), 0)
            page.locator('#stealthSidebar [data-sb-sphere="Усі"]').click()
            page.wait_for_timeout(150)
            self.assertGreater(page.locator("#board .task-card .badge-sphere").count(), 0)

            self.assertEqual(page_err, [])
        finally:
            ctx.close()

    def test_grimoire_phase1_shell_orbs_xp_and_eco(self):
        ctx, page, _, console_err, page_err, bad_resp = self._new_app_page()
        try:
            # Default theme is grimoire; eco toggle persists across reload
            self.assertEqual(page.evaluate("() => document.body.dataset.themeMode"), "grimoire")
            page.locator('#sbThemeSwatches [data-theme-pick="eco"]').click()
            self.assertEqual(page.evaluate("() => document.body.dataset.themeMode"), "eco")
            page.reload(wait_until="load")
            page.wait_for_selector("#board .task-card", timeout=10000)
            self.assertEqual(page.evaluate("() => document.body.dataset.themeMode"), "eco")
            page.locator('#sbThemeSwatches [data-theme-pick="grimoire"]').click()
            self.assertEqual(page.evaluate("() => document.body.dataset.themeMode"), "grimoire")

            # Global XP pill & popover in topbar + 1-row topbar at 1440x900
            xp_pill = page.locator("#topbarXpPill")
            self.assertTrue(xp_pill.is_visible())
            self.assertIn("XP", page.locator("#topbarXpPopover").inner_text())
            page.set_viewport_size({"width": 1440, "height": 900})
            self.assertLessEqual(page.evaluate("() => document.querySelector('.topbar-inner').getBoundingClientRect().height"), 42)
            xp_pill.click()
            page.wait_for_timeout(150)
            self.assertEqual(page.evaluate("() => document.getElementById('board')?.dataset.viewMode"), "kovcheg")

            # Back to board: 3 sphere orbs filter & collapse cleanly, cards show +XP badge
            page.locator('#stealthSidebar [data-sb-view="board"]').click()
            page.wait_for_selector("#boardOrbsSlot .sb-tile.is-board-orb", timeout=5000)
            self.assertEqual(page.locator("#boardOrbsSlot .sb-tile.is-board-orb").count(), 3)
            self.assertGreater(page.locator("#board .task-card .badge-xp").count(), 0)

            crypto_orb = page.locator('#boardOrbsSlot .sb-tile.is-board-orb[data-sphere="Крипта"]')
            crypto_orb.click()
            page.wait_for_timeout(120)
            self.assertEqual(page.locator("#board .task-card").count(), 0)
            crypto_orb.click()
            page.wait_for_timeout(120)
            self.assertEqual(page.locator("#board .task-card").count(), 1)

            page.locator('#boardOrbsSlot [data-action="toggle-board-orbs"]').click()
            page.wait_for_selector("#boardOrbsSlot .board-orbs-collapsed", timeout=3000)
            page.locator('#boardOrbsSlot [data-action="toggle-board-orbs"]').click()
            page.wait_for_selector("#boardOrbsSlot .board-orbs-strip", timeout=3000)

            self.assertEqual(console_err, [])
            self.assertEqual(page_err, [])
            self.assertEqual(bad_resp, [])
        finally:
            ctx.close()

    def test_grimoire_phase2_views_and_modals(self):
        ctx, page, _, console_err, page_err, bad_resp = self._new_app_page()
        try:
            xp_text = page.locator("#board .task-card .badge-xp").first.inner_text()
            self.assertIn("XP ·", xp_text)

            page.locator("#board .task-card .task-check").first.click()
            page.wait_for_timeout(120)
            page.locator('#stealthSidebar [data-sb-view="dashboard"]').click()
            page.wait_for_selector(".dash-sphere-orb svg", timeout=5000)
            self.assertEqual(page.locator(".dash-sphere-orb svg").count(), 3)
            self.assertEqual(page.locator(".dash-donut-svg .obs-donut-ring").count(), 2)

            page.locator('#stealthSidebar [data-sb-view="day"]').click()
            page.wait_for_selector(".day-plan-grid", timeout=5000)
            self.assertEqual(page.locator(".day-sphere-balance").count(), 0)
            page.locator('[data-action="open-rules-habits"]').click()
            page.wait_for_selector(".rules-head", timeout=5000)
            self.assertEqual(page.evaluate("() => document.getElementById('board')?.dataset.viewMode"), "rules")
            for view, sel in (("calendar", ".cal-grid"), ("planning", ".plan-composer"), ("kovcheg", ".kov-header")):
                page.locator(f'#stealthSidebar [data-sb-view="{view}"]').click()
                page.wait_for_selector(sel, timeout=5000)
            page.click("#btnSbSettings")
            page.wait_for_selector("#settingsModal:not([hidden])")
            page.click('#settingsTabs [data-settings-tab="integrations"]')
            self.assertFalse(page.locator('#settingsForm [data-settings-panel="integrations"]').is_hidden())
            page.click('#settingsTabs [data-settings-tab="appearance"]')
            self.assertFalse(page.locator('#settingsForm [data-settings-panel="appearance"]').is_hidden())
            page.click('#settingsModal [data-close="settingsModal"]')
            page.set_viewport_size({"width": 375, "height": 812})
            page.wait_for_selector(".kov-header", timeout=5000)
            page.locator('[data-action="kov-subtab"][data-sub="horizons"]').click()
            page.wait_for_selector(".hz-matrix-card", timeout=5000)
            page.wait_for_selector(".rm-horizons-grid", timeout=5000)
            self.assertLessEqual(page.evaluate("() => document.documentElement.scrollWidth - window.innerWidth"), 1)
            self.assertEqual((console_err, page_err, bad_resp), ([], [], []))
        finally:
            ctx.close()


if __name__ == "__main__":
    unittest.main()
