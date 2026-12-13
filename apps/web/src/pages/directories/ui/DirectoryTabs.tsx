import { DirectoryJobTitlesSection, DirectoryProjectsSection, DirectoryWeightsSection } from '@/widgets/directories-admin';

/** `/admin/directories/weights`. Thin: the widget only. */
export function WeightsTab() {
  return <DirectoryWeightsSection />;
}

/** `/admin/directories/job-titles`. */
export function JobTitlesTab() {
  return <DirectoryJobTitlesSection />;
}

/** `/admin/directories/projects`. */
export function ProjectsTab() {
  return <DirectoryProjectsSection />;
}
