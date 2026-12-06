import { Download } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Can } from '@/entities/permission';
import { useLazyResultsExportQuery } from '@/entities/period';
import { useErrorToast } from '@/shared/lib';
import { Button } from '@/shared/ui';

/** Hand a text to the browser as a file. The request itself went through `baseQuery` (FE-INV-4). */
function saveAsFile(text: string, name: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

/** «Выгрузить CSV»: the team's results of a quarter (`resultsExport`). */
export function ExportResultsButton({ periodId, fileName }: { periodId: string; fileName: string }) {
  const { t } = useTranslation('periods');
  const [load, { isFetching }] = useLazyResultsExportQuery();
  const notifyError = useErrorToast();

  const run = async () => {
    try {
      saveAsFile(await load(periodId).unwrap(), `${fileName}.csv`);
    } catch (error) {
      notifyError(error);
    }
  };

  return (
    <Can action="results.export">
      <Button variant="outline" disabled={isFetching} onClick={() => void run()}>
        <Download aria-hidden />
        {t('export.action')}
      </Button>
    </Can>
  );
}
