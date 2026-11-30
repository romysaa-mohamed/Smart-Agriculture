import { synthesizeArabicSpeech } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const { text } = req.body ?? {};
    if (!text || typeof text !== 'string') {
      return res.status(400).json({ error: 'النص المطلوب نطقه مطلوب.' });
    }
    const result = await synthesizeArabicSpeech(text);
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر تحويل النص إلى صوت.';
    return res.status(500).json({ error: message });
  }
}
