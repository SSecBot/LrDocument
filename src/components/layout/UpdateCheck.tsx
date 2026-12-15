'use client';

import { useEffect, useState } from 'react';
import { Loader2, RefreshCw } from 'lucide-react';
import { Modal } from '@/components/ui/Modal';
import { t as tl } from '@/lib/i18n';

async function fetchVersion(): Promise<string> {
  try {
    const res = await fetch('/api/version', { cache: 'no-store' });
    return res.ok ? ((await res.json()) as { v?: string }).v || '' : '';
  } catch {
    return '';
  }
}

/** "Sonra": asked again when the app is opened after this long. */
const SNOOZE_MS = 30 * 60_000;

/**
 * Takes the new version in place: the service worker fetches its new copy, the cached pages are dropped,
 * and the page reloads. No need to remove the app from the home screen and add it again. Unsent changes
 * wait in the device's outbox and are sent after the reload.
 */
async function applyUpdate() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) {
      await reg.update().catch(() => {});
      if (reg.installing || reg.waiting) {
        // The new worker takes over by itself (skipWaiting + clients.claim in sw.js); wait for it briefly.
        await new Promise<void>((done) => {
          navigator.serviceWorker.addEventListener('controllerchange', () => done(), { once: true });
          setTimeout(done, 4000);
        });
      }
    }
    const keys = await caches?.keys();
    await Promise.all((keys ?? []).filter((k) => k.startsWith('lr-pages')).map((k) => caches.delete(k)));
  } catch {}
  location.reload();
}

/**
 * An installed app (iPad, phone) can stay open for days and keep running an old version after a deploy.
 * Whenever the app is opened (comes back to the screen) and the server runs a newer build, a dialog says
 * so and "Güncelle" switches to it right away.
 */
export function UpdateCheck() {
  const [open, setOpen] = useState(false);
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    // The build this page runs (set at build time, next.config.ts).
    const base = process.env.LR_BUILD_ID;
    let snoozedUntil = 0;
    const check = async () => {
      if (document.visibilityState !== 'visible' || !base || !navigator.onLine || Date.now() < snoozedUntil) return;
      const v = await fetchVersion();
      if (v && v !== base) setOpen(true);
    };
    const later = () => (snoozedUntil = Date.now() + SNOOZE_MS);
    void check();
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    window.addEventListener('online', check);
    window.addEventListener('lr-update-later', later);
    const timer = setInterval(check, 30 * 60_000);
    return () => {
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
      window.removeEventListener('online', check);
      window.removeEventListener('lr-update-later', later);
      clearInterval(timer);
    };
  }, []);

  const close = () => {
    if (updating) return;
    setOpen(false);
    window.dispatchEvent(new Event('lr-update-later'));
  };

  return (
    <Modal
      isOpen={open}
      onClose={close}
      title={tl('Uygulama güncel değil')}
      maxWidth="max-w-sm"
      closeOnBackdrop={false}
      footer={
        <>
          <button onClick={close} disabled={updating} className="h-10 px-4 text-xs text-subtle hover:text-fg rounded-lg border border-line hover:bg-surface-2 disabled:opacity-40">
            {tl('Sonra')}
          </button>
          <button
            onClick={() => {
              setUpdating(true);
              void applyUpdate();
            }}
            disabled={updating}
            className="h-10 px-4 text-xs font-semibold text-white bg-brand hover:bg-brand-hover rounded-lg flex items-center gap-1.5 active:scale-[0.97] transition-transform disabled:opacity-70"
          >
            {updating ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            {updating ? tl('Güncelleniyor…') : tl('Güncelle')}
          </button>
        </>
      }
    >
      <p className="text-sm text-body leading-relaxed">
        {tl('LrDocument’in yeni bir sürümü hazır. Güncelle’ye basın; uygulama birkaç saniye içinde yeni sürümle yeniden açılır.')}
      </p>
      <p className="text-xs text-muted mt-2 leading-relaxed">
        {tl('Ana ekrandaki simgeyi silip yeniden eklemenize gerek yok. Kaydedilmemiş değişiklikleriniz kaybolmaz.')}
      </p>
    </Modal>
  );
}
