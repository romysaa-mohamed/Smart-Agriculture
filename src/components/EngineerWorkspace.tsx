import React, { useMemo, useState } from 'react';
import { doc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { Stethoscope, ShieldAlert, CheckCircle2, MapPin, X, FileDown, Sparkles, Loader2 } from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  SEVERITY_LABELS,
  type ConsultationTicket,
  type DiseaseDiagnosis,
  type OutbreakAlert,
  type UserProfile,
} from '../types/ghars';

interface EngineerWorkspaceProps {
  profile: UserProfile;
  consultations: ConsultationTicket[];
  diagnoses: DiseaseDiagnosis[];
  outbreakAlerts: OutbreakAlert[];
}

const PRIORITY_ORDER: Record<ConsultationTicket['priority'], number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
};

const PRIORITY_LABELS: Record<ConsultationTicket['priority'], string> = {
  critical: 'حرجة',
  high: 'عالية',
  medium: 'متوسطة',
  low: 'عادية',
};

type EngTab = 'tickets' | 'alerts' | 'map';

export const EngineerWorkspace: React.FC<EngineerWorkspaceProps> = ({
  profile,
  consultations,
  diagnoses,
  outbreakAlerts,
}) => {
  const [tab, setTab] = useState<EngTab>('tickets');
  const [activeTicket, setActiveTicket] = useState<ConsultationTicket | null>(null);
  const [recommendation, setRecommendation] = useState('');
  const [requestInfoNote, setRequestInfoNote] = useState('');
  const [correctedDisease, setCorrectedDisease] = useState('');
  const [alertNotes, setAlertNotes] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const [anomalyLoading, setAnomalyLoading] = useState(false);
  const [anomalyBrief, setAnomalyBrief] = useState<string | null>(null);
  const [aiAnomalies, setAiAnomalies] = useState<
    Array<{
      region: string;
      cropName: string;
      diseaseName: string;
      caseCount: number;
      severity: 'medium' | 'high' | 'critical';
      confidencePct: number;
      evidenceSummaryAr: string;
      draftedGuidanceAr: string;
    }>
  >([]);
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    progressionStatus: string;
    statusLabelAr: string;
    comparisonSummaryAr: string;
    nextStepsAr: string;
  } | null>(null);

  const sortedTickets = useMemo(() => {
    return [...consultations].sort((a, b) => {
      if (a.status === 'closed' && b.status !== 'closed') return 1;
      if (b.status === 'closed' && a.status !== 'closed') return -1;
      return PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority];
    });
  }, [consultations]);

  const draftAlerts = useMemo(
    () => outbreakAlerts.filter((a) => a.status === 'draft' || a.status === 'revision_requested'),
    [outbreakAlerts]
  );

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleRequestMoreImages = async () => {
    if (!activeTicket || !requestInfoNote.trim()) return;
    try {
      await updateDoc(doc(db, 'consultations', activeTicket.id), {
        status: 'awaiting_farmer',
        requestedInfoNote: requestInfoNote.trim().slice(0, 750),
        assignedEngineerId: profile.uid,
        updatedAt: serverTimestamp(),
      });
      if (activeTicket.diagnosisId) {
        await updateDoc(doc(db, 'diagnoses', activeTicket.diagnosisId), {
          engineerStatus: 'more_info',
          reviewedBy: profile.uid,
          updatedAt: serverTimestamp(),
        });
      }
      const notifId = `notif_${Date.now()}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        targetUserId: activeTicket.ownerId,
        targetRegion: activeTicket.region,
        type: 'consultation',
        title: `طلب صور إضافية — ${activeTicket.cropName}`,
        message: requestInfoNote.trim().slice(0, 500),
        read: false,
        createdAt: serverTimestamp(),
      });
      setRequestInfoNote('');
      setActiveTicket(null);
      notify('تم إرسال الطلب للمزارع.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `consultations/${activeTicket.id}`);
    }
  };

  const handleSubmitAdvice = async (closeAfter: boolean) => {
    if (!activeTicket || !recommendation.trim()) return;
    try {
      await updateDoc(doc(db, 'consultations', activeTicket.id), {
        status: closeAfter ? 'closed' : 'answered',
        engineerRecommendation: recommendation.trim().slice(0, 1400),
        assignedEngineerId: profile.uid,
        updatedAt: serverTimestamp(),
      });
      if (activeTicket.diagnosisId) {
        const updateDiag: Record<string, unknown> = {
          engineerStatus: correctedDisease.trim() ? 'corrected' : 'confirmed',
          engineerNotes: recommendation.trim().slice(0, 1400),
          reviewedBy: profile.uid,
          updatedAt: serverTimestamp(),
        };
        if (correctedDisease.trim()) {
          updateDiag.diseaseName = correctedDisease.trim().slice(0, 120);
        }
        await updateDoc(doc(db, 'diagnoses', activeTicket.diagnosisId), updateDiag);
      }
      const notifId = `notif_${Date.now()}`;
      await setDoc(doc(db, 'notifications', notifId), {
        id: notifId,
        targetUserId: activeTicket.ownerId,
        targetRegion: activeTicket.region,
        type: 'consultation',
        title: `توصية المهندس — ${activeTicket.cropName}`,
        message: recommendation.trim().slice(0, 500),
        read: false,
        createdAt: serverTimestamp(),
      });
      setRecommendation('');
      setCorrectedDisease('');
      setActiveTicket(null);
      notify('تم إرسال التوصية.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `consultations/${activeTicket.id}`);
    }
  };

  const handleReviewAlert = async (alert: OutbreakAlert, action: 'engineer_confirmed' | 'rejected') => {
    try {
      await updateDoc(doc(db, 'outbreakAlerts', alert.id), {
        status: action,
        engineerNotes: (alertNotes[alert.id] || '').trim().slice(0, 1100),
        reviewedByEngineer: profile.uid,
        updatedAt: serverTimestamp(),
      });
      notify(action === 'engineer_confirmed' ? 'تمت الإحالة للجهة الرقابية.' : 'تم رفض المسودة.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `outbreakAlerts/${alert.id}`);
    }
  };

  const handleRunAnomalyScan = async () => {
    const clusterMap: Record<
      string,
      { region: string; cropName: string; diseaseName: string; caseCount: number; severeCount: number }
    > = {};
    for (const d of diagnoses) {
      if (d.severity === 'none') continue;
      const key = `${d.region}__${d.cropName}__${d.diseaseName}`;
      if (!clusterMap[key]) {
        clusterMap[key] = {
          region: d.region,
          cropName: d.cropName,
          diseaseName: d.diseaseName,
          caseCount: 0,
          severeCount: 0,
        };
      }
      clusterMap[key].caseCount += 1;
      if (d.severity === 'high' || d.severity === 'critical') {
        clusterMap[key].severeCount += 1;
      }
    }
    const clusters = Object.values(clusterMap);
    if (clusters.length === 0) {
      notify('لا توجد بلاغات أمراض مسجلة للتحليل حالياً.');
      return;
    }

    setAnomalyLoading(true);
    try {
      const res = await fetch('/api/anomaly-detect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clusters }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحليل الشذوذ الوبائي.');
      setAnomalyBrief(data.executiveBriefAr || null);
      setAiAnomalies(Array.isArray(data.anomalies) ? data.anomalies : []);
      notify('تم تحليل البؤر المرضية بالذكاء الاصطناعي.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر تشغيل التحليل الذكي.');
    } finally {
      setAnomalyLoading(false);
    }
  };

  const handleCreateAlertFromAnomaly = async (anom: (typeof aiAnomalies)[number]) => {
    const alertId = `alert_${Date.now()}`;
    try {
      await setDoc(doc(db, 'outbreakAlerts', alertId), {
        id: alertId,
        region: (anom.region || 'الدلتا').slice(0, 80),
        cropName: (anom.cropName || 'محصول').slice(0, 80),
        diseaseName: (anom.diseaseName || 'إصابة محتملة').slice(0, 120),
        caseCount: Math.max(1, Math.round(anom.caseCount)),
        severity: anom.severity === 'critical' ? 'critical' : 'high',
        status: 'draft',
        evidenceSummary: (anom.evidenceSummaryAr || 'رصد تجمع مرضي غير معتاد.').slice(0, 1400),
        createdBy: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await updateDoc(doc(db, 'outbreakAlerts', alertId), {
        status: 'engineer_confirmed',
        engineerNotes: (anom.draftedGuidanceAr || '').slice(0, 1100),
        reviewedByEngineer: profile.uid,
        updatedAt: serverTimestamp(),
      });
      notify('تم إنشاء الإنذار وإحالته للجهة الرقابية.');
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `outbreakAlerts/${alertId}`);
    }
  };

  const handleCompareTicketImages = async (prevImg: string, currImg: string, ticket: ConsultationTicket) => {
    setCompareLoading(true);
    setCompareResult(null);
    try {
      const res = await fetch('/api/diagnose-compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousImageBase64: prevImg,
          currentImageBase64: currImg,
          cropName: ticket.cropName,
          previousDiseaseName: ticket.aiSummary || 'حالة مسجلة',
          region: ticket.region,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر المقارنة.');
      setCompareResult(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'تعذر مقارنة الصورتين.');
    } finally {
      setCompareLoading(false);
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
          <div className="text-xs font-medium text-[#7D9185]">تذاكر مفتوحة</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-1.5">
            {sortedTickets.filter((t) => t.status === 'open').length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">إنذارات للمراجعة</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#E09F3E] tabular-nums mt-1.5">
            {draftAlerts.length}
          </div>
        </div>
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5">
          <div className="text-xs font-medium text-[#7D9185]">حالات الفحص</div>
          <div className="text-2xl sm:text-3xl font-extrabold font-display text-[#4ADE80] tabular-nums mt-1.5">
            {diagnoses.length}
          </div>
        </div>
      </div>

      {/* Segmented Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#111A15] rounded-xl w-fit border border-[#1F3027]">
        <button
          type="button"
          onClick={() => setTab('tickets')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            tab === 'tickets' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <Stethoscope className="w-4 h-4" />
          الاستشارات ({sortedTickets.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('alerts')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            tab === 'alerts' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <ShieldAlert className="w-4 h-4" />
          مسودات الإنذار ({draftAlerts.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('map')}
          className={`min-h-[42px] px-4 rounded-lg text-xs font-bold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors ${
            tab === 'map' ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
          }`}
        >
          <MapPin className="w-4 h-4" />
          خريطة الأمراض
        </button>
      </div>

      {/* Tickets Tab */}
      {tab === 'tickets' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {sortedTickets.length === 0 ? (
            <div className="md:col-span-2 bg-[#111A15] border border-[#1F3027] rounded-2xl p-10 text-center text-sm text-[#7D9185]">
              لا توجد تذاكر حالياً.
            </div>
          ) : (
            sortedTickets.map((ticket) => {
              const linkedDiag = diagnoses.find((d) => d.id === ticket.diagnosisId);
              const img = ticket.followUpImageDataUrl || linkedDiag?.imageThumbDataUrl;
              return (
                <div key={ticket.id} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex gap-3.5 min-w-0">
                      {img && (
                        <img
                          src={img}
                          alt={ticket.cropName}
                          className="w-16 h-16 rounded-xl object-cover shrink-0 border border-[#2B4035]"
                        />
                      )}
                      <div className="min-w-0">
                        <div className="text-xs text-[#7D9185]">
                          <span
                            className={
                              ticket.priority === 'critical'
                                ? 'text-[#F87171] font-bold'
                                : ticket.priority === 'high'
                                ? 'text-[#E09F3E] font-bold'
                                : 'font-semibold text-[#4ADE80]'
                            }
                          >
                            {PRIORITY_LABELS[ticket.priority]}
                          </span>
                          {' · '}
                          {ticket.region}
                        </div>
                        <h3 className="font-bold font-display text-[#F2F5F3] text-base truncate mt-0.5">
                          {ticket.cropName}
                        </h3>
                        <p className="text-xs text-[#B2C2B8] line-clamp-2 mt-1 leading-relaxed">
                          {ticket.description}
                        </p>
                      </div>
                    </div>
                    {ticket.status !== 'closed' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCompareResult(null);
                          setActiveTicket(ticket);
                        }}
                        className="min-h-[40px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] shrink-0 whitespace-nowrap transition-colors"
                      >
                        مراجعة
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Draft Alerts Tab */}
      {tab === 'alerts' && (
        <div className="space-y-4">
          <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-bold font-display text-[#F2F5F3] text-base flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#E09F3E]" />
                  اكتشاف الشذوذ والإنذار المبكر بالذكاء الاصطناعي
                </h2>
                <p className="text-xs text-[#7D9185] mt-0.5">
                  تحليل تجمعات الإصابات عبر المناطق لاكتشاف أي تفشٍ مبكر غير معتاد قبل انتشاره.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunAnomalyScan}
                disabled={anomalyLoading}
                className="min-h-[42px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                {anomalyLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4 text-[#F5B74F]" />}
                {anomalyLoading ? 'جاري التحليل...' : 'فحص البؤر بالذكاء الاصطناعي'}
              </button>
            </div>

            {anomalyBrief && (
              <div className="p-3.5 rounded-xl bg-[#132B1E] border border-[#214D35] text-xs text-[#D1E7DA] leading-relaxed">
                {anomalyBrief}
              </div>
            )}

            {aiAnomalies.length > 0 && (
              <div className="space-y-2.5 pt-1">
                {aiAnomalies.map((anom, idx) => (
                  <div key={`${anom.region}_${anom.cropName}_${idx}`} className="p-4 rounded-xl border border-[#4F3B17] bg-[#291F0D] space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-[#F2F5F3]">
                        {anom.diseaseName} · {anom.cropName} ({anom.region})
                      </span>
                      <span className="text-xs font-bold text-[#F5B74F] tabular-nums">
                        {anom.caseCount} حالات · ثقة {anom.confidencePct}%
                      </span>
                    </div>
                    <p className="text-xs text-[#E5D5B5] leading-relaxed">{anom.evidenceSummaryAr}</p>
                    <p className="text-xs text-[#4ADE80] font-medium">التوجيه المقترح: {anom.draftedGuidanceAr}</p>
                    <button
                      type="button"
                      onClick={() => handleCreateAlertFromAnomaly(anom)}
                      className="min-h-[38px] px-3.5 rounded-lg bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] transition-colors"
                    >
                      اعتماد وإحالة للجهة الرقابية
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {draftAlerts.length === 0 ? (
            <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-10 text-center text-sm text-[#7D9185]">
              لا توجد مسودات إنذار حالياً.
            </div>
          ) : (
            draftAlerts.map((alert) => (
              <div key={alert.id} className="bg-[#111A15] border border-[#4F3B17] rounded-2xl p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold font-display text-[#F2F5F3] text-base">
                    {alert.diseaseName} · {alert.cropName} ({alert.region})
                  </span>
                  <span className="text-xs font-bold text-[#E09F3E] tabular-nums whitespace-nowrap">
                    {alert.caseCount} حالات
                  </span>
                </div>
                <p className="text-xs text-[#B2C2B8] leading-relaxed">{alert.evidenceSummary}</p>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={alertNotes[alert.id] || ''}
                    onChange={(e) => setAlertNotes((p) => ({ ...p, [alert.id]: e.target.value }))}
                    placeholder="ملاحظة فنية..."
                    className="flex-1 min-w-[200px] min-h-[42px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-xs text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
                  />
                  <button
                    type="button"
                    onClick={() => handleReviewAlert(alert, 'engineer_confirmed')}
                    className="min-h-[42px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] whitespace-nowrap shrink-0 transition-colors"
                  >
                    تأكيد وإحالة
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewAlert(alert, 'rejected')}
                    className="min-h-[42px] px-4 rounded-xl border border-[#5C2429] bg-[#2D1416] text-[#F87171] text-xs font-bold hover:bg-[#3B191C] whitespace-nowrap shrink-0 transition-colors"
                  >
                    رفض
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* Disease Map Table */}
      {tab === 'map' && (
        <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-4 overflow-x-auto">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-bold font-display text-[#F2F5F3] text-base">خريطة الحالات والأمراض</h2>
            {diagnoses.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const headers = ['المنطقة', 'المحصول', 'التشخيص', 'الخطورة', 'الثقة %'];
                  const rows = diagnoses.map((d) => [
                    d.region,
                    d.cropName,
                    d.diseaseName,
                    SEVERITY_LABELS[d.severity],
                    String(d.confidence),
                  ]);
                  const csv =
                    '\uFEFF' +
                    [headers, ...rows]
                      .map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
                      .join('\n');
                  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `ghars_diseases_report_${new Date().toISOString().slice(0, 10)}.csv`;
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#4ADE80] text-xs font-bold hover:bg-[#1F3027] whitespace-nowrap transition-colors"
              >
                <FileDown className="w-4 h-4" />
                تصدير CSV
              </button>
            )}
          </div>
          <table className="w-full text-sm text-right">
            <thead className="text-xs text-[#7D9185] border-b border-[#1F3027]">
              <tr>
                <th className="py-2.5 font-semibold">المنطقة</th>
                <th className="py-2.5 font-semibold">المحصول</th>
                <th className="py-2.5 font-semibold">التشخيص</th>
                <th className="py-2.5 font-semibold">الخطورة</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#1F3027]">
              {diagnoses.slice(0, 15).map((d) => (
                <tr key={d.id}>
                  <td className="py-3 text-[#B2C2B8] text-xs">{d.region}</td>
                  <td className="py-3 font-semibold text-[#F2F5F3]">{d.cropName}</td>
                  <td className="py-3 text-[#B2C2B8] text-xs">{d.diseaseName}</td>
                  <td className="py-3 text-xs font-semibold text-[#4ADE80]">{SEVERITY_LABELS[d.severity]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Ticket Review Modal */}
      {activeTicket && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <div className="w-full max-w-lg bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">مراجعة: {activeTicket.cropName}</h3>
              <button
                type="button"
                onClick={() => setActiveTicket(null)}
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-[#B2C2B8] bg-[#16221C] border border-[#2B4035] p-3.5 rounded-xl leading-relaxed">
              {activeTicket.description}
            </p>
            {activeTicket.aiSummary && (
              <p className="text-xs text-[#D1E7DA] bg-[#132B1E] border border-[#214D35] p-3.5 rounded-xl font-medium">
                {activeTicket.aiSummary}
              </p>
            )}

            {(() => {
              const linked = diagnoses.find((d) => d.id === activeTicket.diagnosisId);
              if (
                linked?.imageThumbDataUrl &&
                activeTicket.followUpImageDataUrl &&
                linked.imageThumbDataUrl !== activeTicket.followUpImageDataUrl
              ) {
                return (
                  <div className="p-3.5 rounded-xl bg-[#16221C] border border-[#2B4035] space-y-2.5">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <div className="text-[11px] text-[#7D9185] mb-1">الصورة السابقة</div>
                        <img src={linked.imageThumbDataUrl} alt="السابقة" className="w-full h-24 object-cover rounded-lg border border-[#2B4035]" />
                      </div>
                      <div>
                        <div className="text-[11px] text-[#7D9185] mb-1">صورة المتابعة</div>
                        <img src={activeTicket.followUpImageDataUrl} alt="المتابعة" className="w-full h-24 object-cover rounded-lg border border-[#2B4035]" />
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={compareLoading}
                      onClick={() =>
                        handleCompareTicketImages(linked.imageThumbDataUrl!, activeTicket.followUpImageDataUrl!, activeTicket)
                      }
                      className="w-full min-h-[38px] px-3 rounded-lg border border-[#2B4035] bg-[#111A15] text-[#F2F5F3] text-xs font-bold hover:bg-[#1F3027] flex items-center justify-center gap-1.5 transition-colors"
                    >
                      {compareLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#E09F3E]" />}
                      {compareLoading ? 'جاري مقارنة الصورتين...' : 'مقارنة تطور الحالة بالذكاء الاصطناعي'}
                    </button>
                    {compareResult && (
                      <div className="p-3 rounded-lg bg-[#132B1E] border border-[#214D35] text-xs space-y-1">
                        <div className="font-bold text-[#4ADE80]">{compareResult.statusLabelAr}</div>
                        <p className="text-[#F2F5F3]">{compareResult.comparisonSummaryAr}</p>
                        <p className="text-[#D1E7DA] font-medium">{compareResult.nextStepsAr}</p>
                      </div>
                    )}
                  </div>
                );
              }
              return null;
            })()}

            <div className="space-y-2.5">
              <input
                type="text"
                value={correctedDisease}
                onChange={(e) => setCorrectedDisease(e.target.value)}
                placeholder="تصحيح المرض (اختياري)"
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              />
              <textarea
                rows={3}
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                placeholder="التوصية العلاجية والإرشادات..."
                className="w-full p-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              />
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSubmitAdvice(false)}
                  className="flex-1 min-h-[46px] rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] whitespace-nowrap transition-colors"
                >
                  إرسال التوصية
                </button>
                <button
                  type="button"
                  onClick={() => handleSubmitAdvice(true)}
                  className="flex-1 min-h-[46px] rounded-xl border border-[#2B4035] bg-[#16221C] text-[#4ADE80] text-xs font-bold hover:bg-[#1F3027] whitespace-nowrap transition-colors"
                >
                  إرسال وإغلاق
                </button>
              </div>
            </div>

            <div className="pt-3.5 border-t border-[#1F3027] space-y-2.5">
              <input
                type="text"
                value={requestInfoNote}
                onChange={(e) => setRequestInfoNote(e.target.value)}
                placeholder="طلب صور أو معلومات إضافية من المزارع..."
                className="w-full min-h-[44px] px-3.5 rounded-xl border border-[#4F3B17] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
              />
              <button
                type="button"
                onClick={handleRequestMoreImages}
                className="w-full min-h-[44px] rounded-xl bg-[#E09F3E] text-[#090F0C] text-xs font-bold hover:bg-[#F5B74F] whitespace-nowrap transition-colors"
              >
                طلب صور إضافية
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
