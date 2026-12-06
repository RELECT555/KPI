#!/usr/bin/env node
// Демо-данные для KPI через HTTP API запущенного api. Без зависимостей: Node >= 22, только fetch.
//
//   npm run seed-demo                       # api на http://127.0.0.1:8000
//   KPI_API=http://127.0.0.1:8010 npm run seed-demo
//
// Что создаёт (всё идемпотентно: повторный запуск проверяет существование и пропускает):
//   подразделение «Продуктовая команда», 1 руководитель и 4 сотрудника, 4 метрики с критериями,
//   квартал Q4 2026 и оценки в разных состояниях (reviewed / submitted / draft / draft с возвратом).
//   Квартал НЕ публикуется.
//
// Вход администратором — dev-аккаунт из `npm run seed-dev` (manager@kpi.local, is_admin). Пароль этого
// аккаунта — тестовая константа DEV_PASSWORD из apps/api/src/db/seed-dev.ts (переопределяется
// KPI_ADMIN_PASSWORD). Одноразовые пароли новых пользователей api отдаёт один раз: они пишутся в
// scripts/.demo-accounts.json (в .gitignore). Потеряли файл при живых пользователях — скрипт сменит
// пароли сотрудникам через usersPasswordReset; для руководителя понадобится удалить его вручную.
//
// Проекты: api умеет только читать `projectsList`, добавляет их Azure DevOps (не трогаем). Без проектов
// ручной критерий «по проектам» нельзя заполнить, поэтому скрипт останавливается перед метриками
// (код выхода 2); добавьте проекты в dev-БД и запустите снова либо запустите с KPI_ALLOW_FREE=1
// (ручной критерий станет свободным текстом).
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = (process.env.KPI_API ?? 'http://127.0.0.1:8000').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.KPI_ADMIN_EMAIL ?? 'manager@kpi.local';
// Тестовая dev-константа DEV_PASSWORD (apps/api/src/db/seed-dev.ts), не реальный секрет.
const ADMIN_PASSWORD = process.env.KPI_ADMIN_PASSWORD ?? 'kpi-dev-password';
const ALLOW_FREE = process.env.KPI_ALLOW_FREE === '1';
const YEAR = Number(process.env.KPI_YEAR ?? 2026);
const QUARTER = Number(process.env.KPI_QUARTER ?? 4);
const ACCOUNTS_FILE = join(dirname(fileURLToPath(import.meta.url)), '.demo-accounts.json');

const DEPARTMENT = 'Продуктовая команда';
const JOB_TITLES = ['Разработчик', 'Аналитик', 'Дизайнер'];

const USERS = [
  { key: 'olga', email: 'olga.smirnova@demo.kpi.local', displayName: 'Ольга Смирнова', role: 'manager' },
  { key: 'alexey', email: 'alexey.gromov@demo.kpi.local', displayName: 'Алексей Громов', role: 'employee', jobTitle: 'Разработчик' },
  { key: 'maria', email: 'maria.kovaleva@demo.kpi.local', displayName: 'Мария Ковалёва', role: 'employee', jobTitle: 'Аналитик' },
  { key: 'dmitry', email: 'dmitry.orlov@demo.kpi.local', displayName: 'Дмитрий Орлов', role: 'employee', jobTitle: 'Дизайнер' },
  { key: 'irina', email: 'irina.vlasova@demo.kpi.local', displayName: 'Ирина Власова', role: 'employee', jobTitle: 'Разработчик' },
];

// Метрики. `for: []` — вся команда. Заданный критерий: weight (процент), ручной: manual + source.
const METRICS = [
  {
    title: 'Качество работы',
    description: 'Стабильность релизов и дисциплина разработки.',
    for: [],
    criteria: [
      { kind: 'fixed', title: 'Нет критичных дефектов после релиза', description: 'Баги уровня blocker/critical, найденные после выкладки.', weight: 30 },
      { kind: 'fixed', title: 'Код-ревью проходит без возвратов', description: 'Доля merge request, принятых с первого раза.', weight: 20 },
    ],
  },
  {
    title: 'Результативность по проектам',
    description: 'Вклад в проекты квартала: сотрудник сам перечисляет свои позиции.',
    for: ['Разработчик', 'Аналитик'],
    criteria: [
      { kind: 'manual', title: 'Работа по проектам', description: 'Добавьте проекты, в которых вы участвовали, и выберите размер вклада S/M/L.', source: 'projects' },
      { kind: 'fixed', title: 'Задачи сданы в срок', description: 'Доля задач, закрытых до дедлайна спринта.', weight: 10 },
    ],
  },
  {
    title: 'Командная работа',
    description: 'Взаимодействие внутри команды.',
    for: [],
    criteria: [
      { kind: 'fixed', title: 'Помогает коллегам', description: 'Консультации, парное программирование, разбор чужих задач.', weight: 15 },
      { kind: 'fixed', title: 'Участвует в ретро', description: 'Приходит на ретроспективы и предлагает улучшения.', weight: 10 },
    ],
  },
  {
    title: 'Дизайн-система',
    description: 'Развитие дизайн-системы продукта.',
    for: ['Дизайнер'],
    criteria: [
      { kind: 'fixed', title: 'Компоненты покрыты документацией', description: 'Каждый новый компонент описан в библиотеке.', weight: 25 },
      { kind: 'manual', title: 'Работы по дизайн-системе', description: 'Перечислите, что сделали для дизайн-системы, и выберите размер S/M/L.', source: 'free' },
    ],
  },
];

// Проекты для ручного критерия; если в справочнике их нет, нужны именно эти названия.
const PROJECT_NAMES = ['Платёжный шлюз', 'Мобильное приложение', 'Личный кабинет', 'Аналитическая витрина'];

// Содержимое оценок. self/mgr — по названию заданного критерия; manual — позиции ручного критерия.
const T = {
  quality: 'Нет критичных дефектов после релиза',
  review: 'Код-ревью проходит без возвратов',
  inTime: 'Задачи сданы в срок',
  help: 'Помогает коллегам',
  retro: 'Участвует в ретро',
  docs: 'Компоненты покрыты документацией',
  projects: 'Работа по проектам',
  design: 'Работы по дизайн-системе',
};
const REVIEWS = {
  alexey: {
    selfComment: 'Закрыл платёжный шлюз без откатов, помогал новичкам с ревью. Хотел бы больше времени на рефакторинг.',
    managerComment: 'Сильный квартал: релиз шлюза прошёл чисто. Ретро пропускал, но по делу всегда на связи.',
    self: { [T.quality]: 90, [T.review]: 85, [T.inTime]: 90, [T.help]: 80, [T.retro]: 70 },
    mgr: { [T.quality]: 95, [T.review]: 90, [T.inTime]: 100, [T.help]: 85, [T.retro]: 0 },
    manual: [
      { criterion: T.projects, name: 'Платёжный шлюз', size: 'L', self: 95, mgr: 95 },
      { criterion: T.projects, name: 'Мобильное приложение', size: 'M', self: 80, mgr: 85 },
      { criterion: T.projects, name: 'Личный кабинет', size: 'S', self: 75, mgr: 70 },
    ],
  },
  maria: {
    selfComment: 'Подготовила витрину метрик для руководства и спецификации по личному кабинету.',
    managerComment: 'Предварительно: по качеству и срокам вопросов нет, остальное оценю на следующей неделе.',
    self: { [T.quality]: 85, [T.review]: 80, [T.inTime]: 95, [T.help]: 90, [T.retro]: 85 },
    mgr: { [T.quality]: 90, [T.review]: 85, [T.inTime]: 95 }, // остальное руководитель ещё не оценил
    manual: [
      { criterion: T.projects, name: 'Аналитическая витрина', size: 'L', self: 90, mgr: null },
      { criterion: T.projects, name: 'Личный кабинет', size: 'M', self: 85, mgr: null },
    ],
  },
  dmitry: {
    selfComment: '',
    // Черновик наполовину: заполнены критерии качества, остальное пусто.
    self: { [T.quality]: 80, [T.review]: 75 },
    manual: [{ criterion: T.design, name: 'Иконки и токены цвета', size: 'M', self: null, mgr: null }],
  },
  irina: {
    selfComment: 'Работала над личным кабинетом и поддержкой мобильного приложения.',
    returnReason: 'Добавьте, пожалуйста, вклад по мобильному приложению: размер и оценку. Сейчас позиции не отражают реальную загрузку.',
    self: { [T.quality]: 95, [T.review]: 95, [T.inTime]: 100, [T.help]: 90, [T.retro]: 90 },
    manual: [{ criterion: T.projects, name: 'Личный кабинет', size: 'M', self: 95, mgr: null }],
  },
};

// ---------------------------------------------------------------- HTTP

class ApiError extends Error {
  constructor(method, path, status, body) {
    super(`${method} ${path} -> ${status} ${typeof body === 'string' ? body : JSON.stringify(body)}`);
    this.status = status;
    this.code = body?.code;
    this.body = body;
  }
}

async function call(method, path, { token, body, idem = false } = {}) {
  const headers = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json; charset=utf-8';
  if (idem) headers['idempotency-key'] = randomUUID();
  let res;
  try {
    res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  } catch (e) {
    throw new Error(`api недоступен на ${API} (${e.cause?.code ?? e.message}). Запустите npm run dev.`);
  }
  const text = await res.text();
  let data = text;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* не JSON */
  }
  if (!res.ok) throw new ApiError(method, path, res.status, data);
  return data;
}

const loginOrNull = async (email, password) => {
  try {
    return (await call('POST', '/auth/login', { body: { email, password } })).token;
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null;
    throw e;
  }
};

// ---------------------------------------------------------------- аккаунты

const accounts = existsSync(ACCOUNTS_FILE) ? JSON.parse(readFileSync(ACCOUNTS_FILE, 'utf8')) : {};
const saveAccounts = () => writeFileSync(ACCOUNTS_FILE, JSON.stringify(accounts, null, 2) + '\n', 'utf8');
const log = (...a) => console.log(...a);

async function ensureUser(u, ctx) {
  const stored = accounts[u.email]?.password;
  if (stored) {
    const token = await loginOrNull(u.email, stored);
    if (token) return token;
  }
  let created;
  try {
    created = await call('POST', '/users', {
      token: ctx.admin,
      idem: true,
      body: {
        email: u.email,
        displayName: u.displayName,
        role: u.role,
        departmentId: ctx.departmentId,
        ...(u.role === 'employee' ? { jobTitleId: ctx.titles.get(u.jobTitle) } : {}),
      },
    });
    log(`  + пользователь ${u.displayName}`);
  } catch (e) {
    if (!(e instanceof ApiError && e.code === 'user.email_taken')) throw e;
  }
  let password = created?.oneTimePassword;
  if (!password) {
    // Пользователь есть, а пароля у нас нет: находим id в списке подразделения (видит руководитель) и сбрасываем.
    const id = ctx.manager ? (await call('GET', '/users', { token: ctx.manager })).find((x) => x.email === u.email)?.id : null;
    if (!id) {
      throw new Error(
        `${u.email} уже существует, но пароль неизвестен (нет в ${ACCOUNTS_FILE}). ` +
          'Для руководителя сбросьте пароль вручную или положите его в файл аккаунтов.',
      );
    }
    password = (await call('POST', `/users/${id}/password-reset`, { token: ctx.admin, idem: true })).oneTimePassword;
    log(`  ~ пароль ${u.displayName} сброшен (файл аккаунтов потерян)`);
  }
  accounts[u.email] = { displayName: u.displayName, role: u.role, password };
  saveAccounts();
  const token = await loginOrNull(u.email, password);
  if (!token) throw new Error(`вход под ${u.email} с выданным паролем не прошёл`);
  return token;
}

// ---------------------------------------------------------------- шаги

async function ensureDepartment(admin) {
  const list = await call('GET', '/departments', { token: admin });
  const found = list.find((d) => d.name.toLowerCase() === DEPARTMENT.toLowerCase());
  if (found) return found.id;
  const d = await call('POST', '/departments', { token: admin, idem: true, body: { name: DEPARTMENT } });
  log(`  + подразделение ${DEPARTMENT}`);
  return d.id;
}

async function ensureJobTitles(admin, departmentId) {
  const list = await call('GET', `/job-titles?departmentId=${departmentId}`, { token: admin });
  const byName = new Map(list.map((t) => [t.name, t.id]));
  for (const name of JOB_TITLES) {
    if (byName.has(name)) continue;
    const t = await call('POST', '/job-titles', { token: admin, idem: true, body: { name, departmentId } });
    byName.set(name, t.id);
    log(`  + должность ${name}`);
  }
  return byName;
}

async function ensureMetrics(manager, titles) {
  const projects = await call('GET', '/projects', { token: manager });
  const needProjects = METRICS.some((m) => m.criteria.some((c) => c.source === 'projects'));
  if (needProjects && projects.length === 0 && !ALLOW_FREE) {
    log('\nВ подразделении нет проектов (projectsList пуст), а Azure DevOps не трогаем.');
    log(`Добавьте в dev-БД проекты: ${PROJECT_NAMES.join(', ')} - и запустите скрипт снова,`);
    log('либо запустите с KPI_ALLOW_FREE=1 (ручной критерий «по проектам» станет свободным текстом).');
    process.exit(2);
  }
  const hasProjects = projects.length > 0;
  const existing = await call('GET', '/metrics', { token: manager });
  for (const def of METRICS) {
    let metric = existing.find((m) => m.title === def.title);
    if (!metric) {
      metric = await call('POST', '/metrics', {
        token: manager,
        idem: true,
        body: { title: def.title, description: def.description, jobTitleIds: def.for.map((n) => titles.get(n)) },
      });
      log(`  + метрика ${def.title}`);
    }
    const have = new Set(metric.criteria.map((c) => c.title));
    for (const c of def.criteria) {
      if (have.has(c.title)) continue;
      const body =
        c.kind === 'fixed'
          ? { kind: 'fixed', title: c.title, description: c.description, weight: c.weight }
          : { kind: 'manual', title: c.title, description: c.description, source: c.source === 'projects' && !hasProjects ? 'free' : c.source };
      await call('POST', `/metrics/${metric.id}/criteria`, { token: manager, idem: true, body });
      log(`    + критерий ${c.title}`);
    }
  }
  return projects;
}

async function ensurePeriod(manager) {
  const list = await call('GET', '/periods', { token: manager });
  const found = list.find((p) => p.year === YEAR && p.quarter === QUARTER);
  if (found) return found;
  const p = await call('POST', '/periods', { token: manager, idem: true, body: { year: YEAR, quarter: QUARTER } });
  log(`  + квартал ${p.title}`);
  return p;
}

// Позиции самооценки из ответа reviewsMine. `fill` — доля заполненных заданных критериев ('all' | список названий).
function buildSelfItems(mine, spec, projects) {
  const items = [];
  const manualLeft = [...spec.manual];
  for (const metric of mine.metrics) {
    for (const c of metric.criteria) {
      if (c.kind === 'fixed') {
        const score = spec.self[c.title];
        items.push({
          id: c.item.id,
          criterionId: c.id,
          title: c.item.title ?? null,
          projectId: c.item.projectId ?? null,
          size: c.item.size ?? null,
          selfScore: score === undefined ? null : score,
        });
        continue;
      }
      const mine_ = manualLeft.filter((m) => m.criterion === c.title);
      const existing = new Map(c.items.map((i) => [i.title ?? i.projectId, i]));
      for (const m of mine_) {
        const project = c.source === 'projects' ? projects.find((p) => p.name === m.name) : null;
        const key = project ? project.id : m.name;
        items.push({
          id: existing.get(key)?.id ?? randomUUID(),
          criterionId: c.id,
          title: project ? null : m.name,
          projectId: project ? project.id : null,
          size: m.size,
          selfScore: m.self === undefined ? null : m.self,
        });
      }
    }
  }
  return items;
}

function buildScores(review, spec) {
  const scores = [];
  for (const metric of review.metrics) {
    for (const it of metric.items) {
      let score;
      if (it.kind === 'fixed') score = spec.mgr?.[it.criterionTitle];
      else score = spec.manual.find((m) => m.criterion === it.criterionTitle && (m.name === it.projectName || m.name === it.title))?.mgr;
      scores.push({ itemId: it.id, score: score === undefined ? null : score });
    }
  }
  return scores;
}

const mineOf = (token, periodId) => call('GET', `/periods/${periodId}/reviews/me`, { token });

async function selfSave(token, periodId, spec, projects) {
  const mine = await mineOf(token, periodId);
  const items = buildSelfItems(mine, spec, projects);
  return call('PATCH', `/reviews/${mine.id}/self`, {
    token,
    body: { version: mine.version, selfComment: spec.selfComment ?? '', items },
  });
}

const selfSubmit = (token, review) => call('POST', `/reviews/${review.id}/self/submit`, { token, body: { version: review.version } });

async function managerScore(manager, reviewId, spec) {
  const full = await call('GET', `/reviews/${reviewId}`, { token: manager });
  return call('PATCH', `/reviews/${reviewId}/scores`, {
    token: manager,
    body: { version: full.version, managerComment: spec.managerComment ?? '', scores: buildScores(full, spec) },
  });
}

async function seedReviews(ctx, period, projects) {
  const rows = () => call('GET', `/periods/${period.id}/reviews`, { token: ctx.manager });
  const rowOf = async (u) => (await rows()).find((r) => r.displayName === u.displayName);
  const user = (key) => USERS.find((u) => u.key === key);
  const tok = (key) => ctx.tokens[key];

  // Алексей: самооценка отправлена, руководитель оценил полностью (reviewed).
  {
    const u = user('alexey');
    const spec = REVIEWS.alexey;
    let row = await rowOf(u);
    if (row.status !== 'reviewed') {
      if (row.status === 'draft') {
        const saved = await selfSave(tok('alexey'), period.id, spec, projects);
        await selfSubmit(tok('alexey'), saved);
      }
      const scored = await managerScore(ctx.manager, row.reviewId, spec);
      await call('POST', `/reviews/${row.reviewId}/finish`, { token: ctx.manager, body: { version: scored.version } });
      log(`  + ${u.displayName}: reviewed`);
    }
  }

  // Мария: самооценка отправлена, баллы руководителя частично (submitted).
  {
    const u = user('maria');
    const spec = REVIEWS.maria;
    const row = await rowOf(u);
    if (row.status === 'draft') {
      const saved = await selfSave(tok('maria'), period.id, spec, projects);
      await selfSubmit(tok('maria'), saved);
    }
    if (row.status !== 'reviewed' && row.scored === 0) {
      await managerScore(ctx.manager, row.reviewId, spec);
      log(`  + ${u.displayName}: submitted, баллы частично`);
    }
  }

  // Дмитрий: черновик самооценки наполовину.
  {
    const u = user('dmitry');
    const row = await rowOf(u);
    if (row.status === 'draft') {
      const mine = await mineOf(tok('dmitry'), period.id);
      const filled = mine.metrics.some((m) => m.criteria.some((c) => (c.kind === 'fixed' ? c.item.selfScore != null : c.items.length > 0)));
      if (!filled) {
        await selfSave(tok('dmitry'), period.id, REVIEWS.dmitry, projects);
        log(`  + ${u.displayName}: draft наполовину`);
      }
    }
  }

  // Ирина: самооценка отправлена и возвращена руководителем с причиной (draft с баннером возврата).
  {
    const u = user('irina');
    const spec = REVIEWS.irina;
    const row = await rowOf(u);
    if (!row.returned) {
      let version;
      if (row.status === 'draft') {
        const saved = await selfSave(tok('irina'), period.id, spec, projects);
        version = (await selfSubmit(tok('irina'), saved)).version;
      } else {
        version = (await call('GET', `/reviews/${row.reviewId}`, { token: ctx.manager })).version;
      }
      await call('POST', `/reviews/${row.reviewId}/return`, { token: ctx.manager, body: { version, reason: spec.returnReason } });
      log(`  + ${u.displayName}: возвращена на доработку`);
    }
  }
}

// ---------------------------------------------------------------- main

async function main() {
  log(`api: ${API}`);
  await call('GET', '/health');
  const admin = await loginOrNull(ADMIN_EMAIL, ADMIN_PASSWORD);
  if (!admin) {
    throw new Error(`вход ${ADMIN_EMAIL} не прошёл: задайте KPI_ADMIN_EMAIL/KPI_ADMIN_PASSWORD или выполните npm run seed-dev`);
  }
  const me = await call('GET', '/users/me', { token: admin });
  if (!me.isAdmin) throw new Error(`${ADMIN_EMAIL} не администратор (is_admin=false): создать подразделение и пользователей нельзя`);

  log('Подразделение и должности');
  const departmentId = await ensureDepartment(admin);
  const titles = await ensureJobTitles(admin, departmentId);
  const ctx = { admin, departmentId, titles, manager: null, tokens: {} };

  log('Пользователи');
  const olga = USERS.find((u) => u.role === 'manager');
  ctx.manager = ctx.tokens.olga = await ensureUser(olga, ctx);
  for (const u of USERS.filter((x) => x !== olga)) ctx.tokens[u.key] = await ensureUser(u, ctx);

  log('Метрики и критерии');
  const projects = await ensureMetrics(ctx.manager, titles);

  log('Квартал');
  const period = await ensurePeriod(ctx.manager);
  if (period.status !== 'active') {
    log(`Квартал ${period.title} уже опубликован: оценки не трогаем.`);
  } else {
    log('Оценки');
    await seedReviews(ctx, period, projects);
  }

  // Итог: живое состояние из api.
  const rows = await call('GET', `/periods/${period.id}/reviews`, { token: ctx.manager });
  const stateOf = (name) => {
    const r = rows.find((x) => x.displayName === name);
    if (!r) return '-';
    const base = { draft: 'draft', submitted: 'submitted', reviewed: 'reviewed' }[r.status];
    const extra = r.returned ? ', возвращена руководителем' : r.status === 'draft' ? '' : `, баллов ${r.scored}/${r.total}`;
    return base + extra + (r.percent != null ? `, ${r.percent}%` : '');
  };
  const table = [
    { login: ADMIN_EMAIL, password: ADMIN_PASSWORD + ' (dev)', role: 'руководитель + админ (подразделение «Демо»)', state: '-' },
    ...USERS.map((u) => ({
      login: u.email,
      password: accounts[u.email]?.password ?? '?',
      role: u.role === 'manager' ? 'руководитель' : `сотрудник (${u.jobTitle})`,
      state: u.role === 'manager' ? `квартал ${period.title}: ${period.status}` : stateOf(u.displayName),
    })),
  ];
  log(`\nПодразделение «${DEPARTMENT}», квартал ${period.title} (${period.status}). Пароли сохранены в ${ACCOUNTS_FILE}\n`);
  console.table(table);
}

main().catch((e) => {
  console.error('\nОшибка:', e.message);
  process.exit(1);
});
