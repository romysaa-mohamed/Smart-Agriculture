import { fetchWeatherForRegion } from '../server/weatherService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const region = typeof req.query?.region === 'string' ? req.query.region : 'الدلتا — الدقهلية';
    const forecast = await fetchWeatherForRegion(region);
    return res.status(200).json(forecast);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر جلب بيانات الطقس.';
    return res.status(502).json({ error: message });
  }
}
