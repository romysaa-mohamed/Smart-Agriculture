import React, { useEffect, useMemo, useState } from 'react';
import {
  doc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import {
  Sprout,
  Droplets,
  Camera,
  MessageSquare,
  Wheat,
  CloudSun,
  CheckCircle2,
  Plus,
  RefreshCw,
  Sliders,
  Upload,
  MapPin,
  Receipt,
  ShieldAlert,
  TrendingUp,
  X,
  Check,
  Clock,
  Wifi,
  WifiOff,
  Sparkles,
  Loader2,
} from 'lucide-react';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  DEFAULT_CROPS,
  EGYPT_REGIONS,
  SEASON_LABELS,
  SEVERITY_LABELS,
  type CropCatalogItem,
  type CropSeason,
  type DiseaseDiagnosis,
  type ExpenseRecord,
  type Farm,
  type FarmActivity,
  type HarvestRecord,
  type OutbreakAlert,
  type Plot,
  type ConsultationTicket,
  type UserProfile,
} from '../types/ghars';
import {
  buildCropCalendarTasks,
  calculatePlotRiskScore,
  evaluateIrrigationDecision,
  type WeatherForecastData,
} from '../lib/agronomyEngine';
import { checkAndCompressPlantImage, type ImageQualityResult } from '../lib/imageQuality';
import {
  enqueueOfflineMutation,
  readOfflineQueue,
  syncOfflineQueue,
  type OfflineQueueItem,
} from '../lib/offlineQueue';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

export type FarmerTab = 'overview' | 'farms' | 'diagnose' | 'consultations' | 'harvest';

interface FarmerWorkspaceProps {
  profile: UserProfile;
  activeTab: FarmerTab;
  setActiveTab: (tab: FarmerTab) => void;
  cropsCatalog: CropCatalogItem[];
  farms: Farm[];
  plots: Plot[];
  activities: FarmActivity[];
  expenses: ExpenseRecord[];
  diagnoses: DiseaseDiagnosis[];
  consultations: ConsultationTicket[];
  approvedAlerts: OutbreakAlert[];
  harvests: HarvestRecord[];
}

const EXPENSE_CATEGORY_LABELS: Record<ExpenseRecord['category'], string> = {
  seeds: 'تقاوي',
  fertilizer: 'أسمدة',
  irrigation: 'ري ووقود',
  labor: 'عمالة',
  equipment: 'معدات',
  other: 'أخرى',
};

const PRIORITY_LABELS: Record<ConsultationTicket['priority'], string> = {
  critical: 'حرجة',
  high: 'عالية',
  medium: 'متوسطة',
  low: 'عادية',
};

export const FarmerWorkspace: React.FC<FarmerWorkspaceProps> = ({
  profile,
  activeTab,
  setActiveTab,
  cropsCatalog,
  farms,
  plots,
  activities,
  expenses,
  diagnoses,
  consultations,
  approvedAlerts,
  harvests,
}) => {
  const isOnline = useOnlineStatus();
  const [weather, setWeather] = useState<WeatherForecastData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [queueItems, setQueueItems] = useState<OfflineQueueItem[]>(readOfflineQueue());
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  const [statusToast, setStatusToast] = useState<string | null>(null);

  // Modals
  const [showFarmModal, setShowFarmModal] = useState(false);
  const [showPlotModal, setShowPlotModal] = useState(false);
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showTicketModal, setShowTicketModal] = useState(false);
  const [showActivityModal, setShowActivityModal] = useState(false);

  // Manual Activity form
  const [actPlotId, setActPlotId] = useState('');
  const [actType, setActType] = useState<FarmActivity['type']>('fertilization');
  const [actTitle, setActTitle] = useState('');
  const [actNotes, setActNotes] = useState('');
  const [actDate, setActDate] = useState(new Date().toISOString().slice(0, 10));

  // Farm form
  const [farmName, setFarmName] = useState('');
  const [farmRegion, setFarmRegion] = useState(profile.region || EGYPT_REGIONS[0]);
  const [farmArea, setFarmArea] = useState('5');

  // Plot form
  const [plotFarmId, setPlotFarmId] = useState('');
  const [plotName, setPlotName] = useState('');
  const [plotArea, setPlotArea] = useState('2');
  const [plotCropId, setPlotCropId] = useState('wheat');
  const [customCropName, setCustomCropName] = useState('');
  const [plotSeason, setPlotSeason] = useState<CropSeason>('winter');
  const [plotPlantDate, setPlotPlantDate] = useState(new Date().toISOString().slice(0, 10));
  const [duplicateWarning, setDuplicateWarning] = useState<string | null>(null);

  // Expense form
  const [selectedPlotId, setSelectedPlotId] = useState('');
  const [expCategory, setExpCategory] = useState<ExpenseRecord['category']>('fertilizer');
  const [expItemName, setExpItemName] = useState('');
  const [expQty, setExpQty] = useState('1');
  const [expUnit, setExpUnit] = useState('كجم');
  const [expAmount, setExpAmount] = useState('');

  // Diagnosis state
  const [diagPlotId, setDiagPlotId] = useState('');
  const [diagNotes, setDiagNotes] = useState('');
  const [imgQuality, setImgQuality] = useState<ImageQualityResult | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);
  const [latestDiag, setLatestDiag] = useState<DiseaseDiagnosis | null>(null);
  const [compareBaselineId, setCompareBaselineId] = useState<string>('');
  const [compareLoading, setCompareLoading] = useState(false);
  const [compareResult, setCompareResult] = useState<{
    progressionStatus: 'improved' | 'stable' | 'worsened';
    statusLabelAr: string;
    comparisonSummaryAr: string;
    nextStepsAr: string;
  } | null>(null);

  // Per-plot AI Risk & AI Irrigation cache
  const [aiIrrigationByPlot, setAiIrrigationByPlot] = useState<
    Record<
      string,
      {
        action: 'irrigate' | 'delay';
        recommendedMm: number;
        bestTimeAr: string;
        headlineAr: string;
        reasonsAr: string[];
      }
    >
  >({});
  const [aiRiskByPlot, setAiRiskByPlot] = useState<
    Record<
      string,
      {
        level: 'low' | 'medium' | 'high';
        score: number;
        headlineAr: string;
        factorsAr: string[];
        preventiveActionsAr: string[];
      }
    >
  >({});
  const [plotAiLoading, setPlotAiLoading] = useState<Record<string, 'irrigation' | 'risk' | null>>({});

  // Consultation state
  const [ticketFilter, setTicketFilter] = useState<'all' | 'open' | 'answered'>('all');
  const [newTicketPlotId, setNewTicketPlotId] = useState('');
  const [newTicketDesc, setNewTicketDesc] = useState('');
  const [newTicketPriority, setNewTicketPriority] = useState<ConsultationTicket['priority']>('medium');
  const [followUpTicketId, setFollowUpTicketId] = useState<string | null>(null);
  const [followUpNote, setFollowUpNote] = useState('');
  const [followUpImage, setFollowUpImage] = useState<string | null>(null);

  // Harvest state
  const [harvPlotId, setHarvPlotId] = useState('');
  const [predictedYield, setPredictedYield] = useState<number | null>(null);
  const [forecastWindow, setForecastWindow] = useState<string>('');
  const [forecastConfidence, setForecastConfidence] = useState<'high' | 'low'>('low');
  const [forecastExplanation, setForecastExplanation] = useState<string>('');
  const [forecastLoading, setForecastLoading] = useState(false);
  const [actualYieldKg, setActualYieldKg] = useState('');
  const [lossKg, setLossKg] = useState('0');
  const [lossCause, setLossCause] = useState('');
  const [harvestDate, setHarvestDate] = useState(new Date().toISOString().slice(0, 10));
  const [isPartialHarvest, setIsPartialHarvest] = useState(false);

  const effectiveCrops = useMemo(() => {
    if (cropsCatalog.length > 0) return cropsCatalog;
    return DEFAULT_CROPS as CropCatalogItem[];
  }, [cropsCatalog]);

  useEffect(() => {
    if (farms.length > 0 && !plotFarmId) setPlotFarmId(farms[0].id);
    if (plots.length > 0) {
      if (!selectedPlotId) setSelectedPlotId(plots[0].id);
      if (!actPlotId) setActPlotId(plots[0].id);
      if (!diagPlotId) setDiagPlotId(plots[0].id);
      if (!newTicketPlotId) setNewTicketPlotId(plots[0].id);
      if (!harvPlotId) setHarvPlotId(plots[0].id);
    }
  }, [farms, plots, plotFarmId, selectedPlotId, actPlotId, diagPlotId, newTicketPlotId, harvPlotId]);

  useEffect(() => {
    const refreshQueue = () => setQueueItems(readOfflineQueue());
    window.addEventListener('ghars-queue-updated', refreshQueue);
    return () => window.removeEventListener('ghars-queue-updated', refreshQueue);
  }, []);

  // Weather fetch with localStorage cache
  useEffect(() => {
    const cacheKey = `ghars_weather_${profile.region}`;
    const loadWeather = async () => {
      if (!isOnline) {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setWeather({ ...(JSON.parse(cached) as WeatherForecastData), isCached: true });
        }
        return;
      }
      setWeatherLoading(true);
      try {
        const res = await fetch(`/api/weather?region=${encodeURIComponent(profile.region)}`);
        if (res.ok) {
          const data = (await res.json()) as WeatherForecastData;
          setWeather(data);
          localStorage.setItem(cacheKey, JSON.stringify(data));
        }
      } catch {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          setWeather({ ...(JSON.parse(cached) as WeatherForecastData), isCached: true });
        }
      } finally {
        setWeatherLoading(false);
      }
    };
    loadWeather();
  }, [profile.region, isOnline]);

  const showToast = (msg: string) => {
    setStatusToast(msg);
    setTimeout(() => setStatusToast(null), 4000);
  };

  const logActivityToFirestore = async (action: string, targetCollection: string, details: string) => {
    if (!isOnline) return;
    const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    try {
      await setDoc(doc(db, 'activityLogs', id), {
        id,
        actorId: profile.uid,
        actorRole: profile.role,
        action,
        targetCollection,
        details: details.slice(0, 480),
        createdAt: serverTimestamp(),
      });
    } catch {
      // Non-blocking audit log
    }
  };

  const saveRecordOnlineOrQueue = async (
    collectionName: 'farms' | 'plots' | 'activities' | 'expenses' | 'consultations' | 'harvests',
    docId: string,
    payload: Record<string, unknown>,
    labelAr: string
  ) => {
    if (!isOnline) {
      enqueueOfflineMutation(collectionName, docId, payload, labelAr);
      showToast(`حُفظ "${labelAr}" للمزامنة التلقائية.`);
      return;
    }
    try {
      await setDoc(doc(db, collectionName, docId), {
        ...payload,
        ownerId: profile.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      enqueueOfflineMutation(collectionName, docId, payload, labelAr);
      if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
        handleFirestoreError(err, OperationType.CREATE, `${collectionName}/${docId}`);
      }
      showToast(`تم وضع "${labelAr}" في طابور المزامنة.`);
    }
  };

  const handleManualSync = async () => {
    if (!isOnline) {
      setSyncMessage('لا يوجد اتصال بالإنترنت حالياً.');
      return;
    }
    const result = await syncOfflineQueue(profile.uid);
    setSyncMessage(
      result.failedCount === 0
        ? `تمت مزامنة ${result.syncedCount} سجلات.`
        : `تمت مزامنة ${result.syncedCount} وبقي ${result.failedCount} سجل.`
    );
  };

  // Create Farm
  const handleCreateFarm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!farmName.trim()) return;
    const id = `farm_${Date.now()}`;
    const payload = {
      id,
      ownerId: profile.uid,
      name: farmName.trim().slice(0, 100),
      region: farmRegion,
      totalAreaFeddan: Math.max(0.1, Number(farmArea) || 1),
    };
    await saveRecordOnlineOrQueue('farms', id, payload, `مزرعة: ${payload.name}`);
    setPlotFarmId(id);
    setFarmName('');
    setShowFarmModal(false);
    await logActivityToFirestore('إضافة مزرعة', 'farms', payload.name);
    showToast('تمت إضافة المزرعة.');
  };

  // Create Plot + auto crop calendar
  const handleCreatePlot = async (e: React.FormEvent, ignoreDuplicate = false) => {
    e.preventDefault();
    if (!plotName.trim() || !plotFarmId) return;

    const cropObj = effectiveCrops.find((c) => c.id === plotCropId);
    const resolvedCropName =
      plotCropId === 'generic_crop' && customCropName.trim()
        ? customCropName.trim().slice(0, 80)
        : cropObj?.nameAr || 'القمح';

    const similar = plots.find(
      (p) =>
        p.farmId === plotFarmId &&
        p.name.trim() === plotName.trim() &&
        p.cropName === resolvedCropName &&
        p.season === plotSeason
    );
    if (similar && !ignoreDuplicate) {
      setDuplicateWarning(`توجد قطعة مطابقة باسم "${similar.name}" لنفس المحصول والموسم.`);
      return;
    }
    setDuplicateWarning(null);

    const farmObj = farms.find((f) => f.id === plotFarmId);
    const id = `plot_${Date.now()}`;
    const payload = {
      id,
      farmId: plotFarmId,
      ownerId: profile.uid,
      name: plotName.trim().slice(0, 100),
      region: farmObj?.region || profile.region,
      areaFeddan: Math.max(0.1, Number(plotArea) || 1),
      cropId: plotCropId,
      cropName: resolvedCropName,
      plantingDate: plotPlantDate,
      season: plotSeason,
      soilMoisture: 52,
      equipmentOnline: true,
      status: 'active' as const,
    };

    await saveRecordOnlineOrQueue('plots', id, payload, `قطعة: ${payload.name}`);

    const tasks = buildCropCalendarTasks(
      id,
      profile.uid,
      resolvedCropName,
      plotPlantDate,
      cropObj?.growthDays || 120
    );
    for (const task of tasks) {
      await saveRecordOnlineOrQueue('activities', task.id, task, `مهمة: ${task.title}`);
    }

    setPlotName('');
    setCustomCropName('');
    setShowPlotModal(false);
    await logActivityToFirestore('إضافة قطعة زراعية', 'plots', `${payload.name} - ${resolvedCropName}`);
    showToast('تمت إضافة القطعة وتجهيز التقويم الزراعي.');
  };

  // Soil moisture & Auto irrigation
  const handleUpdateSoilMoisture = async (plot: Plot, value: number) => {
    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'plots', plot.id), {
        soilMoisture: value,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `plots/${plot.id}`);
    }
  };

  const handleToggleEquipment = async (plot: Plot) => {
    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'plots', plot.id), {
        equipmentOnline: !plot.equipmentOnline,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `plots/${plot.id}`);
    }
  };

  const handleLogIrrigation = async (plot: Plot, recommendedMm: number, isAuto: boolean) => {
    const actId = `act_${Date.now()}`;
    const payload = {
      id: actId,
      plotId: plot.id,
      ownerId: profile.uid,
      type: 'irrigation' as const,
      title: isAuto ? `ري آلي (${recommendedMm} مم) — ${plot.name}` : `ري يدوي — ${plot.name}`,
      notes: isAuto ? 'تشغيل آلي عبر وحدة التحكم.' : 'تسجيل يدوي.',
      scheduledDate: new Date().toISOString().slice(0, 10),
      status: 'done' as const,
      isAutoTriggered: isAuto,
    };
    await saveRecordOnlineOrQueue('activities', actId, payload, payload.title);

    if (isOnline) {
      const crop = effectiveCrops.find((c) => c.id === plot.cropId);
      const targetMoisture = Math.min(85, Math.max(plot.soilMoisture + 18, (crop?.optimalMoistureMax ?? 68) - 5));
      await updateDoc(doc(db, 'plots', plot.id), {
        soilMoisture: targetMoisture,
        updatedAt: serverTimestamp(),
      });
    }
    showToast(isAuto ? 'تم تشغيل الري الآلي.' : 'تم تسجيل الري.');
  };

  const handleUpdateActivityStatus = async (act: FarmActivity, status: 'done' | 'postponed') => {
    if (!isOnline) {
      enqueueOfflineMutation(
        'activities',
        act.id,
        {
          id: act.id,
          plotId: act.plotId,
          type: act.type,
          title: act.title,
          notes: act.notes || '',
          scheduledDate: act.scheduledDate,
          status,
          isAutoTriggered: act.isAutoTriggered,
        },
        `تحديث: ${act.title}`
      );
      showToast('تم الحفظ محلياً للمزامنة.');
      return;
    }
    try {
      await updateDoc(doc(db, 'activities', act.id), {
        status,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `activities/${act.id}`);
    }
  };

  const handleLogManualActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actPlotId || !actTitle.trim()) return;
    const actId = `act_${Date.now()}`;
    const payload = {
      id: actId,
      plotId: actPlotId,
      ownerId: profile.uid,
      type: actType,
      title: actTitle.trim().slice(0, 120),
      notes: actNotes.trim().slice(0, 400),
      scheduledDate: actDate,
      status: 'done' as const,
      isAutoTriggered: false,
    };
    await saveRecordOnlineOrQueue('activities', actId, payload, `نشاط: ${payload.title}`);
    setActTitle('');
    setActNotes('');
    setShowActivityModal(false);
    await logActivityToFirestore('تسجيل نشاط زراعي', 'activities', `${payload.type}: ${payload.title}`);
    showToast('تم تسجيل النشاط الزراعي بنجاح.');
  };

  // Expenses
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPlotId || !expItemName.trim() || !expAmount) return;
    const id = `exp_${Date.now()}`;
    const payload = {
      id,
      plotId: selectedPlotId,
      ownerId: profile.uid,
      category: expCategory,
      itemName: expItemName.trim().slice(0, 120),
      quantity: Math.max(0, Number(expQty) || 1),
      unit: expUnit.trim() || 'وحدة',
      amountEgp: Math.max(0, Number(expAmount) || 0),
      date: new Date().toISOString().slice(0, 10),
    };
    await saveRecordOnlineOrQueue('expenses', id, payload, `مصروف: ${payload.itemName}`);
    setExpItemName('');
    setExpAmount('');
    setShowExpenseModal(false);
    showToast('تم تسجيل المصروف.');
  };

  // Plant Diagnosis
  const handleSelectPlantPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setDiagError(null);
    setLatestDiag(null);
    try {
      const quality = await checkAndCompressPlantImage(file);
      setImgQuality(quality);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'تعذر قراءة الصورة.');
    }
  };

  const handleRunDiagnosis = async () => {
    if (!imgQuality || !diagPlotId) return;
    if (!isOnline) {
      setDiagError('الفحص الذكي يتطلب اتصالاً بالإنترنت.');
      return;
    }
    const plot = plots.find((p) => p.id === diagPlotId);
    if (!plot) return;

    setDiagLoading(true);
    setDiagError(null);
    try {
      const res = await fetch('/api/diagnose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imgQuality.resizedBase64,
          mimeType: imgQuality.mimeType,
          cropName: plot.cropName,
          region: plot.region,
          notes: diagNotes,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'فشل تحليل الصورة.');

      const diagId = `diag_${Date.now()}`;
      const referred = Boolean(data.shouldReferToEngineer);
      const diagRecord: DiseaseDiagnosis = {
        id: diagId,
        plotId: plot.id,
        ownerId: profile.uid,
        region: plot.region,
        cropName: plot.cropName,
        imageThumbDataUrl: imgQuality.thumbDataUrl,
        qualityScore: imgQuality.qualityScore,
        diseaseName: data.diseaseName,
        severity: data.severity,
        confidence: data.confidence,
        guidanceAr: `${data.guidanceAr}\n\n${data.disclaimerAr}`,
        referredToEngineer: referred,
        engineerStatus: referred ? 'pending' : 'none',
      };

      await setDoc(doc(db, 'diagnoses', diagId), {
        ...diagRecord,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setLatestDiag(diagRecord);

      if (referred) {
        const ticketId = `ticket_${Date.now()}`;
        const priority =
          data.severity === 'critical'
            ? 'critical'
            : data.severity === 'high'
            ? 'high'
            : 'medium';
        await setDoc(doc(db, 'consultations', ticketId), {
          id: ticketId,
          diagnosisId: diagId,
          plotId: plot.id,
          ownerId: profile.uid,
          region: plot.region,
          cropName: plot.cropName,
          priority,
          status: 'open',
          description: diagNotes.trim() || `إحالة تلقائية: ${data.diseaseName} (${data.confidence}%)`,
          aiSummary: `${data.diseaseName} · الخطورة: ${SEVERITY_LABELS[data.severity as DiseaseDiagnosis['severity']]} · الثقة: ${data.confidence}%`,
          followUpImageDataUrl: imgQuality.thumbDataUrl,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (data.severity !== 'none') {
        const similarCases = diagnoses.filter(
          (d) => d.region === plot.region && d.cropName === plot.cropName && d.severity !== 'none'
        );
        if (similarCases.length >= 2) {
          const alertId = `alert_${Date.now()}`;
          await setDoc(doc(db, 'outbreakAlerts', alertId), {
            id: alertId,
            region: plot.region,
            cropName: plot.cropName,
            diseaseName: data.diseaseName,
            caseCount: similarCases.length + 1,
            severity: data.severity === 'critical' ? 'critical' : 'high',
            status: 'draft',
            evidenceSummary: `تكرار ${similarCases.length + 1} حالات ${data.diseaseName} لمحصول ${plot.cropName} في ${plot.region}.`,
            createdBy: profile.uid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }

      await logActivityToFirestore('فحص محصول', 'diagnoses', `${plot.cropName}: ${data.diseaseName}`);
      showToast(referred ? 'تم حفظ الفحص وإحالته للمهندس.' : 'تم حفظ نتيجة الفحص.');
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'حدث خطأ أثناء الفحص.');
    } finally {
      setDiagLoading(false);
    }
  };

  // Consultations
  const handleCreateTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    const plot = plots.find((p) => p.id === newTicketPlotId);
    if (!plot || !newTicketDesc.trim()) return;
    const ticketId = `ticket_${Date.now()}`;
    const payload = {
      id: ticketId,
      plotId: plot.id,
      ownerId: profile.uid,
      region: plot.region,
      cropName: plot.cropName,
      priority: newTicketPriority,
      status: 'open' as const,
      description: newTicketDesc.trim().slice(0, 1400),
    };
    await saveRecordOnlineOrQueue('consultations', ticketId, payload, `استشارة: ${plot.cropName}`);
    setNewTicketDesc('');
    setShowTicketModal(false);
    showToast('تم إرسال الاستشارة للمهندس الزراعي.');
  };

  const handleSubmitFollowUp = async (ticket: ConsultationTicket) => {
    if (!isOnline) return;
    try {
      await updateDoc(doc(db, 'consultations', ticket.id), {
        description: `${ticket.description}\n[رد المزارع]: ${followUpNote.trim()}`.slice(0, 1400),
        followUpImageDataUrl: followUpImage || ticket.followUpImageDataUrl || '',
        status: 'open',
        updatedAt: serverTimestamp(),
      });
      setFollowUpTicketId(null);
      setFollowUpNote('');
      setFollowUpImage(null);
      showToast('تم إرسال الرد للمهندس.');
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `consultations/${ticket.id}`);
    }
  };

  const handleRunPlotIrrigationAI = async (plot: Plot, crop: CropCatalogItem | undefined) => {
    if (!isOnline) {
      showToast('توصية الري الذكي تتطلب اتصالاً بالإنترنت.');
      return;
    }
    setPlotAiLoading((p) => ({ ...p, [plot.id]: 'irrigation' }));
    try {
      const res = await fetch('/api/irrigation-advice', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cropName: plot.cropName,
          region: plot.region,
          soilMoisture: plot.soilMoisture,
          optimalMoistureMin: crop?.optimalMoistureMin ?? 45,
          optimalMoistureMax: crop?.optimalMoistureMax ?? 70,
          plantingDate: plot.plantingDate,
          weatherDaily: weather?.daily ?? [],
          currentHumidity: weather?.current?.humidity,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر تحليل الري.');
      setAiIrrigationByPlot((p) => ({ ...p, [plot.id]: data }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تحليل الري الذكي.');
    } finally {
      setPlotAiLoading((p) => ({ ...p, [plot.id]: null }));
    }
  };

  const handleRunPlotRiskAI = async (
    plot: Plot,
    crop: CropCatalogItem | undefined,
    plotDiags: DiseaseDiagnosis[]
  ) => {
    if (!isOnline) {
      showToast('تقييم المخاطر الذكي يتطلب اتصالاً بالإنترنت.');
      return;
    }
    setPlotAiLoading((p) => ({ ...p, [plot.id]: 'risk' }));
    try {
      const weatherSummary = weather
        ? `حرارة حالية ${weather.current.tempC}°م، رطوبة ${weather.current.humidity}%، أمطار متوقعة ${(weather.daily[0]?.precipitationProbPct ?? 0)}%`
        : 'بيانات الطقس غير متاحة حالياً';
      const res = await fetch('/api/risk-predict', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          plotName: plot.name,
          cropName: plot.cropName,
          region: plot.region,
          season: plot.season,
          soilMoisture: plot.soilMoisture,
          optimalMoistureMin: crop?.optimalMoistureMin ?? 45,
          optimalMoistureMax: crop?.optimalMoistureMax ?? 70,
          weatherSummary,
          recentDiseases: plotDiags.slice(0, 4).map((d) => ({ diseaseName: d.diseaseName, severity: d.severity })),
          regionalAlerts: approvedAlerts
            .filter((a) => a.region === plot.region)
            .map((a) => ({ diseaseName: a.diseaseName, cropName: a.cropName, severity: a.severity })),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حساب المخاطر.');
      setAiRiskByPlot((p) => ({ ...p, [plot.id]: data }));
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر تقييم المخاطر.');
    } finally {
      setPlotAiLoading((p) => ({ ...p, [plot.id]: null }));
    }
  };

  const handleCompareFollowUp = async (targetBaselineId: string) => {
    if (!imgQuality || !targetBaselineId || !isOnline) return;
    const baseline = diagnoses.find((d) => d.id === targetBaselineId);
    const plot = plots.find((p) => p.id === diagPlotId);
    if (!baseline?.imageThumbDataUrl || !plot) return;

    setCompareLoading(true);
    setCompareResult(null);
    setDiagError(null);
    try {
      const res = await fetch('/api/diagnose-compare', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          previousImageBase64: baseline.imageThumbDataUrl,
          currentImageBase64: imgQuality.resizedBase64,
          cropName: plot.cropName,
          previousDiseaseName: baseline.diseaseName,
          region: plot.region,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر مقارنة الصورتين.');
      setCompareResult(data);
    } catch (err) {
      setDiagError(err instanceof Error ? err.message : 'تعذر مقارنة صور المتابعة.');
    } finally {
      setCompareLoading(false);
    }
  };

  // Harvest & Forecast
  const handleRunYieldForecast = async () => {
    const plot = plots.find((p) => p.id === harvPlotId);
    if (!plot || !isOnline) return;
    setForecastLoading(true);
    try {
      const pastSameCrop = harvests.filter((h) => h.cropName === plot.cropName);
      const plotDiagCount = diagnoses.filter((d) => d.plotId === plot.id && d.severity !== 'none').length;
      const weatherSummary = weather
        ? `حرارة ${weather.current.tempC}°م، رطوبة جوية ${weather.current.humidity}%، بخر-نتح ${weather.daily[0]?.et0Mm ?? 0} مم`
        : undefined;
      const res = await fetch('/api/yield-forecast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          cropName: plot.cropName,
          areaFeddan: plot.areaFeddan,
          region: plot.region,
          season: plot.season,
          pastHarvests: pastSameCrop.map((h) => ({ actualYieldKg: h.actualYieldKg })),
          diseaseCount: plotDiagCount,
          soilMoisture: plot.soilMoisture,
          plantingDate: plot.plantingDate,
          weatherSummary,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'تعذر حساب التوقع.');
      setPredictedYield(data.predictedYieldKg);
      setForecastWindow(data.estimatedHarvestWindow);
      setForecastConfidence(data.confidenceLabel);
      setForecastExplanation(data.explanationAr);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'تعذر حساب التوقع.');
    } finally {
      setForecastLoading(false);
    }
  };

  const handleRecordHarvest = async (e: React.FormEvent) => {
    e.preventDefault();
    const plot = plots.find((p) => p.id === harvPlotId);
    const actual = Number(actualYieldKg);
    if (!plot || !actual || actual <= 0) return;

    const plotCost = expenses
      .filter((ex) => ex.plotId === plot.id)
      .reduce((acc, cur) => acc + cur.amountEgp, 0);
    const costPerKg = Number((plotCost / actual).toFixed(2));
    const harvId = `harv_${Date.now()}`;
    const payload = {
      id: harvId,
      plotId: plot.id,
      ownerId: profile.uid,
      cropName: plot.cropName,
      predictedYieldKg: predictedYield || actual,
      actualYieldKg: actual,
      lossKg: Math.max(0, Number(lossKg) || 0),
      lossCause: lossCause.trim().slice(0, 350),
      totalCostEgp: plotCost,
      costPerKg,
      harvestDate,
      isPartial: isPartialHarvest,
    };

    await saveRecordOnlineOrQueue('harvests', harvId, payload, `حصاد: ${plot.cropName}`);
    if (!isPartialHarvest && isOnline) {
      await updateDoc(doc(db, 'plots', plot.id), {
        status: 'harvested',
        updatedAt: serverTimestamp(),
      });
    }
    setActualYieldKg('');
    setLossKg('0');
    setLossCause('');
    showToast(isPartialHarvest ? 'تم تسجيل دفعة الحصاد.' : 'تم تسجيل الحصاد.');
  };

  const totalExpensesEgp = useMemo(
    () => expenses.reduce((sum, e) => sum + e.amountEgp, 0),
    [expenses]
  );

  const pendingTasks = useMemo(
    () => activities.filter((a) => a.status === 'pending'),
    [activities]
  );

  const filteredConsultations = useMemo(() => {
    if (ticketFilter === 'open') {
      return consultations.filter((t) => t.status === 'open' || t.status === 'awaiting_farmer');
    }
    if (ticketFilter === 'answered') {
      return consultations.filter((t) => t.status === 'answered' || t.status === 'closed');
    }
    return consultations;
  }, [consultations, ticketFilter]);

  return (
    <div className="space-y-6">
      {statusToast && (
        <div className="p-3.5 rounded-xl bg-[#132B1E] border border-[#214D35] text-xs sm:text-sm text-[#D1E7DA] flex items-center gap-2 font-medium">
          <CheckCircle2 className="w-4 h-4 text-[#4ADE80] shrink-0" />
          <span>{statusToast}</span>
        </div>
      )}

      {/* TAB 1: OVERVIEW */}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          {/* Official Approved Outbreak Alerts */}
          {approvedAlerts.length > 0 && (
            <section className="bg-[#2D1416] border border-[#5C2429] rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2 text-[#F87171] font-bold font-display text-base">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <h2>تحذيرات رسمية</h2>
              </div>
              <div className="space-y-2">
                {approvedAlerts.map((alert) => (
                  <div key={alert.id} className="bg-[#111A15] border border-[#5C2429]/80 rounded-xl p-4 space-y-1">
                    <div className="flex items-center justify-between gap-2 text-sm">
                      <span className="font-bold text-[#F2F5F3]">
                        {alert.diseaseName} · {alert.cropName}
                      </span>
                      <span className="text-xs text-[#F87171] font-bold whitespace-nowrap">{alert.region}</span>
                    </div>
                    <p className="text-xs text-[#B2C2B8] leading-relaxed">
                      {alert.authorityGuidance || alert.evidenceSummary}
                    </p>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Offline Sync Queue Widget */}
          {(queueItems.length > 0 || syncMessage) && (
            <section className="bg-[#291F0D] border border-[#4F3B17] rounded-2xl p-4 sm:p-5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 font-bold text-[#F2F5F3] text-sm">
                  <RefreshCw className="w-4 h-4 text-[#E09F3E]" />
                  <span>بانتظار المزامنة ({queueItems.length})</span>
                </div>
                <button
                  type="button"
                  onClick={handleManualSync}
                  disabled={!isOnline || queueItems.length === 0}
                  className="min-h-[40px] px-4 rounded-xl bg-[#E09F3E] text-[#090F0C] text-xs font-bold hover:bg-[#F5B74F] disabled:opacity-50 whitespace-nowrap transition-colors"
                >
                  مزامنة الآن
                </button>
              </div>
              {syncMessage && <p className="text-xs text-[#4ADE80] font-medium">{syncMessage}</p>}
            </section>
          )}

          {/* Top Row: KPIs + Weather */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3.5">
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
                <span className="text-xs font-medium text-[#7D9185]">المزارع</span>
                <span className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-2">
                  {farms.length}
                </span>
              </div>
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
                <span className="text-xs font-medium text-[#7D9185]">القطع</span>
                <span className="text-2xl sm:text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums mt-2">
                  {plots.length}
                </span>
              </div>
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
                <span className="text-xs font-medium text-[#7D9185]">مهام قادمة</span>
                <span className="text-2xl sm:text-3xl font-extrabold font-display text-[#E09F3E] tabular-nums mt-2">
                  {pendingTasks.length}
                </span>
              </div>
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
                <span className="text-xs font-medium text-[#7D9185]">التكاليف (ج.م)</span>
                <span className="text-2xl sm:text-3xl font-extrabold font-display text-[#4ADE80] tabular-nums mt-2">
                  {totalExpensesEgp.toLocaleString('ar-EG')}
                </span>
              </div>

              <div className="col-span-2 sm:col-span-4 flex flex-wrap gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => setActiveTab('diagnose')}
                  className="min-h-[46px] px-5 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] flex items-center gap-2 whitespace-nowrap transition-colors"
                >
                  <Camera className="w-4 h-4 text-[#F5B74F]" />
                  فحص محصول بالصورة
                </button>
                <button
                  type="button"
                  onClick={() => (farms.length === 0 ? setShowFarmModal(true) : setShowPlotModal(true))}
                  className="min-h-[46px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] text-xs font-bold hover:bg-[#1F3027] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                >
                  <Plus className="w-4 h-4 text-[#4ADE80]" />
                  {farms.length === 0 ? 'إضافة مزرعة' : 'إضافة قطعة'}
                </button>
              </div>
            </div>

            <div className="lg:col-span-5 bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-3.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-sm">
                  <CloudSun className="w-4 h-4 text-[#E09F3E]" />
                  <span>الطقس · {profile.region}</span>
                </div>
                {weather?.isCached && (
                  <span className="text-[11px] text-[#E09F3E] font-bold">أوفلاين</span>
                )}
              </div>
              {weatherLoading ? (
                <div className="text-xs text-[#7D9185] py-4">جاري التحميل...</div>
              ) : weather ? (
                <div className="space-y-3.5">
                  <div className="flex items-baseline justify-between">
                    <span className="text-3xl font-extrabold font-display text-[#F2F5F3] tabular-nums">
                      {weather.current.tempC}°م
                    </span>
                    <div className="text-xs text-[#B2C2B8] tabular-nums">
                      رطوبة {weather.current.humidity}% · رياح {weather.current.windKmh} كم/س
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-2.5 pt-3 border-t border-[#1F3027] text-xs">
                    {weather.daily.slice(0, 3).map((d) => (
                      <div key={d.date} className="p-2.5 rounded-xl bg-[#16221C] border border-[#2B4035] text-center">
                        <div className="text-[#7D9185] tabular-nums">{d.date.slice(5)}</div>
                        <div className="font-bold text-[#F2F5F3] tabular-nums mt-0.5">
                          {d.tempMaxC}° / {d.tempMinC}°
                        </div>
                        <div className="text-[#4ADE80] font-semibold tabular-nums mt-0.5">
                          مطر {d.precipitationProbPct}%
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="text-xs text-[#7D9185] py-4">البيانات غير متوفرة.</div>
              )}
            </div>
          </div>

          {/* Plot Status & Smart Irrigation */}
          <section className="space-y-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold font-display text-[#F2F5F3]">حالة القطع والري</h2>
              <button
                type="button"
                onClick={() => setActiveTab('farms')}
                className="text-xs font-bold text-[#4ADE80] hover:underline whitespace-nowrap"
              >
                إدارة المزرعة
              </button>
            </div>

            {plots.length === 0 ? (
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-8 text-center space-y-3">
                <Sprout className="w-9 h-9 text-[#4ADE80] mx-auto" />
                <div className="font-bold font-display text-[#F2F5F3] text-base">لا توجد قطع زراعية مسجلة</div>
                <button
                  type="button"
                  onClick={() => (farms.length === 0 ? setShowFarmModal(true) : setShowPlotModal(true))}
                  className="min-h-[46px] px-5 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] whitespace-nowrap transition-colors"
                >
                  {farms.length === 0 ? 'أضف مزرعتك الأولى' : 'أضف قطعة زراعية'}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {plots.map((plot) => {
                  const crop = effectiveCrops.find((c) => c.id === plot.cropId);
                  const plotDiags = diagnoses.filter((d) => d.plotId === plot.id);
                  const risk = calculatePlotRiskScore(plot, crop, weather, plotDiags, approvedAlerts);
                  const irrig = evaluateIrrigationDecision(plot, crop, weather, isOnline);

                  return (
                    <div key={plot.id} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-4">
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3 className="font-bold font-display text-[#F2F5F3] text-base">{plot.name}</h3>
                          <p className="text-xs text-[#7D9185] mt-0.5 tabular-nums">
                            {plot.cropName} · {plot.areaFeddan} فدان
                          </p>
                        </div>
                        <span
                          className={`text-xs font-bold tabular-nums whitespace-nowrap ${
                            risk.level === 'high'
                              ? 'text-[#F87171]'
                              : risk.level === 'medium'
                              ? 'text-[#E09F3E]'
                              : 'text-[#4ADE80]'
                          }`}
                        >
                          {risk.labelAr} · {risk.score}%
                        </span>
                      </div>

                      {/* Soil Moisture Bar */}
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-[#B2C2B8]">رطوبة التربة</span>
                          <span className="font-bold text-[#F2F5F3] tabular-nums">{plot.soilMoisture}%</span>
                        </div>
                        <div className="h-2 rounded-full bg-[#16221C] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1B7F52] transition-all"
                            style={{ width: `${Math.min(100, Math.max(0, plot.soilMoisture))}%` }}
                          />
                        </div>
                      </div>

                      <div className="text-xs text-[#B2C2B8]">
                        {aiRiskByPlot[plot.id]?.headlineAr || risk.factorsAr[0]}
                      </div>

                      {aiRiskByPlot[plot.id] && (
                        <div className="p-3 rounded-xl bg-[#16221C] border border-[#2B4035] text-xs space-y-1.5">
                          <div className="flex items-center justify-between font-bold text-[#F5B74F]">
                            <span>تقييم المخاطر (AI)</span>
                            <span className="tabular-nums">{aiRiskByPlot[plot.id].score}%</span>
                          </div>
                          {aiRiskByPlot[plot.id].factorsAr.map((f, i) => (
                            <div key={i} className="text-[#B2C2B8]">• {f}</div>
                          ))}
                          {aiRiskByPlot[plot.id].preventiveActionsAr[0] && (
                            <div className="text-[#4ADE80] font-semibold">
                              وقاية مقترحة: {aiRiskByPlot[plot.id].preventiveActionsAr[0]}
                            </div>
                          )}
                        </div>
                      )}

                      {aiIrrigationByPlot[plot.id] && (
                        <div className="p-3 rounded-xl bg-[#132B1E] border border-[#214D35] text-xs space-y-1">
                          <div className="font-bold text-[#4ADE80]">
                            {aiIrrigationByPlot[plot.id].headlineAr} ({aiIrrigationByPlot[plot.id].bestTimeAr})
                          </div>
                          {aiIrrigationByPlot[plot.id].reasonsAr.map((r, i) => (
                            <div key={i} className="text-[#D1E7DA]">• {r}</div>
                          ))}
                        </div>
                      )}

                      {/* Irrigation & AI Actions */}
                      <div className="space-y-2.5 pt-3 border-t border-[#1F3027]">
                        <div className="flex items-center justify-between gap-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-[#F2F5F3] min-w-0">
                            <Droplets className="w-4 h-4 text-[#4ADE80] shrink-0" />
                            <span className="truncate">{irrig.headlineAr}</span>
                          </div>
                          {irrig.action === 'irrigate' && (
                            <button
                              type="button"
                              onClick={() => handleLogIrrigation(plot, irrig.recommendedMm, irrig.canAutoIrrigate)}
                              className={`min-h-[38px] px-3.5 rounded-xl text-xs font-bold shrink-0 whitespace-nowrap transition-colors ${
                                irrig.canAutoIrrigate
                                  ? 'bg-[#1B7F52] text-white hover:bg-[#229662]'
                                  : 'border border-[#2B4035] bg-[#16221C] text-[#4ADE80] hover:bg-[#1F3027]'
                              }`}
                            >
                              {irrig.canAutoIrrigate ? 'ري آلي الآن' : 'تسجيل ري'}
                            </button>
                          )}
                        </div>
                        {isOnline && (
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              disabled={Boolean(plotAiLoading[plot.id])}
                              onClick={() => handleRunPlotIrrigationAI(plot, crop)}
                              className="min-h-[36px] px-3 rounded-lg border border-[#2B4035] bg-[#16221C] hover:bg-[#1F3027] text-[11px] font-bold text-[#F2F5F3] flex items-center gap-1 whitespace-nowrap transition-colors"
                            >
                              {plotAiLoading[plot.id] === 'irrigation' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-[#E09F3E]" />
                              )}
                              توصية ري ذكية (AI)
                            </button>
                            <button
                              type="button"
                              disabled={Boolean(plotAiLoading[plot.id])}
                              onClick={() => handleRunPlotRiskAI(plot, crop, plotDiags)}
                              className="min-h-[36px] px-3 rounded-lg border border-[#2B4035] bg-[#16221C] hover:bg-[#1F3027] text-[11px] font-bold text-[#F2F5F3] flex items-center gap-1 whitespace-nowrap transition-colors"
                            >
                              {plotAiLoading[plot.id] === 'risk' ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Sparkles className="w-3.5 h-3.5 text-[#E09F3E]" />
                              )}
                              تقييم المخاطر (AI)
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Crop Calendar Tasks */}
          {(activities.length > 0 || plots.length > 0) && (
            <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-base font-bold font-display text-[#F2F5F3]">التقويم الزراعي</h2>
                {plots.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setShowActivityModal(true)}
                    className="min-h-[38px] px-3.5 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] flex items-center gap-1.5 whitespace-nowrap transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    تسجيل نشاط
                  </button>
                )}
              </div>
              {activities.length === 0 ? (
                <p className="text-xs text-[#7D9185]">لا توجد أنشطة مجدولة بعد، يمكنك تسجيل نشاط يدوي الآن.</p>
              ) : (
              <div className="divide-y divide-[#1F3027]">
                {activities.slice(0, 6).map((act) => (
                  <div key={act.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm text-[#F2F5F3] truncate">{act.title}</div>
                      <div className="text-xs text-[#7D9185] tabular-nums mt-0.5">
                        {act.scheduledDate} ·{' '}
                        {act.status === 'done' ? 'منجزة' : act.status === 'postponed' ? 'مؤجلة' : 'قادمة'}
                      </div>
                    </div>
                    {act.status !== 'done' && (
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleUpdateActivityStatus(act, 'done')}
                          aria-label="تم التنفيذ"
                          className="min-h-[38px] px-3 rounded-lg bg-[#132B1E] border border-[#214D35] text-[#4ADE80] text-xs font-bold hover:bg-[#1B3B2A] flex items-center gap-1 whitespace-nowrap transition-colors"
                        >
                          <Check className="w-3.5 h-3.5" />
                          تم
                        </button>
                        {act.status !== 'postponed' && (
                          <button
                            type="button"
                            onClick={() => handleUpdateActivityStatus(act, 'postponed')}
                            aria-label="تأجيل"
                            className="min-h-[38px] px-3 rounded-lg border border-[#2B4035] bg-[#16221C] text-[#B2C2B8] text-xs font-semibold hover:bg-[#1F3027] flex items-center gap-1 whitespace-nowrap transition-colors"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            تأجيل
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
              )}
            </section>
          )}
        </div>
      )}

      {/* TAB 2: FARMS, PLOTS, SENSORS & EXPENSES */}
      {activeTab === 'farms' && (
        <div className="space-y-6">
          {/* Action Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold font-display text-[#F2F5F3]">المزارع والقطع ({plots.length})</h2>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setShowFarmModal(true)}
                className="min-h-[44px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] text-xs font-bold hover:bg-[#1F3027] flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4 text-[#4ADE80]" />
                مزرعة جديدة
              </button>
              <button
                type="button"
                disabled={farms.length === 0}
                onClick={() => setShowPlotModal(true)}
                className="min-h-[44px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                قطعة جديدة
              </button>
            </div>
          </div>

          {/* Farms Summary Strip */}
          {farms.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              {farms.map((f) => (
                <div key={f.id} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-4 sm:p-5 flex items-center justify-between">
                  <div>
                    <div className="font-bold font-display text-[#F2F5F3] text-sm">{f.name}</div>
                    <div className="text-xs text-[#7D9185] mt-0.5">{f.region}</div>
                  </div>
                  <div className="text-xs font-bold text-[#4ADE80] tabular-nums whitespace-nowrap">
                    {f.totalAreaFeddan} فدان
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Plot Sensors & Valves */}
          {plots.length > 0 && (
            <section className="space-y-3.5">
              <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-sm">
                <Sliders className="w-4 h-4 text-[#4ADE80]" />
                <h3>حساسات الرطوبة والري الآلي</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {plots.map((plot) => (
                  <div key={plot.id} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-3.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="font-bold font-display text-[#F2F5F3]">{plot.name}</div>
                        <div className="text-xs text-[#7D9185] mt-0.5">
                          {plot.cropName} · {SEASON_LABELS[plot.season]} · {plot.areaFeddan} فدان
                        </div>
                      </div>
                      <span className="font-extrabold font-display text-lg text-[#4ADE80] tabular-nums">
                        {plot.soilMoisture}%
                      </span>
                    </div>

                    <input
                      type="range"
                      min={10}
                      max={95}
                      value={plot.soilMoisture}
                      aria-label={`رطوبة ${plot.name}`}
                      onChange={(e) => handleUpdateSoilMoisture(plot, Number(e.target.value))}
                      className="w-full accent-[#1B7F52]"
                    />

                    <div className="flex items-center justify-between pt-3 border-t border-[#1F3027] text-xs">
                      <span className="flex items-center gap-1.5 text-[#B2C2B8] font-medium">
                        {plot.equipmentOnline ? (
                          <Wifi className="w-3.5 h-3.5 text-[#4ADE80]" />
                        ) : (
                          <WifiOff className="w-3.5 h-3.5 text-[#7D9185]" />
                        )}
                        صمام الري: {plot.equipmentOnline ? 'متصل' : 'يدوي'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleEquipment(plot)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] font-semibold hover:bg-[#1F3027] whitespace-nowrap transition-colors"
                      >
                        تغيير الحالة
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Expenses Ledger */}
          <section className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
                <Receipt className="w-4 h-4 text-[#4ADE80]" />
                <h3>دفتر المصروفات</h3>
                <span className="text-[#7D9185] font-normal">·</span>
                <span className="text-[#4ADE80] tabular-nums">
                  {totalExpensesEgp.toLocaleString('ar-EG')} ج.م
                </span>
              </div>
              <button
                type="button"
                disabled={plots.length === 0}
                onClick={() => setShowExpenseModal(true)}
                className="min-h-[42px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
              >
                <Plus className="w-4 h-4" />
                إضافة مصروف
              </button>
            </div>

            {expenses.length === 0 ? (
              <p className="text-xs text-[#7D9185]">لا توجد مصروفات مسجلة.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-right">
                  <thead className="text-xs text-[#7D9185] border-b border-[#1F3027]">
                    <tr>
                      <th className="py-2.5 font-semibold">الصنف</th>
                      <th className="py-2.5 font-semibold">البند</th>
                      <th className="py-2.5 font-semibold">الكمية</th>
                      <th className="py-2.5 font-semibold">التاريخ</th>
                      <th className="py-2.5 font-semibold text-left">التكلفة (ج.م)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#1F3027]">
                    {expenses.slice(0, 12).map((ex) => (
                      <tr key={ex.id}>
                        <td className="py-3 font-semibold text-[#F2F5F3]">{ex.itemName}</td>
                        <td className="py-3 text-[#B2C2B8] text-xs">{EXPENSE_CATEGORY_LABELS[ex.category]}</td>
                        <td className="py-3 text-[#B2C2B8] text-xs tabular-nums">
                          {ex.quantity} {ex.unit}
                        </td>
                        <td className="py-3 text-[#7D9185] text-xs tabular-nums">{ex.date}</td>
                        <td className="py-3 font-bold text-[#F2F5F3] text-left tabular-nums">
                          {ex.amountEgp.toLocaleString('ar-EG')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: DISEASE DIAGNOSIS */}
      {activeTab === 'diagnose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
              <Camera className="w-4 h-4 text-[#4ADE80]" />
              <h2>فحص أمراض النبات</h2>
            </div>

            {plots.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#291F0D] border border-[#4F3B17] text-xs text-[#F5B74F] space-y-2">
                <div>أضف قطعة زراعية أولاً لربط نتائج الفحص بها.</div>
                <button
                  type="button"
                  onClick={() => setActiveTab('farms')}
                  className="font-bold text-[#4ADE80] underline"
                >
                  انتقل إلى المزرعة
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <select
                  value={diagPlotId}
                  onChange={(e) => setDiagPlotId(e.target.value)}
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} · {p.cropName}
                    </option>
                  ))}
                </select>

                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-[#2B4035] bg-[#16221C] rounded-2xl p-6 cursor-pointer hover:bg-[#1F3027] transition-colors">
                  <Upload className="w-7 h-7 text-[#4ADE80]" />
                  <span className="text-sm font-bold text-[#F2F5F3]">التقاط أو رفع صورة الورقة</span>
                  <span className="text-xs text-[#7D9185]">في إضاءة واضحة مع تركيز قريب</span>
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handleSelectPlantPhoto}
                    className="hidden"
                  />
                </label>

                {imgQuality && (
                  <div className="space-y-2.5">
                    <img
                      src={imgQuality.thumbDataUrl}
                      alt="صورة الفحص"
                      className="w-full max-h-52 object-cover rounded-xl border border-[#2B4035]"
                    />
                    <div
                      className={`p-3 rounded-xl border text-xs flex items-center justify-between ${
                        imgQuality.isAcceptable
                          ? 'bg-[#132B1E] border-[#214D35] text-[#4ADE80]'
                          : 'bg-[#291F0D] border-[#4F3B17] text-[#F5B74F]'
                      }`}
                    >
                      <span className="font-bold">
                        {imgQuality.isAcceptable ? 'جودة الصورة مناسبة' : imgQuality.issues[0]}
                      </span>
                      <span className="font-bold tabular-nums">{imgQuality.qualityScore}/100</span>
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={diagNotes}
                  onChange={(e) => setDiagNotes(e.target.value)}
                  placeholder="ملاحظات مختصرة (اختياري)"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
                />

                {diagError && (
                  <div className="p-3 rounded-xl bg-[#2D1416] border border-[#5C2429] text-xs text-[#F87171]">
                    {diagError}
                  </div>
                )}

                <button
                  type="button"
                  disabled={!imgQuality || !imgQuality.isAcceptable || diagLoading || !isOnline}
                  onClick={handleRunDiagnosis}
                  className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] disabled:opacity-50 transition-colors"
                >
                  {diagLoading ? 'جاري التحليل...' : 'بدء الفحص'}
                </button>

                {/* Follow-up Comparison against previous plot diagnosis */}
                {(() => {
                  const prevDiagsWithPhoto = diagnoses.filter(
                    (d) => d.plotId === diagPlotId && Boolean(d.imageThumbDataUrl)
                  );
                  if (!imgQuality || !imgQuality.isAcceptable || prevDiagsWithPhoto.length === 0) return null;
                  return (
                    <div className="pt-3 border-t border-[#1F3027] space-y-2.5">
                      <label className="block text-xs font-bold text-[#F2F5F3]">
                        مقارنة المتابعة مع فحص سابق للقطعة (AI)
                      </label>
                      <div className="flex flex-wrap gap-2">
                        <select
                          value={compareBaselineId || prevDiagsWithPhoto[0].id}
                          onChange={(e) => setCompareBaselineId(e.target.value)}
                          className="flex-1 min-w-[160px] min-h-[42px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-xs text-[#F2F5F3]"
                        >
                          {prevDiagsWithPhoto.map((d) => (
                            <option key={d.id} value={d.id}>
                              {d.diseaseName} ({d.confidence}%)
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          disabled={compareLoading || !isOnline}
                          onClick={() => {
                            const targetId = compareBaselineId || prevDiagsWithPhoto[0].id;
                            if (!compareBaselineId) setCompareBaselineId(targetId);
                            handleCompareFollowUp(targetId);
                          }}
                          className="min-h-[42px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#F2F5F3] text-xs font-bold hover:bg-[#1F3027] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
                        >
                          {compareLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-[#E09F3E]" />}
                          {compareLoading ? 'جاري المقارنة...' : 'مقارنة الصورتين'}
                        </button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          <div className="lg:col-span-6 space-y-4">
            {compareResult && (
              <div className="bg-[#291F0D] border border-[#4F3B17] rounded-2xl p-5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#E09F3E] flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4" />
                    نتيجة مقارنة المتابعة
                  </span>
                  <span className="text-xs font-bold text-[#4ADE80]">{compareResult.statusLabelAr}</span>
                </div>
                <p className="text-sm text-[#F2F5F3] leading-relaxed">{compareResult.comparisonSummaryAr}</p>
                <p className="text-xs text-[#D1E7DA] font-semibold pt-2 border-t border-[#4F3B17]">
                  {compareResult.nextStepsAr}
                </p>
              </div>
            )}

            {latestDiag && (
              <div className="bg-[#132B1E] border border-[#214D35] rounded-2xl p-5 sm:p-6 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-xs text-[#B2C2B8]">نتيجة الفحص</div>
                    <h3 className="text-lg font-bold font-display text-[#F2F5F3]">{latestDiag.diseaseName}</h3>
                  </div>
                  <span className="text-xs font-bold text-[#4ADE80] tabular-nums whitespace-nowrap">
                    ثقة {latestDiag.confidence}%
                  </span>
                </div>
                <div className="text-xs text-[#D1E7DA]">
                  الخطورة: {SEVERITY_LABELS[latestDiag.severity]}
                  {latestDiag.referredToEngineer && ' · أُحيلت تلقائياً للمهندس'}
                </div>
                <p className="text-sm text-[#F2F5F3] whitespace-pre-line leading-relaxed border-t border-[#214D35] pt-3">
                  {latestDiag.guidanceAr}
                </p>
              </div>
            )}

            <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-3">
              <h3 className="font-bold font-display text-[#F2F5F3] text-base">سجل الفحوصات ({diagnoses.length})</h3>
              {diagnoses.length === 0 ? (
                <p className="text-xs text-[#7D9185]">لا توجد فحوصات سابقة.</p>
              ) : (
                <div className="space-y-2.5">
                  {diagnoses.slice(0, 6).map((d) => (
                    <div key={d.id} className="flex gap-3 p-3 rounded-xl border border-[#2B4035] bg-[#16221C]">
                      {d.imageThumbDataUrl && (
                        <img
                          src={d.imageThumbDataUrl}
                          alt={d.diseaseName}
                          className="w-14 h-14 rounded-lg object-cover shrink-0 border border-[#2B4035]"
                        />
                      )}
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="font-bold text-sm text-[#F2F5F3] truncate">{d.diseaseName}</div>
                        <div className="text-xs text-[#7D9185] tabular-nums">
                          {d.cropName} · {SEVERITY_LABELS[d.severity]} · {d.confidence}%
                        </div>
                        {d.engineerNotes && (
                          <div className="text-xs text-[#4ADE80] font-semibold truncate">
                            المهندس: {d.engineerNotes}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {approvedAlerts.length > 0 && (
              <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-2.5">
                <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-sm">
                  <MapPin className="w-4 h-4 text-[#4ADE80]" />
                  <h3>تنبيهات المناطق المعتمدة</h3>
                </div>
                <div className="divide-y divide-[#1F3027] text-xs">
                  {approvedAlerts.map((a) => (
                    <div key={a.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#F2F5F3]">
                        {a.region} · {a.cropName} ({a.diseaseName})
                      </span>
                      <span className="font-bold text-[#F87171] tabular-nums">{a.caseCount} حالة</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: EXPERT CONSULTATION TICKETS */}
      {activeTab === 'consultations' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#111A15] border border-[#1F3027] rounded-xl w-fit">
              {(
                [
                  { id: 'all', label: `الكل (${consultations.length})` },
                  { id: 'open', label: 'قيد المراجعة' },
                  { id: 'answered', label: 'تمت التوصية' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTicketFilter(f.id)}
                  className={`min-h-[40px] px-3.5 rounded-lg text-xs font-bold transition-colors whitespace-nowrap shrink-0 ${
                    ticketFilter === f.id ? 'bg-[#1B7F52] text-white' : 'text-[#B2C2B8] hover:text-[#F2F5F3]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={plots.length === 0}
              onClick={() => setShowTicketModal(true)}
              className="min-h-[44px] px-4 rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] disabled:opacity-50 flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <MessageSquare className="w-4 h-4" />
              استشارة جديدة
            </button>
          </div>

          {filteredConsultations.length === 0 ? (
            <div className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-10 text-center text-sm text-[#7D9185]">
              لا توجد تذاكر استشارة في هذا القسم.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredConsultations.map((t) => (
                <div key={t.id} className="bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-bold font-display text-[#F2F5F3] text-sm">
                      {t.cropName} · <span className="text-[#7D9185] font-normal">{PRIORITY_LABELS[t.priority]}</span>
                    </div>
                    <span className="text-xs font-bold text-[#4ADE80] whitespace-nowrap">
                      {t.status === 'open'
                        ? 'مفتوحة'
                        : t.status === 'awaiting_farmer'
                        ? 'بانتظار ردك'
                        : t.status === 'answered'
                        ? 'تمت التوصية'
                        : 'مغلقة'}
                    </span>
                  </div>

                  <p className="text-xs text-[#B2C2B8] whitespace-pre-line leading-relaxed">{t.description}</p>

                  {t.requestedInfoNote && t.status === 'awaiting_farmer' && (
                    <div className="p-3.5 rounded-xl bg-[#291F0D] border border-[#4F3B17] text-xs text-[#F5B74F] space-y-2">
                      <div className="font-bold">طلب المهندس: {t.requestedInfoNote}</div>
                      {followUpTicketId === t.id ? (
                        <div className="space-y-2 pt-1">
                          <input
                            type="text"
                            value={followUpNote}
                            onChange={(e) => setFollowUpNote(e.target.value)}
                            placeholder="أضف توضيحك..."
                            className="w-full min-h-[42px] px-3 rounded-lg border border-[#4F3B17] bg-[#16221C] text-[#F2F5F3] placeholder:text-[#7D9185]"
                          />
                          <input
                            type="file"
                            accept="image/*"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) {
                                const q = await checkAndCompressPlantImage(f);
                                setFollowUpImage(q.thumbDataUrl);
                              }
                            }}
                            className="text-xs text-[#B2C2B8]"
                          />
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => handleSubmitFollowUp(t)}
                              className="min-h-[38px] px-3.5 rounded-lg bg-[#1B7F52] text-white font-bold whitespace-nowrap hover:bg-[#229662]"
                            >
                              إرسال
                            </button>
                            <button
                              type="button"
                              onClick={() => setFollowUpTicketId(null)}
                              className="min-h-[38px] px-3.5 rounded-lg border border-[#2B4035] bg-[#16221C] text-[#B2C2B8] hover:text-[#F2F5F3] whitespace-nowrap"
                            >
                              إلغاء
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setFollowUpTicketId(t.id)}
                          className="min-h-[38px] px-3.5 rounded-lg bg-[#E09F3E] text-[#090F0C] font-bold whitespace-nowrap hover:bg-[#F5B74F]"
                        >
                          إضافة صور / رد
                        </button>
                      )}
                    </div>
                  )}

                  {t.engineerRecommendation && (
                    <div className="p-3.5 rounded-xl bg-[#132B1E] border border-[#214D35] text-xs text-[#D1E7DA] leading-relaxed">
                      <div className="font-bold text-[#4ADE80] mb-0.5">توصية المهندس:</div>
                      {t.engineerRecommendation}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 5: HARVEST & YIELD */}
      {activeTab === 'harvest' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-4 h-fit">
            <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
              <Wheat className="w-4 h-4 text-[#4ADE80]" />
              <h2>الحصاد والإنتاجية</h2>
            </div>

            {plots.length === 0 ? (
              <p className="text-xs text-[#7D9185]">أضف قطعة زراعية أولاً.</p>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={harvPlotId}
                    onChange={(e) => setHarvPlotId(e.target.value)}
                    className="flex-1 min-w-[160px] min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                  >
                    {plots.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} · {p.cropName}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={handleRunYieldForecast}
                    disabled={!isOnline || forecastLoading}
                    className="min-h-[46px] px-4 rounded-xl border border-[#2B4035] bg-[#16221C] text-[#4ADE80] text-xs font-bold hover:bg-[#1F3027] disabled:opacity-50 whitespace-nowrap transition-colors"
                  >
                    {forecastLoading ? 'جاري الحساب...' : 'توقع الإنتاجية'}
                  </button>
                </div>

                {predictedYield !== null && (
                  <div className="p-4 rounded-xl bg-[#16221C] border border-[#2B4035] space-y-1 text-xs">
                    <div className="flex items-center justify-between font-bold text-[#F2F5F3] text-sm">
                      <span>المتوقع: {predictedYield.toLocaleString('ar-EG')} كجم</span>
                      <span className={forecastConfidence === 'high' ? 'text-[#4ADE80] text-xs' : 'text-[#E09F3E] text-xs'}>
                        {forecastConfidence === 'high' ? 'ثقة عالية' : 'تقدير أولي'}
                      </span>
                    </div>
                    <div className="text-[#B2C2B8]">الفترة: {forecastWindow}</div>
                    {forecastExplanation && <div className="text-[#B2C2B8]">{forecastExplanation}</div>}
                  </div>
                )}

                <form onSubmit={handleRecordHarvest} className="space-y-3 pt-3 border-t border-[#1F3027]">
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min="1"
                      required
                      value={actualYieldKg}
                      onChange={(e) => setActualYieldKg(e.target.value)}
                      placeholder="الإنتاج الفعلي (كجم)"
                      className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                    />
                    <input
                      type="date"
                      required
                      value={harvestDate}
                      onChange={(e) => setHarvestDate(e.target.value)}
                      className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] tabular-nums"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <input
                      type="number"
                      min="0"
                      value={lossKg}
                      onChange={(e) => setLossKg(e.target.value)}
                      placeholder="الفاقد (كجم)"
                      className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                    />
                    <input
                      type="text"
                      value={lossCause}
                      onChange={(e) => setLossCause(e.target.value)}
                      placeholder="سبب الفاقد (اختياري)"
                      className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-[#B2C2B8] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isPartialHarvest}
                      onChange={(e) => setIsPartialHarvest(e.target.checked)}
                      className="w-4 h-4 accent-[#1B7F52]"
                    />
                    <span>جمع جزئي (القطعة مستمرة للموسم)</span>
                  </label>
                  <button
                    type="submit"
                    className="w-full min-h-[46px] rounded-xl bg-[#1B7F52] text-white text-xs font-bold hover:bg-[#229662] transition-colors"
                  >
                    حفظ الحصاد وحساب تكلفة الكيلو
                  </button>
                </form>
              </>
            )}
          </div>

          <div className="lg:col-span-6 bg-[#111A15] border border-[#1F3027] rounded-2xl p-5 sm:p-6 space-y-3 h-fit">
            <div className="flex items-center gap-2 font-bold font-display text-[#F2F5F3] text-base">
              <TrendingUp className="w-4 h-4 text-[#4ADE80]" />
              <h2>سجل المواسم ({harvests.length})</h2>
            </div>
            {harvests.length === 0 ? (
              <p className="text-xs text-[#7D9185]">لا توجد سجلات حصاد بعد.</p>
            ) : (
              <div className="space-y-3">
                {harvests.map((h) => {
                  const gap = h.actualYieldKg - h.predictedYieldKg;
                  return (
                    <div key={h.id} className="p-4 rounded-xl border border-[#2B4035] bg-[#16221C] space-y-2.5">
                      <div className="flex items-center justify-between text-sm">
                        <span className="font-bold font-display text-[#F2F5F3]">
                          {h.cropName} {h.isPartial ? '· جمع جزئي' : ''}
                        </span>
                        <span className="text-xs text-[#7D9185] tabular-nums">{h.harvestDate}</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-xs pt-2.5 border-t border-[#1F3027]">
                        <div>
                          <div className="text-[#7D9185]">الفعلي / المتوقع</div>
                          <div className="font-bold text-[#F2F5F3] tabular-nums mt-0.5">
                            {h.actualYieldKg} / {h.predictedYieldKg} كجم
                          </div>
                        </div>
                        <div>
                          <div className="text-[#7D9185]">الفارق والفاقد</div>
                          <div className={`font-bold tabular-nums mt-0.5 ${gap >= 0 ? 'text-[#4ADE80]' : 'text-[#E09F3E]'}`}>
                            {gap >= 0 ? `+${gap}` : gap} (فاقد {h.lossKg})
                          </div>
                        </div>
                        <div>
                          <div className="text-[#7D9185]">تكلفة الكيلو</div>
                          <div className="font-bold text-[#4ADE80] tabular-nums mt-0.5">{h.costPerKg} ج.م</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: ADD FARM */}
      {showFarmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <form
            onSubmit={handleCreateFarm}
            className="w-full max-w-md bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">مزرعة جديدة</h3>
              <button
                type="button"
                onClick={() => setShowFarmModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <input
                type="text"
                required
                value={farmName}
                onChange={(e) => setFarmName(e.target.value)}
                placeholder="اسم المزرعة"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
              />
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={farmRegion}
                  onChange={(e) => setFarmRegion(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {EGYPT_REGIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={farmArea}
                  onChange={(e) => setFarmArea(e.target.value)}
                  placeholder="المساحة (فدان)"
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] transition-colors"
            >
              حفظ المزرعة
            </button>
          </form>
        </div>
      )}

      {/* MODAL: ADD PLOT */}
      {showPlotModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <form
            onSubmit={(e) => handleCreatePlot(e, false)}
            className="w-full max-w-md bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 max-h-[90vh] overflow-y-auto shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">قطعة زراعية جديدة</h3>
              <button
                type="button"
                onClick={() => {
                  setShowPlotModal(false);
                  setDuplicateWarning(null);
                }}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={plotFarmId}
                  onChange={(e) => setPlotFarmId(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {farms.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.name}
                    </option>
                  ))}
                </select>
                <input
                  type="text"
                  required
                  value={plotName}
                  onChange={(e) => setPlotName(e.target.value)}
                  placeholder="اسم القطعة"
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={plotCropId}
                  onChange={(e) => setPlotCropId(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {effectiveCrops.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nameAr}
                    </option>
                  ))}
                </select>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  required
                  value={plotArea}
                  onChange={(e) => setPlotArea(e.target.value)}
                  placeholder="المساحة (فدان)"
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                />
              </div>
              {plotCropId === 'generic_crop' && (
                <input
                  type="text"
                  required
                  value={customCropName}
                  onChange={(e) => setCustomCropName(e.target.value)}
                  placeholder="اكتب اسم المحصول"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
                />
              )}
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={plotSeason}
                  onChange={(e) => setPlotSeason(e.target.value as CropSeason)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {Object.entries(SEASON_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
                <input
                  type="date"
                  required
                  value={plotPlantDate}
                  onChange={(e) => setPlotPlantDate(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] tabular-nums"
                />
              </div>
              {duplicateWarning && (
                <div className="p-3 rounded-xl bg-[#291F0D] border border-[#4F3B17] text-xs text-[#F5B74F] space-y-2">
                  <p>{duplicateWarning}</p>
                  <button
                    type="button"
                    onClick={(e) => handleCreatePlot(e, true)}
                    className="px-3 py-1.5 rounded-lg bg-[#E09F3E] text-[#090F0C] font-bold"
                  >
                    حفظ على أي حال
                  </button>
                </div>
              )}
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] transition-colors"
            >
              حفظ القطعة
            </button>
          </form>
        </div>
      )}

      {/* MODAL: ADD EXPENSE */}
      {showExpenseModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <form
            onSubmit={handleAddExpense}
            className="w-full max-w-md bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">تسجيل مصروف</h3>
              <button
                type="button"
                onClick={() => setShowExpenseModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={selectedPlotId}
                  onChange={(e) => setSelectedPlotId(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseRecord['category'])}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {Object.entries(EXPENSE_CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>
              <input
                type="text"
                required
                value={expItemName}
                onChange={(e) => setExpItemName(e.target.value)}
                placeholder="الصنف / البيان"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
              />
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="number"
                  min="0.1"
                  step="0.1"
                  value={expQty}
                  onChange={(e) => setExpQty(e.target.value)}
                  placeholder="الكمية"
                  className="min-h-[46px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                />
                <input
                  type="text"
                  value={expUnit}
                  onChange={(e) => setExpUnit(e.target.value)}
                  placeholder="الوحدة"
                  className="min-h-[46px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
                />
                <input
                  type="number"
                  min="0"
                  required
                  value={expAmount}
                  onChange={(e) => setExpAmount(e.target.value)}
                  placeholder="ج.م"
                  className="min-h-[46px] px-3 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] tabular-nums"
                />
              </div>
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] transition-colors"
            >
              حفظ المصروف
            </button>
          </form>
        </div>
      )}

      {/* MODAL: NEW CONSULTATION TICKET */}
      {showTicketModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <form
            onSubmit={handleCreateTicket}
            className="w-full max-w-md bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">استشارة مهندس زراعي</h3>
              <button
                type="button"
                onClick={() => setShowTicketModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={newTicketPlotId}
                  onChange={(e) => setNewTicketPlotId(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={newTicketPriority}
                  onChange={(e) => setNewTicketPriority(e.target.value as ConsultationTicket['priority'])}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  <option value="low">عادية</option>
                  <option value="medium">متوسطة</option>
                  <option value="high">عالية</option>
                  <option value="critical">حرجة</option>
                </select>
              </div>
              <textarea
                rows={4}
                required
                value={newTicketDesc}
                onChange={(e) => setNewTicketDesc(e.target.value)}
                placeholder="صف المشكلة أو الأعراض باختصار..."
                className="w-full p-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] transition-colors"
            >
              إرسال التذكرة
            </button>
          </form>
        </div>
      )}

      {/* MODAL: LOG MANUAL ACTIVITY */}
      {showActivityModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4" dir="rtl">
          <form
            onSubmit={handleLogManualActivity}
            className="w-full max-w-md bg-[#111A15] rounded-2xl border border-[#1F3027] p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold font-display text-lg text-[#F2F5F3]">تسجيل نشاط زراعي</h3>
              <button
                type="button"
                onClick={() => setShowActivityModal(false)}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[#7D9185] hover:bg-[#16221C] hover:text-[#F2F5F3]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={actPlotId}
                  onChange={(e) => setActPlotId(e.target.value)}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  {plots.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <select
                  value={actType}
                  onChange={(e) => setActType(e.target.value as FarmActivity['type'])}
                  className="min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3]"
                >
                  <option value="fertilization">تسميد</option>
                  <option value="irrigation">ري</option>
                  <option value="inspection">فحص آفات</option>
                  <option value="planting">زراعة / شتل</option>
                  <option value="harvest">تحضير حصاد</option>
                </select>
              </div>
              <input
                type="text"
                required
                value={actTitle}
                onChange={(e) => setActTitle(e.target.value)}
                placeholder="عنوان النشاط (مثال: تسميد أزوتي دفعة أولى)"
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
              />
              <input
                type="date"
                required
                value={actDate}
                onChange={(e) => setActDate(e.target.value)}
                className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] tabular-nums"
              />
              <textarea
                rows={3}
                value={actNotes}
                onChange={(e) => setActNotes(e.target.value)}
                placeholder="ملاحظات إضافية (اختياري)..."
                className="w-full p-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185]"
              />
            </div>
            <button
              type="submit"
              className="w-full min-h-[48px] rounded-xl bg-[#1B7F52] text-white text-sm font-bold hover:bg-[#229662] transition-colors"
            >
              حفظ النشاط
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
