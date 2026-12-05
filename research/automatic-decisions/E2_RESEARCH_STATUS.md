# E2 — текущее состояние и остающиеся обязательства

Дата ревизии: 05.12.2026. Состояние источников зафиксировано на `ac63721365b378d12161a599b5c1be10d0cc439f`. Этот документ заменяет три последовательные дорожные карты как действующий указатель; исторические исходники не переписываются задним числом.

## Программная архитектура

Шесть научных направлений, 26 маршрутов и две общие службы. R0–R4 реализованы; R5.1 P0/P1/P2 документируют исправления, безопасность зависимостей, полноту вычислений и исторические свидетельства. Наличие реализации не означает прохождение итоговой регрессии. Последняя редакция интерфейса содержит пояснения параметров и показателей, выбор сравнительной метрики без перерасчёта, перенос структуры ИМАС к паспорту и постраничное отображение независимого выигрыша. См. [актуальное руководство](E2_GUIDE.md) и [шлюз R5](reorganization/R5_ACCEPTANCE.md).

## Исторический реестр E2.1–E2.50

Срез `32223c51dde04f1beef0bbccc5b366fae7df14e4` на 2026-12-03; данные считываются из [researchCatalog.js](../../gui/src/automaticDecisions/researchCatalog.js), принадлежность — из [researchNavigation.js](../../gui/src/automaticDecisions/researchNavigation.js). Статусы ниже дословно сохраняют исторические коды. Это не переоценка качества текущего коммита.

| Область | Этапы |
|---|---|
| A1 | E2.1, E2.10, E2.17, E2.30, E2.36, E2.37, E2.42, E2.49 |
| A2 | E2.2, E2.20, E2.32, E2.43 |
| A3 | E2.3, E2.7, E2.18, E2.21, E2.22, E2.38, E2.39, E2.40, E2.41 |
| A4 | E2.5, E2.13, E2.14, E2.23, E2.25, E2.26, E2.27, E2.28, E2.44, E2.46, E2.47 |
| A5 | E2.4, E2.11, E2.12, E2.24, E2.45 |
| A6 | E2.6, E2.15, E2.16, E2.29, E2.48 |
| shared | E2.9, E2.19, E2.31, E2.33, E2.35 |
| archive | E2.8, E2.34 |
| mixed | E2.50 |

| Исторический статус | Число этапов |
|---|---:|
| Методика / синтетическая кампания | 8 |
| Реализация / отдельные проверки | 11 |
| Ограниченная программно-вычислительная приёмка | 25 |
| Частичная приёмка; открытые научные задачи | 5 |
| Вычислительная консолидация; предметная блокировка | 1 |

| Этап | Область | Название | Исторический статус | Закреплённые источники |
|---|---|---|---|---|
| E2.1 | A1 | Базовое сравнение и Монте-Карло | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.2 | A2 | Чувствительность и взаимодействие факторов | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.3 | A3 | Устойчивость к нарушениям предпосылок | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.4 | A5 | Рациональные параметры и оптимизация | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.5 | A4 | Адаптивная калибровка | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.6 | A6 | Очередь и ресурс оператора | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.7 | A3 | Обобщение структуры и множеств неопределённости | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.8 | archive | Внешние данные | Методика / синтетическая кампания | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_CAMPAIGN_REPORT.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_CAMPAIGN_REPORT.md) |
| E2.9 | shared | Независимые эталоны | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.10 | A1 | Расширенный Монте-Карло | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.11 | A5 | Выявление информационных групп | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.12 | A5 | Неоднородная оптимизация | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.13 | A4 | Взвешенная адаптация | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.14 | A4 | Активный запрос | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.15 | A6 | Нестационарная СМО | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.16 | A6 | Совместное проектирование ИМАС и СМО | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.17 | A1 | Байесовские и конформные альтернативы | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.18 | A3 | Неполные калибровочные наблюдения | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md) |
| E2.19 | shared | Матрица приёмки | Реализация / отдельные проверки | [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ROADMAP.md); [E2_ACCEPTANCE.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_ACCEPTANCE.md) |
| E2.20 | A2 | Взаимодействие зависимости и пропусков | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.21 | A3 | Робастная межгрупповая зависимость | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.22 | A3 | Частичная идентификация неполных наблюдений | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.23 | A4 | Контроль адекватности и ложной уверенности | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.24 | A5 | Многокритериальное формирование групп | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.25 | A4 | Адаптивная калибровка | Частичная приёмка; открытые научные задачи | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.26 | A4 | Динамическая перегруппировка | Частичная приёмка; открытые научные задачи | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.27 | A4 | Робастная динамическая POMDP | Частичная приёмка; открытые научные задачи | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.28 | A4 | Индивидуальный выбор агента | Частичная приёмка; открытые научные задачи | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.29 | A6 | Совместное управление ИМАС и СМО | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.30 | A1 | Статистическое и имитационное оценивание | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.31 | shared | Планировщик экспериментов | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.32 | A2 | Анализ закономерностей | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.33 | shared | Масштабирование | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.34 | archive | Внешняя валидация | Ограниченная программно-вычислительная приёмка | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md); [E2_IOT23_ACCEPTANCE.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_IOT23_ACCEPTANCE.md) |
| E2.35 | shared | Верификация | Частичная приёмка; открытые научные задачи | [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_NEXT_ROADMAP.md) |
| E2.36 | A1 | Явная параметризация сценариев, фактические параметры, происхождение эталона | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.37 | A1 | Совместные ограничения автоматических ошибок, технический допуск, границы автоматизации | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.38 | A3 | Интервальный prior, оценка сдвига и его идентифицируемости | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.39 | A3 | Иерархическая робастная зависимость | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.40 | A3 | Частичная идентификация MNAR и совместных масок | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.41 | A3 | Робастная калибровка при загрязнении | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.42 | A1 | Уточнённые границы автоматизации | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.43 | A2 | Строгие области знака взаимодействия | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.44 | A4 | Последовательная диагностика и восстановление | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.45 | A5 | Динамическая многокритериальная группировка | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.46 | A4 | Робастная ценность информации | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.47 | A4 | Длинногоризонтная POMDP | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.48 | A6 | Совместное управление ИМАС и СМО | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.49 | A1 | Многокритериальная выборка по значимости | Ограниченная программно-вычислительная приёмка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md) |
| E2.50 | mixed | Независимая экспериментальная и предметная валидация | Вычислительная консолидация; предметная блокировка | [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md); [E2_50_PROTOCOL.md](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_50_PROTOCOL.md); [E2_50_FIRST_CAMPAIGN_REPLAY.json](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_50_FIRST_CAMPAIGN_REPLAY.json); [E2_50_CONFIRMATION_PLAN.json](https://github.com/kadet-ilia/IMAS-lab/blob/32223c51dde04f1beef0bbccc5b366fae7df14e4/research/automatic-decisions/E2_50_CONFIRMATION_PLAN.json) |

## Вычислительная приёмка и открытые задачи

Историческая первая кампания E2.50: [47106491426](https://github.com/kadet-ilia/IMAS-lab/actions/runs/47106491426), 5120 конфигураций, 112640 расчётных единиц. Отдельная подтверждающая кампания: [47107133631](https://github.com/kadet-ilia/IMAS-lab/actions/runs/47107133631), 5120 конфигураций, 112640 единиц. Не складывать их как доказанно уникальные конфигурации и не считать единицы независимыми наблюдениями без проверки постановки. [Протокол E2.50](E2_50_PROTOCOL.md), [первый replay](E2_50_FIRST_CAMPAIGN_REPLAY.json).

- Полная программная регрессия одной актуальной редакции: Node, Vite, 26 маршрутов, самостоятельные браузерные сценарии, независимые Python-эталоны, аудит npm, проверка манифестов. Актуальный вывод берётся из CI того же SHA; исторические прогоны не переносятся.
- Предметная валидация: сопоставленные реальные наблюдения агентов и независимо подтверждённая истинная метка, механизм пропусков и сроки разметки, обоснованные цены решений и регламент операторов.
- Научная экспертиза: проверка математических допущений, контрпримеров, области применимости, множественности и заранее заданной экспериментальной мощности; новизна требует сравнения с литературой.
- Эксплуатационная приёмка: испытания на целевой аппаратуре, ресурсные ограничения и воспроизводимый регламент. Поля scientificAcceptance и operationalApproval остаются false.

## Удалённые текущие копии исторических документов

Оригиналы доступны по неизменяемым Git-ссылкам. Исторический реестр интерфейса продолжает использовать собственный закреплённый источник; переименование/удаление текущей копии не меняет его.

- [E2_STABILITY_UI.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_STABILITY_UI.md): Предыдущая специализированная компоновка, заменена актуальным руководством A4.1 и общим контрактом R4; исходный текст сохранён в Git.
- [E2_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_ROADMAP.md): Завершённый исторический план E2.1–E2.19; устаревшие названия вкладок и этапы; заменён действующим реестром и индексом. Оригинал закреплён как историческое свидетельство.
- [E2_NEXT_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_NEXT_ROADMAP.md): Исторический план E2.20–E2.35 и последовательные дополнения; содержит уже заменённые инструкции импорта и прежние статусы; оригинал сохранён как историческое свидетельство.
- [E2_THEORY_CORRECTION_ROADMAP.md](https://github.com/kadet-ilia/IMAS-lab/blob/ac63721365b378d12161a599b5c1be10d0cc439f/research/automatic-decisions/E2_THEORY_CORRECTION_ROADMAP.md): Закрытый исторический план E2.36–E2.50; итоговые свидетельства сохранены в закреплённой версии, действующие обязательства вынесены в новый реестр.
