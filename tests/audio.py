"""Run against Vite with Chromium, FFmpeg and Playwright."""
import os
import subprocess
from playwright.sync_api import sync_playwright, expect

# A test tone exercises the MP3 decoder without storing audio fixtures.
mp3 = subprocess.check_output([
    "ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "sine=frequency=110:duration=6",
    "-codec:a", "libmp3lame", "-f", "mp3", "pipe:1",
])
with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME"),
        args=["--use-angle=swiftshader", "--disable-accelerated-2d-canvas"])
    page = browser.new_page(viewport={"width": 1366, "height": 800})
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(os.getenv("STUDIO_URL", "http://127.0.0.1:5173/"))
    page.wait_for_selector("#play:enabled")
    with page.expect_file_chooser() as picker:
        page.click("#upload")
    picker.value.set_files({"name":"Проба.mp3", "mimeType":"audio/mpeg", "buffer":mp3})
    expect(page.locator("#track")).to_have_text("Проба.mp3")
    expect(page.locator("#format")).to_have_text("MP3 · 00:06")
    volume = page.get_by_role("slider", name="Громкость прослушивания")
    volume.press("ArrowLeft")
    expect(page.locator(".monitor span")).to_have_text("99%")
    page.click("#monitorMute")
    expect(page.locator(".monitor span")).to_have_text("0%")
    page.click("#monitorMute")
    expect(page.locator(".monitor span")).to_have_text("99%")
    page.click("#focusMode")
    expect(page.locator(".right")).to_be_hidden()
    page.click("#focusMode")
    page.click("#wave")
    expect(page.locator("time")).to_contain_text("00:03")
    page.click("#play")
    expect(page.locator("#play")).to_have_attribute("aria-label","Пауза")
    page.click("#play")
    page.set_input_files("#music", {"name":"bad.mp3","mimeType":"audio/mpeg","buffer":b"invalid"})
    expect(page.locator("#message")).to_contain_text("Не удалось")
    expect(page.locator("#track")).to_have_text("Проба.mp3")
    page.set_viewport_size({"width":390, "height":844})
    page.evaluate("""bytes=>{
        const dt=new DataTransfer()
        dt.items.add(new File([new Uint8Array(bytes)],'drop.MP3'))
        document.dispatchEvent(new DragEvent('drop',{dataTransfer:dt}))
    }""", list(mp3))
    expect(page.locator("#track")).to_have_text("drop.MP3")
    page.click("#monitorMute")
    page.click("#export")
    page.select_option("#resolution", "480")
    page.select_option("#fps", "25")
    page.fill("#end", "0.3")
    with page.expect_download(timeout=60000) as download:
        page.click("#video")
    audio = subprocess.check_output([
        "ffmpeg", "-loglevel", "error", "-i", str(download.value.path()),
        "-map", "0:a", "-f", "s16le", "pipe:1",
    ])
    assert max(map(abs, memoryview(audio).cast("h"))) > 500
    assert not errors, errors
    browser.close()
