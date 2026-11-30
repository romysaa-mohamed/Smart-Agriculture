import type { CropCatalogItem, DiseaseDiagnosis, OutbreakAlert, Plot } from '../types/ghars';

export interface WeatherForecastData {
  region: string;
  fetchedAt: string;
  isCached?: boolean;
  current: {
    tempC: number;
    humidity: number;
    windKmh: number;
    precipitationMm: number;
  };
  daily: Array<{
    date: string;
    tempMaxC: number;
    tempMinC: number;
    precipitationSumMm: number;
    precipitationProbPct: number;
    et0Mm: number;
  }>;
}

export interface IrrigationDecision {
  action: 'irrigate' | 'delay';
  recommendedMm: number;
  headlineAr: string;
  reasonsAr: string[];
  canAutoIrrigate: boolean;
}

export interface PlotRiskAssessment {
  level: 'low' | 'medium' | 'high';
  labelAr: string;
  score: number;
  factorsAr: string[];
}

export function evaluateIrrigationDecision(
  plot: Plot,
  crop: CropCatalogItem | undefined,
  weather: WeatherForecastData | null,
  isOnline: boolean
): IrrigationDecision {
  const minM = crop?.optimalMoistureMin ?? 45;
  const maxM = crop?.optimalMoistureMax ?? 70;
  const reasons: string[] = [];

  const todayForecast = weather?.daily?.[0];
  const tomorrowForecast = weather?.daily?.[1];
  const expectedRainMm = (todayForecast?.precipitationSumMm ?? 0) + (tomorrowForecast?.precipitationSumMm ?? 0);
  const rainProb = Math.max(todayForecast?.precipitationProbPct ?? 0, tomorrowForecast?.precipitationProbPct ?? 0);

  if (plot.soilMoisture >= maxM) {
    reasons.push(`رطوبة التربة الحالية (${plot.soilMoisture}%) أعلى من الحد الأقصى المطلوب (${maxM}%).`);
    return {
      action: 'delay',
      recommendedMm: 0,
      headlineAr: 'تأجيل الري — رطوبة التربة كافية حالياً',
      reasonsAr: reasons,
      canAutoIrrigate: false,
    };
  }

  if (rainProb >= 55 || expectedRainMm >= 4) {
    reasons.push(`احتمال هطول أمطار خلال 48 ساعة بنسبة ${rainProb}% (${expectedRainMm} مم).`);
    reasons.push(`رطوبة التربة (${plot.soilMoisture}%) لا تزال مقبولة لحين هطول الأمطار.`);
    return {
      action: 'delay',
      recommendedMm: 0,
      headlineAr: 'تأجيل الري — أمطار متوقعة قريباً',
      reasonsAr: reasons,
      canAutoIrrigate: false,
    };
  }

  if (plot.soilMoisture < minM) {
    const deficit = Math.round((minM + 10 - plot.soilMoisture) * 0.8);
    reasons.push(`رطوبة التربة (${plot.soilMoisture}%) أقل من الحد الأدنى الموصى به لمحصول ${plot.cropName} (${minM}%).`);
    if (todayForecast) {
      reasons.push(`معدل البخر-نتح اليومي ${todayForecast.et0Mm} مم ودرجة الحرارة العظمى ${todayForecast.tempMaxC}°م.`);
    } else {
      reasons.push('تم الحساب بناءً على بيانات التربة والمحصول المحفوظة (وضع عدم الاتصال).');
    }

    return {
      action: 'irrigate',
      recommendedMm: Math.max(12, Math.min(45, deficit)),
      headlineAr: `ينصح بالري الآن — حوالي ${Math.max(12, Math.min(45, deficit))} مم`,
      reasonsAr: reasons,
      canAutoIrrigate: plot.equipmentOnline && isOnline,
    };
  }

  reasons.push(`رطوبة التربة (${plot.soilMoisture}%) ضمن النطاق المثالي (${minM}% - ${maxM}%).`);
  return {
    action: 'delay',
    recommendedMm: 0,
    headlineAr: 'لا حاجة للري اليوم — التربة متوازنة',
    reasonsAr: reasons,
    canAutoIrrigate: false,
  };
}

export function calculatePlotRiskScore(
  plot: Plot,
  crop: CropCatalogItem | undefined,
  weather: WeatherForecastData | null,
  plotDiagnoses: DiseaseDiagnosis[],
  approvedAlerts: OutbreakAlert[]
): PlotRiskAssessment {
  let score = 10;
  const factors: string[] = [];

  const minM = crop?.optimalMoistureMin ?? 45;
  const maxM = crop?.optimalMoistureMax ?? 70;

  if (plot.soilMoisture < minM - 10 || plot.soilMoisture > maxM + 12) {
    score += 28;
    factors.push(`انحراف رطوبة التربة (${plot.soilMoisture}%) عن المعدل المثالي للمحصول (${minM}% - ${maxM}%).`);
  }

  const maxTemp = weather?.daily?.[0]?.tempMaxC ?? weather?.current?.tempC ?? 28;
  const humidity = weather?.current?.humidity ?? 55;
  if (maxTemp >= 37) {
    score += 22;
    factors.push(`موجة حرارة مرتفعة متوقعة (${maxTemp}°م) تزيد من إجهاد المحصول.`);
  }
  if (humidity >= 78) {
    score += 18;
    factors.push(`رطوبة جوية مرتفعة (${humidity}%) ترفع احتمالية الإصابات الفطرية.`);
  }

  const severeCases = plotDiagnoses.filter((d) => d.severity === 'high' || d.severity === 'critical');
  const moderateCases = plotDiagnoses.filter((d) => d.severity === 'medium');
  if (severeCases.length > 0) {
    score += 32;
    factors.push(`تسجيل ${severeCases.length} إصابة مرضية عالية/حرجة مؤخراً في هذه القطعة.`);
  } else if (moderateCases.length > 0) {
    score += 16;
    factors.push(`وجود ${moderateCases.length} حالة مرضية متوسطة تحتاج لمتابعة.`);
  }

  const matchingRegionalAlerts = approvedAlerts.filter(
    (a) => a.region === plot.region && (a.cropName === plot.cropName || a.cropName === 'الكل')
  );
  if (matchingRegionalAlerts.length > 0) {
    score += 25;
    factors.push(`تحذير وبائي رسمي نشط في ${plot.region} بخصوص (${matchingRegionalAlerts[0].diseaseName}).`);
  }

  if (factors.length === 0) {
    factors.push('المؤشرات المناخية ورطوبة التربة والحالة الصحية ضمن النطاق الآمن.');
  }

  const clamped = Math.min(100, score);
  if (clamped >= 60) {
    return { level: 'high', labelAr: 'خطورة مرتفعة', score: clamped, factorsAr: factors };
  }
  if (clamped >= 35) {
    return { level: 'medium', labelAr: 'خطورة متوسطة', score: clamped, factorsAr: factors };
  }
  return { level: 'low', labelAr: 'خطورة منخفضة', score: clamped, factorsAr: factors };
}

export function buildCropCalendarTasks(
  plotId: string,
  ownerId: string,
  cropName: string,
  plantingDateStr: string,
  growthDays: number
) {
  const baseDate = new Date(plantingDateStr || new Date().toISOString().slice(0, 10));
  const addDays = (days: number) => {
    const d = new Date(baseDate);
    d.setDate(d.getDate() + days);
    return d.toISOString().slice(0, 10);
  };

  return [
    {
      id: `${plotId}_t_plant`,
      plotId,
      ownerId,
      type: 'planting' as const,
      title: `زراعة وتأسيس محصول ${cropName}`,
      notes: 'تجهيز التربة والتأكد من انتظام الإنبات.',
      scheduledDate: addDays(0),
      status: 'done' as const,
      isAutoTriggered: false,
    },
    {
      id: `${plotId}_t_irrig1`,
      plotId,
      ownerId,
      type: 'irrigation' as const,
      title: `رية المحاياة الأولى — ${cropName}`,
      notes: 'متابعة رطوبة التربة وعدم تغريق البادرات.',
      scheduledDate: addDays(14),
      status: 'pending' as const,
      isAutoTriggered: false,
    },
    {
      id: `${plotId}_t_fert1`,
      plotId,
      ownerId,
      type: 'fertilization' as const,
      title: `الدفعة الأولى من التسميد — ${cropName}`,
      notes: 'توزيع السماد قبل الري مباشرة.',
      scheduledDate: addDays(25),
      status: 'pending' as const,
      isAutoTriggered: false,
    },
    {
      id: `${plotId}_t_insp1`,
      plotId,
      ownerId,
      type: 'inspection' as const,
      title: `فحص دوري للأوراق والآفات — ${cropName}`,
      notes: 'التقاط صورة للأوراق عبر فاحص غرس للتأكد من سلامة المحصول.',
      scheduledDate: addDays(Math.round(growthDays * 0.4)),
      status: 'pending' as const,
      isAutoTriggered: false,
    },
    {
      id: `${plotId}_t_harv`,
      plotId,
      ownerId,
      type: 'harvest' as const,
      title: `موعد الحصاد المتوقع — ${cropName}`,
      notes: 'مراجعة خطة الحصاد وتسجيل الكمية الفعلية وتكلفة الكيلوجرام.',
      scheduledDate: addDays(growthDays),
      status: 'pending' as const,
      isAutoTriggered: false,
    },
  ];
}
