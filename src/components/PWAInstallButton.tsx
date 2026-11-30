import React, { useState } from 'react';
import { Download, Share, PlusSquare, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const PWAInstallButton: React.FC<{ variant?: 'primary' | 'subtle' | 'dark' }> = ({
  variant = 'primary',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const buttonClasses =
    variant === 'primary'
      ? 'bg-[#1B7F52] text-white hover:bg-[#229662] font-semibold'
      : variant === 'dark'
      ? 'w-full border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] hover:bg-[#1F3027] font-medium'
      : 'border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] hover:bg-[#1F3027] font-medium';

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 ${buttonClasses}`}
      >
        <Download className="w-4 h-4 shrink-0" />
        تثبيت تطبيق غرس
      </button>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setShowGuide(true)}
        className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm transition-colors whitespace-nowrap shrink-0 ${buttonClasses}`}
      >
        <Smartphone className="w-4 h-4 shrink-0" />
        {isIOS ? 'تثبيت على الآيفون' : 'تثبيت التطبيق'}
      </button>

      {showGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <div className="w-full max-w-md rounded-3xl bg-[#111A15] border border-[#1F3027] p-6 space-y-4 text-[#F2F5F3] shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-bold text-[#F2F5F3]">تثبيت تطبيق غرس</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#B2C2B8] hover:bg-[#16221C]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {isIOS ? (
              <div className="space-y-3 text-sm text-[#B2C2B8] leading-relaxed">
                <p>لتثبيت غرس على iPhone أو iPad عبر Safari:</p>
                <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#16221C] border border-[#1F3027]">
                  <Share className="w-5 h-5 text-[#4ADE80] shrink-0 mt-0.5" />
                  <span>1. اضغط على زر <strong className="text-[#F2F5F3]">المشاركة (Share)</strong> أسفل المتصفح.</span>
                </div>
                <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-[#16221C] border border-[#1F3027]">
                  <PlusSquare className="w-5 h-5 text-[#4ADE80] shrink-0 mt-0.5" />
                  <span>2. اختر <strong className="text-[#F2F5F3]">إضافة إلى الشاشة الرئيسية (Add to Home Screen)</strong>.</span>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-sm text-[#B2C2B8] leading-relaxed">
                <p>لتثبيت غرس على اللابتوب أو الهاتف:</p>
                <div className="p-3.5 rounded-2xl bg-[#16221C] border border-[#1F3027]">
                  افتح قائمة المتصفح ثم اختر <strong className="text-[#F2F5F3]">تثبيت التطبيق (Install App)</strong>.
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full min-h-[44px] rounded-xl bg-[#1B7F52] text-white text-sm font-semibold hover:bg-[#229662] transition-colors"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};
