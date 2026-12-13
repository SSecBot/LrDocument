'use client';

import { t } from '@/lib/i18n';
import { CloudOff, RefreshCw } from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';

/** Çevrimdışı mod: shows that there is no connection and how many changes wait on this device. */
export function SyncStatus() {
  const { sync } = useAppStore();
  if (!sync.offline && !sync.pending && !sync.syncing) return null;
  const label = sync.syncing
    ? t('Eşitleniyor…')
    : sync.offline
      ? t('Çevrimdışı')
      : t('{n} değişiklik bekliyor', { n: sync.pending });
  const detail = sync.offline
    ? t('İnternet bağlantısı yok. Çalışmaya devam edebilirsiniz; değişiklikleriniz bu cihazda saklanır ve bağlantı gelince diğer cihazlardakilerle birleştirilerek kaydedilir.')
    : t('Değişiklikleriniz sunucuya gönderiliyor.');
  return (
    <span
      role="status"
      title={detail}
      className={`h-8 px-2 rounded-lg inline-flex items-center gap-1.5 text-[11px] font-medium shrink-0 border ${
        sync.offline ? 'border-amber-700/60 bg-amber-950/50 text-amber-200' : 'border-line bg-surface-2 text-subtle'
      }`}
    >
      {sync.offline ? <CloudOff className="w-3.5 h-3.5" /> : <RefreshCw className={`w-3.5 h-3.5 ${sync.syncing ? 'animate-spin' : ''}`} />}
      <span className="hidden sm:inline">{label}</span>
      {sync.pending > 0 && <span className="tabular-nums">{sync.offline || sync.syncing ? sync.pending : ''}</span>}
    </span>
  );
}
