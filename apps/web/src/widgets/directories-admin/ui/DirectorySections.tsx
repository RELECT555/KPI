import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EditWeightScaleForm } from '@/features/edit-weights';
import { JobTitlesEditor } from '@/widgets/job-titles-editor';
import { ProjectsSection } from './ProjectsSection';

/**
 * One directory under its tab: the sentence that explains it on the left, the thing to work with on the
 * right (stacked below `lg`). No card: the tab already frames the screen, and a frame round a frame is noise.
 * The right column is capped, so a three-number form is not stretched across the whole page.
 */
function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-x-12 gap-y-5 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
      {/* The tab above already names the directory: the heading stays for assistive tech, the sentence leads. */}
      <h2 id={id} className="sr-only">
        {title}
      </h2>
      <p className="text-sm text-muted-foreground">{description}</p>
      <div className="flex max-w-3xl min-w-0 flex-col gap-5">{children}</div>
    </section>
  );
}

/** The S/M/L weight scale of the department. */
export function DirectoryScaleSection() {
  const { t } = useTranslation('directories');
  return (
    <Section id="directory-scale" title={t('scale.title')} description={t('scale.description')}>
      <EditWeightScaleForm />
    </Section>
  );
}

/** The job titles of the department. */
export function DirectoryJobTitlesSection() {
  const { t } = useTranslation('directories');
  return (
    <Section id="directory-job-titles" title={t('job_titles.title')} description={t('job_titles.description')}>
      <JobTitlesEditor />
    </Section>
  );
}

/** The projects of the department. */
export function DirectoryProjectsSection() {
  const { t } = useTranslation('directories');
  return (
    <Section id="directory-projects" title={t('projects.title')} description={t('projects.description')}>
      <ProjectsSection />
    </Section>
  );
}
