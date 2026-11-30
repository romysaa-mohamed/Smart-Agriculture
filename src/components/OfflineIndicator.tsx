import React, { useEffect, useState } from 'react';
import { WifiOff, RefreshCw, AlertTriangle } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { getEstimatedStorageUsageMb, readOfflineQueue } from '../lib/offlineQueue';

export const OfflineIndicator: React.FC<{ onSyncClick?: () => void }> = ({ onSyncClick }) => {
  const isOnline = useOnlineStatus();
  const [pendingCount, setPendingCount] = useState(0);
  const [nearLimit, setNearLimit] = useState(false);

  useEffect(() => {
    const refresh = () => {
      setPendingCount(readOfflineQueue().length);
      setNearLimit(getEstimatedStorageUsageMb().isNearLimit);
    };
    refresh();
    window.addEventListener('ghars-queue-updated', refresh);
    return () => window.removeEventListener('ghars-queue-updated', refresh);
  }, []);

  if (isOnline && pendingCount === 0 && !nearLimit) {
    return null;
  }

  return (
    <div className="w-full border-b border-[#4F3B17] bg-[#291F0D] text-[#F5B74F] px-4 py-2 text-xs sm:text-sm" dir="rtl">
      <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!isOnline ? (
            <>
              <WifiOff className="w-4 h-4 text-[#E09F3E] shrink-0" />
              <span className="font-medium">
                وضع عدم الاتصال — يتم حفظ تعديلات المزرعة والأنشطة محلياً للمزامنة لاحقاً.
              </span>
            </>
          ) : pendingCount > 0 ? (
            <>
              <RefreshCw className="w-4 h-4 text-[#E09F3E] shrink-0" />
              <span className="font-medium tabular-nums">
                يوجد {pendingCount} سجلات محلية جاهزة للمزامنة مع السحابة.
              </span>
            </>
          ) : null}

          {nearLimit && (
            <span className="inline-flex items-center gap-1 text-[#F87171] font-semibold">
              <AlertTriangle className="w-4 h-4" />
              تنبيه: التخزين المحلي يقترب من الحد الأقصى (100 ميجابايت).
            </span>
          )}
        </div>

        {isOnline && pendingCount > 0 && onSyncClick && (
          <button
            type="button"
            onClick={onSyncClick}
            className="min-h-[36px] px-3.5 py-1 rounded-lg bg-[#E09F3E] text-[#090F0C] text-xs font-bold hover:bg-[#ECA844] transition-colors whitespace-nowrap"
          >
            مزامنة الآن
          </button>
        )}
      </div>
    </div>
  );
};
