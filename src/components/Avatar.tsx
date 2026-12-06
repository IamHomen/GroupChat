import type { CSSProperties } from "react";

/** Stable 0-359 hue derived from a string, so every group/user keeps its own colour. */
export function hueOf(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

interface Props {
  name: string;
  size?: number;
  /** Rounded-square for groups; circle (default) for people. */
  square?: boolean;
}

export default function Avatar({ name, size = 40, square = false }: Props) {
  const style = {
    "--h": hueOf(name),
    width: size,
    height: size,
    fontSize: Math.round(size * 0.42),
  } as CSSProperties;

  return (
    <span className={square ? "avatar square" : "avatar"} style={style} aria-hidden="true">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
