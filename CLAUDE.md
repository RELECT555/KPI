# CLAUDE.md

KPI — квартальное премирование: руководитель настраивает метрики и критерии, сотрудники делают самооценку,
руководитель оценивает, итоги публикуются, **процент премии = взвешенная оценка руководителя**.
Монорепо: `apps/api` (Fastify), `apps/web` (React), `packages/scoring` (формула расчёта).

`docs/` авторитетна: прочитай её до любой нетривиальной работы. Начни с [docs/README.md](docs/README.md), затем
[бизнес-логика](docs/product/01-business-logic.md). Если код и документ расходятся — один из них содержит баг;
реши какой и исправь **в том же PR**. Чекбоксы плана отстают от кода: верь дереву и `git log`.
Стек и правила взяты из проекта Astra; отличия — [docs/decisions.md](docs/decisions.md).

## Обязательно к соблюдению

- **Изоляция подразделения (INV-1).** Каждое чтение фильтруется в SQL по подразделению зрителя; недоступное и несуществующее — один ответ 404.
- **Опубликованный квартал неизменяем (INV-2).** Любая запись в него — `period.locked`; чтение идёт из снимка.
- **Баллы руководителя не уходят сотруднику до публикации (INV-3).** Их нет в DTO на уровне порта чтения; прятать в UI недостаточно.
- **Формула в одном месте (INV-4).** Только `@kpi/scoring`; сервер авторитетен, web показывает предпросмотр. Округление до десятых — только в конце. **Ноль — заполненный балл:** проверять `=== undefined`, не falsy.
- **`version` на изменяемых строках, `Idempotency-Key` на создающих POST, аудит в той же транзакции (INV-5…7).**
- **Деструктивный сброс — в той же транзакции и с подтверждением (INV-8).**
- **Доступ.** Use-case спрашивает `PermissionChecker.can(viewer, action)` и **никогда не сравнивает роль**; на web недоступное действие отсутствует в DOM, а не `disabled`.
- **Модули.** Из чужого модуля видно только `ports/`, и только по [графу](docs/architecture/module-graph.json). Обратное направление — точка расширения. Правила: [модульность](docs/architecture/03-modularity.md), [качество кода](docs/architecture/02-engineering.md).
- **Слои.** api: `domain ← application ← adapters`; web: `app > pages > widgets > features > entities > shared`. Ошибка `boundaries` — ошибка дизайна, не повод для `eslint-disable`.
- **Процесс не хранит единственной копии (INV-9):** реплик api любое число; в dev их две.
- Полные списки: [backend INV](docs/backend/01-overview.md), [frontend FE-INV](docs/frontend/01-overview.md).

## Команды

Всё из корня; для разработки Docker не нужен: `npm install`, `npm run dev`, `npm run check`
(список — [монорепо, §6](docs/architecture/01-monorepo.md)). `npm install` в `apps/*` не запускать никогда.
`npm run dev` поднимает web (`http://127.0.0.1:3000`) и две реплики api; Postgres локальный, адрес в `apps/api/.env`.
Web без api, на фикстурах: `npm run dev:mock -w @kpi/web` ([мок](docs/frontend/02-structure.md#7-мок-api-для-разработки)).
Каркас и карта копирования из Astra — [04-scaffold](docs/architecture/04-scaffold.md); порядок работ —
[план](docs/implementation-plan.md).

## Что ломается молча

- `overrides` в `apps/web/package.json` npm **игнорирует**: блок живёт только в корневом `package.json`.
- Lockfile один, в корне. npm ≥ 11 пишет в него нативные биндинги Rspack, Tailwind и lightningcss для всех платформ; старый npm их теряет.
- Docker только для сборки и выкладки ([D-K17](docs/decisions.md)): `deploy/docker/`, `.dockerignore`, `pipelines/`, [выкладка](docs/deploy.md); в разработке и в `npm run check` его нет, compose для разработки и Makefile не добавлять.
- Rsbuild читает `.env` из папки приложения (`apps/web/.env`), а не из корня; наружу идёт только `PUBLIC_*`.
- `rslint` не видит корневой `.gitignore`: `dist/` исключён в `rslint.config.ts` явно.
- Dev-сервер на `localhost` Node слушает только как `::1`, браузер на Windows идёт на `127.0.0.1` → `ERR_CONNECTION_REFUSED`. Поэтому `server.host: '127.0.0.1'`.
- `rsbuild build` не проверяет типы: нужен отдельный `typecheck`.
- `TooltipTrigger asChild` перезаписывает `data-state` дочернего элемента: состояние `Toggle` стилизуется по `aria-pressed`.
- `app.close()` Fastify закрывает только простаивающие keep-alive соединения; запрос в полёте держит сервер до `keepAliveTimeout` (72 с) — поэтому `platform/lifecycle` подметает их.
- На Windows убийство `scripts/dev.mjs` оставляет дочерние процессы живыми; останавливать `Ctrl+C`.
- В dev реплики api идут под `tsx watch`: правка файла api перезапускает одну из них, и dev-прокси на миг отвечает текстом «Error occurred while trying to proxy» (не JSON, 5xx) — это не баг приложения, повторите запрос.
- Изменение `packages/**` обязано запускать CI обоих приложений.
- `tables.ts` модуля не в `platform/db/schema.ts` → миграция сгенерируется без таблицы, без ошибки.
- `_journal.json` руками не править; перед `makemigration` — rebase на main. Иначе миграция будет пропущена навсегда с отчётом об успехе.
- Миграция N работает с кодом N−1: переименование колонки одним шагом ломает выкладку.
- Codegen: `POST`-чтение превращается в mutation; тег не из `baseApi.tagTypes` игнорируется; endpoint мимо `filterEndpoints` исчезает.
- Новый маршрут без строки в [каталоге](docs/backend/04-contracts.md) роняет матрицу прав — так и задумано.
- `Plus Jakarta Sans` из скелета не содержит базовой кириллицы — используем Golos Text.
- Ключ токена в web — `kpi_token`; в перенесённом из Astra коде заменить `astra_token`/`crm_token`.
- Комментарии, перенесённые из Astra, ссылаются на её `INV-*`, `D-*`, `Q-*`: для KPI они **недействительны** — переписать или удалить.

## Стоп-лист

Стоп и вопрос человеку, если задача упирается в [открытый вопрос](docs/open-questions.md) без умолчания.
Не добавлять: второй `createApi`, стор с серверными данными, роль в коде use-case-а, расчёт премии вне `@kpi/scoring`,
второй UI-kit, workspace-пакет без двух потребителей, pnpm/yarn, Nx, scaffold-CLI, WebSocket/Redis/очередь заданий
(см. [D-K2](docs/decisions.md)).
