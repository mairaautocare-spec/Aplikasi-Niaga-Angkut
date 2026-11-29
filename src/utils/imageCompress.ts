export interface CompressedImageResult {
  dataUrl: string;
  fileName: string;
  byteLength: number;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
    img.src = src;
  });
}

/**
 * Kompres foto Surat Jalan agar ringan disimpan di Firestore/HP (< 500 KB),
 * namun tetap tajam terbaca untuk tulisan & angka tiket timbang.
 */
export async function compressSuratJalanImage(file: File): Promise<CompressedImageResult> {
  const rawDataUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawDataUrl);

  const maxSide = 1280;
  const scale = Math.min(1, maxSide / Math.max(img.width || 1, img.height || 1));
  const targetWidth = Math.max(1, Math.round((img.width || 800) * scale));
  const targetHeight = Math.max(1, Math.round((img.height || 600) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetWidth;
  canvas.height = targetHeight;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Perangkat tidak mendukung pemrosesan gambar.');
  }

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, targetWidth, targetHeight);
  ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

  const qualitySteps = [0.78, 0.65, 0.52, 0.4, 0.3];
  let bestUrl = canvas.toDataURL('image/jpeg', 0.78);
  for (const q of qualitySteps) {
    const candidate = canvas.toDataURL('image/jpeg', q);
    bestUrl = candidate;
    if (candidate.length <= 460_000) {
      break;
    }
  }

  // Fallback jika resolusi masih menghasilkan string > 550 KB
  if (bestUrl.length > 550_000) {
    const smallCanvas = document.createElement('canvas');
    smallCanvas.width = Math.max(1, Math.round(targetWidth * 0.72));
    smallCanvas.height = Math.max(1, Math.round(targetHeight * 0.72));
    const sCtx = smallCanvas.getContext('2d');
    if (sCtx) {
      sCtx.fillStyle = '#ffffff';
      sCtx.fillRect(0, 0, smallCanvas.width, smallCanvas.height);
      sCtx.drawImage(img, 0, 0, smallCanvas.width, smallCanvas.height);
      bestUrl = smallCanvas.toDataURL('image/jpeg', 0.55);
    }
  }

  const baseName = file.name.replace(/\.[^/.]+$/, '').trim() || 'surat-jalan';
  const safeName = `${baseName.slice(0, 120)}.jpg`;

  return {
    dataUrl: bestUrl,
    fileName: safeName,
    byteLength: bestUrl.length,
  };
}

export function downloadDataUrl(dataUrl: string, fileName: string): void {
  const link = document.createElement('a');
  link.style.display = 'none';
  link.href = dataUrl;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    if (link.parentNode) {
      link.parentNode.removeChild(link);
    }
  }, 3000);
}
