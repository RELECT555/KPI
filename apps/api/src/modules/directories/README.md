# directories

Справочники подразделения: должности, проекты (выбор из кэша Azure DevOps), справочник весов («название — %»).

- **Таблицы:** `job_titles`, `projects`, `weights`, `azure_projects` (кэш проектов организации, без подразделения). deps: `departments`.
- **Порты:** `ReadJobTitles.find(departmentId, id)` — «эта должность из этого подразделения?»; `ReadWeights.listForDepartment` — веса подразделения (позиция в `reviews` берёт запись и копирует процент).
- **Действия:** `directory.read`, `directory.manage`.
- **Маршруты:** `jobTitlesList`, `jobTitlesCreate` (I), `jobTitlesUpdate` (V), `jobTitlesDelete` (V), `projectsList`, `azureProjectsList`, `azureProjectsSync` (вызов Azure вне транзакции; пустой ответ — `azure.unavailable`, кэш не меняется), `projectsAttach` (I; идемпотентно по `external_id`, цвет — `projectColorFor`), `projectsDetach`, `weightsList`, `weightsCreate` (I), `weightsUpdate` (V), `weightsDelete` (V). `?departmentId=` и `departmentId` в теле считаются только у `is_admin`.
- **Точки расширения:** реализует `DepartmentCreatedListener` (веса S 10 / M 15 / L 20 и три должности новому подразделению); вызывает `DepartmentLockGuard` перед записью весов (реализация — `periods`, фаза 5).
- **Ошибки:** `job_title.{not_found,name_taken,version_conflict,in_use}`, `project.{not_found,in_use}` (`project.in_use` — FK `criteria.project_id` restrict), `weight.{invalid,not_found,name_taken,version_conflict,in_use}` (`weight.in_use` — FK `review_items.weight_id` restrict). Устаревшая таблица `weight_scales` остаётся до фазы удаления контракта (D-K19).
- `job_title.in_use` даёт внешний ключ `restrict` (пользователи, метрики), а не проверка перед удалением: так же верно при гонке.
