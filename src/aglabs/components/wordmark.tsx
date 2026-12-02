// AG LABS: the product wordmark (src/aglabs/brand.ts). Plain SVG paths,
// so it renders crisp at any size with no font to load. The letters take
// the text color; the speech bubble keeps the brand indigo.
import { cn } from "@/lib/utils";
import { BRAND_ACCENT, BRAND_NAME, WORDMARK } from "@/aglabs/brand";

export function Wordmark({ className, height = 22 }: { className?: string; height?: number }) {
  const [, , w, h] = WORDMARK.viewBox.split(" ").map(Number);
  return (
    <svg
      viewBox={WORDMARK.viewBox}
      height={height}
      width={Math.round((height * w) / h)}
      role="img"
      aria-label={BRAND_NAME}
      className={cn("shrink-0 text-foreground", className)}
    >
      <path d={WORDMARK.main} fill="currentColor" />
      <path d={WORDMARK.accent} fill={BRAND_ACCENT} />
    </svg>
  );
}
