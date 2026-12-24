# Документация IMAS

Для локальной работы в Windows откройте `start_gui.bat` в корне проекта. В PyCharm можно запустить задачу `start` из `gui/package.json`. Оба способа запускают интерфейс с локальным AI Gateway. Адрес по умолчанию — [127.0.0.1:5173](http://127.0.0.1:5173/).

| Задача | Материалы |
| --- | --- |
| Подключить Ollama и выбрать модель | [Локальная конфигурация](ai-gateway/LOCAL_SECRETS.md), [настройки оператора](ai-gateway/OPERATOR_UI.md) |
| Проверить происхождение выводов E1–E7 | [Научный контекст и сверка с расчётом](ai-gateway/SCIENTIFIC_CONTEXT.md) |
| Продолжить прерванный анализ | [Пилот ISAP](ai-gateway/ISAP_PILOT.md), [статус интеграции](ai-gateway/ROADMAP.md) |
| Сверить исторические проверки E1–E6 | [Архив научной верификации](../audit/scientific-integrity/INDEX.md) |

Проверки E2 находятся в [tests/automatic-decisions](../tests/automatic-decisions/). Для проверки E7 используйте [скрипты T3](../research/E7/METHODS.md).

См. [итоги аудита файлов](REPOSITORY_AUDIT.md) и [карту исследований](../research/README.md).

### Проверки после переноса материалов исследований

- Из каталога `gui` выполните `npm run build` и `npm test`. Из корня репозитория запустите `node tests/browser/e3.mjs` для проверки интерактивного расчёта, экспорта и обработки ошибок.
- Для независимого сравнения E2 сначала выполните `python tests/automatic-decisions/reference/experiment.py` и `python tests/automatic-decisions/reference/extra_checks.py` с зависимостями из `tests/automatic-decisions/reference/requirements.txt`. Затем выполните `npm --prefix gui run e2:parity`. Таблицы CSV создаются локально.
- Основные тесты E3 в `tests/js` работают без внешних данных. Дополнительные проверки сохранённых серий из `tests/reference/e3` запускаются по абсолютному пути из каталога `research/E3/results`. Для `check_risk.py` нужны `manifest.json`, `blocks/`, `risk-sync.json` и `risk-temporal.json`.
