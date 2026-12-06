import { BookMarked, ClipboardCheck, LayoutDashboard, Medal, Settings2, Users, type LucideIcon } from 'lucide-react';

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
}

/**
 * The navigation, in screen order. Each item is wrapped in `<Can>` by the
 * list. `period.read` stands for "belongs to a department": an administrator
 * outside any department lacks it, and has no quarter to look at.
 */
export const NAV_ITEMS: readonly NavItem[] = [
  { to: '/', label: 'overview', icon: LayoutDashboard, end: true, action: 'period.read' },
  { to: '/metrics', label: 'metrics', icon: BookMarked, action: 'period.read' },
  { to: '/team', label: 'team', icon: Users, action: 'results.read.department' },
  { to: '/self-assessment', label: 'self_assessment', icon: ClipboardCheck, action: 'review.self.write' },
  { to: '/result', label: 'result', icon: Medal, action: 'results.read.own' },
  { to: '/admin/directories', label: 'directories', icon: Settings2, action: 'directory.manage' },
];
