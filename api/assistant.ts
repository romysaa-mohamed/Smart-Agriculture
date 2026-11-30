import { askAgriculturalAssistant } from '../server/geminiService.js';

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }
  try {
    const { question, audioBase64, audioMimeType, history, context } = req.body ?? {};
    if (!question && !audioBase64) {
      return res.status(400).json({ error: 'يرجى كتابة سؤال أو تسجيل صوتي.' });
    }
    if (typeof question === 'string' && question.length > 1500) {
      return res.status(400).json({ error: 'السؤال طويل جداً.' });
    }
    if (typeof audioBase64 === 'string' && audioBase64.length > 8_000_000) {
      return res.status(400).json({ error: 'الملف الصوتي كبير جداً.' });
    }
    const cleanHistory = Array.isArray(history)
      ? history
          .slice(-8)
          .filter(
            (item: any) =>
              item &&
              (item.role === 'user' || item.role === 'model') &&
              typeof item.text === 'string'
          )
      : undefined;

    const result = await askAgriculturalAssistant({
      question: typeof question === 'string' ? question : '',
      audioBase64: typeof audioBase64 === 'string' ? audioBase64 : undefined,
      audioMimeType: typeof audioMimeType === 'string' ? audioMimeType : undefined,
      history: cleanHistory,
      context,
    });
    return res.status(200).json(result);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'تعذر الرد من المساعد الزراعي.';
    return res.status(500).json({ error: message });
  }
}
