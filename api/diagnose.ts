import { analyzeCropImage } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const { imageBase64, mimeType, cropName, region, notes } = req.body ?? {};
    if (!imageBase64 || typeof imageBase64 !== 'string' || imageBase64.length > 8_000_000) {
      return res.status(400).json({ error: 'صورة غير صالحة أو حجمها كبير جداً.' });
    }
    if (!cropName || typeof cropName !== 'string') {
      return res.status(400).json({ error: 'يرجى تحديد اسم المحصول.' });
    }
    const result = await analyzeCropImage({
      imageBase64,
      mimeType: typeof mimeType === 'string' ? mimeType : 'image/jpeg',
      cropName: cropName.slice(0, 80),
      region: typeof region === 'string' ? region.slice(0, 80) : 'الدلتا',
      notes: typeof notes === 'string' ? notes.slice(0, 400) : undefined,
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر تحليل الصورة حالياً.';
    return res.status(500).json({ error: message });
  }
}
