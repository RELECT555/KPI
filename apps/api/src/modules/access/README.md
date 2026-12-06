# access

Что можно (`PermissionChecker`), а не кто это (`platform/auth`). deps: `users`.

- **Реестр действий** собирается из `ActionDeclaration` модулей-владельцев (`platform/di/actions.ts`); заморожен в `apps/api/access-manifest.json` (`npm run codegen-access`), тест сверяет файл.
- **Матрица роль → действия** — константа `domain/role-actions.ts` (D-K3); тест сверяет её с таблицей в `docs/backend/05-access.md`.
- **`PermissionChecker.can(viewer, action)`** считается из свежей строки пользователя на каждый вызов; неизвестное действие, деактивированный и неизвестный пользователь — отказ. Роли в `Viewer` нет: её читает только этот модуль.
- Администратор без подразделения получает только действия администратора.
- **Маршрут:** `accessMe` — `{ actions[] }`.
- **Ошибка:** `access.forbidden` (`ActionForbiddenError` в `platform/extensions`).
