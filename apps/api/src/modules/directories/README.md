# directories

Справочники подразделения: должности, проекты (только чтение), шкала весов S/M/L.

- **Таблицы:** `job_titles`, `projects`, `weight_scales` (`azure_projects` — пакет L). deps: `departments`.
- **Порты:** `ReadJobTitles.find(departmentId, id)` — «эта должность из этого подразделения?».
- **Действия:** `directory.read`, `directory.manage`.
- **Маршруты:** `jobTitlesList`, `jobTitlesCreate` (I), `jobTitlesUpdate` (V), `jobTitlesDelete` (V), `projectsList`, `weightScaleGet`, `weightScaleSet` (V). `?departmentId=` и `departmentId` в теле считаются только у `is_admin`.
- **Точки расширения:** реализует `DepartmentCreatedListener` (шкала 10/15/20 и три должности новому подразделению); вызывает `DepartmentLockGuard` перед записью шкалы (реализация — `periods`, фаза 5).
- **Ошибки:** `job_title.{not_found,name_taken,version_conflict,in_use}`, `weight_scale.{invalid,version_conflict}`.
- `job_title.in_use` даёт внешний ключ `restrict` (пользователи, метрики), а не проверка перед удалением: так же верно при гонке.
