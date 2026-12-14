import { formatHex, formatHex8, parse } from 'culori';

// React Native's style system doesn't understand oklch(), so convert to hex
// the same way uniwind itself does internally before storing CSS variables.
export function toHex(color: string, fallback = '#6b7280'): string {
  const parsed = parse(color);
  return parsed ? (formatHex(parsed) ?? fallback) : fallback;
}

/** [color] at [alpha] (0-1), as #rrggbbaa. CSS's `color-mix(in oklch, color N%, transparent)`. */
export function withAlpha(color: string, alpha: number): string {
  const parsed = parse(color);
  return parsed ? formatHex8({ ...parsed, alpha }) : color;
}
