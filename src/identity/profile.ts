import type { DeviceType } from '../../shared/protocol';

const ADJECTIVES = [
  'Silver',
  'Amber',
  'Cobalt',
  'Crimson',
  'Emerald',
  'Indigo',
  'Coral',
  'Golden',
  'Nordic',
  'Velvet',
  'Solar',
  'Lunar',
  'Azure',
  'Cedar',
  'Crystal',
  'Harbor',
];

const NOUNS = [
  'Fox',
  'Heron',
  'Otter',
  'Lynx',
  'Falcon',
  'Dolphin',
  'Sparrow',
  'Panda',
  'Finch',
  'Wolf',
  'Seal',
  'Crane',
  'Badger',
  'Robin',
  'Osprey',
  'Hare',
];

export const AVATAR_PALETTE = [
  '#007AFF',
  '#34C759',
  '#AF52DE',
  '#FF9500',
  '#FF2D55',
  '#5856D6',
  '#00C7BE',
  '#FF3B30',
];

export function generateRandomDisplayName(): string {
  const adj = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const noun = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  return `${adj} ${noun}`;
}

export function pickRandomAvatarColor(): string {
  return AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
}

export function detectDeviceInfo(): { deviceType: DeviceType; osLabel: string } {
  if (typeof navigator === 'undefined') {
    return { deviceType: 'desktop', osLabel: 'Node' };
  }
  const ua = navigator.userAgent || '';
  const lower = ua.toLowerCase();

  let osLabel = 'Browser';
  if (lower.includes('iphone')) osLabel = 'iPhone';
  else if (lower.includes('ipad')) osLabel = 'iPad';
  else if (lower.includes('android')) osLabel = 'Android';
  else if (lower.includes('mac os') || lower.includes('macintosh')) osLabel = 'macOS';
  else if (lower.includes('windows')) osLabel = 'Windows';
  else if (lower.includes('linux')) osLabel = 'Linux';

  let deviceType: DeviceType = 'desktop';
  if (lower.includes('ipad') || (lower.includes('android') && !lower.includes('mobile'))) {
    deviceType = 'tablet';
  } else if (lower.includes('iphone') || lower.includes('mobile') || lower.includes('android')) {
    deviceType = 'mobile';
  }

  return { deviceType, osLabel };
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export async function compressImageToDataUrl(
  file: Blob,
  maxDimension = 220,
  quality = 0.82
): Promise<{ dataUrl: string; width: number; height: number }> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxDimension / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Canvas 2D context unavailable');
  }
  ctx.drawImage(bitmap, 0, 0, width, height);
  const origWidth = bitmap.width;
  const origHeight = bitmap.height;
  bitmap.close();

  const dataUrl = canvas.toDataURL('image/webp', quality);
  return { dataUrl, width: origWidth, height: origHeight };
}
