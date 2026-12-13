import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/shared/ui';

const offlineArtwork = new URL('./offline.jpg', import.meta.url).href;

/** Keep the application mounted so an interrupted form is not discarded. */
export function OfflineGate({ children, onReconnect }: { children: ReactNode; onReconnect: () => void }) {
  const { t } = useTranslation();
  const [offline, setOffline] = useState(() => !navigator.onLine);
  const [checked, setChecked] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const disconnected = () => { setChecked(false); setOffline(true); };
    const connected = () => { setOffline(false); setChecked(false); onReconnect(); };
    window.addEventListener('offline', disconnected);
    window.addEventListener('online', connected);
    // Catch a change between rendering and subscribing to the browser events.
    if (!navigator.onLine) disconnected();
    return () => {
      window.removeEventListener('offline', disconnected);
      window.removeEventListener('online', connected);
    };
  }, [onReconnect]);

  useEffect(() => {
    if (offline) heading.current?.focus();
  }, [offline]);

  const checkConnection = () => {
    if (navigator.onLine) {
      setOffline(false);
      setChecked(false);
      onReconnect();
    } else {
      setChecked(true);
    }
  };

  return (
    <>
      <div inert={offline || undefined}>{children}</div>
      <div hidden={!offline} className="fixed inset-0 z-[100] overflow-y-auto bg-canvas text-foreground">
        {/* Mounted while online so the illustration can be cached before a disconnection. */}
        <img src={offlineArtwork} alt="" className="absolute inset-0 h-full w-full object-cover object-[68%_center]" />
        <div className="absolute inset-0 bg-gradient-to-r from-canvas via-canvas/90 to-canvas/20 md:via-canvas/65 md:to-transparent" />
        <main className="relative flex min-h-dvh items-center px-6 py-16 sm:px-12 lg:px-[8vw]">
          <div className="max-w-md">
            <p className="mb-4 text-sm font-semibold tracking-wide text-muted-foreground">Pulse</p>
            <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight outline-none sm:text-4xl">{t('offline.title')}</h1>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">{t('offline.description')}</p>
            <Button className="mt-7" size="lg" onClick={checkConnection}>{t('offline.retry')}</Button>
            {checked ? <p role="status" className="mt-4 text-sm text-muted-foreground">{t('offline.still_offline')}</p> : null}
          </div>
        </main>
      </div>
    </>
  );
}
