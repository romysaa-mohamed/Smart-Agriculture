import { GoogleGenAI, Type, ThinkingLevel, type Content } from '@google/genai';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export interface DiagnosisResult {
  diseaseName: string;
  severity: 'none' | 'low' | 'medium' | 'high' | 'critical';
  confidence: number;
  guidanceAr: string;
  shouldReferToEngineer: boolean;
  disclaimerAr: string;
}

export async function analyzeCropImage(params: {
  imageBase64: string;
  mimeType: string;
  cropName: string;
  region: string;
  notes?: string;
}): Promise<DiagnosisResult> {
  const ai = getGeminiClient();

  const cleanBase64 = params.imageBase64.replace(/^data:image\/\w+;base64,/, '');
  const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
  const mimeType = allowedMimes.includes(params.mimeType) ? params.mimeType : 'image/jpeg';

  const systemInstruction = `أنت خبير تشخيص أمراض النباتات في نظام "غرس" للزراعة الذكية.
مهمتك تحليل صورة النبات بدقة وموضوعية للمساعدة في الاكتشاف المبكر للأمراض.
قواعد صارمة لا يجوز مخالفتها:
1. اكتب كل النصوص باللغة العربية الواضحة المفهومة للمزارع.
2. يُمنع منعاً باتاً ذكر أي أسماء مبيدات تجارية أو كيميائية أو اقتراح أي جرعات أو تركيزات مبيدات.
3. اقتصر في الإرشادات (guidanceAr) على الممارسات الزراعية الوقائية العامة (مثل إزالة الأوراق المصابة، تنظيم الري، تحسين التهوية، استشارة المهندس الزراعي).
4. إذا كان النبات سليماً، اجعل diseaseName = "نبات سليم لا تظهر عليه أعراض مرضية" و severity = "none".
5. حدد مستوى الثقة (confidence) من 0 إلى 100 بصدق؛ وإذا كانت الصورة غير واضحة أو الحالة متوسطة/شديدة/حرجة، أو الثقة أقل من 75%، فاجعل shouldReferToEngineer = true.
6. أعد النتيجة بصيغة JSON مطابقة للمخطط فقط.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType,
            data: cleanBase64,
          },
        },
        {
          text: `المحصول: ${params.cropName}\nالمنطقة: ${params.region}\nملاحظات المزارع: ${params.notes || 'لا توجد'}\nحلل هذه الصورة وحدد المرض المحتمل ودرجة الخطورة ومستوى الثقة والإرشادات الزراعية العامة بدون أي أسماء مبيدات أو جرعات.`,
        },
      ],
    },
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          diseaseName: { type: Type.STRING, description: 'اسم المرض المحتمل بالعربية أو نبات سليم' },
          severity: {
            type: Type.STRING,
            enum: ['none', 'low', 'medium', 'high', 'critical'],
            description: 'درجة الخطورة',
          },
          confidence: { type: Type.NUMBER, description: 'نسبة الثقة من 0 إلى 100' },
          guidanceAr: { type: Type.STRING, description: 'إرشادات زراعية وقائية عامة بدون مبيدات أو جرعات' },
          shouldReferToEngineer: { type: Type.BOOLEAN, description: 'هل تحال الحالة لمهندس زراعي' },
        },
        required: ['diseaseName', 'severity', 'confidence', 'guidanceAr', 'shouldReferToEngineer'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('لم يرد نموذج التشخيص بنتيجة صالحة.');
  }

  const parsed = JSON.parse(rawText) as Omit<DiagnosisResult, 'disclaimerAr'>;
  const confidence = Math.max(0, Math.min(100, Math.round(Number(parsed.confidence) || 0)));
  const severity = (['none', 'low', 'medium', 'high', 'critical'].includes(parsed.severity)
    ? parsed.severity
    : 'medium') as DiagnosisResult['severity'];
  const shouldReferToEngineer =
    Boolean(parsed.shouldReferToEngineer) ||
    confidence < 75 ||
    severity === 'high' ||
    severity === 'critical';

  return {
    diseaseName: String(parsed.diseaseName || 'حالة غير محددة').slice(0, 120),
    severity,
    confidence,
    guidanceAr: String(parsed.guidanceAr || 'يرجى متابعة الحالة مع المهندس الزراعي المختص.').slice(0, 1800),
    shouldReferToEngineer,
    disclaimerAr: 'تنبيه: هذا التشخيص الآلي استرشادي فقط وقد لا يكون دقيقاً بنسبة 100%، ولا يغني عن فحص المهندس الزراعي.',
  };
}

export interface FollowUpComparisonResult {
  progressionStatus: 'improved' | 'stable' | 'worsened';
  statusLabelAr: string;
  comparisonSummaryAr: string;
  nextStepsAr: string;
}

export async function compareCropFollowUpImages(params: {
  previousImageBase64: string;
  currentImageBase64: string;
  cropName: string;
  previousDiseaseName: string;
  region: string;
}): Promise<FollowUpComparisonResult> {
  const ai = getGeminiClient();
  const prevClean = params.previousImageBase64.replace(/^data:image\/\w+;base64,/, '');
  const currClean = params.currentImageBase64.replace(/^data:image\/\w+;base64,/, '');

  const systemInstruction = `أنت خبير متابعة أمراض النباتات في نظام "غرس".
يقوم المستخدم بإرسال صورتين لنفس القطعة الزراعية: الأولى صورة سابقة والثانية صورة متابعة حديثة.
قارن بين الصورتين بدقة لتقييم تطور الحالة الصحية للمحصول.
قواعد صارمة:
1. ممنوع تماماً ذكر أي أسماء مبيدات تجارية أو كيميائية أو اقتراح أي جرعات رش.
2. إذا ظهر تفاقم في الأعراض، انصح بمراجعة المهندس الزراعي فوراً.
3. أعد JSON مطابقاً للمخطط فقط.`;

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: {
      parts: [
        { text: 'الصورة الأولى (السابقة):' },
        { inlineData: { mimeType: 'image/jpeg', data: prevClean } },
        { text: 'الصورة الثانية (المتابعة الحالية):' },
        { inlineData: { mimeType: 'image/jpeg', data: currClean } },
        {
          text: `المحصول: ${params.cropName}\nالمنطقة: ${params.region}\nالتشخيص السابق المسجل: ${params.previousDiseaseName}\nقارن انتشار البقع أو الذبول ولون الأوراق بين الصورتين وحدد هل الحالة في تحسن أم ثبات أم تفاقم مع خطوة المتابعة الوقائية المناسبة.`,
        },
      ],
    },
    config: {
      systemInstruction,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          progressionStatus: { type: Type.STRING, enum: ['improved', 'stable', 'worsened'] },
          statusLabelAr: { type: Type.STRING, description: 'مثال: تحسن ملحوظ أو ثبات الحالة أو تفاقم الأعراض' },
          comparisonSummaryAr: { type: Type.STRING, description: 'وصف المقارنة البصرية بين الصورتين بالعربية' },
          nextStepsAr: { type: Type.STRING, description: 'خطوات متابعة وقائية بدون أي مبيدات أو جرعات' },
        },
        required: ['progressionStatus', 'statusLabelAr', 'comparisonSummaryAr', 'nextStepsAr'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('تعذر إتمام مقارنة صور المتابعة.');
  }
  const parsed = JSON.parse(rawText) as FollowUpComparisonResult;
  const progressionStatus = (['improved', 'stable', 'worsened'].includes(parsed.progressionStatus)
    ? parsed.progressionStatus
    : 'stable') as FollowUpComparisonResult['progressionStatus'];

  return {
    progressionStatus,
    statusLabelAr: String(parsed.statusLabelAr || 'متابعة مستمرة').slice(0, 80),
    comparisonSummaryAr: String(parsed.comparisonSummaryAr || '').slice(0, 1000),
    nextStepsAr: String(parsed.nextStepsAr || '').slice(0, 800),
  };
}

export async function transcribeFarmerAudio(params: {
  audioBase64: string;
  audioMimeType: string;
}): Promise<string> {
  const ai = getGeminiClient();
  const cleanAudio = params.audioBase64.replace(/^data:[^;]+;base64,/, '');

  const response = await ai.models.generateContent({
    model: 'gemini-3.5-transcribe',
    contents: {
      parts: [
        {
          inlineData: {
            mimeType: params.audioMimeType || 'audio/webm',
            data: cleanAudio,
          },
        },
        {
          text: 'فرّغ هذا التسجيل الصوتي باللغة العربية واللهجة المصرية بدقة واكتب النص المنطوق فقط بدون شرح إضافي.',
        },
      ],
    },
  });

  return (response.text ?? '').trim();
}

export async function synthesizeArabicSpeech(text: string): Promise<{ audioBase64: string; mimeType: string }> {
  const ai = getGeminiClient();
  const trimmed = text.trim().slice(0, 1200);
  if (!trimmed) {
    throw new Error('النص المطلوب تحويله لصوت فارغ.');
  }

  const response = await ai.models.generateContent({
    model: 'gemini-3.8-flash-lite-tts',
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: trimmed,
            speechMetadata: {
              style: 'Warm, clear, friendly Egyptian Arabic agricultural advisor',
            },
          },
        ],
      },
    ],
    config: {
      responseModalities: ['AUDIO'],
      speechConfig: {
        voiceConfig: {
          prebuiltVoiceConfig: { voiceName: 'Kore' },
        },
      },
    },
  });

  const audioPart = response.candidates?.[0]?.content?.parts?.[0]?.inlineData;
  if (!audioPart?.data) {
    throw new Error('تعذر توليد الصوت حالياً.');
  }
  return {
    audioBase64: audioPart.data,
    mimeType: audioPart.mimeType || 'audio/wav',
  };
}

export async function askAgriculturalAssistant(params: {
  question: string;
  audioBase64?: string;
  audioMimeType?: string;
  history?: Array<{ role: 'user' | 'model'; text: string }>;
  context?: {
    region?: string;
    crops?: string[];
  };
}): Promise<{ transcript: string; answerAr: string }> {
  const ai = getGeminiClient();

  let effectiveQuestion = params.question.trim();

  // Dedicated Speech AI transcription step when audio is supplied
  if (!effectiveQuestion && params.audioBase64 && params.audioMimeType) {
    try {
      const transcribed = await transcribeFarmerAudio({
        audioBase64: params.audioBase64,
        audioMimeType: params.audioMimeType,
      });
      if (transcribed) {
        effectiveQuestion = transcribed;
      }
    } catch {
      // Fall back to direct audio understanding in gemini-4-hydrogen if transcribe rejects container
    }
  }

  const systemInstruction = `أنت المساعد الزراعي الذكي في تطبيق "غرس"، تتحدث باللهجة المصرية البسيطة والودودة والواضحة عشان تساعد الفلاح والمزارع المصري.
قواعد صارمة:
1. رد دايماً باللهجة المصرية العامية المفهومة والمحترمة، وبإجابات عملية مختصرة (3 إلى 6 جمل).
2. ممنوع تماماً ذكر أي أسماء مبيدات (تجارية أو كيميائية) أو أي جرعات أو مقادير رش نهائياً.
3. لو المشكلة فيها مرض شديد أو محتاجة تدخل دوائي/مبيدات، انصح المزارع يفتح "تذكرة استشارة" للمهندس الزراعي من داخل التطبيق.
4. لا تدّعي أن إجابتك بديل عن المهندس الزراعي.
5. راعي سياق المحادثة السابقة وإقليم المزارع ومحاصيله في إجابتك.`;

  const contextNote = params.context?.crops?.length
    ? `[بيانات المزرعة: المنطقة (${params.context.region || 'مصر'})، المحاصيل (${params.context.crops.join('، ')})]`
    : params.context?.region
    ? `[المنطقة: ${params.context.region}]`
    : '';

  // Multi-turn chat path when text/transcribed text is available
  if (effectiveQuestion) {
    const formattedHistory: Content[] = (params.history ?? [])
      .slice(-8)
      .filter((m) => m.text && m.text.trim().length > 0)
      .map((m) => ({
        role: m.role,
        parts: [{ text: m.text.slice(0, 800) }],
      }));

    const chat = ai.chats.create({
      model: 'gemini-4-hydrogen',
      history: formattedHistory,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const promptText = contextNote ? `${contextNote}\n${effectiveQuestion}` : effectiveQuestion;
    const response = await chat.sendMessage({ message: promptText });
    const answerAr = (response.text ?? '').trim();
    if (!answerAr) {
      throw new Error('لم يرد المساعد الذكي بإجابة.');
    }
    return {
      transcript: effectiveQuestion.slice(0, 800),
      answerAr: answerAr.slice(0, 2000),
    };
  }

  // Direct multimodal audio fallback when audio couldn't be pre-transcribed
  if (params.audioBase64 && params.audioMimeType) {
    const cleanAudio = params.audioBase64.replace(/^data:[^;]+;base64,/, '');
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: {
        parts: [
          {
            inlineData: {
              mimeType: params.audioMimeType,
              data: cleanAudio,
            },
          },
          {
            text: `${contextNote}\nاسمع التسجيل الصوتي للمزارع باللهجة المصرية، اكتب نص السؤال في transcript وأجب عليه في answerAr بدون أي مبيدات أو جرعات.`,
          },
        ],
      },
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transcript: { type: Type.STRING },
            answerAr: { type: Type.STRING },
          },
          required: ['transcript', 'answerAr'],
        },
      },
    });
    const rawText = (response.text ?? '').trim();
    if (!rawText) {
      throw new Error('لم يرد المساعد الذكي بإجابة.');
    }
    const parsed = JSON.parse(rawText) as { transcript: string; answerAr: string };
    return {
      transcript: String(parsed.transcript || 'رسالة صوتية').slice(0, 800),
      answerAr: String(parsed.answerAr || '').slice(0, 2000),
    };
  }

  throw new Error('يرجى كتابة سؤال أو إرسال تسجيل صوتي.');
}

export async function forecastCropYield(params: {
  cropName: string;
  areaFeddan: number;
  region: string;
  season: string;
  pastHarvests: Array<{ actualYieldKg: number; areaFeddan?: number }>;
  diseaseCount: number;
  soilMoisture?: number;
  plantingDate?: string;
  weatherSummary?: string;
}): Promise<{
  predictedYieldKg: number;
  estimatedHarvestWindow: string;
  confidenceLabel: 'high' | 'low';
  explanationAr: string;
}> {
  const ai = getGeminiClient();

  const historySummary =
    params.pastHarvests.length > 0
      ? `سجلات المواسم السابقة لنفس المحصول: ${params.pastHarvests
          .map((h) => `${h.actualYieldKg} كجم`)
          .join('، ')}`
      : 'لا توجد سجلات مواسم سابقة مسجلة لهذا المحصول (تقدير منخفض الثقة).';

  const envDetails = [
    params.plantingDate ? `تاريخ الزراعة: ${params.plantingDate}` : '',
    typeof params.soilMoisture === 'number' ? `رطوبة التربة الحالية: ${params.soilMoisture}%` : '',
    params.weatherSummary ? `حالة الطقس المتوقعة: ${params.weatherSummary}` : '',
  ]
    .filter(Boolean)
    .join(' | ');

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `توقع إنتاجية محصول "${params.cropName}" لمساحة ${params.areaFeddan} فدان في منطقة ${params.region} (موسم ${params.season}).
عدد الإصابات المرضية المسجلة بالقطعة: ${params.diseaseCount}.
${envDetails ? `بيانات التربة والمناخ: ${envDetails}` : ''}
${historySummary}
أرجع JSON يتضمن: predictedYieldKg (رقم بالكيلوجرام)، estimatedHarvestWindow (تاريخ أو فترة تقديرية مثل "بعد 45-55 يوماً" أو الشهر المتوقع)، confidenceLabel ("high" إذا وجد تاريخ مواسم سابقة وإلا "low")، و explanationAr (شرح موجز بالعربية يوضح تأثير الطقس أو الرطوبة أو الإصابات والسجل التاريخي).`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          predictedYieldKg: { type: Type.NUMBER },
          estimatedHarvestWindow: { type: Type.STRING },
          confidenceLabel: { type: Type.STRING, enum: ['high', 'low'] },
          explanationAr: { type: Type.STRING },
        },
        required: ['predictedYieldKg', 'estimatedHarvestWindow', 'confidenceLabel', 'explanationAr'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('تعذر توليد التنبؤ بالإنتاجية.');
  }
  const parsed = JSON.parse(rawText) as {
    predictedYieldKg: number;
    estimatedHarvestWindow: string;
    confidenceLabel: 'high' | 'low';
    explanationAr: string;
  };
  return {
    predictedYieldKg: Math.max(1, Math.round(Number(parsed.predictedYieldKg) || 1000)),
    estimatedHarvestWindow: String(parsed.estimatedHarvestWindow || 'خلال الموسم الحالي').slice(0, 80),
    confidenceLabel: params.pastHarvests.length >= 2 && parsed.confidenceLabel === 'high' ? 'high' : 'low',
    explanationAr: String(parsed.explanationAr || '').slice(0, 600),
  };
}

export interface AIIrrigationRecommendation {
  action: 'irrigate' | 'delay';
  recommendedMm: number;
  bestTimeAr: string;
  headlineAr: string;
  reasonsAr: string[];
}

export async function recommendIrrigationWithAI(params: {
  cropName: string;
  region: string;
  soilMoisture: number;
  optimalMoistureMin: number;
  optimalMoistureMax: number;
  plantingDate?: string;
  weatherDaily: Array<{
    date: string;
    tempMaxC: number;
    precipitationSumMm: number;
    precipitationProbPct: number;
    et0Mm: number;
  }>;
  currentHumidity?: number;
}): Promise<AIIrrigationRecommendation> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `أنت نظام توصية الري الذكي في منصة "غرس".
بيانات القطعة:
- المحصول: ${params.cropName}
- المنطقة: ${params.region}
- تاريخ الزراعة: ${params.plantingDate || 'غير محدد'}
- رطوبة التربة الحالية (من الحساس): ${params.soilMoisture}%
- النطاق المثالي للرطوبة لهذا المحصول: ${params.optimalMoistureMin}% إلى ${params.optimalMoistureMax}%
- الرطوبة الجوية الحالية: ${params.currentHumidity ?? 50}%
- توقعات الطقس للأيام القادمة: ${JSON.stringify(params.weatherDaily.slice(0, 3))}

حدّد هل ينبغي الري الآن أم تأجيله، مع كمية المياه المقترحة بالمليمتر (0 إذا كان تأجيلاً)، وأفضل وقت في اليوم للري، وعنواناً موجزاً، و2-3 أسباب واضحة بالعربية المبسطة للمزارع. لا تذكر أي مبيدات أو كيماويات.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          action: { type: Type.STRING, enum: ['irrigate', 'delay'] },
          recommendedMm: { type: Type.NUMBER },
          bestTimeAr: { type: Type.STRING },
          headlineAr: { type: Type.STRING },
          reasonsAr: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['action', 'recommendedMm', 'bestTimeAr', 'headlineAr', 'reasonsAr'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('تعذر توليد توصية الري الذكي.');
  }
  const parsed = JSON.parse(rawText) as AIIrrigationRecommendation;
  const action = parsed.action === 'irrigate' ? 'irrigate' : 'delay';
  return {
    action,
    recommendedMm: action === 'irrigate' ? Math.max(8, Math.min(50, Math.round(Number(parsed.recommendedMm) || 20))) : 0,
    bestTimeAr: String(parsed.bestTimeAr || 'في الصباح الباكر أو بعد العصر').slice(0, 100),
    headlineAr: String(parsed.headlineAr || '').slice(0, 160),
    reasonsAr: Array.isArray(parsed.reasonsAr) ? parsed.reasonsAr.slice(0, 4).map((r) => String(r).slice(0, 240)) : [],
  };
}

export interface AIRiskPredictionResult {
  level: 'low' | 'medium' | 'high';
  score: number;
  headlineAr: string;
  factorsAr: string[];
  preventiveActionsAr: string[];
}

export async function predictPlotRiskWithAI(params: {
  plotName: string;
  cropName: string;
  region: string;
  season: string;
  soilMoisture: number;
  optimalMoistureMin: number;
  optimalMoistureMax: number;
  weatherSummary: string;
  recentDiseases: Array<{ diseaseName: string; severity: string }>;
  regionalAlerts: Array<{ diseaseName: string; cropName: string; severity: string }>;
}): Promise<AIRiskPredictionResult> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `أنت محرك التنبؤ بالمخاطر الزراعية في منصة "غرس".
احسب درجة المخاطرة للقطعة الزراعية مع تفسير الأسباب بوضوح (Explainable Risk Score):
- القطعة: ${params.plotName} (${params.cropName}) - المنطقة: ${params.region} - الموسم: ${params.season}
- رطوبة التربة: ${params.soilMoisture}% (المثالي: ${params.optimalMoistureMin}%-${params.optimalMoistureMax}%)
- الطقس المتوقع: ${params.weatherSummary}
- إصابات القطعة المسجلة مؤخراً: ${params.recentDiseases.length ? JSON.stringify(params.recentDiseases) : 'لا توجد'}
- التحذيرات الوبائية المعتمدة في المنطقة: ${params.regionalAlerts.length ? JSON.stringify(params.regionalAlerts) : 'لا توجد'}

قواعد: لا تذكر أي أسماء مبيدات أو جرعات. أعد النتيجة بصيغة JSON فقط.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          level: { type: Type.STRING, enum: ['low', 'medium', 'high'] },
          score: { type: Type.NUMBER, description: 'نسبة المخاطرة من 0 إلى 100' },
          headlineAr: { type: Type.STRING },
          factorsAr: { type: Type.ARRAY, items: { type: Type.STRING } },
          preventiveActionsAr: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['level', 'score', 'headlineAr', 'factorsAr', 'preventiveActionsAr'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('تعذر حساب تقييم المخاطر.');
  }
  const parsed = JSON.parse(rawText) as AIRiskPredictionResult;
  const score = Math.max(0, Math.min(100, Math.round(Number(parsed.score) || 25)));
  const level: AIRiskPredictionResult['level'] =
    parsed.level === 'high' || parsed.level === 'medium' || parsed.level === 'low'
      ? parsed.level
      : score >= 60
      ? 'high'
      : score >= 35
      ? 'medium'
      : 'low';

  return {
    level,
    score,
    headlineAr: String(parsed.headlineAr || '').slice(0, 160),
    factorsAr: Array.isArray(parsed.factorsAr) ? parsed.factorsAr.slice(0, 4).map((x) => String(x).slice(0, 240)) : [],
    preventiveActionsAr: Array.isArray(parsed.preventiveActionsAr)
      ? parsed.preventiveActionsAr.slice(0, 3).map((x) => String(x).slice(0, 240))
      : [],
  };
}

export interface AnomalyDetectionResult {
  executiveBriefAr: string;
  anomalies: Array<{
    region: string;
    cropName: string;
    diseaseName: string;
    caseCount: number;
    severity: 'medium' | 'high' | 'critical';
    confidencePct: number;
    evidenceSummaryAr: string;
    draftedGuidanceAr: string;
  }>;
}

export async function detectOutbreakAnomalies(params: {
  clusters: Array<{
    region: string;
    cropName: string;
    diseaseName: string;
    caseCount: number;
    severeCount: number;
  }>;
}): Promise<AnomalyDetectionResult> {
  const ai = getGeminiClient();

  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `أنت محرك اكتشاف الشذوذ والإنذار المبكر للأوبئة الزراعية في نظام "غرس".
هذه إحصاءات مجمعة ومجهولة الهوية لبلاغات أمراض النباتات عبر المناطق:
${JSON.stringify(params.clusters)}

حلّل هذه التجمعات وحدّد البؤر غير المعتادة أو التي تنذر بتفشي وبائي يستدعي تدخل المهندسين والجهات الرقابية.
لا تذكر أي أسماء مبيدات تجارية أو جرعات؛ اقتصر على الإرشادات الوقائية والتوجيه الميداني. أعد JSON مطابقاً للمخطط.`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveBriefAr: { type: Type.STRING, description: 'ملخص تنفيذي عن الوضع الوبائي العام بالعربية' },
          anomalies: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                region: { type: Type.STRING },
                cropName: { type: Type.STRING },
                diseaseName: { type: Type.STRING },
                caseCount: { type: Type.NUMBER },
                severity: { type: Type.STRING, enum: ['medium', 'high', 'critical'] },
                confidencePct: { type: Type.NUMBER },
                evidenceSummaryAr: { type: Type.STRING },
                draftedGuidanceAr: { type: Type.STRING },
              },
              required: [
                'region',
                'cropName',
                'diseaseName',
                'caseCount',
                'severity',
                'confidencePct',
                'evidenceSummaryAr',
                'draftedGuidanceAr',
              ],
            },
          },
        },
        required: ['executiveBriefAr', 'anomalies'],
      },
    },
  });

  const rawText = (response.text ?? '').trim();
  if (!rawText) {
    throw new Error('تعذر تشغيل تحليل الشذوذ الوبائي.');
  }
  const parsed = JSON.parse(rawText) as AnomalyDetectionResult;
  return {
    executiveBriefAr: String(parsed.executiveBriefAr || '').slice(0, 800),
    anomalies: Array.isArray(parsed.anomalies)
      ? parsed.anomalies.slice(0, 8).map((a) => ({
          region: String(a.region || '').slice(0, 80),
          cropName: String(a.cropName || '').slice(0, 80),
          diseaseName: String(a.diseaseName || '').slice(0, 120),
          caseCount: Math.max(1, Math.round(Number(a.caseCount) || 1)),
          severity: (['medium', 'high', 'critical'].includes(a.severity) ? a.severity : 'high') as
            | 'medium'
            | 'high'
            | 'critical',
          confidencePct: Math.max(10, Math.min(100, Math.round(Number(a.confidencePct) || 75))),
          evidenceSummaryAr: String(a.evidenceSummaryAr || '').slice(0, 500),
          draftedGuidanceAr: String(a.draftedGuidanceAr || '').slice(0, 600),
        }))
      : [],
  };
}
