import { DirectoryJobTitlesSection, DirectoryProjectsSection, DirectoryScaleSection } from '@/widgets/directories-admin';

/** `/admin/directories/scale`. Thin: the widget only. */
export function ScaleTab() {
  return <DirectoryScaleSection />;
}

/** `/admin/directories/job-titles`. */
export function JobTitlesTab() {
  return <DirectoryJobTitlesSection />;
}

/** `/admin/directories/projects`. */
export function ProjectsTab() {
  return <DirectoryProjectsSection />;
}
