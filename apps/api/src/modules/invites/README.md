# invites

Одноразовые ссылки-приглашения: человек, добавленный в команду без пароля, задаёт пароль по ссылке.

- **Таблица:** `invites` (`user_id` → `users` cascade, `department_id` — копия без FK, `token_hash` unique, `token_sealed`, `grants_admin`, `created_by`, `expires_at`, `used_at`, `revoked_at`). deps: `users`, `access`.
- **Токен:** 32 случайных байта, base64url (43 символа); в базе только `sha256` (64 hex) и, если можно показать ссылку снова, токен, запечатанный `platform/auth/secret-box`. У `grants_admin` запечатанного токена нет. Срок — 7 дней (`INVITE_TTL_MS`).
- **Порты (чужие):** `users/ports` — `InviteeAccounts` (`find`, `viewerOf`, `setPasswordInTx`: пароль меняется только при `password_hash IS NULL`).
- **Действие:** `invite.manage` (объявляется вместе с маршрутами).
- **Ошибки:** `invite.invalid` (404: неизвестный, истёкший, использованный и отозванный токен неразличимы), `invite.user_active` (409: у приглашаемого уже есть пароль или он отключён).
- Принятие идёт под `lockByTokenHash` (`for update`): из двух одновременных принятий выигрывает одно. Перевыпуск отзывает прежние ожидающие ссылки человека (`revokePendingOfUser`) в той же транзакции.
- Use-case-ов и маршрутов пока нет.
