import { useEffect, useState } from 'react';
import { dominantColor, rgbToOklch } from '@/core/lib/color';
import { assetRepo } from '@/core/repo/assetRepo';
import { useSettingsStore } from '@/store/settingsStore';
import { useWorkspaceStore } from '@/store/workspaceStore';

/** Hue (OKLCH degrees) of each accent preset: the ambient canvas falls back to it. */
const ACCENT_HUE: Record<string, number> = {
  indigo: 275,
  blue: 250,
  teal: 190,
  green: 150,
  rose: 5,
  amber: 75,
};

/** Second stop of every cover gradient token (covers.css); the hue is derived, not hand-typed. */
const COVER_STOPS: Record<string, readonly [number, number, number]> = {
  dawn: [0xf4, 0xa6, 0xa0],
  ocean: [0x7a, 0xa7, 0xe8],
  forest: [0x6f, 0xbf, 0x9a],
  dusk: [0x8f, 0x9b, 0xe8],
  rose: [0xe8, 0x89, 0x9f],
  sand: [0xd9, 0xc0, 0x8e],
  slate: [0x98, 0xa3, 0xb5],
  aurora: [0x7f, 0xb3, 0xf0],
};

/**
 * Hue cache. The spec asks for the colour to be "cached on the Page"; that would change the data
 * model, so it is cached per cover/icon key in localStorage instead (ADR-0008), bounded to 60 entries.
 */
const CACHE_KEY = 'daftar.ambient.hues.v1';
const CACHE_MAX = 60;
const memory = new Map<string, number | null>();

function readCache(): Record<string, number | null> {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(CACHE_KEY) ?? '{}');
    return typeof raw === 'object' && raw !== null ? (raw as Record<string, number | null>) : {};
  } catch {
    return {};
  }
}

function remember(key: string, hue: number | null): void {
  memory.set(key, hue);
  try {
    const stored = readCache();
    delete stored[key];
    stored[key] = hue;
    const keys = Object.keys(stored);
    for (const old of keys.slice(0, Math.max(0, keys.length - CACHE_MAX))) delete stored[old];
    localStorage.setItem(CACHE_KEY, JSON.stringify(stored));
  } catch {
    // Storage full or blocked: the in-memory cache still works.
  }
}

function hueFromCanvas(draw: (ctx: CanvasRenderingContext2D) => void): number | null {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  draw(ctx);
  return dominantColor(ctx.getImageData(0, 0, 32, 32).data)?.h ?? null;
}

async function sampleAsset(id: string): Promise<number | null> {
  const asset = await assetRepo.get(id);
  if (!asset) return null;
  const bitmap = await createImageBitmap(asset.blob);
  const hue = hueFromCanvas((ctx) => ctx.drawImage(bitmap, 0, 0, 32, 32));
  bitmap.close();
  return hue;
}

function sampleEmoji(icon: string): number | null {
  return hueFromCanvas((ctx) => {
    ctx.font = '26px system-ui, "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(icon, 16, 17);
  });
}

async function resolveHue(cover: string | null, icon: string | null): Promise<number | null> {
  if (cover?.startsWith('gradient:')) {
    const stop = COVER_STOPS[cover.slice(9)];
    return stop ? rgbToOklch(stop[0], stop[1], stop[2]).h : null;
  }
  const key = cover?.startsWith('asset:') ? cover : icon ? `icon:${icon}` : null;
  if (!key) return null;
  if (memory.has(key)) return memory.get(key) ?? null;
  const stored = readCache();
  if (key in stored) {
    memory.set(key, stored[key] ?? null);
    return stored[key] ?? null;
  }
  try {
    const hue = cover?.startsWith('asset:')
      ? await sampleAsset(cover.slice(6))
      : sampleEmoji(icon ?? '');
    remember(key, hue);
    return hue;
  } catch {
    return null;
  }
}

/** Ambient hue for the open page (cover first, then icon), falling back to the accent hue. */
export function useAmbientHue(pageId: string | undefined): number {
  const accent = useSettingsStore((s) => s.accent);
  const cover = useWorkspaceStore((s) => (pageId ? (s.pages[pageId]?.cover ?? null) : null));
  const icon = useWorkspaceStore((s) => (pageId ? (s.pages[pageId]?.icon ?? null) : null));
  const [hue, setHue] = useState<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    void resolveHue(cover, icon).then((value) => {
      if (!cancelled) setHue(value);
    });
    return () => {
      cancelled = true;
    };
  }, [cover, icon]);

  return hue ?? ACCENT_HUE[accent] ?? 275;
}
