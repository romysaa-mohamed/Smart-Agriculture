import React, { useRef, useState } from 'react';
import { Mic, Square, Send, Volume2, VolumeX, X, WifiOff, MessageSquare, Loader2 } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';

interface ChatTurn {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  audioDataUrl?: string;
}

interface VoiceAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  region: string;
  crops: string[];
}

const QUICK_PROMPTS = [
  'إمتى أروي القمح لو الجو حر بكرة؟',
  'ورق الطماطم بيصفر من تحت، أعمل إيه مبدئياً؟',
  'إزاي أجهز الأرض قبل الزراعة عشان أقلل الآفات؟',
];

export const VoiceAssistantDrawer: React.FC<VoiceAssistantDrawerProps> = ({
  isOpen,
  onClose,
  region,
  crops,
}) => {
  const isOnline = useOnlineStatus();
  const [input, setInput] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [speakingMsgId, setSpeakingMsgId] = useState<string | null>(null);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      id: 'welcome',
      sender: 'assistant',
      text: 'أهلاً بك في مساعد غرس. اسألني بصوتك أو بالكتابة باللهجة المصرية عن الري أو الزراعة أو رعاية المحاصيل.',
    },
  ]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const audioPlayerRef = useRef<HTMLAudioElement | null>(null);

  if (!isOpen) return null;

  const stopAllAudio = () => {
    if (audioPlayerRef.current) {
      audioPlayerRef.current.pause();
      audioPlayerRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMsgId(null);
  };

  const speakArabic = async (msgId: string, text: string, cachedUrl?: string) => {
    stopAllAudio();
    setSpeakingMsgId(msgId);

    const playUrl = async (url: string) => {
      const player = new Audio(url);
      audioPlayerRef.current = player;
      player.onended = () => setSpeakingMsgId(null);
      player.onerror = () => setSpeakingMsgId(null);
      await player.play();
    };

    if (cachedUrl) {
      try {
        await playUrl(cachedUrl);
        return;
      } catch {
        // Fallback below
      }
    }

    if (isOnline) {
      try {
        const res = await fetch('/api/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text }),
        });
        if (res.ok) {
          const data = (await res.json()) as { audioBase64?: string; mimeType?: string };
          if (data.audioBase64) {
            const audioUrl = `data:${data.mimeType || 'audio/wav'};base64,${data.audioBase64}`;
            setMessages((prev) =>
              prev.map((m) => (m.id === msgId ? { ...m, audioDataUrl: audioUrl } : m))
            );
            await playUrl(audioUrl);
            return;
          }
        }
      } catch {
        // Fallback to browser synthesis if available
      }
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = 'ar-EG';
        utter.rate = 0.95;
        utter.onend = () => setSpeakingMsgId(null);
        utter.onerror = () => setSpeakingMsgId(null);
        window.speechSynthesis.speak(utter);
        return;
      } catch {
        // Not supported
      }
    }
    setSpeakingMsgId(null);
  };

  const sendToAssistant = async (payload: { question?: string; audioBase64?: string; audioMimeType?: string }) => {
    if (!isOnline) {
      setErrorMsg('المساعد الصوتي يتطلب اتصالاً بالإنترنت.');
      return;
    }
    setErrorMsg(null);
    setIsSending(true);

    const historyPayload = messages
      .filter((m) => m.id !== 'welcome')
      .slice(-8)
      .map((m) => ({
        role: m.sender === 'user' ? ('user' as const) : ('model' as const),
        text: m.text,
      }));

    const pendingId = `u_${Date.now()}`;
    if (payload.question) {
      setMessages((prev) => [...prev, { id: pendingId, sender: 'user', text: payload.question! }]);
    } else {
      setMessages((prev) => [...prev, { id: pendingId, sender: 'user', text: 'جاري تفريغ التسجيل الصوتي...' }]);
    }

    try {
      const res = await fetch('/api/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          history: historyPayload,
          context: { region, crops },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || 'تعذر الاتصال بالمساعد.');
      }

      if (!payload.question && data.transcript) {
        setMessages((prev) =>
          prev.map((m) => (m.id === pendingId ? { ...m, text: data.transcript } : m))
        );
      }

      const answer = String(data.answerAr || 'يرجى استشارة المهندس الزراعي للتفاصيل.');
      const answerId = `a_${Date.now()}`;
      setMessages((prev) => [...prev, { id: answerId, sender: 'assistant', text: answer }]);

      if (autoSpeak) {
        speakArabic(answerId, answer);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء إرسال السؤال.');
    } finally {
      setIsSending(false);
    }
  };

  const startRecording = async () => {
    if (!isOnline) {
      setErrorMsg('المساعد الصوتي يتطلب اتصالاً بالإنترنت.');
      return;
    }
    stopAllAudio();
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : '';
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const reader = new FileReader();
        reader.onload = () => {
          const base64 = String(reader.result);
          sendToAssistant({
            audioBase64: base64,
            audioMimeType: blob.type || 'audio/webm',
          });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      setIsRecording(true);
    } catch {
      setErrorMsg('تعذر الوصول للميكروفون. تأكد من السماح بصلاحية الميكروفون أو اكتب سؤالك.');
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const q = input.trim();
    if (!q || isSending) return;
    setInput('');
    sendToAssistant({ question: q });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4" dir="rtl">
      <div className="w-full sm:max-w-lg bg-[#111A15] rounded-t-3xl sm:rounded-2xl border border-[#1F3027] flex flex-col max-h-[88vh] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-[#1F3027] bg-[#0D1511] text-[#F2F5F3]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#E09F3E] text-[#090F0C] flex items-center justify-center shrink-0">
              <MessageSquare className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold font-display text-[#F2F5F3] text-base">مساعد غرس الذكي</h3>
              <p className="text-[11px] text-[#7D9185]">محادثة وصوت باللهجة المصرية · لا يصف مبيدات</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => {
                const next = !autoSpeak;
                setAutoSpeak(next);
                if (!next) stopAllAudio();
              }}
              title={autoSpeak ? 'إيقاف النطق التلقائي' : 'تفعيل النطق التلقائي'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#B2C2B8] hover:bg-[#16221C]"
            >
              {autoSpeak ? <Volume2 className="w-5 h-5 text-[#E09F3E]" /> : <VolumeX className="w-5 h-5" />}
            </button>
            <button
              type="button"
              onClick={() => {
                stopAllAudio();
                onClose();
              }}
              aria-label="إغلاق"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-[#B2C2B8] hover:bg-[#16221C]"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#090F0C]">
          {!isOnline && (
            <div className="flex items-center gap-2 p-3 rounded-xl bg-[#291F0D] border border-[#4F3B17] text-xs text-[#F5B74F]">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>أنت غير متصل بالإنترنت. يتطلب المساعد الصوتي اتصالاً بالشبكة.</span>
            </div>
          )}

          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.sender === 'user' ? 'justify-start' : 'justify-end'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.sender === 'user'
                    ? 'bg-[#1B7F52] text-white'
                    : 'bg-[#111A15] border border-[#1F3027] text-[#F2F5F3]'
                }`}
              >
                <p className="whitespace-pre-line">{msg.text}</p>
                {msg.sender === 'assistant' && (
                  <button
                    type="button"
                    onClick={() =>
                      speakingMsgId === msg.id
                        ? stopAllAudio()
                        : speakArabic(msg.id, msg.text, msg.audioDataUrl)
                    }
                    className="mt-2 inline-flex items-center gap-1 text-xs font-bold text-[#4ADE80] hover:underline"
                  >
                    {speakingMsgId === msg.id ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        إيقاف الصوت
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5" />
                        استماع بالصوت
                      </>
                    )}
                  </button>
                )}
              </div>
            </div>
          ))}

          {isSending && (
            <div className="text-xs text-[#7D9185] px-2 flex items-center gap-1.5">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-[#4ADE80]" />
              جاري تحضير الرد باللهجة المصرية...
            </div>
          )}

          {errorMsg && (
            <div className="p-3 rounded-xl bg-[#2D1416] border border-[#5C2429] text-xs text-[#F87171]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Quick Prompts */}
        <div className="px-4 py-2.5 border-t border-[#1F3027] bg-[#0D1511] flex gap-2 overflow-x-auto">
          {QUICK_PROMPTS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={!isOnline || isSending}
              onClick={() => sendToAssistant({ question: q })}
              className="text-xs px-3 py-1.5 rounded-lg bg-[#16221C] border border-[#2B4035] hover:bg-[#1F3027] text-[#B2C2B8] hover:text-[#F2F5F3] whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              {q}
            </button>
          ))}
        </div>

        {/* Input + Voice */}
        <form onSubmit={handleSubmit} className="p-3 border-t border-[#1F3027] bg-[#111A15] flex items-center gap-2 pb-safe">
          <button
            type="button"
            onClick={isRecording ? stopRecording : startRecording}
            disabled={!isOnline || isSending}
            aria-label={isRecording ? 'إيقاف التسجيل' : 'تسجيل صوتي'}
            className={`min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center shrink-0 transition-colors ${
              isRecording
                ? 'bg-red-600 text-white'
                : 'bg-[#291F0D] text-[#E09F3E] hover:bg-[#3A2C13] border border-[#4F3B17]'
            } disabled:opacity-50`}
          >
            {isRecording ? <Square className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={isRecording ? 'جاري الاستماع لصوتك...' : 'اكتب سؤالك هنا أو اضغط الميكروفون...'}
            disabled={!isOnline || isRecording || isSending}
            className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-[#2B4035] bg-[#16221C] text-sm text-[#F2F5F3] placeholder:text-[#7D9185] focus:outline-none focus:ring-2 focus:ring-[#1B7F52]"
          />

          <button
            type="submit"
            disabled={!isOnline || !input.trim() || isSending}
            aria-label="إرسال"
            className="min-h-[48px] min-w-[48px] rounded-xl bg-[#1B7F52] text-white flex items-center justify-center hover:bg-[#229662] disabled:opacity-50 shrink-0"
          >
            <Send className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
};
