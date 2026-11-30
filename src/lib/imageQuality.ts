export interface ImageQualityResult {
  isAcceptable: boolean;
  qualityScore: number;
  brightness: number;
  sharpness: number;
  issues: string[];
  resizedBase64: string;
  thumbDataUrl: string;
  mimeType: string;
}

export async function checkAndCompressPlantImage(file: File): Promise<ImageQualityResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('تعذر قراءة ملف الصورة.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('ملف الصورة غير صالح.'));
    image.src = dataUrl;
  });

  // Resize for Gemini Vision (max 1024px)
  const maxDim = 1024;
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر معالجة الصورة.');
  ctx.drawImage(img, 0, 0, w, h);

  // Sample 128x128 grid for brightness and Laplacian sharpness (UC-12)
  const sampleSize = 128;
  const sampleCanvas = document.createElement('canvas');
  sampleCanvas.width = sampleSize;
  sampleCanvas.height = sampleSize;
  const sCtx = sampleCanvas.getContext('2d');
  if (!sCtx) throw new Error('تعذر تحليل جودة الصورة.');
  sCtx.drawImage(img, 0, 0, sampleSize, sampleSize);
  const pixels = sCtx.getImageData(0, 0, sampleSize, sampleSize).data;

  const gray = new Float32Array(sampleSize * sampleSize);
  let brightnessSum = 0;
  for (let i = 0; i < sampleSize * sampleSize; i++) {
    const r = pixels[i * 4];
    const g = pixels[i * 4 + 1];
    const b = pixels[i * 4 + 2];
    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    gray[i] = lum;
    brightnessSum += lum;
  }
  const avgBrightness = brightnessSum / (sampleSize * sampleSize);

  // Compute Laplacian variance for focus/sharpness
  let lapSum = 0;
  let lapSqSum = 0;
  let count = 0;
  for (let y = 1; y < sampleSize - 1; y++) {
    for (let x = 1; x < sampleSize - 1; x++) {
      const idx = y * sampleSize + x;
      const lap =
        4 * gray[idx] -
        gray[idx - 1] -
        gray[idx + 1] -
        gray[idx - sampleSize] -
        gray[idx + sampleSize];
      lapSum += lap;
      lapSqSum += lap * lap;
      count++;
    }
  }
  const meanLap = lapSum / count;
  const variance = lapSqSum / count - meanLap * meanLap;

  const issues: string[] = [];
  if (avgBrightness < 42) {
    issues.push('الإضاءة ضعيفة جداً — يرجى التصوير في ضوء النهار أو إضاءة أوضح.');
  } else if (avgBrightness > 235) {
    issues.push('الإضاءة ساطعة بشكل مفرط — تجنب انعكاس الشمس المباشر على الورقة.');
  }

  if (variance < 38) {
    issues.push('الصورة مهزوزة أو غير واضحة — ثبت الهاتف واقترب قليلاً من الورقة المصابة.');
  }

  const brightnessScore = avgBrightness >= 42 && avgBrightness <= 235 ? 50 : 20;
  const sharpnessScore = Math.min(50, Math.round((variance / 180) * 50));
  const qualityScore = Math.max(10, Math.min(100, brightnessScore + sharpnessScore));

  // Thumbnail for Firestore (< 100 KB)
  const thumbMax = 360;
  const tScale = Math.min(1, thumbMax / Math.max(img.width, img.height));
  const thumbCanvas = document.createElement('canvas');
  thumbCanvas.width = Math.max(1, Math.round(img.width * tScale));
  thumbCanvas.height = Math.max(1, Math.round(img.height * tScale));
  const tCtx = thumbCanvas.getContext('2d');
  tCtx?.drawImage(img, 0, 0, thumbCanvas.width, thumbCanvas.height);

  return {
    isAcceptable: issues.length === 0,
    qualityScore,
    brightness: Math.round(avgBrightness),
    sharpness: Math.round(variance),
    issues,
    resizedBase64: canvas.toDataURL('image/jpeg', 0.82),
    thumbDataUrl: thumbCanvas.toDataURL('image/jpeg', 0.65),
    mimeType: 'image/jpeg',
  };
}
