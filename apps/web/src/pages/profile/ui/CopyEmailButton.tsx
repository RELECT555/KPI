import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { Button, Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui';

const CONFIRMED_MS = 1600;

/**
 * Puts the address on the clipboard. The answer is given on the button itself: the icon turns into a tick and
 * the tooltip says «Скопировано»; a screen reader hears the same through the live region. A refusal (no
 * clipboard access) is the only thing that gets a toast.
 */
export function CopyEmailButton({ email }: { email: string }) {
  const { t } = useTranslation('profile');
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(email);
    } catch {
      toast.error(t('copy_failed'));
      return;
    }
    setCopied(true);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), CONFIRMED_MS);
  }

  return (
    <>
      <Tooltip>
        <TooltipTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('copy_email')} onClick={() => void copy()}>
            {copied ? <Check aria-hidden className="animate-check-pop text-success" /> : <Copy aria-hidden />}
          </Button>
        </TooltipTrigger>
        <TooltipContent>{copied ? t('copied') : t('copy')}</TooltipContent>
      </Tooltip>
      <span role="status" className="sr-only">
        {copied ? t('copied') : ''}
      </span>
    </>
  );
}
