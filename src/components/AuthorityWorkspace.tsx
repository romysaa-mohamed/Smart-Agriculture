import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { ShieldAlert, FileDown, BarChart3, CheckCircle2, MapPin, Sparkles, Loader2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  SEVERITY_LABELS,
  type DiseaseDiagnosis,
  type OutbreakAlert,
  type UserProfile,
} from '../types/ghars';

interface AuthorityWorkspaceProps {
  profile: UserProfile;
  diagnoses: DiseaseDiagnosis[];
  outbreakAlerts: OutbreakAlert[];
}

export const AuthorityWorkspace: React.FC<AuthorityWorkspaceProps> = ({
  profile,
  diagnoses,
  outbreakAlerts,
}) => {
  const [guidanceInputs, setGuidanceInputs] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [aiBriefLoading, setAiBriefLoading] = useState(false);
  const [aiBrief, setAiBrief] = useState<string | null>(null);
  const [aiHotspots, setAiHotspots] = useState<
    Array<{ region: string; cropName: string; diseaseName: string; caseCount: number; evidenceSummaryAr: string; draftedGuidanceAr: string }>
  >([]);

  const pendingApproval = useMemo(
    () => outbreakAlerts.filter((a) => a.status === 'engineer_confirmed'),
    [outbreakAlerts]
  );

  const approvedAlerts = useMemo(
    () => outbreakAlerts.filter((a) => a.status === 'approved'),
    [outbreakAlerts]
  );

  // Anonymized Regional & Crop Aggregations (NO Farmer PII)
  const regionalStats = useMemo(() => {
    const map: Record<string, { region: string; crop: string; total: number; severe: number }> = {};
    for (const d of diagnoses) {
      if (d.severity === 'none') continue;
      const key = `${d.region}__${d.cropName}`;
      if (!map[key]) {
        map[key] = { region: d.region, crop: d.cropName, total: 0, severe: 0 };
      }
      map[key].total += 1;
      if (d.severity === 'high' || d.severity === 'critical') {
        map[key].severe += 1;
      }
    }
    return Object.values(map).sort((a, b) => b.total - a.total);
  }, [diagnoses]);

  const handleAuthorityDecision = async (
    alert: OutbreakAlert,
    status: 'approved' | 'revision_requested'
  ) => {
    const guidance = (guidanceInputs[alert.id] || '').trim();
    if (status === 'approved' && !guidance) {
      setToast('يرجى إدخال التوجيهات الرسمية قبل النشر.');
      return;
    }

    try {
      await updateDoc(doc(db, 'outbreakAlerts', alert.id), {
        status,
        authorityGuidance: guidance.slice(0, 1400),
        approvedByAuthority: profile.uid,
        updatedAt: serverTimestamp(),
      });

      if (status === 'approved') {
        const notifId = `notif_${Date.now()}`;
        await setDoc(doc(db, 'notifications', notifId), {
          id: notifId,
          targetUserId: 'ALL',
          targetRegion: alert.region,
          type: 'outbreak',
          title: `تحذير رسمي (${alert.region}): ${alert.diseaseName}`,
          message: guidance.slice(0, 550),
          read: false,
          createdAt: serverTimestamp(),
        });
      }

      setToast(status === 'approved' ? 'تم اعتماد ونشر التحذير.' : 'تمت إعادة المسودة للمهندس.');
      setTimeout(() => setToast(null), 4000);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `outbreakAlerts/${alert.id}`);
    }
  };

  const handleDownloadCsvReport = () => {
    const headers = ['المنطقة', 'المحصول', 'الحالات', 'حالات حرجة/عالية'];
    const rows = regionalStats.map((s) => [s.region, s.crop, String(s.total), String(s.severe)]);
    const csvContent =
      '\uFEFF' + [headers, ...rows].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ghars_regional_report_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleAnalyzeRegionalRiskAI = async () => {
    const clusterMap: Record<
      string,
      { region: string; cropName: string; diseaseName: string; caseCount: number; severeCount: number }
    > = {};
    for (const d of diagnoses) {
      if (d.severity === 'none') continue;
      const key = `${d.region}__${d.cropName}__${d.diseaseName}`;
      if (!clusterMap[key]) {
        clusterMap[key] = { region: d.region, cropName: d.cropName, diseaseName: d.diseaseName, caseCount: 0, severeCount: 0 };
      }
      clusterMap[key].caseCount += 1;
      if (d.severity === 'high' || d.severity === 'critical') clusterMap[key].severeCount += 1;
    }
    const clusters = Object.values(clusterMap);
    if (clusters.length === 0) {
      setToast('لا توجد بلاغات كافية للتحليل.');
      return;
    }
    setAiBriefLoading(true);
    try {
      const res = await fetch('/api/anomaly-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clusters }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر التحليل.');
      setAiBrief(data.executiveBriefAr || null);
      setAiHotspots(Array.isArray(data.anomalies) ? data.anomalies : []);
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'تعذر تشغيل التحليل الذكي.');
    } finally {
      setAiBriefLoading(false);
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
      <div className="grid grid-cols-3 gap-3.5">
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">بانتظار الاعتماد</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#E09F3E] tabular-nums mt-1.5">
            {pendingApproval.length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">تحذيرات منشورة</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#4ADE80] tabular-nums mt-1.5">
            {approvedAlerts.length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">بلاغات مجمعة</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-1.5">
            {diagnoses.filter((d) => d.severity !== 'none').length}
          </div>
        </div>
      </div>

      {/* Pending Official Approval */}
      <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
          <ShieldAlert className="w-4 h-4 text-[#F87171]" />
          <h2>اعتماد التحذيرات الرسمية</h2>
        </div>

        {pendingApproval.length === 0 ? (
          <p className="text-xs text-[#7D9185]">لا توجد إنذارات بانتظار الاعتماد.</p>
        ) : (
          <div className="space-y-3">
            {pendingApproval.map((alert) => (
              <div key={alert.id} className="p-4 rounded-xl border border-[#4F3B17] bg-[#291F0D] space-y-3">
                <div className="flex items-center justify-between text-sm gap-2">
                  <span className="font-bold font-display text-[#F2F5F3]">
                    {alert.diseaseName} · {alert.cropName} ({alert.region})
                  </span>
                  <span className="text-xs font-bold text-[#F87171] tabular-nums whitespace-nowrap">
                    {alert.caseCount} بلاغ · {SEVERITY_LABELS[alert.severity]}
                  </span>
                </div>
                <textarea
                  rows={2}
                  value={guidanceInputs[alert.id] || ''}
                  onChange={(e) => setGuidanceInputs((p) => ({ ...p, [alert.id]: e.target.value }))}
                  placeholder="التوجيهات الرسمية للمزارعين..."
                  className="w-full p-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
                />
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => handleAuthorityDecision(alert, 'approved')}
                    className="min-h-[42px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] whitespace-nowrap transition-colors"
                  >
                    اعتماد ونشر
                  </button>
                  <button
                    type="button"
                    onClick={() => handleAuthorityDecision(alert, 'revision_requested')}
                    className="min-h-[42px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#B2C2B8] text-xs font-bold hover:bg-[#1F3027] hover:text-[#F2F5F3] whitespace-nowrap transition-colors"
                  >
                    إعادة للمهندس
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Anonymized Regional Reports */}
      <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
            <BarChart3 className="w-4 h-4 text-[#4ADE80]" />
            <h2>التقارير الإقليمية المجمعة (مجهولة الهوية)</h2>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleAnalyzeRegionalRiskAI}
              disabled={aiBriefLoading || regionalStats.length === 0}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] disabled:opacity-50 whitespace-nowrap shrink-0 transition-colors"
            >
              {aiBriefLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#F5B74F]" />}
              {aiBriefLoading ? 'جاري التحليل...' : 'ملخص المخاطر (AI)'}
            </button>
            <button
              type="button"
              onClick={handleDownloadCsvReport}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#4ADE80] text-xs font-bold hover:bg-[#1F3027] whitespace-nowrap shrink-0 transition-colors"
            >
              <FileDown className="w-4 h-4" />
              تصدير CSV
            </button>
          </div>
        </div>

        {aiBrief && (
          <div className="p-4 rounded-xl bg-[#132B1E] border border-[#214D35] space-y-2 text-xs">
            <div className="font-bold text-[#4ADE80]">التحليل التنفيذي بالذكاء الاصطناعي</div>
            <p className="text-[#F2F5F3] leading-relaxed">{aiBrief}</p>
            {aiHotspots.slice(0, 3).map((h, i) => (
              <div key={i} className="pt-2 border-t border-[#214D35] text-[#B2C2B8]">
                <span className="font-bold text-[#F2F5F3]">{h.region} · {h.cropName} ({h.diseaseName}): </span>
                {h.draftedGuidanceAr}
              </div>
            ))}
          </div>
        )}

        {regionalStats.length === 0 ? (
          <p className="text-xs text-[#7D9185]">لا توجد بيانات مسجلة بعد.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-right">
              <thead className="text-xs text-[#7D9185] border-b border-[#1F3027]">
                <tr>
                  <th className="py-2.5 font-semibold">المنطقة</th>
                  <th className="py-2.5 font-semibold">المحصول</th>
                  <th className="py-2.5 font-semibold">الحالات</th>
                  <th className="py-2.5 font-semibold">حرجة/عالية</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1F3027]">
                {regionalStats.map((row) => (
                  <tr key={`${row.region}_${row.crop}`}>
                    <td className="py-3 text-[#B2C2B8] text-xs flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#7D9185]" />
                      {row.region}
                    </td>
                    <td className="py-3 font-semibold text-[#F2F5F3]">{row.crop}</td>
                    <td className="py-3 font-bold text-[#F2F5F3] tabular-nums">{row.total}</td>
                    <td className="py-3 text-[#F87171] font-bold tabular-nums">{row.severe}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
