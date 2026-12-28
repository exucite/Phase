# Архитектурная карта: локальная сверка перед Graphify

**Статус Graphify: не обновлён.** При проверке 28.12.2026 в рабочей среде установлен приватный плагин Graphify 1.0.2, но инструменты `list_repositories`, `query_graph`, `graphify_impact`, `graphify_callers`, `graphify_tests_for` и `setup_status` недоступны. Неавторизованный запрос к `https://api.graphify.com/mcp` вернул HTTP 401 с требованием Bearer OAuth. Исходники на сервис не передавались. Наличие индекса `exucite/Phase` не подтверждено.

Ниже — **не результат Graphify**, а временная локальная карта импортов и проверенных вызовов из дерева с базой `068b1bb` и изменениями GPU-поверхностей. Это не полный граф всех символов или runtime-вызовов.

## Связи модулей

Стрелка указывает на импортируемый модуль или модульную точку входа. Внешние библиотеки и сборочные зависимости опущены.

```mermaid
flowchart TD
  index["index.html"] --> studio["studio.js"]
  analog["analog.html"] --> app["app.js"]
  app --> video["video.js"]
  studio --> tools["src/StudioTools.jsx"]
  tools --> audioUI["src/AudioTools.jsx"]
  studio --> icons["src/icons.js"]
  studio --> sound["sound.js"]
  sound --> tempo["src/tempo.js"]
  studio --> tempo
  studio --> project["src/project.js"]
  studio --> graph["src/graph.js"]
  graph --> project
  project --> animation["src/animation.js"]
  studio --> animation
  studio --> video
  studio --> engine["engine.js"]
  graph --> engine
  engine --> surfaces["src/surfaces.js"]
  engine --> animation
  engine --> gen["src/generators.js"]
  engine --> fx["src/effects.js"]
  engine --> templates["src/templates.js"]
  engine --> registry["src/registry.js"]
  studio --> registry
  gen --> registry
  fx --> registry
  fx --> gen
  registry --> modules["src/modules.js"]
  engine --> resources["src/resources.js"]
  gen --> resources
  fx --> resources
  resources --> registry
  resources --> budget["src/gpu-budget.js"]
```

## Изменения ядра и проверенные места использования

| Символ | Модуль | Проверенные связи |
|---|---|---|
| `renderer(canvas)` | `engine.js` | `studio.js`: предпросмотр, миниатюры, стоп-кадр, видео; `src/graph.js`: предпросмотр узлов |
| `surfaces()` | `src/surfaces.js` | `engine.js`: рабочие поверхности по глубине вложенности |
| `shaderLayer`, `shaderEffect` | `src/resources.js` | `src/generators.js`, `src/effects.js` соответственно |
| `release`, `trimTextures`, `disposeResources` | `src/resources.js` | `engine.js` реэкспортирует; `studio.js` освобождает ресурсы при смене проекта, после экспорта и при уходе из страницы |
| `checkGpuBudget`, `estimateGpuBytes` | `src/gpu-budget.js` | `src/resources.js` проверяет размеры/оценку поверхности; `resourceStats()` доступна через `engine.js` |

## Связанные тесты (локальная проверка импортов и сценариев)

- `tests/project.mjs`: модель, история, маски, шаблоны, анимация, темп.
- `tests/surfaces.mjs`: переиспользование, очистка и восстановление рабочих холстов.
- `tests/gpu-budget.mjs`: оценка поверхностей и границы бюджета/размеров.
- `tests/resources.py`: реальный WebGL в Chromium, создание/обновление текстур, очистка ресурсов, восстановление контекста и статистика.
- `tests/studio.py`: сквозная проверка макетов/графа, экспорта и сохранения проекта.

## Как завершить пункт Graphify из ROADMAP

1. Открыть [Graphify](https://app.graphify.com) и подключить необходимый репозиторий GitHub `exucite/Phase`. Следовать [официальной инструкции подключения Codex](https://docs.graphify.com/integrations/codex) и завершить OAuth в браузере.
2. В сессии, в которой доступны инструменты плагина, вызвать `list_repositories`, убедиться, что индекс репозитория актуален для проверяемого коммита, и запросить `query_graph` по архитектуре ядра 1.1.
3. Проверить `graphify_impact` и `graphify_callers` для `renderer`, `shaderEffect`, `resourceStats` и `checkGpuBudget`, затем `graphify_tests_for` для изменённых символов. Сопоставить результаты с локальными файлами; индекс не гарантирует присутствия незакоммиченных изменений.
4. Сохранить результат с указанием коммита и времени актуальности индекса, обновить `graphify-out/` и только потом отметить пункт F в ROADMAP как готовый.

Отдельно проверять производительность и поведение в браузере: карта зависимостей не является доказательством работы рендера или аппаратного использования VRAM.
