import { compareCropFollowUpImages } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const { previousImageBase64, currentImageBase64, cropName, previousDiseaseName, region } = req.body ?? {};
    if (!previousImageBase64 || !currentImageBase64 || typeof previousImageBase64 !== 'string' || typeof currentImageBase64 !== 'string') {
      return res.status(400).json({ error: 'صورتا المتابعة السابقتان والحاليتان مطلوبتان.' });
    }
    if (previousImageBase64.length > 8_000_000 || currentImageBase64.length > 8_000_000) {
      return res.status(400).json({ error: 'حجم الصور كبير جداً.' });
    }
    const result = await compareCropFollowUpImages({
      previousImageBase64,
      currentImageBase64,
      cropName: typeof cropName === 'string' ? cropName.slice(0, 80) : 'محصول زراعي',
      previousDiseaseName: typeof previousDiseaseName === 'string' ? previousDiseaseName.slice(0, 120) : 'غير محدد',
      region: typeof region === 'string' ? region.slice(0, 80) : 'مصر',
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر مقارنة صور المتابعة.';
    return res.status(500).json({ error: message });
  }
}
