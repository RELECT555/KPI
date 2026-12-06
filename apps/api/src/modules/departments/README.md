# departments

Подразделение — граница доступа ко всему остальному (INV-1). Руководитель — не колонка, а пользователь с `role='manager'`.

- **Таблица:** `departments` (`name`, `version`; unique по `lower(name)`).
- **Порты:** `ReadDepartment.find(id)`; константа `USER_MANAGE`.
- **Действия:** `user.manage` (объявляет, проверяют ещё и use-case-ы `users`).
- **Маршруты:** `departmentsMe`, `departmentsList`, `departmentsCreate` (I), `departmentsUpdate` (V).
- **Точка расширения:** `DepartmentCreatedListener` — при создании `directories` выдаёт подразделению шкалу 10/15/20 и стартовые должности в той же транзакции.
- **Ошибки:** `department.not_found`, `department.name_taken`, `department.version_conflict`.
