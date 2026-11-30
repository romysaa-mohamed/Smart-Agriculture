import React, { useState } from 'react';
import {
  Sprout,
  Stethoscope,
  ShieldAlert,
  Settings,
  ArrowLeft,
  Check,
} from 'lucide-react';
import type { UserRole } from '../types/ghars';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingAuthViewProps {
  onSignIn: (portalHint: UserRole) => Promise<void>;
  isLoading: boolean;
  authError: string | null;
}

const PORTAL_META: Record<
  UserRole,
  {
    label: string;
    howVerified: string;
    ctaText: string;
    icon: React.ReactNode;
  }
> = {
  farmer: {
    label: 'مزارع',
    howVerified: 'تسجيل دخول مباشر وفوري — تبدأ بإدارة مزرعتك وقطعك فور الدخول.',
    ctaText: 'دخول كمزارع بحساب جوجل',
    icon: <Sprout className="w-4 h-4 shrink-0" />,
  },
  engineer: {
    label: 'مهندس زراعي',
    howVerified: 'يتعرف النظام تلقائياً على بريدك المضاف مسبقاً بواسطة مدير النظام.',
    ctaText: 'دخول كمهندس بحساب جوجل',
    icon: <Stethoscope className="w-4 h-4 shrink-0" />,
  },
  authority: {
    label: 'جهة رقابية',
    howVerified: 'يتحقق النظام من اعتماد البريد من مدير النظام لفتح التقارير المجمعة.',
    ctaText: 'دخول الجهة الرقابية بحساب جوجل',
    icon: <ShieldAlert className="w-4 h-4 shrink-0" />,
  },
  admin: {
    label: 'مدير النظام',
    howVerified: 'مخصص لحساب الإدارة الرئيسي لإضافة المهندسين والجهات الرقابية والمحاصيل.',
    ctaText: 'دخول مدير النظام بحساب جوجل',
    icon: <Settings className="w-4 h-4 shrink-0" />,
  },
};

export const LandingAuthView: React.FC<LandingAuthViewProps> = ({
  onSignIn,
  isLoading,
  authError,
}) => {
  const [selectedRole, setSelectedRole] = useState<UserRole>('farmer');
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const activePortal = PORTAL_META[selectedRole];

  return (
    <div className="min-h-screen bg-[#090F0C] text-[#F2F5F3]" dir="rtl">
      {/* Top Bar: 3 zones */}
      <header className="sticky top-0 z-30 bg-[#090F0C]/90 backdrop-blur-md border-b border-[#1F3027]">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            className="font-display text-2xl font-extrabold tracking-tight text-[#F2F5F3] whitespace-nowrap shrink-0"
          >
            غرس
          </a>

          <nav className="hidden md:flex items-center gap-8 text-sm font-medium text-[#B2C2B8]">
            <a href="#showcase" className="hover:text-[#F2F5F3] transition-colors whitespace-nowrap shrink-0">
              القدرات
            </a>
            <a href="#access" className="hover:text-[#F2F5F3] transition-colors whitespace-nowrap shrink-0">
              تحديد الصلاحية
            </a>
            <a href="#app" className="hover:text-[#F2F5F3] transition-colors whitespace-nowrap shrink-0">
              التطبيق
            </a>
          </nav>

          <button
            type="button"
            onClick={() => onSignIn(selectedRole)}
            disabled={isLoading}
            className="min-h-[40px] px-5 rounded-xl bg-[#1B7F52] text-white text-xs sm:text-sm font-semibold hover:bg-[#229662] disabled:opacity-60 transition-colors whitespace-nowrap shrink-0"
          >
            {isLoading ? 'جاري الدخول...' : 'دخول'}
          </button>
        </div>
      </header>

      <main id="top" className="max-w-7xl mx-auto px-4 sm:px-8 py-8 sm:py-12 space-y-16">
        {/* Hero Stage: Editorial Photography + Interactive Role Sign-In Card */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Photography Canvas */}
          <div className="lg:col-span-7 relative rounded-3xl overflow-hidden bg-[#111A15] min-h-[360px] lg:min-h-[500px] border border-[#1F3027]">
            {!failedImages.hero ? (
              <img
                src="/src/assets/images/hero_ghars_farm_1796042673971.jpg"
                alt="حقول زراعية مصرية"
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((p) => ({ ...p, hero: true }))}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-white/30">
                <Sprout className="w-20 h-20" />
              </div>
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090F0C] via-[#090F0C]/55 to-black/20 flex flex-col justify-end p-7 sm:p-10 text-white">
              <h1 className="font-display text-3xl sm:text-5xl font-extrabold leading-[1.15] [text-wrap:balance] max-w-xl text-[#F2F5F3]">
                من البذرة للحصاد، قرار أدق لكل فدان
              </h1>
              <p className="text-sm sm:text-base text-[#C7D4CC] mt-3 max-w-lg leading-relaxed">
                فحص أمراض المحاصيل بالصورة، جدولة الري، والإنذار المبكر بالذكاء الاصطناعي في منصة واحدة.
              </p>
            </div>
          </div>

          {/* Interactive Role-Aware Auth Panel */}
          <div className="lg:col-span-5 bg-[#111A15] border border-[#1F3027] rounded-3xl p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="space-y-1">
                <h2 className="font-display text-xl font-bold text-[#F2F5F3]">
                  بوابة الدخول
                </h2>
                <p className="text-xs text-[#7D9185]">
                  اختر صفتك لمعرفة طريقة التحقق والدخول المباشر
                </p>
              </div>

              {/* 4 Stakeholder Selector */}
              <div className="grid grid-cols-2 gap-2.5">
                {(['farmer', 'engineer', 'authority', 'admin'] as UserRole[]).map((role) => {
                  const item = PORTAL_META[role];
                  const active = selectedRole === role;
                  return (
                    <button
                      key={role}
                      type="button"
                      onClick={() => setSelectedRole(role)}
                      className={`min-h-[48px] px-3.5 py-2.5 rounded-2xl border text-xs font-semibold flex items-center gap-2 transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-[#1B7F52] border-[#229662] text-white'
                          : 'bg-[#16221C] border-[#1F3027] text-[#B2C2B8] hover:bg-[#1C2B23] hover:text-[#F2F5F3]'
                      }`}
                    >
                      {item.icon}
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Verification Explanation */}
              <div className="p-4 rounded-2xl bg-[#16221C] border border-[#1F3027] space-y-1.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[#4ADE80]">
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>كيف يتعرف غرس على حساب {activePortal.label}؟</span>
                </div>
                <p className="text-xs text-[#B2C2B8] leading-relaxed">
                  {activePortal.howVerified}
                </p>
              </div>

              {authError && (
                <div className="p-3 rounded-xl bg-[#2D1416] border border-[#5C2429] text-xs text-[#F87171]">
                  {authError}
                </div>
              )}
            </div>

            <div className="space-y-3 pt-2 border-t border-[#1F3027]">
              <button
                type="button"
                onClick={() => onSignIn(selectedRole)}
                disabled={isLoading}
                className="w-full min-h-[50px] px-6 rounded-2xl bg-[#1B7F52] text-white text-sm font-semibold hover:bg-[#229662] disabled:opacity-60 transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <span>{isLoading ? 'جاري التحقق...' : activePortal.ctaText}</span>
                <ArrowLeft className="w-4 h-4 shrink-0" />
              </button>

              <div className="flex items-center justify-between gap-2 text-[11px] text-[#7D9185]">
                <span>ويب · iPhone · Android</span>
                <PWAInstallButton variant="subtle" />
              </div>
            </div>
          </div>
        </section>

        {/* Visual Showcase Bento */}
        <section id="showcase" className="grid grid-cols-1 md:grid-cols-12 gap-5">
          <div className="md:col-span-6 relative rounded-3xl overflow-hidden border border-[#1F3027] aspect-[16/10] bg-[#111A15] group">
            {!failedImages.c1 && (
              <img
                src="/src/assets/images/crop_tomato_leaf_1796042674649.jpg"
                alt="تشخيص أمراض الأوراق"
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((p) => ({ ...p, c1: true }))}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090F0C] via-[#090F0C]/45 to-transparent flex flex-col justify-end p-6 text-white">
              <h2 className="font-display text-xl font-bold text-[#F2F5F3]">فحص فوري لأمراض الأوراق</h2>
              <p className="text-xs text-[#C7D4CC] mt-1">مع مقارنة صور المتابعة وإحالة الحالات الدقيقة للمهندس</p>
            </div>
          </div>

          <div className="md:col-span-3 relative rounded-3xl overflow-hidden border border-[#1F3027] aspect-[4/3] md:aspect-auto bg-[#111A15] group">
            {!failedImages.c2 && (
              <img
                src="/src/assets/images/crop_wheat_field_1796042675047.jpg"
                alt="جدولة الري والحصاد"
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((p) => ({ ...p, c2: true }))}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090F0C] via-[#090F0C]/45 to-transparent flex flex-col justify-end p-5 text-white">
              <h2 className="font-display text-lg font-bold text-[#F2F5F3]">ري ذكي وتوقع حصاد</h2>
              <p className="text-xs text-[#C7D4CC] mt-1">تحليل الرطوبة والطقس والتكلفة</p>
            </div>
          </div>

          <div className="md:col-span-3 relative rounded-3xl overflow-hidden border border-[#1F3027] aspect-[4/3] md:aspect-auto bg-[#111A15] group">
            {!failedImages.c3 && (
              <img
                src="/src/assets/images/crop_cotton_field_1796042674983.jpg"
                alt="إنذار مبكر للمناطق"
                referrerPolicy="no-referrer"
                onError={() => setFailedImages((p) => ({ ...p, c3: true }))}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
              />
            )}
            <div className="absolute inset-0 bg-gradient-to-t from-[#090F0C] via-[#090F0C]/45 to-transparent flex flex-col justify-end p-5 text-white">
              <h2 className="font-display text-lg font-bold text-[#F2F5F3]">رصد وبائي</h2>
              <p className="text-xs text-[#C7D4CC] mt-1">كشف الشذوذ وتقارير مجمعة</p>
            </div>
          </div>
        </section>

        {/* Access Flow Explanation */}
        <section id="access" className="bg-[#111A15] border border-[#1F3027] rounded-3xl p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-[#F2F5F3]">
              كيف يفصل غرس بين المزارع والمهندس والجهة الرقابية؟
            </h2>
            <span className="text-xs text-[#7D9185]">صلاحيات معزولة بالكامل لكل حساب</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-[#1F3027]">
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#E09F3E] tabular-nums">01</div>
              <h3 className="font-bold text-sm text-[#F2F5F3]">دخول المزارع الفوري</h3>
              <p className="text-xs text-[#B2C2B8] leading-relaxed">
                أي حساب جوجل جديد يسجل مباشرة كمزارع، وتفتح له مزارعه وفحوصاته واستشاراته فقط.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#E09F3E] tabular-nums">02</div>
              <h3 className="font-bold text-sm text-[#F2F5F3]">اعتماد المهندس والجهة الرقابية</h3>
              <p className="text-xs text-[#B2C2B8] leading-relaxed">
                يضيف مدير النظام البريد الإلكتروني للمهندس أو الجهة الرقابية من لوحة الإدارة؛ وبمجرد دخوله يفتح له نظامه الخاص.
              </p>
            </div>
            <div className="space-y-1.5">
              <div className="text-xs font-bold text-[#E09F3E] tabular-nums">03</div>
              <h3 className="font-bold text-sm text-[#F2F5F3]">حماية وخصوصية البيانات</h3>
              <p className="text-xs text-[#B2C2B8] leading-relaxed">
                المهندس يراجع الاستشارات، والجهة الرقابية ترى إحصائيات المناطق مجهولة الهوية فقط.
              </p>
            </div>
          </div>
        </section>

        {/* Install Bar */}
        <section
          id="app"
          className="bg-[#111A15] border border-[#2B4035] text-[#F2F5F3] rounded-3xl p-6 sm:p-8 flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <h2 className="font-display text-lg font-bold">ثبّت غرس كتطبيق على جهازك</h2>
            <p className="text-xs text-[#B2C2B8] mt-1">يعمل على اللابتوب وiPhone وAndroid مع مزامنة أوفلاين</p>
          </div>
          <PWAInstallButton variant="primary" />
        </section>
      </main>

      <footer className="border-t border-[#1F3027] bg-[#0D1511] py-5 px-4 text-center text-xs text-[#7D9185]">
        غرس · نظام الزراعة الذكية
      </footer>
    </div>
  );
};
