'use client';
// East River · Leads Outreach brand mark — the official "ER" monogram.
// Asset: /er-mark.png (square, dark field with the chrome ER monogram).
// Rendered as a rounded tile so it reads as a badge at every size, with a
// hairline ring so the dark field still separates from the near-black sidebar.

export function LogoMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/er-mark.png"
      alt="East River"
      width={size}
      height={size}
      className={className ? `logo-mark ${className}` : 'logo-mark'}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.27) }}
    />
  );
}
