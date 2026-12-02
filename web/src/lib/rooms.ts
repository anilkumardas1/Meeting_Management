import type { CSSProperties } from 'react';

/**
 * A fixed colour per room, so a room reads the same wherever it appears: the
 * timeline, the availability results and the cancel dialog.
 *
 * Colour never carries information on its own here — every coloured element
 * also names its room in text — so the UI still works for someone who cannot
 * tell these hues apart.
 *
 * Each entry pairs a strong accent with a tint light enough to keep body text
 * at or above the 4.5:1 contrast ratio on top of it.
 */
export interface RoomColor {
  accent: string;
  tint: string;
  border: string;
}

const PALETTE: RoomColor[] = [
  { accent: '#2f5bd7', tint: '#e9eefc', border: '#b7c6f1' }, // indigo
  { accent: '#0b7569', tint: '#e0f3f0', border: '#a2dbd3' }, // teal
  { accent: '#9a5a00', tint: '#fdf0da', border: '#efd1a0' }, // amber
  { accent: '#a62f63', tint: '#fce8f0', border: '#f1bcd3' }, // rose
  { accent: '#5a42b5', tint: '#eee9fb', border: '#ccbfef' }, // violet
  { accent: '#2b6b2f', tint: '#e5f3e6', border: '#b3dcb5' }, // green
];

/**
 * Rooms are seeded with stable ids, so a room keeps its colour across reloads
 * and across users. The modulo is only there to stay sane if more rooms are
 * ever added than there are entries in the palette.
 */
export function roomColor(roomId: number): RoomColor {
  const index = (roomId - 1) % PALETTE.length;
  return PALETTE[index < 0 ? 0 : index]!;
}

/** The CSS custom properties the stylesheet reads for a room-coloured element. */
export function roomColorVars(roomId: number): CSSProperties {
  const color = roomColor(roomId);
  // Custom properties are not in the CSSProperties type, hence the cast.
  return {
    '--room-accent': color.accent,
    '--room-tint': color.tint,
    '--room-border': color.border,
  } as CSSProperties;
}
