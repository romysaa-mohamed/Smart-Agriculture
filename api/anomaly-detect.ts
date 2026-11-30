import { detectOutbreakAnomalies } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const { clusters } = req.body ?? {};
    if (!Array.isArray(clusters) || clusters.length === 0) {
      return res.status(400).json({ error: 'لا توجد بيانات بلاغات كافية لتحليل الشذوذ.' });
    }
    const result = await detectOutbreakAnomalies({
      clusters: clusters.slice(0, 40),
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر تحليل الشذوذ الوبائي.';
    return res.status(500).json({ error: message });
  }
}
