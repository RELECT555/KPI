// Shared data of the dev mock: one department, its manager, three employees and
// an administrator outside any department. Handlers of every slice read from
// here so that names and ids agree across screens. Mutable on purpose: a
// handler may change these arrays; a page reload restores them.

export type MockRole = 'employee' | 'manager';

export interface MockUser {
  id: string;
  email: string;
  displayName: string;
  role: MockRole;
  isAdmin: boolean;
  departmentId: string | null;
  jobTitleId: string | null;
  /** Sign-in is refused with `auth.account_disabled`. */
  disabled?: boolean;
}

export interface MockJobTitle {
  id: string;
  name: string;
}

export interface MockPeriod {
  id: string;
  departmentId: string;
  year: number;
  quarter: 1 | 2 | 3 | 4;
  title: string;
  status: 'active' | 'published';
  startsOn: string;
  endsOn: string;
  deadline: string;
  version: number;
}

export const DEPARTMENT_ID = '0b6f6e5a-0000-4000-8000-000000000001';

export const department = { id: DEPARTMENT_ID, name: 'Продуктовая разработка' } as const;

export const jobTitles: MockJobTitle[] = [
  { id: '0b6f6e5a-1000-4000-8000-000000000001', name: 'Разработчик' },
  { id: '0b6f6e5a-1000-4000-8000-000000000002', name: 'Аналитик' },
  { id: '0b6f6e5a-1000-4000-8000-000000000003', name: 'Дизайнер' },
];

const [developer, analyst, designer] = jobTitles as [MockJobTitle, MockJobTitle, MockJobTitle];

export const users: MockUser[] = [
  {
    id: '0b6f6e5a-2000-4000-8000-000000000001',
    email: 'manager@kpi.local',
    displayName: 'Ирина Соколова',
    role: 'manager',
    isAdmin: false,
    departmentId: DEPARTMENT_ID,
    jobTitleId: null,
  },
  {
    id: '0b6f6e5a-2000-4000-8000-000000000002',
    email: 'employee@kpi.local',
    displayName: 'Алексей Громов',
    role: 'employee',
    isAdmin: false,
    departmentId: DEPARTMENT_ID,
    jobTitleId: developer.id,
  },
  {
    id: '0b6f6e5a-2000-4000-8000-000000000003',
    email: 'analyst@kpi.local',
    displayName: 'Мария Ковалёва',
    role: 'employee',
    isAdmin: false,
    departmentId: DEPARTMENT_ID,
    jobTitleId: analyst.id,
  },
  {
    id: '0b6f6e5a-2000-4000-8000-000000000004',
    email: 'designer@kpi.local',
    displayName: 'Дмитрий Орлов',
    role: 'employee',
    isAdmin: false,
    departmentId: DEPARTMENT_ID,
    jobTitleId: designer.id,
  },
  {
    id: '0b6f6e5a-2000-4000-8000-000000000005',
    email: 'admin@kpi.local',
    displayName: 'Сергей Администратов',
    role: 'employee',
    isAdmin: true,
    departmentId: null,
    jobTitleId: null,
  },
  {
    id: '0b6f6e5a-2000-4000-8000-000000000006',
    email: 'disabled@kpi.local',
    displayName: 'Отключённый Пользователь',
    role: 'employee',
    isAdmin: false,
    departmentId: DEPARTMENT_ID,
    jobTitleId: developer.id,
    disabled: true,
  },
];

const [manager, employee, , , admin] = users as [MockUser, MockUser, MockUser, MockUser, MockUser, MockUser];
export const MOCK_LOGINS = { manager, employee, admin } as const;

/** Employees of the department (the manager is not one of them). */
export const employees = (): MockUser[] =>
  users.filter((u) => u.role === 'employee' && u.departmentId === DEPARTMENT_ID && !u.disabled);

export const periods: MockPeriod[] = [
  {
    id: '0b6f6e5a-3000-4000-8000-000000000001',
    departmentId: DEPARTMENT_ID,
    year: 2026,
    quarter: 4,
    title: 'Q4 2026',
    status: 'active',
    startsOn: '2026-10-01',
    endsOn: '2026-12-31',
    deadline: '2026-12-20',
    version: 1,
  },
];

export const currentPeriodOf = (departmentId: string | null): MockPeriod | undefined =>
  departmentId === null ? undefined : periods.find((p) => p.departmentId === departmentId);

export const userById = (id: string): MockUser | undefined => users.find((u) => u.id === id);
export const userByEmail = (email: string): MockUser | undefined =>
  users.find((u) => u.email === email.trim().toLowerCase());
export const jobTitleById = (id: string | null): MockJobTitle | undefined =>
  id === null ? undefined : jobTitles.find((j) => j.id === id);

// Server-side expansion of role and `is_admin` into actions (docs/backend/05-access.md §4).
// It lives in the MOCK because it imitates the server; the web app never branches on a role.
const EMPLOYEE_ACTIONS = ['directory.read', 'period.read', 'review.self.write', 'results.read.own'];
const MANAGER_ACTIONS = [
  'directory.read',
  'directory.manage',
  'period.read',
  'metric.manage',
  'period.create',
  'period.publish',
  'review.score',
  'review.return',
  'user.job_title.change',
  'results.read.department',
  'results.export',
  'team.member.add',
  'team.member.remove',
  'invite.manage',
];
const ADMIN_ACTIONS = [
  'directory.read',
  'directory.manage',
  'user.manage',
  'team.member.add',
  'team.member.remove',
  'invite.manage',
];

export function actionsFor(user: MockUser): string[] {
  const own = user.departmentId === null ? [] : user.role === 'manager' ? MANAGER_ACTIONS : EMPLOYEE_ACTIONS;
  return [...new Set([...own, ...(user.isAdmin ? ADMIN_ACTIONS : [])])];
}
