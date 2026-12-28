# Воспроизводимый профиль WebGL

Запустить Vite и тест в другой консоли:

```sh
npm ci
npm run dev -- --host 127.0.0.1
python -m pip install playwright
python -m playwright install chromium
python tests/gpu_profile.py --backend software --width 1280 --height 720 --frames 30
```

Для физического GPU использовать установленный Chromium/Chrome с доступным GPU, без принудительного SwiftShader:

```sh
CHROME=/path/to/chrome python tests/gpu_profile.py --backend auto --require-hardware --width 1920 --height 1080 --frames 60 > gpu-1080p.json
CHROME=/path/to/chrome python tests/gpu_profile.py --backend auto --require-hardware --width 3840 --height 2160 --frames 60 > gpu-4k.json
```

В Windows PowerShell задать путь через `$env:CHROME = 'C:\Program Files\Google\Chrome\Application\chrome.exe'`, затем выполнить те же команды без префикса CHROME. Режим auto не гарантирует hardware: классификация проверяет строки именно того контекста WebGL, который рисует проект. `hardware-reported` означает, что браузер сообщает распознаваемый аппаратный рендерер; это не независимая верификация устройства. `software` означает SwiftShader/другой software backend, `unknown` — маскированный или нераспознанный рендерер. `--require-hardware` завершает процесс кодом 2 для последних двух случаев.

Сценарий вызывает `renderer()` из engine.js с одинаковой сценой (`--template`, по умолчанию Liquid Mercury), размерами, детерминированным сигналом полос и интервалом шага 1/60 s. Измеряется после прогрева:
- `frame_submit` — CPU wall time подачи всего кадра, включая Canvas 2D.
- `frame_with_webgl_finish` — CPU wall time до завершения поставленной работы WebGL, не физическое GPU-only время, не FPS предпросмотра.
- `gpu_timer` — время GPU-команд WebGL при наличии EXT_disjoint_timer_query; не включает всю композицию Canvas 2D, не используется при disjoint/timeout.
- `resources` — бюджет и оценки surfaces WebGL из реального движка, не физическая VRAM. Размер памяти драйвера, Canvas 2D, браузера и видеокодировщика сюда не входит.

Сравнивать только профили с одинаковыми размерами, шаблоном, числом кадров, версией браузера и backend. Для физической VRAM и длительных видео нужны отдельные замеры на устройствах. Software-профиль годится для проверки harness и повторяемости вычислений, но не закрывает пункт Roadmap о производительности физического GPU.

Проверка инструмента в среде разработки (Chromium, SwiftShader, Liquid Mercury, 320×180, 3 измеряемых кадра): медиана запроса WebGL — 25,627 мс, текущая оценка поверхностей — 691 200 байт, пиковая — 1 049 600 байт. Это только smoke-тест программного рендерера, не показатель ожидаемой скорости на реальной видеокарте.
