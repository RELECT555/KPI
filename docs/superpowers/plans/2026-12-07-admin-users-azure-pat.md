# Раздел «Пользователи»: синк людей из Azure по PAT администратора — план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

> **Изменено 2026-12-07 (решение в чате, принято после этого плана).** Организацию тоже вводит администратор:
> `POST /azure/people/sync` принимает `{ organization, pat }`, клиент строится как `createPatClient(organization, pat)`
> поверх `https://dev.azure.com/<organization>`. `AZURE_DEVOPS_ORG_URL` людей больше не касается, он нужен только синку
> проектов. Добавлены коды `azure.organization_not_found` (404) и `azure.rate_limited`. Где ниже сказано «организация
> из окружения», это устарело: действует [D-K13](../../decisions.md).

**Goal:** Администратор вводит свой PAT в небольшом окне, люди из Azure DevOps загружаются и сохраняются в `azure_people`; токен не хранится нигде.

**Architecture:** Бэкенд синка уже есть ([D-K13](../../decisions.md)). Меняется только источник: `AzurePeopleSource.fetchPeople(pat)` собирает клиент Azure на один вызов из PAT запроса и организации из окружения. Web получает страницу `/admin/users` со списком `azurePeopleList` и окном синка.

**Tech Stack:** Fastify + zod, drizzle (без изменений схемы), React + RTK Query (codegen), Rsbuild, `node:test`, Vitest.

**Spec:** согласованный дизайн из чата 2026-12-07 (короткий, отдельного файла нет); решение переносится в D-K13.

## Global Constraints

- PAT живёт только в теле одного запроса: не в БД, не в аудите, не в логах, не в ответах и не в ключе идемпотентности.
- `POST /azure/people/sync` без `Idempotency-Key` (синк повторяем по природе).
- Организация — только `AZURE_DEVOPS_ORG_URL`; учётные данные в окружении необязательны.
- Отказ Azure 401/403 → 422 `azure.token_rejected`; никогда 401 (web разлогинит).
- Недоступное действие отсутствует в DOM, а не `disabled` (`team.member.add`).
- Не добавлять: хранение токена, добавление в команду, второй UI-kit.

## Review Focus

- Пустое/пробельное поле PAT → 422 `validation.invalid`, Azure не вызывается.
- PAT в сообщении об ошибке или в `meta` ответа: нигде не встречается.
- Окно закрыто после ошибки и открыто снова: поле PAT пустое.
- Повторный синк с другим PAT: кэш приводится в соответствие, дубликатов нет.
- Azure не настроен (нет `ORG_URL`): 503 `azure.not_configured`, окно показывает общую ошибку.

---

### Task 1: API — PAT в теле синка

**Files:**
- Modify: `apps/api/src/platform/azure/azure-errors.ts`, `apps/api/src/platform/azure/index.ts` (+ `index.test.ts`)
- Modify: `apps/api/src/platform/config/index.ts` (+ `azure.test.ts`)
- Modify: `apps/api/src/modules/users/application/ports.ts`, `sync-azure-people.ts` (+ test), `adapters/outbound/azure-people-source.ts` (+ test), `adapters/inbound/azure-routes.ts`, `users.schemas.ts`
- Modify: `apps/api/src/platform/di/index.ts`, `apps/api/test/integration/permission-matrix.test.ts`, `azure-people-list.test.ts`

**Interfaces:**
- Produces: `azureTokenRejected(): ValidationError` (код `azure.token_rejected`); `createPatClient(orgUrl: string | null, pat: string, fetchFn?): AzureClient`; `AzurePeopleSource.fetchPeople(pat: string)`; `makeSyncAzurePeople(deps)(viewer, input: { pat: string })`; `azurePeopleSyncBodySchema = { pat: string 1..512, trimmed }` strict.

- [ ] Тесты: клиент по PAT отдаёт `Basic base64(":pat")`; 401 и 403 → `azure.token_rejected`, 500 → `azure.unavailable`; `orgUrl = null` → `azure.not_configured`; источник передаёт PAT фабрике клиента; use-case передаёт PAT источнику и не пишет его никуда; `ORG_URL` без учётных данных проходит валидацию конфига.
- [ ] Реализовать; убрать `Idempotency-Key` и `idempotencyHeadersSchema` с маршрута, добавить `body: azurePeopleSyncBodySchema`; матрица прав получает `payload: { pat: 'x' }`.
- [ ] `npm run test -w @kpi/api` (затронутые файлы) → PASS; коммит.

### Task 2: Web — страница `/admin/users` и окно PAT

**Files:**
- Create: `apps/web/src/entities/azure-person/**`, `apps/web/src/features/sync-azure-people/**`, `apps/web/src/widgets/azure-people-list/**`, `apps/web/src/pages/users/**`
- Modify: `apps/web/src/app/router/{routes.tsx,page-registry.ts}`, навигация `widgets/app-shell`, `shared/i18n/locales/{ru,en}`, мок `shared/api/mock/handlers`, `openapi-config.cts`, `shared/api/generated/users.ts` (codegen)

**Interfaces:**
- Consumes: `azurePeopleList`, `azurePeopleSync` из сгенерированного клиента; действие `team.member.add`.
- Produces: `SyncAzurePeopleDialog` (поле PAT `type=password`, `autoComplete="off"`, очищается при закрытии), `AzurePeopleList` (поиск `q`, keyset «Показать ещё»), `UsersPage`.

- [ ] Тесты: диалог шлёт `{ pat }`, показывает «Загружено N», очищает поле при закрытии; `azure.token_rejected` → ошибка у поля; кнопки нет без `team.member.add`.
- [ ] Реализовать, подключить маршрут и пункт меню, дополнить мок.
- [ ] `npm run test -w @kpi/web` → PASS; коммит.

### Task 3: Docs и проверка

- [ ] `docs/decisions.md` D-K13: PAT вводит администратор, не хранится; `docs/backend/04-contracts.md`: тело синка, нет `I`, код `azure.token_rejected`; `.env.example`: учётные данные необязательны.
- [ ] `npm run check` из корня → зелёный.
