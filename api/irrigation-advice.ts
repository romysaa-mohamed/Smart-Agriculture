import { recommendIrrigationWithAI } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const {
      cropName,
      region,
      soilMoisture,
      optimalMoistureMin,
      optimalMoistureMax,
      plantingDate,
      weatherDaily,
      currentHumidity,
    } = req.body ?? {};

    if (!cropName || typeof cropName !== 'string' || typeof soilMoisture !== 'number') {
      return res.status(400).json({ error: 'بيانات المحصول ورطوبة التربة مطلوبة.' });
    }

    const result = await recommendIrrigationWithAI({
      cropName: cropName.slice(0, 80),
      region: typeof region === 'string' ? region.slice(0, 80) : 'مصر',
      soilMoisture,
      optimalMoistureMin: Number(optimalMoistureMin) || 45,
      optimalMoistureMax: Number(optimalMoistureMax) || 70,
      plantingDate: typeof plantingDate === 'string' ? plantingDate.slice(0, 30) : undefined,
      weatherDaily: Array.isArray(weatherDaily) ? weatherDaily.slice(0, 5) : [],
      currentHumidity: typeof currentHumidity === 'number' ? currentHumidity : undefined,
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر حساب توصية الري الذكي.';
    return res.status(500).json({ error: message });
  }
}
