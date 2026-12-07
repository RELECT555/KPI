# Настоящие аватарки Azure везде — план

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Везде, где в интерфейсе есть человек, показывается его настоящее фото из Azure DevOps; если фото нет — наши инициалы.

**Architecture:** Картинка едет полем `avatar` (`data:` URL или `null`) в тех ответах, где уже есть имя человека: `reviewsList`, `reviewsGet` (руководителю), `resultsTeam`, `usersMe`. Источник один — `ReadEmployeeProfiles` (левое соединение `azure_people` по `users.azure_person_id`, в том же запросе, что и фильтр по подразделению). Правило «настоящее фото» (файл ≥ 1,5 КБ) живёт в `domain/azure-person.ts` и применяется при сохранении и при чтении. Web получает один компонент `PersonAvatar` вместо ручных связок `Avatar` + `AvatarFallback`.

**Tech Stack:** Fastify + zod + drizzle (`node:test`), React + RTK Query (codegen) + Radix Avatar (rstest), Rsbuild.

**Spec:** [docs/superpowers/specs/2026-12-07-avatars-everywhere-design.md](../specs/2026-12-07-avatars-everywhere-design.md)

## Global Constraints

- Без миграций, без новых маршрутов, прав и колонок; `access-manifest.json` и матрица прав не меняются.
- Порог настоящего фото: `MIN_PHOTO_BYTES = 1536` (1,5 КБ); меньше — «нет фото». Плитки Azure — 0,35–0,55 КБ, фото — 2,8–5,6 КБ. Тот же порог при записи в кэш и при чтении из него.
- Нет настоящего фото → **наши** инициалы (решение владельца, 2026-12-07), в том числе вместо плитки Azure.
- Картинка берётся только у учётки, связанной с человеком Azure (`users.azure_person_id`); по e-mail не связываем.
- Снимок публикации не получает картинку (INV-2); CSV-экспорт не получает картинку; `OwnReviewDto` (оценка, которую читает сам сотрудник) не меняется (INV-3).
- Чтение профилей фильтруется по подразделению в SQL (INV-1): чужое и несуществующее — одно и то же (`null`/отсутствие).
- Токен Azure нигде не хранится (D-K13); фото обновляются кнопкой «Загрузить из Azure», фонового обновления нет.
- web: картинка доставляется только inline `data:` URL (Bearer-авторизация, `<img src=endpoint>` невозможен); `fetch` только в `baseQuery`; руками `generated/` не править, только `npm run codegen-api`.
- Рабочее дерево содержит чужие незакоммиченные правки: коммиты — только по просьбе владельца, только файлами своей задачи (не `git add -A`), с трейлером `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Порт 3000 — рабочий dev-сервер владельца с настоящей БД: там только чтение, деструктивных кликов нет (память проекта).

## Review Focus

- Плитка Azure, уже лежащая в кэше (< 1,5 КБ): сразу инициалы, без повторного синка → тест в Task 1 и Task 2.
- Учётка без связи или человек из другого подразделения: `avatar: null`, а не чужое фото → тест в Task 2.
- Опубликованный квартал: сотрудника больше нет в подразделении (или нет в `users`) → `avatar: null`, список не падает → тест в Task 4.
- Фото не попадает ни в снимок, ни в CSV → тест в Task 4.
- Пустое имя и фото, которое не загрузилось: без значка «битой картинки», без исключения → тест в Task 7.

---

### Task 1: Правило «настоящее фото» в домене и синке

**Files:**
- Modify: `apps/api/src/modules/users/domain/azure-person.ts`
- Modify: `apps/api/src/modules/users/adapters/outbound/azure-people-source.ts` (проверка у двери в `fetchAvatar`)
- Modify: `apps/api/src/modules/users/application/sync-azure-people.ts` (`fetchAvatars`)
- Test: `apps/api/src/modules/users/domain/azure-avatar.test.ts`, `apps/api/src/modules/users/application/sync-azure-people.test.ts`
- Pad fixtures (PNG 9–11 байт → ≥ 2048 байт, начало файла то же): `apps/api/src/modules/users/adapters/outbound/azure-people-source.test.ts`, `apps/api/src/modules/users/application/sync-azure-people.test.ts`, `apps/api/test/integration/azure-people-list.test.ts`, `apps/api/test/integration/team-routes.test.ts`
- Modify: `docs/decisions.md` (пункт «Аватарки людей» в D-K13)

**Interfaces:**
- Produces: `MIN_PHOTO_BYTES = 1536`; `acceptPhoto(raw: Uint8Array): AvatarImage | null` (`null`, если `raw.byteLength < MIN_PHOTO_BYTES` или `acceptAvatar(raw) === null`); `storedAvatarUrl(bytes: Uint8Array | null, type: string | null): string | null` — теперь тоже `null` для `bytes.byteLength < MIN_PHOTO_BYTES`. `acceptAvatar` не меняется (проверка формата и потолка 100 КБ).

- [ ] **Step 1: Failing tests** в `azure-avatar.test.ts` с хелпером `png(n) = Uint8Array.from({ length: n }, (_, i) => PNG_HEAD[i] ?? 7)`:
  - `acceptPhoto: a picture under 1536 bytes is not a photo` — `acceptPhoto(png(1535)) === null`; `acceptPhoto(png(1536))?.type === 'image/png'`;
  - `acceptPhoto: bytes that are not an image stay null` — 5000 байт нулей → `null`;
  - `storedAvatarUrl: hides a tile already in the cache` — `storedAvatarUrl(png(500), 'image/png') === null`; `storedAvatarUrl(png(2000), 'image/png')` начинается с `data:image/png;base64,`; `storedAvatarUrl(null, null) === null`.
  В `sync-azure-people.test.ts`: `a tile under the floor is dropped like "no photo"` — источник отдаёт PNG на 500 байт: в ответе синка `avatars === 0`, репозиторий картинку не получил (форма фейка — как в соседних тестах файла).
- [ ] **Step 2:** `npm run test -w @kpi/api` — новые тесты падают (`acceptPhoto` не определена).
- [ ] **Step 3: Реализовать** `MIN_PHOTO_BYTES`, `acceptPhoto`, порог в `storedAvatarUrl` (`domain/azure-person.ts`); в `azure-people-source.ts` и `sync-azure-people.ts` заменить `acceptAvatar` на `acceptPhoto` там, где решается «сохранять ли картинку». Растянуть тестовые фикстуры в четырёх файлах до ≥ 2048 байт (иначе они упадут по новому правилу).
- [ ] **Step 4:** `npm run test -w @kpi/api` и `npm run typecheck -w @kpi/api` — зелёные.
- [ ] **Step 5: Документ.** В D-K13 (`docs/decisions.md`, пункт «Аватарки людей») добавить: настоящее фото — картинка ≥ 1,5 КБ (плитки Azure мельче), правило при сохранении и при чтении, `avatar` едет во всех ответах с именем человека; инициалы — наши.
- [ ] **Step 6: Commit** (только по просьбе владельца): `feat(users): only a real photo counts as an avatar`.

---

### Task 2: `avatar` в `ReadEmployeeProfiles`

**Files:**
- Modify: `apps/api/src/modules/users/ports/index.ts` (`EmployeeProfileDto`)
- Modify: `apps/api/src/modules/users/adapters/outbound/drizzle-employee-profiles.ts`
- Modify (фейки, чтобы собрался tsc): `apps/api/src/modules/reviews/application/review-use-cases.test.ts:67`, `apps/api/src/modules/publications/application/publication-use-cases.test.ts:123`, и всё, что покажет `npm run typecheck -w @kpi/api`
- Test: `apps/api/test/integration/employee-profiles.test.ts` (новый)

**Interfaces:**
- Consumes: `storedAvatarUrl` (Task 1).
- Produces: `EmployeeProfileDto { id; displayName; version; avatar: string | null }`; `ReadEmployeeProfiles.findMany(departmentId, ids)` без изменения подписи.

- [ ] **Step 1: Failing integration test** `employee-profiles.test.ts` (каркас — `startTestApp`, `addUser` из `./app.js`, как в `azure-people-list.test.ts`): два подразделения A и B; в `azure_people` — «фото» (2000 байт PNG) и «плитка» (500 байт PNG); четыре учётки: A + привязана к фото, A + привязана к плитке, A без привязки (`azure_person_id` выставить `update`-ом по `users`), B + привязана к фото. Тест `findMany(A, [все четыре])`:
  - вернул ровно три строки (учётка из B отсутствует — INV-1);
  - `avatar` фото = `data:image/png;base64,<base64 тех же байт>`;
  - `avatar` плитки = `null`, несвязанной = `null`.
- [ ] **Step 2:** `npm run test:integration -w @kpi/api -- --test-name-pattern "employee profiles"` (нужен локальный Postgres с CREATEDB, адрес в `apps/api/.env`) — падает.
- [ ] **Step 3: Реализовать:** `avatar` в `EmployeeProfileDto` (комментарий: `data:` URL настоящего фото связанного человека Azure, иначе `null`); в `findMany` — `leftJoin(azurePeople, eq(azurePeople.id, users.azurePersonId))` в том же выражении с `departmentFilter`, выбрать `azurePeople.avatar`/`avatarType`, маппить через `storedAvatarUrl` — по образцу `listInDepartment` в `drizzle-account-repository.ts:43`. Фейки в тестах reviews/publications получают `avatar: null`.
- [ ] **Step 4:** тот же тест — зелёный; `npm run typecheck -w @kpi/api` и `npm test -w @kpi/api` — зелёные.
- [ ] **Step 5: Commit** (по просьбе): `feat(users): employee profiles carry the real photo`.

---

### Task 3: `reviews` — `avatar` в строке команды и в оценке руководителя

**Files:**
- Modify: `apps/api/src/modules/reviews/application/dto.ts` (`TeamMemberDto`, `ManagerReviewDto.employee`, `toTeamMemberDto`, `toManagerReviewDto`)
- Modify: `apps/api/src/modules/reviews/application/read-model.ts` (`managerView`), `application/list-reviews.ts`
- Modify: `apps/api/src/modules/reviews/adapters/inbound/reviews.schemas.ts` (`teamMemberSchema`, `managerReviewSchema.employee`)
- Test: `apps/api/src/modules/reviews/application/review-use-cases.test.ts`, `apps/api/test/integration/reviews.test.ts`
- Modify: `docs/backend/04-contracts.md` (строки `reviewsList`, `reviewsGet`)

**Interfaces:**
- Consumes: `EmployeeProfileDto.avatar` (Task 2).
- Produces: `TeamMemberDto.avatar: string | null`; `ManagerReviewDto.employee.avatar: string | null`; zod: `avatar: z.string().nullable()` в обеих схемах. `OwnReviewDto` без изменений.

- [ ] **Step 1: Failing tests.** Unit (`review-use-cases.test.ts`): фейк `employees.findMany` отдаёт `avatar: 'data:image/png;base64,AAAA'`; `list` возвращает строку с этим `avatar`, `managerView`/`reviewsGet` — `employee.avatar` тот же; вид сотрудника (`ownView`) по-прежнему не содержит ключа `avatar`. Integration (`reviews.test.ts`): сотрудника подразделения привязать к фото из `azure_people` (≥ 2 КБ), другого оставить без привязки; `GET /periods/:id/reviews` под руководителем — у первого `data:image/png;base64,…`, у второго `null`; `GET /reviews/:id` под руководителем — `employee.avatar` то же; под самим сотрудником тело не содержит `avatar`.
- [ ] **Step 2:** запустить unit и integration — падают.
- [ ] **Step 3: Реализовать:** поля в DTO и схемах; `list-reviews.ts` передаёт `profile.avatar` в `toTeamMemberDto`, `managerView` — в `employee` контекста `toManagerReviewDto`.
- [ ] **Step 4:** unit, integration, `typecheck -w @kpi/api` — зелёные.
- [ ] **Step 5: Документ:** в строках `reviewsList` и `reviewsGet` каталога контрактов описать `avatar` (картинка настоящего фото связанного человека Azure, иначе `null`; сотрудник в своей оценке его не получает).
- [ ] **Step 6: Commit** (по просьбе): `feat(reviews): team rows and the manager view carry the photo`.

---

### Task 4: `publications` — `avatar` в итогах команды

**Files:**
- Modify: `apps/api/src/modules/publications/application/facts.ts` (`Facts.avatars`)
- Modify: `apps/api/src/modules/publications/application/team-results.ts` (обе ветки)
- Modify: `apps/api/src/modules/publications/application/dto.ts` (`TeamResultMemberDto`, `toSnapshotMember`)
- Modify: `apps/api/src/modules/publications/adapters/inbound/publications.schemas.ts` (`teamResultMemberSchema`)
- Test: `apps/api/src/modules/publications/application/publication-use-cases.test.ts`, `apps/api/test/integration/publications.test.ts`
- Modify: `docs/backend/04-contracts.md` (строка `resultsTeam`)

**Interfaces:**
- Consumes: `EmployeeProfileDto.avatar` (Task 2).
- Produces: `Facts.avatars: ReadonlyMap<string, string | null>` (по `employeeId`); `TeamResultMemberDto.avatar: string | null`; `toSnapshotMember(payload: EmployeePayload, avatar: string | null): TeamResultMemberDto`; zod `avatar: z.string().nullable()`. `domain/csv.ts` и снимок не меняются.

- [ ] **Step 1: Failing tests.** Unit: активный квартал — строка несёт `avatar` из фейка профилей; опубликованный — `avatar` берётся живым поиском по `employeeId` через `ReadEmployeeProfiles` (имя при этом из снимка), а сотрудник, которого профили не вернули (ушёл из подразделения) → `avatar: null`, остальные строки целы. Integration (`publications.test.ts`): сотрудник с фото из `azure_people` → `GET /periods/:id/results` отдаёт `avatar` и до публикации, и после; `GET …/results/export` (CSV) не содержит `data:image`; `payload` снимка в БД не содержит ключа `avatar`.
- [ ] **Step 2:** запустить — падают.
- [ ] **Step 3: Реализовать:** в `loadFacts` собрать `avatars` из тех же `profiles`, что и `names`; активная ветка `loadTeamResults` берёт `facts.avatars.get(id) ?? null`; опубликованная ветка один раз вызывает `deps.employees.findMany(departmentId, ids всех строк снимка)` и передаёт найденное в `toSnapshotMember`. Снимок (`payload`) и `csv.ts` не трогать.
- [ ] **Step 4:** unit, integration, `typecheck -w @kpi/api` — зелёные.
- [ ] **Step 5: Документ:** строка `resultsTeam` — `avatar` (живой, не из снимка: фото — текущее представление человека, как и роль; CSV его не содержит).
- [ ] **Step 6: Commit** (по просьбе): `feat(publications): team results carry the photo, never the snapshot`.

---

### Task 5: `usersMe` — `avatar` текущей учётки

**Files:**
- Modify: `apps/api/src/modules/users/application/ports.ts` (`UserRepository.findAvatar`)
- Modify: `apps/api/src/modules/users/adapters/outbound/drizzle-user-repository.ts`
- Modify: `apps/api/src/modules/users/application/get-me.ts` (`Me.avatar`)
- Modify: `apps/api/src/modules/users/adapters/inbound/routes.ts` (ответ `usersMe`), `adapters/inbound/users.schemas.ts` (`userMeSchema`)
- Modify (фейки `UserRepository` получают `findAvatar: async () => null`): `get-me.test.ts`, `identity.test.ts`, `log-in.test.ts`, `sign-out.test.ts` (в `src/modules/users/application/`)
- Test: `get-me.test.ts`, `apps/api/test/integration/users.test.ts`
- Modify: `docs/backend/04-contracts.md` (строка `usersMe`)

**Interfaces:**
- Produces: `UserRepository.findAvatar(id: UserId): Promise<string | null>` (левое соединение `azure_people` по `users.azure_person_id`, `storedAvatarUrl`; по id самой учётки — это чтение `self`, фильтр по подразделению не нужен, администратор вне подразделения тоже получает свою картинку); `Me.avatar: string | null`; `userMeSchema.avatar: z.string().nullable()`.

- [ ] **Step 1: Failing tests.** Unit (`get-me.test.ts`): `findAvatar` отдаёт `'data:image/png;base64,AAAA'` → `res.value.avatar` тот же; для администратора без подразделения `findAvatar` по-прежнему вызывается и `avatar` возвращается. Integration (`users.test.ts`): учётка, привязанная к фото из `azure_people`, → `GET /users/me` содержит `avatar: data:image/png;base64,…`; несвязанная → `avatar: null` (ключ присутствует).
- [ ] **Step 2:** запустить — падают.
- [ ] **Step 3: Реализовать** метод порта и адаптера, `Me.avatar` в `makeGetMe` (вызов `deps.users.findAvatar(viewer)`), поле в ответе маршрута и схеме.
- [ ] **Step 4:** unit, integration, `typecheck -w @kpi/api`, `npm run lint -w @kpi/api` — зелёные.
- [ ] **Step 5: Документ:** строка `usersMe` — добавить `avatar`.
- [ ] **Step 6: Commit** (по просьбе): `feat(users): usersMe carries the account photo`.

---

### Task 6: Клиент OpenAPI и мок

**Files:**
- Regenerate: `apps/web/openapi.json`, `apps/web/src/shared/api/generated/{users,reviews,results}.ts` (командой, не руками)
- Create: `apps/web/src/shared/api/mock/avatars.ts`
- Modify: `apps/web/src/shared/api/mock/handlers/azure.ts` (импорт вместо локальной `picture`), `fixtures.ts` (`MockUser.avatar?: string | null`; фото у руководителя и двух из трёх сотрудников, у третьего нет), `handlers/session.ts` (`profile`), `reviews-state.ts` (`teamRow`, `employee` в `reviewDto`), `handlers/result.ts`, `roster-state.ts` (`avatar: u.avatar ?? null`)
- Test: `apps/web/src/shared/api/mock/router.test.ts`

**Interfaces:**
- Consumes: поля `avatar` из Tasks 3–5 в живом `/docs/json`.
- Produces: `mockPicture(letter: string, color: string): string` (`data:image/svg+xml` — перенос текущей `picture` из `azure.ts`); `avatar` в типах `UserMe`, `TeamMember`, `ManagerReview['employee']`, `TeamResultMember`.

- [ ] **Step 1: Failing test** в `router.test.ts`: `GET /users/me` руководителя → `avatar` — строка `data:`; сотрудника без фото → `null`; `GET /periods/:id/reviews` и `GET /periods/:id/results` — у каждой строки ключ `avatar` (строка или `null`), у сотрудника с фото строка; `GET /reviews/:id` (руководитель) → `employee.avatar` присутствует.
- [ ] **Step 2:** `npm test -w @kpi/web` — падает.
- [ ] **Step 3: Codegen.** Поднять api на `127.0.0.1:8000` (`npm run dev` из корня подхватывает правки `tsx watch`). Перед генерацией сравнить живой `/docs/json` с текущим `apps/web/openapi.json` (память проекта: одинаковые `id` схем затирают друг друга молча). `npm run codegen-api`. `git diff --stat apps/web/openapi.json apps/web/src/shared/api/generated` должен показывать **только** четыре новых поля `avatar`; любое другое отличие — чужая незакоммиченная правка api в этом же дереве: стоп, спросить владельца.
- [ ] **Step 4: Реализовать мок** по списку файлов; `npm run typecheck -w @kpi/web` подскажет фикстуры в тестах, которым нужен `avatar: null` (добавить).
- [ ] **Step 5:** `npm test -w @kpi/web`, `npm run typecheck -w @kpi/web` — зелёные.
- [ ] **Step 6: Commit** (по просьбе): `feat(web): API client and mock carry avatars`.

---

### Task 7: `PersonAvatar` и единые инициалы

**Files:**
- Create: `apps/web/src/shared/ui/person-avatar.tsx`, `apps/web/src/shared/ui/person-avatar.test.tsx`
- Create: `apps/web/src/shared/lib/initials.ts` (копия тела `initialsOf`), `apps/web/src/shared/lib/initials.test.ts` (случаи из `entities/account/lib/initials.test.ts`; старые копии удаляются в Task 8, когда у них не останется потребителей)
- Modify: `apps/web/src/shared/ui/index.ts`, `apps/web/src/shared/lib/index.ts` (экспорты)
- Modify: `apps/web/src/widgets/azure-people-list/ui/AzurePeopleList.tsx`, `apps/web/src/widgets/team-board/ui/CardIdentity.tsx` (переход на `PersonAvatar`)
- Test helper: `stubImageLoad()` — подмена `window.Image`, при которой присвоение `src` вызывает `onload`; в папке тестовых утилит web (если нет — `apps/web/src/shared/testing/stub-image.ts`)
- Modify: `docs/frontend/02-structure.md` (`PersonAvatar` — `shared/ui`, `initialsOf` — `shared/lib`)

**Interfaces:**
- Produces: `initialsOf(displayName: string): string` в `@/shared/lib`; `PersonAvatar({ name: string; src?: string | null; className?: string })` в `@/shared/ui` — размер задаётся `className` (`size-8` по умолчанию как у `Avatar`); картинка декоративна (`alt=""`: имя всегда рядом); пока фото нет или не загрузилось — инициалы.

- [ ] **Step 1: Failing tests** (`person-avatar.test.tsx`):
  - без `src` — видны инициалы `ИС` для `name="Ирина Соколова"`, `img` нет;
  - с `src` — до загрузки видны инициалы; с `stubImageLoad()` после загрузки появляется `img[src="data:image/png;base64,AAAA"]` с `alt=""`;
  - при ошибке загрузки (`Image.onerror`) остаются инициалы, `img` не в DOM;
  - `name=""` — не падает, инициалов нет, значка «битой картинки» нет;
  - `className="size-12"` попадает на корневой элемент.
  `initials.test.ts` — прежние случаи (`"Ирина Соколова"` → `ИС`, одно слово, лишние пробелы, пустая строка).
- [ ] **Step 2:** `npm test -w @kpi/web` — падает.
- [ ] **Step 3: Реализовать** `PersonAvatar` поверх `Avatar`/`AvatarImage`/`AvatarFallback` из `shared/ui/avatar.tsx` (без изменений там) и `initialsOf` из `shared/lib`; в `AzurePeopleList` и `CardIdentity` заменить ручную связку на `PersonAvatar`. Старые `initials` (`entities/account`) и `initialsOf` (`entities/team-member`) пока остаются: ими ещё пользуются экраны Task 8.
- [ ] **Step 4:** `npm test -w @kpi/web`, `npm run typecheck -w @kpi/web`, `npm run lint -w @kpi/web`, `npm run lint:boundaries -w @kpi/web` — зелёные (FSD: `shared` не импортирует вышестоящее).
- [ ] **Step 5: Commit** (по просьбе): `feat(web): PersonAvatar, one set of initials`.

---

### Task 8: Аватарки на всех экранах

**Files:**
- Modify: `apps/web/src/widgets/app-shell/ui/UserMenu.tsx` (`me.avatar`)
- Modify: `apps/web/src/widgets/team-table/ui/TeamTable.tsx` (`member.avatar`, строка `MemberRow`)
- Modify: `apps/web/src/widgets/quarter-overview/ui/TeamRoster.tsx` (строка состава)
- Modify: `apps/web/src/widgets/quarter-overview/ui/TeamResults.tsx` (аватарка перед именем в строке итогов; колонка имени остаётся `minmax(0,16rem)`)
- Modify: `apps/web/src/pages/employee-review/ui/EmployeeReviewPage.tsx` (аватарка слева от заголовка с именем, `member.employee.avatar`; размер крупнее таблицы, подобрать по месту на 1440/768/375 px)
- Delete (после перехода всех экранов): `apps/web/src/entities/account/lib/initials.ts` и `initials.test.ts` вместе с экспортом `initials` в `entities/account/index.ts`; `initialsOf` из `entities/team-member/lib/filters.ts` вместе с экспортом в `entities/team-member/index.ts` — остаётся одна копия, в `shared/lib`
- Modify: `docs/product/02-visual-system.md` (строка про `PersonAvatar`: фото или наши инициалы; размеры по экранам)
- Test: тесты соответствующих виджетов/страницы рядом с ними (существующие файлы `*.test.tsx`; если у экрана их нет — новый рядом)

**Interfaces:**
- Consumes: `PersonAvatar`, `stubImageLoad` (Task 7), поля `avatar` в типах (Task 6).

- [ ] **Step 1: Failing tests** по экрану: при `avatar` в данных после `stubImageLoad()` в строке есть `img` с этим `src`; при `avatar: null` — инициалы имени и ни одного `img`. Покрыть: `UserMenu`, `TeamTable` (строка и «Предварительный процент»), `TeamRoster`, `TeamResults`, шапка `EmployeeReviewPage`.
- [ ] **Step 2:** `npm test -w @kpi/web` — падают.
- [ ] **Step 3: Реализовать:** везде вместо ручных `Avatar`/`AvatarFallback` — `PersonAvatar` с `name` и `src`; в шапке оценки и итогах аватарки раньше не было — добавить, не сдвигая сетку остальных колонок; на узких экранах аватарка не переносится отдельной строкой. Когда ни у одного экрана не осталось импорта старых `initials`/`initialsOf` (`grep -rn "initialsOf\|initials(" apps/web/src` показывает только `shared/lib`), удалить обе старые копии (список в Files).
- [ ] **Step 4:** `npm test -w @kpi/web`, `typecheck`, `lint`, `lint:boundaries`, `npm run check-locales` — зелёные.
- [ ] **Step 5: Commit** (по просьбе): `feat(web): real photos on every screen that shows a person`.

---

### Task 9: Сквозная проверка

**Files:** без правок кода (правки только если проверка что-то найдёт).

- [ ] **Step 1:** из корня `npm run check` — зелёный целиком (версии, lint, typecheck, тесты, локали, сборка).
- [ ] **Step 2:** `npm run test-integration` (локальный Postgres с CREATEDB) — зелёный, включая `employee-profiles`, `reviews`, `publications`, `users`, `permission-matrix`.
- [ ] **Step 3: Мок в браузере** (`npm run dev:mock -w @kpi/web -- --port 3100`, конфигурация `web-mock-isolated`): на 1440/768/375 px пройти меню пользователя, `/team`, обзор квартала, оценку сотрудника, итоги — у людей с фото фото, у остальных наши инициалы, ничего не прыгает при загрузке.
- [ ] **Step 4: Настоящие данные** (`http://127.0.0.1:3000`, только чтение, ничего деструктивного): в таблице команды и в оценке сотрудника, привязанного к человеку Azure, видно настоящее фото; люди с плиткой Azure показывают инициалы; демо-учётки без привязки — инициалы. Если реплики api после правок ещё перезапускаются, повторить запрос (прокси на миг отвечает текстом «Error occurred while trying to proxy»).
- [ ] **Step 5:** отчёт владельцу: что показано где, что не проверено (чего нет в его базе), без коммита, пока он не попросит.
