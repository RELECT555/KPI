# directories

Справочники подразделения: должности, проекты (выбор из кэша Azure DevOps), шкала весов S/M/L.

- **Таблицы:** `job_titles`, `projects`, `weight_scales`, `azure_projects` (кэш проектов организации, без подразделения). deps: `departments`.
- **Порты:** `ReadJobTitles.find(departmentId, id)` — «эта должность из этого подразделения?».
- **Действия:** `directory.read`, `directory.manage`.
- **Маршруты:** `jobTitlesList`, `jobTitlesCreate` (I), `jobTitlesUpdate` (V), `jobTitlesDelete` (V), `projectsList`, `azureProjectsList`, `azureProjectsSync` (вызов Azure вне транзакции; пустой ответ — `azure.unavailable`, кэш не меняется), `projectsAttach` (I; идемпотентно по `external_id`, цвет — `projectColorFor`), `projectsDetach`, `weightScaleGet`, `weightScaleSet` (V). `?departmentId=` и `departmentId` в теле считаются только у `is_admin`.
- **Точки расширения:** реализует `DepartmentCreatedListener` (шкала 10/15/20 и три должности новому подразделению); вызывает `DepartmentLockGuard` перед записью шкалы (реализация — `periods`, фаза 5).
- **Ошибки:** `job_title.{not_found,name_taken,version_conflict,in_use}`, `project.{not_found,in_use}` (`project.in_use` — FK `criteria.project_id` restrict), `weight_scale.{invalid,version_conflict}`.
- `job_title.in_use` даёт внешний ключ `restrict` (пользователи, метрики), а не проверка перед удалением: так же верно при гонке.
