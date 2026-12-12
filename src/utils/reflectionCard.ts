import type { QuranScript } from '../types/quran';
import { sanitizeArabicDisplay } from './tajweedTiming';

export interface AyahCardPayload {
  kind: 'ayah';
  surahId: number;
  surahName: string;
  surahArabic: string;
  ayahNumber: number;
  arabicText: string;
  romanText: string;
  urduText?: string;
  englishText?: string;
  script: QuranScript;
  deepLinkUrl: string;
}

export interface WordCardPayload {
  kind: 'word';
  roman: string;
  urdu?: string;
  arabic?: string;
  english?: string;
  simpleRo: string;
  nuance?: string;
  contextLabel?: string;
  script: QuranScript;
  deepLinkUrl: string;
}

export type ReflectionCardPayload = AyahCardPayload | WordCardPayload;

export type CardFormat = 'story' | 'post';
export type CardTheme = 'emerald' | 'parchment';

export interface RenderedReflectionCard {
  blob: Blob;
  dataUrl: string;
  filename: string;
}

interface Palette {
  bgTop: string;
  bgBottom: string;
  cardBg: string;
  border: string;
  accent: string;
  accentSoft: string;
  gold: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
}

const PALETTES: Record<CardTheme, Palette> = {
  emerald: {
    bgTop: '#0b221c',
    bgBottom: '#061411',
    cardBg: 'rgba(17, 43, 36, 0.72)',
    border: 'rgba(242, 190, 92, 0.34)',
    accent: '#34d399',
    accentSoft: 'rgba(52, 211, 153, 0.16)',
    gold: '#f2be5c',
    textPrimary: '#f6f3eb',
    textSecondary: '#cbe0d9',
    textMuted: '#89aca1',
  },
  parchment: {
    bgTop: '#fcf8ef',
    bgBottom: '#f2e8d4',
    cardBg: 'rgba(255, 253, 248, 0.86)',
    border: 'rgba(180, 120, 25, 0.32)',
    accent: '#0f6d52',
    accentSoft: 'rgba(15, 109, 82, 0.11)',
    gold: '#b47819',
    textPrimary: '#17211f',
    textSecondary: '#3e524d',
    textMuted: '#6d7e79',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.closePath();
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (!cleaned) return [];
  const words = cleaned.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      if (ctx.measureText(word).width > maxWidth) {
        let chunk = '';
        for (const ch of word) {
          if (ctx.measureText(chunk + ch).width <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        current = chunk;
      } else {
        current = word;
      }
    }
  }
  if (current) lines.push(current);
  return lines;
}

function formatShortLink(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return url;
  }
}

async function ensureFontsLoaded(script: QuranScript): Promise<void> {
  if (typeof document === 'undefined' || !document.fonts) return;
  const quranFamily =
    script === 'indopak' ? 'DigitalKhattIndoPak' : 'DigitalKhattUthmani';
  try {
    await Promise.race([
      Promise.allSettled([
        document.fonts.ready,
        document.fonts.load(`400 48px "${quranFamily}"`),
        document.fonts.load('600 28px "Plus Jakarta Sans"'),
        document.fonts.load('700 36px "Noto Nastaliq Urdu"'),
      ]),
      new Promise<void>((resolve) => setTimeout(resolve, 1500)),
    ]);
  } catch {
    // Proceed cleanly with loaded/fallback fonts
  }
}

export async function renderReflectionCard(
  payload: ReflectionCardPayload,
  options: { format: CardFormat; theme: CardTheme }
): Promise<RenderedReflectionCard> {
  await ensureFontsLoaded(payload.script);

  const width = 1080;
  const height = options.format === 'story' ? 1920 : 1350;
  const palette = PALETTES[options.theme];
  const isStory = options.format === 'story';

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context is not available.');
  }

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, palette.bgTop);
  grad.addColorStop(1, palette.bgBottom);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Soft radial glow
  const glow = ctx.createRadialGradient(width * 0.5, height * 0.25, 40, width * 0.5, height * 0.25, 620);
  glow.addColorStop(0, palette.accentSoft);
  glow.addColorStop(1, 'transparent');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer frame
  const outerPad = 56;
  ctx.save();
  ctx.fillStyle = palette.cardBg;
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 3;
  drawRoundedRect(ctx, outerPad, outerPad, width - outerPad * 2, height - outerPad * 2, 44);
  ctx.fill();
  ctx.stroke();

  // Inner ornamental hairline
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.25;
  drawRoundedRect(
    ctx,
    outerPad + 16,
    outerPad + 16,
    width - (outerPad + 16) * 2,
    height - (outerPad + 16) * 2,
    34
  );
  ctx.stroke();
  ctx.restore();

  const contentX = width / 2;
  const maxTextWidth = width - 220;
  const quranFontFamily =
    payload.script === 'indopak'
      ? '"DigitalKhattIndoPak", "Amiri Quran", serif'
      : '"DigitalKhattUthmani", "Amiri Quran", serif';

  // Top header pill
  const topY = isStory ? 165 : 135;
  const pillLabel =
    payload.kind === 'ayah'
      ? `Surah ${payload.surahName} (${payload.surahId}:${payload.ayahNumber})`
      : payload.contextLabel
        ? `Quranic Word · ${payload.contextLabel}`
        : 'Quranic Word · Zaad ul Quran';

  ctx.save();
  ctx.font = '700 24px "Plus Jakarta Sans", system-ui, sans-serif';
  const pillWidth = Math.min(maxTextWidth, ctx.measureText(pillLabel).width + 64);
  ctx.fillStyle = palette.accentSoft;
  ctx.strokeStyle = palette.accent;
  ctx.lineWidth = 1.5;
  drawRoundedRect(ctx, contentX - pillWidth / 2, topY - 26, pillWidth, 52, 26);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = palette.accent;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(pillLabel, contentX, topY);
  ctx.restore();

  // Measure body blocks dynamically so long ayahs fit cleanly inside the frame
  const bodyTop = isStory ? 260 : 215;
  const footerReserved = isStory ? 235 : 195;
  const availableBodyH = height - bodyTop - footerReserved;

  if (payload.kind === 'ayah') {
    const arabicClean = sanitizeArabicDisplay(payload.arabicText).replace(/\s+/g, ' ').trim();
    const romanClean = payload.romanText.trim();
    const secondaryClean = (payload.englishText ?? '').trim();

    let arabicFontSize = isStory ? 60 : 52;
    let romanFontSize = isStory ? 34 : 30;
    let arabicLines: string[] = [];
    let romanLines: string[] = [];
    let secondaryLines: string[] = [];
    let totalBlockHeight = Infinity;

    for (let attempt = 0; attempt < 12; attempt += 1) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.font = `400 ${arabicFontSize}px ${quranFontFamily}`;
      arabicLines = wrapText(ctx, arabicClean, maxTextWidth);
      ctx.restore();

      ctx.save();
      ctx.direction = 'ltr';
      ctx.font = `600 ${romanFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      romanLines = wrapText(ctx, romanClean, maxTextWidth);
      ctx.font = `500 ${Math.max(20, romanFontSize - 8)}px "Plus Jakarta Sans", system-ui, sans-serif`;
      secondaryLines = secondaryClean ? wrapText(ctx, secondaryClean, maxTextWidth) : [];
      ctx.restore();

      const arabicLineH = arabicFontSize * 1.95;
      const romanLineH = romanFontSize * 1.48;
      const secLineH = Math.max(20, romanFontSize - 8) * 1.45;
      totalBlockHeight =
        arabicLines.length * arabicLineH +
        58 + // gold divider
        romanLines.length * romanLineH +
        (secondaryLines.length > 0 ? 28 + secondaryLines.length * secLineH : 0);

      if (totalBlockHeight <= availableBodyH || (arabicFontSize <= 30 && romanFontSize <= 20)) {
        break;
      }
      arabicFontSize = Math.max(30, arabicFontSize - 3);
      romanFontSize = Math.max(20, romanFontSize - 1.5);
    }

    const arabicLineH = arabicFontSize * 1.95;
    const romanLineH = romanFontSize * 1.48;
    const secFontSize = Math.max(20, romanFontSize - 8);
    const secLineH = secFontSize * 1.45;

    let cursorY = bodyTop + Math.max(0, (availableBodyH - totalBlockHeight) / 2);

    // Draw Arabic RTL lines
    ctx.save();
    ctx.direction = 'rtl';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.textPrimary;
    ctx.font = `400 ${arabicFontSize}px ${quranFontFamily}`;
    for (const line of arabicLines) {
      ctx.fillText(line, contentX, cursorY);
      cursorY += arabicLineH;
    }
    ctx.restore();

    // Gold ornament divider
    cursorY += 20;
    ctx.save();
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(contentX - 110, cursorY);
    ctx.lineTo(contentX - 18, cursorY);
    ctx.moveTo(contentX + 18, cursorY);
    ctx.lineTo(contentX + 110, cursorY);
    ctx.stroke();
    ctx.fillStyle = palette.gold;
    ctx.beginPath();
    ctx.arc(contentX, cursorY, 5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    cursorY += 38;

    // Draw Roman Urdu lines
    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.textSecondary;
    ctx.font = `600 ${romanFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
    for (const line of romanLines) {
      ctx.fillText(line, contentX, cursorY);
      cursorY += romanLineH;
    }
    if (secondaryLines.length > 0) {
      cursorY += 24;
      ctx.fillStyle = palette.textMuted;
      ctx.font = `500 ${secFontSize}px "Plus Jakarta Sans", system-ui, sans-serif`;
      for (const line of secondaryLines) {
        ctx.fillText(line, contentX, cursorY);
        cursorY += secLineH;
      }
    }
    ctx.restore();
  } else {
    // Word Card
    const mainScript = payload.arabic
      ? sanitizeArabicDisplay(payload.arabic).trim()
      : payload.urdu?.trim() || '';
    const useQuranFont = Boolean(payload.arabic);

    ctx.save();
    ctx.direction = 'ltr';
    ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
    const romanLines = wrapText(ctx, payload.roman, maxTextWidth);
    ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
    const meaningLines = wrapText(ctx, payload.simpleRo, maxTextWidth);
    ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
    const nuanceLines = payload.nuance ? wrapText(ctx, payload.nuance, maxTextWidth) : [];
    ctx.restore();

    const scriptH = mainScript ? (useQuranFont ? 140 : 120) : 0;
    const urduSubH = payload.arabic && payload.urdu ? 82 : 0;
    const blockH =
      scriptH +
      urduSubH +
      romanLines.length * 68 +
      (payload.english ? 48 : 0) +
      56 +
      meaningLines.length * 50 +
      (nuanceLines.length > 0 ? 34 + nuanceLines.length * 38 : 0);

    let cursorY = bodyTop + Math.max(0, (availableBodyH - blockH) / 2);

    if (mainScript) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.textPrimary;
      ctx.font = useQuranFont
        ? `400 84px ${quranFontFamily}`
        : '700 68px "Noto Nastaliq Urdu", serif';
      ctx.fillText(mainScript, contentX, cursorY);
      ctx.restore();
      cursorY += scriptH;
    }

    if (payload.arabic && payload.urdu) {
      ctx.save();
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = palette.accent;
      ctx.font = '700 42px "Noto Nastaliq Urdu", serif';
      ctx.fillText(payload.urdu, contentX, cursorY);
      ctx.restore();
      cursorY += urduSubH;
    }

    ctx.save();
    ctx.direction = 'ltr';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = palette.accent;
    ctx.font = '800 54px "Plus Jakarta Sans", system-ui, sans-serif';
    for (const line of romanLines) {
      ctx.fillText(line, contentX, cursorY);
      cursorY += 68;
    }
    if (payload.english) {
      ctx.fillStyle = palette.textMuted;
      ctx.font = '700 26px "Plus Jakarta Sans", system-ui, sans-serif';
      ctx.fillText(payload.english.toUpperCase(), contentX, cursorY);
      cursorY += 48;
    }

    cursorY += 20;
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(contentX - 90, cursorY);
    ctx.lineTo(contentX + 90, cursorY);
    ctx.stroke();
    cursorY += 36;

    ctx.fillStyle = palette.textPrimary;
    ctx.font = '600 34px "Plus Jakarta Sans", system-ui, sans-serif';
    for (const line of meaningLines) {
      ctx.fillText(line, contentX, cursorY);
      cursorY += 50;
    }

    if (nuanceLines.length > 0) {
      cursorY += 24;
      ctx.fillStyle = palette.textSecondary;
      ctx.font = '500 26px "Plus Jakarta Sans", system-ui, sans-serif';
      for (const line of nuanceLines) {
        ctx.fillText(line, contentX, cursorY);
        cursorY += 38;
      }
    }
    ctx.restore();
  }

  // Footer
  const footerY = height - (isStory ? 165 : 135);
  ctx.save();
  ctx.strokeStyle = palette.border;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(140, footerY - 36);
  ctx.lineTo(width - 140, footerY - 36);
  ctx.stroke();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = palette.gold;
  ctx.font = '800 28px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText('Zaad ul Quran  ·  زاد القرآن', contentX, footerY);

  ctx.fillStyle = palette.textMuted;
  ctx.font = '500 21px "Plus Jakarta Sans", system-ui, sans-serif';
  ctx.fillText(formatShortLink(payload.deepLinkUrl), contentX, footerY + 38);
  ctx.restore();

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((out) => {
      if (out) resolve(out);
      else reject(new Error('Failed to export reflection card PNG.'));
    }, 'image/png');
  });

  const dataUrl = canvas.toDataURL('image/png');
  const filename =
    payload.kind === 'ayah'
      ? `zaad-ul-quran-${payload.surahId}-${payload.ayahNumber}.png`
      : `zaad-ul-quran-${payload.roman.toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`;

  return { blob, dataUrl, filename };
}

export async function shareReflectionCard(opts: {
  blob: Blob;
  filename: string;
  title: string;
  text: string;
  url: string;
}): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([opts.blob], opts.filename, { type: 'image/png' });

  if (
    typeof navigator !== 'undefined' &&
    typeof navigator.share === 'function' &&
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        title: opts.title,
        text: `${opts.text}\n${opts.url}`,
        files: [file],
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        return 'cancelled';
      }
    }
  }

  // Fallback: download PNG and copy link
  const objectUrl = URL.createObjectURL(opts.blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = opts.filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(opts.url);
    } catch {
      // ignore clipboard restrictions
    }
  }

  return 'downloaded';
}
