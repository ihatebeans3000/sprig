/** Logo mark (same shape as design/logo/sprig-mark.svg): a branch grows from the commit graph stem into a leaf.
 *  Stem and dots use the text color, the leaf the sprout color, so it shows on both light and dark themes. */
export function SprigMark({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <g transform="translate(-2 0.8)">
        <path d="M24 56V18M24 44C24 34 38 35 40 26" stroke="var(--text)" strokeWidth="5" strokeLinecap="round" />
        <path d="M40 26Q38 12 54 8Q56 24 40 26Z" fill="#8fd14f" />
        <circle cx="24" cy="18" r="6" fill="var(--text)" />
        <circle cx="24" cy="46" r="6" fill="var(--text)" />
      </g>
    </svg>
  );
}
