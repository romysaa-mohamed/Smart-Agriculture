import { forecastCropYield } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const {
      cropName,
      areaFeddan,
      region,
      season,
      pastHarvests,
      diseaseCount,
      soilMoisture,
      plantingDate,
      weatherSummary,
    } = req.body ?? {};
    if (!cropName || typeof cropName !== 'string' || !areaFeddan) {
      return res.status(400).json({ error: 'بيانات المحصول والمساحة مطلوبة.' });
    }
    const result = await forecastCropYield({
      cropName: cropName.slice(0, 80),
      areaFeddan: Number(areaFeddan) || 1,
      region: typeof region === 'string' ? region.slice(0, 80) : 'الدلتا',
      season: typeof season === 'string' ? season.slice(0, 30) : 'winter',
      pastHarvests: Array.isArray(pastHarvests) ? pastHarvests.slice(0, 10) : [],
      diseaseCount: Number(diseaseCount) || 0,
      soilMoisture: typeof soilMoisture === 'number' ? soilMoisture : undefined,
      plantingDate: typeof plantingDate === 'string' ? plantingDate.slice(0, 30) : undefined,
      weatherSummary: typeof weatherSummary === 'string' ? weatherSummary.slice(0, 200) : undefined,
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر حساب التوقع.';
    return res.status(500).json({ error: message });
  }
}
