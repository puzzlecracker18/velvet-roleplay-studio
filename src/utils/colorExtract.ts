/**
 * Extracts a vivid, balanced RGB accent color from a scene background image
 * so the neutral glass UI subtly adapts to any roleplay environment.
 */
export function extractAccentFromImage(imageUrl: string): Promise<string> {
  return new Promise((resolve) => {
    if (!imageUrl) {
      resolve('214, 184, 138');
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        const size = 24;
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve('214, 184, 138');
          return;
        }
        ctx.drawImage(img, 0, 0, size, size);
        const data = ctx.getImageData(0, 0, size, size).data;

        let bestR = 214;
        let bestG = 184;
        let bestB = 138;
        let bestScore = -1;

        for (let i = 0; i < data.length; i += 4) {
          const r = data[i];
          const g = data[i + 1];
          const b = data[i + 2];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          const luma = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
          const sat = max === 0 ? 0 : (max - min) / max;
          // Favor expressive yet readable colors (avoid near-black or washed-out white)
          const lumaScore = 1 - Math.abs(luma - 0.56) * 1.8;
          const score = sat * 1.6 + Math.max(0, lumaScore);
          if (score > bestScore && luma > 0.22 && luma < 0.85) {
            bestScore = score;
            bestR = r;
            bestG = g;
            bestB = b;
          }
        }

        // Lift brightness slightly so text/borders on dark glass remain luminous
        const lift = (v: number) => Math.min(242, Math.round(v * 0.78 + 56));
        resolve(`${lift(bestR)}, ${lift(bestG)}, ${lift(bestB)}`);
      } catch {
        resolve('214, 184, 138');
      }
    };
    img.onerror = () => resolve('214, 184, 138');
    img.src = imageUrl;
  });
}

export function hexToRgbString(hex: string): string {
  const clean = hex.replace('#', '').trim();
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
      return `${r}, ${g}, ${b}`;
    }
  }
  return '214, 184, 138';
}
