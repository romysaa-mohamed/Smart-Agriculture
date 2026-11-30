import { predictPlotRiskWithAI } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const {
      plotName,
      cropName,
      region,
      season,
      soilMoisture,
      optimalMoistureMin,
      optimalMoistureMax,
      weatherSummary,
      recentDiseases,
      regionalAlerts,
    } = req.body ?? {};

    if (!cropName || typeof cropName !== 'string') {
      return res.status(400).json({ error: 'بيانات المحصول مطلوبة.' });
    }

    const result = await predictPlotRiskWithAI({
      plotName: typeof plotName === 'string' ? plotName.slice(0, 80) : 'القطعة',
      cropName: cropName.slice(0, 80),
      region: typeof region === 'string' ? region.slice(0, 80) : 'مصر',
      season: typeof season === 'string' ? season.slice(0, 30) : 'winter',
      soilMoisture: Number(soilMoisture) || 50,
      optimalMoistureMin: Number(optimalMoistureMin) || 45,
      optimalMoistureMax: Number(optimalMoistureMax) || 70,
      weatherSummary: typeof weatherSummary === 'string' ? weatherSummary.slice(0, 250) : 'طقس مستقر',
      recentDiseases: Array.isArray(recentDiseases) ? recentDiseases.slice(0, 6) : [],
      regionalAlerts: Array.isArray(regionalAlerts) ? regionalAlerts.slice(0, 5) : [],
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر تقييم المخاطر الزراعية.';
    return res.status(500).json({ error: message });
  }
}
