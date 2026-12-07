/**
 * The one layout breakpoint: Tailwind's `md` (tailwind.config.ts), styles.css's media queries and the JS layout switch
 * (ResizeDetector, oceanSpin) all read it from here so they can never drift apart.
 */
// The sidebar keeps its full 31.75rem (styles.css .wide-nav) so post titles stay on one line; from here up to 1464px,
// where both fit at full size, only the content panel gives way (about 310px of it at this width).
export const MD_PX = 881;

/** True when the viewport is narrower than `md` (the sidebar lives in the bottom drawer). */
export const isNarrowWidth = () => globalThis.innerWidth < MD_PX;
