import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { JobTitlesEditor } from '@/widgets/job-titles-editor';
import { WeightsEditor } from '@/widgets/weights-editor';
import { ProjectsSection } from './ProjectsSection';

/**
 * One directory under its tab: the sentence that explains it, then the panel to work with, in one column that
 * starts at the page's left edge. No card around the pair: the panel is the only frame, and a frame round a frame
 * is noise. The column is capped at 5xl: room for a name, a scale and a percent to breathe, not the whole window.
 */
function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex max-w-5xl min-w-0 flex-col gap-4">
      {/* The tab above already names the directory: the heading stays for assistive tech, the sentence leads. */}
      <h2 id={id} className="sr-only">
        {title}
      </h2>
      <p className="max-w-prose text-[15px] leading-6 text-muted-foreground">{description}</p>
      {children}
    </section>
  );
}

/** The weights of the department: «name — percent», any number. */
export function DirectoryWeightsSection() {
  const { t } = useTranslation('directories');
  return (
    <Section id="directory-weights" title={t('weights.title')} description={t('weights.description')}>
      <WeightsEditor />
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
