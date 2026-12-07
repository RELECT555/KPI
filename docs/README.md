# Документация KPI

Эти документы описывают, **что** строится и **как обязано** быть построено. Стек и правила — из проекта Astra,
адаптированные под квартальное премирование: [decisions.md](decisions.md).

Язык: русский; идентификаторы, коды и имена файлов — английский.

## Порядок чтения

| Кто | Читает |
| --- | --- |
| Все | [Бизнес-логика](product/01-business-logic.md) → [Монорепо](architecture/01-monorepo.md) → [Решения и отличия от Astra](decisions.md) |
| Дизайн, UI | [Визуальная система](product/02-visual-system.md) → [Frontend](frontend/01-overview.md) |
| Все, кто пишет код | [Качество кода](architecture/02-engineering.md) → [Модульность api](architecture/03-modularity.md) |
| Фаза 0 (каркас) | [Каркас: карта копирования](architecture/04-scaffold.md) → [План](implementation-plan.md) |
| Backend | [01 обзор](backend/01-overview.md) → [02 модель данных](backend/02-data-model.md) → [03 структура файлов](backend/03-file-structure.md) → [04 контракты](backend/04-contracts.md) → [05 доступ](backend/05-access.md) |
| Frontend | [01 обзор](frontend/01-overview.md) → [02 структура и маршруты](frontend/02-structure.md) |
| Перед фазой | [План](implementation-plan.md), [открытые вопросы](open-questions.md) |
| DevOps | [Сборка и выкладка](deploy.md) → [Решения](decisions.md) (D-K2, D-K17) → [Монорепо, §7](architecture/01-monorepo.md) |

## Кто чем владеет

При расхождении прав документ-владелец.

| Тема | Владелец |
| --- | --- |
| Правила продукта: роли, кварталы, метрики, критерии, расчёт, статусы, видимость | `product/01-business-logic.md` |
| Токены, типографика, формы, правила компонентов | `product/02-visual-system.md` |
| Раскладка репозитория, workspaces, скрипты, CI | `architecture/01-monorepo.md` |
| Правила кода и тестов | `architecture/02-engineering.md` |
| Граф модулей api, владение таблицами, точки расширения | `architecture/03-modularity.md`, `architecture/module-graph.json` |
| Что копировать из Astra, конфиги, зависимости | `architecture/04-scaffold.md` |
| Инварианты INV, платформа api, слои | `backend/01-overview.md` |
| Таблицы, колонки, индексы, миграции | `backend/02-data-model.md` |
| Анатомия модуля, рецепты, имена | `backend/03-file-structure.md` |
| Маршруты, доступ по маршрутам, коды ошибок, соглашения HTTP | `backend/04-contracts.md` |
| Роли, действия, вход | `backend/05-access.md` |
| Инварианты FE-INV, слой данных, теги, i18n | `frontend/01-overview.md` |
| Маршруты и слайсы web, рецепты, состояние переноса компонентов | `frontend/02-structure.md` |
| Порядок фаз, пакеты работ агентов | `implementation-plan.md` |
| Отклонения от Astra и причины | `decisions.md` |
| Стенд на Coder | `coder.md` |
| Образы, выкладка, переменные окружения, health | `deploy.md` |
| Неразрешённое и умолчания | `open-questions.md` |

## Формула расчёта и источник правды

Формулу владеет бизнес-логика (§5); реализует один пакет `packages/scoring`; другие места формулу не повторяют,
а вызывают пакет.

## Правила ведения

- Изменился инвариант, таблица, маршрут, граф или структура — документ меняется в том же PR.
- Номера `INV-*`, `FE-INV-*`, `D-K*`, `Q-K*` не переиспользуются.
- Решение, закрывающее вопрос из `open-questions.md`, переносится в документ-владелец.
- Новый маршрут сначала получает строку в каталоге контрактов, затем реализуется.
