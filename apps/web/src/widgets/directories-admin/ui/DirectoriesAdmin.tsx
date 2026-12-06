import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { EditWeightScaleForm } from '@/features/edit-weights';
import { JobTitlesEditor } from '@/widgets/job-titles-editor';
import { ProjectsSection } from './ProjectsSection';

function Section({ id, title, description, children }: { id: string; title: string; description: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 rounded-xl border bg-background p-5">
      <div className="flex flex-col gap-1">
        <h2 id={id} className="text-lg font-semibold">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

/** The directories of the department: the S/M/L weight scale, job titles, projects. */
export function DirectoriesAdmin() {
  const { t } = useTranslation('directories');
  return (
    <div className="flex flex-col gap-4">
      <Section id="directory-scale" title={t('scale.title')} description={t('scale.description')}>
        <EditWeightScaleForm />
      </Section>
      <Section id="directory-job-titles" title={t('job_titles.title')} description={t('job_titles.description')}>
        <JobTitlesEditor />
      </Section>
      <Section id="directory-projects" title={t('projects.title')} description={t('projects.description')}>
        <ProjectsSection />
      </Section>
    </div>
  );
}
