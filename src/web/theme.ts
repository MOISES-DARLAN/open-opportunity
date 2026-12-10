function channels(hex: string): [number, number, number] {
  const value = parseInt(hex.replace("#", ""), 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function luminance([r, g, b]: [number, number, number]): number {
  const linear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}

function contrast(a: [number, number, number], b: [number, number, number]): number {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

const toHex = (rgb: [number, number, number]) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
const white: [number, number, number] = [255, 255, 255];
const ink: [number, number, number] = [23, 32, 27];

export function applyAccent(hex: string): void {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return;
  const accent = channels(hex);
  let fill = accent;
  let onAccent = ink;
  if (contrast(accent, white) >= 3) {
    for (let step = 0; step < 20 && contrast(fill, white) < 4.5; step++) {
      fill = fill.map((v) => v * 0.94) as [number, number, number];
    }
    onAccent = white;
  }
  let text = accent;
  const soft: [number, number, number] = accent.map((v) => v * 0.12 + 255 * 0.88) as [number, number, number];
  for (let step = 0; step < 20 && contrast(text, soft) < 4.5; step++) {
    text = text.map((v) => v * 0.85) as [number, number, number];
  }
  const root = document.documentElement.style;
  root.setProperty("--accent", hex);
  root.setProperty("--on-accent", toHex(onAccent));
  root.setProperty("--accent-fill", toHex(fill));
  root.setProperty("--accent-text", toHex(text));
  root.setProperty("--accent-soft", toHex(accent.map((v) => v * 0.06 + 255 * 0.94) as [number, number, number]));
}
