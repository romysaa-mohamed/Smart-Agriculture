import React, { useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { Users, Sprout, Activity, CheckCircle2, Plus, Trash2, UserPlus } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_CROPS,
  EGYPT_REGIONS,
  ROLE_LABELS,
  SEASON_LABELS,
  emailToInviteId,
  type ActivityLog,
  type CropCatalogItem,
  type CropSeason,
  type RoleInvite,
  type UserProfile,
  type UserRole,
} from '../types/ghars';

interface AdminWorkspaceProps {
  profile: UserProfile;
  users: UserProfile[];
  roleInvites: RoleInvite[];
  cropsCatalog: CropCatalogItem[];
  activityLogs: ActivityLog[];
  totalDiagnosesCount: number;
  totalAlertsCount: number;
}

type AdminTab = 'users' | 'crops' | 'logs';

export const AdminWorkspace: React.FC<AdminWorkspaceProps> = ({
  profile,
  users,
  roleInvites,
  cropsCatalog,
  activityLogs,
  totalDiagnosesCount,
  totalAlertsCount,
}) => {
  const [tab, setTab] = useState<AdminTab>('users');
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteName, setInviteName] = useState('');
  const [inviteRegion, setInviteRegion] = useState(EGYPT_REGIONS[0]);
  const [inviteRole, setInviteRole] = useState<UserRole>('engineer');

  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [season, setSeason] = useState<CropSeason>('winter');
  const [growthDays, setGrowthDays] = useState('120');
  const [waterNeedMm, setWaterNeedMm] = useState('500');
  const [moistureMin, setMoistureMin] = useState('45');
  const [moistureMax, setMoistureMax] = useState('70');
  const [guidelinesAr, setGuidelinesAr] = useState('');
  const [toast, setToast] = useState<string | null>(null);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleRoleChange = async (user: UserProfile, newRole: UserRole) => {
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        role: newRole,
        updatedAt: serverTimestamp(),
      });
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'activityLogs', logId), {
        id: logId,
        actorId: profile.uid,
        actorRole: profile.role,
        action: 'تحديث صلاحية مستخدم',
        targetCollection: 'users',
        details: `${user.displayName} -> ${ROLE_LABELS[newRole]}`,
        createdAt: serverTimestamp(),
      });
      showToast(`تم تعيين ${user.displayName}: ${ROLE_LABELS[newRole]}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = inviteEmail.trim().toLowerCase();
    if (!email || !inviteName.trim()) return;
    const id = emailToInviteId(email);
    try {
      await setDoc(doc(db, 'roleInvites', id), {
        id,
        email,
        displayName: inviteName.trim().slice(0, 100),
        region: inviteRegion,
        role: inviteRole,
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      const logId = `log_${Date.now()}`;
      await setDoc(doc(db, 'activityLogs', logId), {
        id: logId,
        actorId: profile.uid,
        actorRole: profile.role,
        action: 'تعيين صلاحية مسبقة',
        targetCollection: 'roleInvites',
        details: `${email} -> ${ROLE_LABELS[inviteRole]}`,
        createdAt: serverTimestamp(),
      });
      setInviteEmail('');
      setInviteName('');
      showToast(`تم تجهيز حساب ${ROLE_LABELS[inviteRole]} للبريد ${email}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `roleInvites/${id}`);
    }
  };

  const handleDeleteInvite = async (inviteId: string) => {
    try {
      await deleteDoc(doc(db, 'roleInvites', inviteId));
      showToast('تم إلغاء التعيين المسبق.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `roleInvites/${inviteId}`);
    }
  };

  const handleSeedDefaultCrops = async () => {
    try {
      for (const crop of DEFAULT_CROPS) {
        await setDoc(
          doc(db, 'cropsCatalog', crop.id),
          {
            ...crop,
            updatedBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: true }
        );
      }
      showToast('تم تحميل المحاصيل الأساسية.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'cropsCatalog');
    }
  };

  const handleAddCrop = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameAr.trim() || !nameEn.trim()) return;
    const id = `crop_${Date.now()}`;
    try {
      await setDoc(doc(db, 'cropsCatalog', id), {
        id,
        nameAr: nameAr.trim().slice(0, 80),
        nameEn: nameEn.trim().slice(0, 80),
        season,
        growthDays: Math.max(10, Math.min(3650, parseInt(growthDays, 10) || 120)),
        waterNeedMm: Math.max(0, Number(waterNeedMm) || 500),
        optimalMoistureMin: Math.max(0, Math.min(90, Number(moistureMin) || 45)),
        optimalMoistureMax: Math.max(10, Math.min(100, Number(moistureMax) || 70)),
        guidelinesAr: guidelinesAr.trim().slice(0, 1400),
        updatedBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setNameAr('');
      setNameEn('');
      setGuidelinesAr('');
      showToast('تمت إضافة المحصول.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `cropsCatalog/${id}`);
    }
  };

  return (
    <div className="space-y-6">
      {toast && (
        <div className="p-3.5 rounded-xl bg-[#132B1E] border border-[#214D35] text-xs sm:text-sm text-[#D1E7DA] flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
          <span>{toast}</span>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">المستخدمون</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-1.5">
            {users.length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">المحاصيل المسجلة</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#4ADE80] tabular-nums mt-1.5">
            {cropsCatalog.length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">إجمالي الفحوصات</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-1.5">
            {totalDiagnosesCount}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">إنذارات التفشي</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#E09F3E] tabular-nums mt-1.5">
            {totalAlertsCount}
          </div>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111A15] rounded-xl w-fit border border-[#1F3027]">
        <button
          type="button"
          onClick={() => setTab('users')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            tab === 'users' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <Users className="w-4 h-4" />
          الحسابات والصلاحيات
        </button>
        <button
          type="button"
          onClick={() => setTab('crops')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            tab === 'crops' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <Sprout className="w-4 h-4" />
          المحاصيل والإرشادات
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
            tab === 'logs' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <Activity className="w-4 h-4" />
          سجلات النظام
        </button>
      </div>

      {tab === 'users' && (
        <div className="space-y-6">
          {/* Pre-assign Engineer / Authority by Email (AD-01 A4) */}
          <form onSubmit={handleCreateInvite} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
                <UserPlus className="w-4 h-4 text-[#4ADE80]" />
                <h2>تعيين حساب مهندس زراعي أو جهة رقابية</h2>
              </div>
              <p className="text-xs text-[#7D9185]">
                سجّل بريد Gmail الخاص بالمهندس أو الجهة الرقابية هنا، وسيتم التعرف على صلاحيته تلقائياً بمجرد دخوله بحساب جوجل.
              </p>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-3">
              <input
                type="email"
                required
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="البريد الإلكتروني (Gmail)"
                className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              />
              <input
                type="text"
                required
                value={inviteName}
                onChange={(e) => setInviteName(e.target.value)}
                placeholder="الاسم"
                className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              />
              <select
                value={inviteRegion}
                onChange={(e) => setInviteRegion(e.target.value)}
                className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              >
                {EGYPT_REGIONS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as UserRole)}
                className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              >
                <option value="engineer">مهندس زراعي</option>
                <option value="authority">جهة زراعية رقابية</option>
                <option value="admin">مدير النظام</option>
              </select>
              <button
                type="submit"
                className="min-h-[46px] px-4 rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] whitespace-nowrap transition-colors"
              >
                حفظ الصلاحية
              </button>
            </div>

            {roleInvites.length > 0 && (
              <div className="pt-3 border-t border-[#1F3027] divide-y divide-[#1F3027] text-xs">
                {roleInvites.map((inv) => (
                  <div key={inv.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-bold text-[#F2F5F3]">{inv.displayName}</span>
                      <span className="text-[#7D9185] mx-2">·</span>
                      <span className="text-[#B2C2B8]">{inv.email}</span>
                      <span className="text-[#7D9185] mx-2">·</span>
                      <span className="font-bold text-[#4ADE80]">{ROLE_LABELS[inv.role]}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteInvite(inv.id)}
                      className="text-[#F87171] hover:text-red-300 p-2 rounded-lg hover:bg-[#2D1416] transition-colors"
                      aria-label="حذف التعيين"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </form>

          {/* Existing Registered Users */}
          <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-3">
            <h2 className="font-bold font-display text-[#F2F5F3] text-base">المستخدمون المسجلون ({users.length})</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="text-xs text-[#7D9185] border-b border-[#1F3027]">
                  <tr>
                    <th className="py-2.5 font-semibold">الاسم</th>
                    <th className="py-2.5 font-semibold">البريد</th>
                    <th className="py-2.5 font-semibold">المنطقة</th>
                    <th className="py-2.5 font-semibold">الدور</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F3027]">
                  {users.map((u) => (
                    <tr key={u.uid}>
                      <td className="py-3 font-semibold text-[#F2F5F3]">{u.displayName}</td>
                      <td className="py-3 text-[#B2C2B8] text-xs">{u.email}</td>
                      <td className="py-3 text-[#B2C2B8] text-xs">{u.region}</td>
                      <td className="py-3">
                        <select
                          value={u.role}
                          onChange={(e) => handleRoleChange(u, e.target.value as UserRole)}
                          className="min-h-[38px] px-3 rounded-lg border border-[#2B4035] bg-[#16221C] text-xs font-bold text-[#F2F5F3]"
                        >
                          {Object.entries(ROLE_LABELS).map(([k, label]) => (
                            <option key={k} value={k}>
                              {label}
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'crops' && (
        <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-bold font-display text-[#F2F5F3] text-base">دليل المحاصيل ({cropsCatalog.length})</h2>
            <button
              type="button"
              onClick={handleSeedDefaultCrops}
              className="min-h-[42px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#4ADE80] text-xs font-bold hover:bg-[#1F3027] whitespace-nowrap transition-colors"
            >
              تحميل المحاصيل الافتراضية
            </button>
          </div>

          <form onSubmit={handleAddCrop} className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-[#1F3027]">
            <input
              type="text"
              required
              value={nameAr}
              onChange={(e) => setNameAr(e.target.value)}
              placeholder="الاسم بالعربية"
              className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
            />
            <input
              type="text"
              required
              value={nameEn}
              onChange={(e) => setNameEn(e.target.value)}
              placeholder="English Name"
              className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
            />
            <select
              value={season}
              onChange={(e) => setSeason(e.target.value as CropSeason)}
              className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
            >
              {Object.entries(SEASON_LABELS).map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </select>
            <input
              type="number"
              value={growthDays}
              onChange={(e) => setGrowthDays(e.target.value)}
              placeholder="أيام النمو"
              className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
            />
            <input
              type="number"
              value={waterNeedMm}
              onChange={(e) => setWaterNeedMm(e.target.value)}
              placeholder="الماء (مم)"
              className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
            />
            <div className="flex gap-2">
              <input
                type="number"
                value={moistureMin}
                onChange={(e) => setMoistureMin(e.target.value)}
                placeholder="أدنى رطوبة %"
                className="w-1/2 min-h-[46px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
              />
              <input
                type="number"
                value={moistureMax}
                onChange={(e) => setMoistureMax(e.target.value)}
                placeholder="أعلى رطوبة %"
                className="w-1/2 min-h-[46px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
              />
            </div>
            <input
              type="text"
              value={guidelinesAr}
              onChange={(e) => setGuidelinesAr(e.target.value)}
              placeholder="إرشادات زراعية مختصرة"
              className="sm:col-span-2 min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
            />
            <button
              type="submit"
              className="min-h-[46px] px-4 rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Plus className="w-4 h-4" />
              إضافة
            </button>
          </form>

          {cropsCatalog.length > 0 && (
            <div className="pt-4 border-t border-[#1F3027] overflow-x-auto">
              <table className="w-full text-sm text-right">
                <thead className="text-xs text-[#7D9185] border-b border-[#1F3027]">
                  <tr>
                    <th className="py-2 font-semibold">المحصول</th>
                    <th className="py-2 font-semibold">الموسم</th>
                    <th className="py-2 font-semibold">أيام النمو</th>
                    <th className="py-2 font-semibold">الرطوبة المثالية</th>
                    <th className="py-2 font-semibold">الإرشادات</th>
                    <th className="py-2 font-semibold text-left">حذف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#1F3027]">
                  {cropsCatalog.map((c) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-semibold text-[#F2F5F3]">{c.nameAr}</td>
                      <td className="py-2.5 text-xs text-[#B2C2B8]">{SEASON_LABELS[c.season]}</td>
                      <td className="py-2.5 text-xs text-[#B2C2B8] tabular-nums">{c.growthDays} يوم</td>
                      <td className="py-2.5 text-xs text-[#4ADE80] font-semibold tabular-nums">
                        {c.optimalMoistureMin}% - {c.optimalMoistureMax}%
                      </td>
                      <td className="py-2.5 text-xs text-[#7D9185] max-w-xs truncate">{c.guidelinesAr}</td>
                      <td className="py-2.5 text-left">
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await deleteDoc(doc(db, 'cropsCatalog', c.id));
                              showToast(`تم حذف محصول ${c.nameAr}`);
                            } catch (err) {
                              handleFirestoreError(err, OperationType.DELETE, `cropsCatalog/${c.id}`);
                            }
                          }}
                          aria-label={`حذف ${c.nameAr}`}
                          className="text-[#F87171] hover:text-red-300 p-1.5 rounded-lg hover:bg-[#2D1416] transition-colors"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {tab === 'logs' && (
        <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-3">
          <h2 className="font-bold font-display text-[#F2F5F3] text-base">سجل النشاط ({activityLogs.length})</h2>
          {activityLogs.length === 0 ? (
            <p className="text-xs text-[#7D9185]">لا توجد سجلات بعد.</p>
          ) : (
            <div className="divide-y divide-[#1F3027] text-xs">
              {activityLogs.slice(0, 20).map((log) => (
                <div key={log.id} className="py-3 flex items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#F2F5F3]">{log.action}</span>
                    <span className="text-[#7D9185] mx-2">·</span>
                    <span className="text-[#B2C2B8]">{log.details}</span>
                  </div>
                  <span className="text-[#7D9185] font-medium whitespace-nowrap">{ROLE_LABELS[log.actorRole]}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
