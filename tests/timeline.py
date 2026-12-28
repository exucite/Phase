"""Run against Vite on port 5173 with Python Playwright and Chromium."""
import os
from playwright.sync_api import sync_playwright

with sync_playwright() as pw:
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME"),
        args=["--use-angle=swiftshader", "--disable-accelerated-2d-canvas"],
    )
    page = browser.new_page()
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto("http://127.0.0.1:5173/")
    page.wait_for_selector("#play:enabled")
    for width, height in [(320, 720), (390, 844), (1024, 768), (1366, 800)]:
        page.set_viewport_size(dict(width=width, height=height))
        assert page.evaluate("document.documentElement.scrollWidth") <= width
        assert page.evaluate("document.querySelector('.right').scrollWidth <= document.querySelector('.right').clientWidth")
        page.click("#tempoToggle")
        panel = page.locator("#tempoPanel").bounding_box()
        assert panel["x"] >= 0 and panel["x"] + panel["width"] <= width
        page.press("#bpm", "Escape")
        assert page.is_hidden("#tempoPanel")
    page.click("#tempoToggle")
    page.fill("#bpm", "125")
    page.press("#bpm", "Tab")
    assert page.inner_text("#tempoToggle").strip() == "125 BPM"
    page.click("#name")
    assert page.is_hidden("#tempoPanel")
    page.fill("#name", "Проба")
    page.press("#graph", "Enter")
    page.wait_for_selector('#graph[aria-pressed="true"]')
    assert page.is_visible("#nodes")
    page.press("#view", "Space")
    page.wait_for_selector('#view[aria-pressed="true"]')
    assert not page.is_visible("#nodes")
    page.press("#transformMode", "Space")
    page.wait_for_selector("#transform")
    page.press("#transformMode", "Space")
    page.press("#save", "Enter")
    assert page.input_value("#title") == "Проба"
    page.click("#close")
    page.click("#wave")
    page.click("#insert")
    assert page.locator("#laneKeys button").count() == 1
    page.click("#mark")
    assert page.locator("#markers button").count() == 2
    page.click("#jumpStart")
    page.click("#laneKeys button")
    page.click("#play")
    page.wait_for_selector('#play[aria-label="Пауза"]')
    page.click("#play")
    page.wait_for_selector('#play[aria-label="Воспроизвести"]')
    page.click("#export")
    page.fill("#end", "0.1")
    assert not errors, errors
    browser.close()
