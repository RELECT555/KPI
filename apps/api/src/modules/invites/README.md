# invites

Одноразовые ссылки-приглашения: человек, добавленный в команду без пароля, задаёт пароль по ссылке.

- **Таблица:** `invites` (`user_id` → `users` cascade, `department_id` — копия без FK, `token_hash` unique, `token_sealed`, `grants_admin`, `created_by`, `expires_at`, `used_at`, `revoked_at`). deps: `users`, `access`.
- **Токен:** 32 случайных байта, base64url (43 символа); в базе только `sha256` (64 hex) и, если можно показать ссылку снова, токен, запечатанный `platform/auth/secret-box`. У `grants_admin` запечатанного токена нет. Срок — 7 дней (`INVITE_TTL_MS`).
- **Порты (чужие):** `users/ports` — `InviteeAccounts` (`find`, `findMany`, `viewerOf`, `setPasswordInTx`: пароль меняется только при `password_hash IS NULL`).
- **Действие:** `invite.manage` (`application/extensions/actions.ts`): руководитель и администратор.
- **Ошибки:** `invite.invalid` (404: неизвестный, истёкший, использованный и отозванный токен неразличимы), `invite.user_active` (409: у приглашаемого уже есть пароль или он отключён).
- Принятие идёт под `lockByTokenHash` (`for update`): из двух одновременных принятий выигрывает одно. Перевыпуск отзывает прежние ожидающие ссылки человека (`revokePendingOfUser`) в той же транзакции.
- **Use-case-ы:** `create-invite` (идемпотентный; чужой, неизвестный и администратор — `user.not_found`; повтор по ключу заново открывает запечатанную копию, токен в строке идемпотентности не хранится), `list-invites` (одно подразделение; администратор без `?departmentId` — 422 `validation.invalid`), `revoke-invite`, `check-invite`, `accept-invite`. Общая проверка ссылки — `find-usable-invite`: ожидает, приглашённый без пароля и активен, автор активен, всё ещё видит подразделение и имеет `invite.manage` (или ссылка без автора с `grants_admin`); иначе `invite.invalid`.
- **Принятие:** пароль (8–128) хэшируется вне транзакции; в транзакции — `lockByTokenHash`, `setPasswordInTx` (`false` → `invite.invalid`), `markUsed`, запись истории; затем сессия с `session_epoch` приглашённого.
- **Маршруты:** `/invites` (GET, POST, DELETE `/:id`) за `authenticate`; публичные `POST /auth/invite/check` и `/auth/invite/accept` ограничены по адресу (`AUTH_INVITE_MAX_PER_IP` в окне `AUTH_LOGIN_WINDOW_SECONDS`, 429 `auth.rate_limited`).
