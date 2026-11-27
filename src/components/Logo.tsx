'use client';
// Lead Pulse brand mark — the LP monogram with bar chart and arrow.
// Asset: /lp-mark.png (square, white background).

export function LogoMark({ size = 34, className }: { size?: number; className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/lp-mark.png"
      alt="Lead Pulse"
      width={size}
      height={size}
      className={className ? `logo-mark ${className}` : 'logo-mark'}
      style={{ width: size, height: size, borderRadius: Math.round(size * 0.18), background: 'transparent' }}
    />
  );
}
