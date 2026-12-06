import {
  BookMarked,
  ClipboardCheck,
  LayoutDashboard,
  Medal,
  Settings2,
  UserRoundPlus,
  Users,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  /** Route of docs/frontend/02-structure.md §1. */
  to: string;
  /** Key in the `nav` namespace. */
  label: string;
  icon: LucideIcon;
  /** `/` must match exactly, or it would be "current" everywhere. */
  end?: boolean;
  /** The ACTION that shows the item (never a role): without it the item is absent from the DOM. */
  action: string;
  /** Items of the `admin` group sit under their own heading, below the screens of the quarter. */
  group?: 'admin';
}

/**
 * The navigation, in screen order. An item is rendered only when the viewer has its action.
 * `period.read` stands for "belongs to a department": an administrator outside any department
 * lacks it, and has no quarter to look at. Setting things up (metrics, directories) is the
 * `admin` group.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'overview', icon: LayoutDashboard, end: true, action: 'period.read' },
  { to: '/team', label: 'team', icon: Users, action: 'results.read.department' },
  { to: '/self-assessment', label: 'self_assessment', icon: ClipboardCheck, action: 'review.self.write' },
  { to: '/result', label: 'result', icon: Medal, action: 'results.read.own' },
  { to: '/admin/metrics', label: 'metrics', icon: BookMarked, action: 'metric.manage', group: 'admin' },
  { to: '/admin/directories', label: 'directories', icon: Settings2, action: 'directory.manage', group: 'admin' },
  { to: '/admin/team', label: 'team_admin', icon: UserRoundPlus, action: 'team.member.add', group: 'admin' },
  { to: '/admin/users', label: 'users', icon: UsersRound, action: 'team.member.add', group: 'admin' },
];
