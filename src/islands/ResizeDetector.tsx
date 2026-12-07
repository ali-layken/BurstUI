import { useEffect, useState } from "preact/hooks";
import type { JSX } from "preact/jsx-runtime";
import { isNarrowWidth } from "../lib/breakpoint";
import { isNarrowSignal } from "../lib/signals";

// Module-level (shared by every ResizeDetector instance, including ones left over from earlier client-side
// navigations) so a breakpoint crossing animates once.
let lastNarrow: boolean | undefined;

/**
 * The CSS layout swaps instantly at the breakpoint (media queries), so fade the page content back in when the window
 * crosses it: the new layout dissolves in over the ocean instead of snapping. Opacity only - a transform or filter on
 * this ancestor would re-anchor its fixed/absolute children (drawer, contact block) mid-animation. Called from the
 * resize event, which runs before the frame is painted, so the swapped layout is never shown at full opacity first.
 */
function animateBreakpointSwap(narrow: boolean) {
  const changed = lastNarrow !== undefined && lastNarrow !== narrow;
  lastNarrow = narrow;
  if (!changed || globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  document.getElementById("background-container")?.animate([{ opacity: 0 }, { opacity: 1 }], {
    duration: 350,
    easing: "ease-out",
  });
}

/** Toggle the drawer sidebar's edge fades (styles.css .drawer-scroll.more-above / .more-below). */
function updateScrollFades(el: HTMLElement) {
  const more = el.scrollHeight - el.clientHeight;
  el.classList.toggle("more-above", more > 1 && el.scrollTop > 1);
  el.classList.toggle("more-below", more > 1 && el.scrollTop < more - 1);
}
const fadeObservers = new WeakMap<HTMLElement, ResizeObserver>();
function watchScrollFades(el: HTMLElement, on: boolean) {
  fadeObservers.get(el)?.disconnect();
  fadeObservers.delete(el);
  el.onscroll = null;
  if (!on) return;
  el.onscroll = () => updateScrollFades(el);
  const ro = new ResizeObserver(() => updateScrollFades(el)); // first callback runs right away
  ro.observe(el);
  fadeObservers.set(el, ro);
}

// The wide layout's sidebar is sticky and has no scrollbar, so all of it has to fit in the window's height.
const NAV_TOP = 96; // styles.css .wide-nav `top: 6rem`, kept whenever the sidebar fits under it
const NAV_EDGE = 16; // the least space left above and below it
const NAV_MAX_SHARE = 0.4; // the most of the window's width it may take, so the content panel keeps the larger part
const NAV_MIN_ZOOM = 0.55; // below this the text is too small to read; a window that short cuts the sidebar off instead

/**
 * Fit the wide sidebar (#wide-nav-container) to the window. Height: first by moving it up from its 6rem offset, then,
 * when it is taller than the window, by scaling the whole panel down. Width: scaled down so it takes at most
 * NAV_MAX_SHARE of the window (it is 31.75rem at full size, more than half of a 900px window). Scaling is CSS zoom,
 * so its lines break exactly as at full size and the content panel gets the width back. Does nothing in the narrow
 * layout, where the drawer scrolls.
 */
function fitWideNav() {
  const nav = document.getElementById("wide-nav-container");
  if (!nav) return;
  if (!nav.classList.contains("wide-nav")) {
    nav.style.zoom = "";
    nav.style.top = "";
    return;
  }
  const before = nav.style.zoom;
  nav.style.zoom = "1";
  const natural = nav.offsetHeight; // at full size
  const naturalWidth = nav.offsetWidth;
  nav.style.zoom = before;
  if (!natural) return;
  // Before the page is scrolled the sidebar sits where the row starts (the layout's own top padding), not at its
  // sticky offset, so that is the least it can be from the top.
  const row = nav.parentElement;
  const rowTop = row ? row.getBoundingClientRect().top + globalThis.scrollY + parseFloat(getComputedStyle(row).paddingTop) : 0;
  const least = Math.max(NAV_EDGE, rowTop);
  const zoom = Math.max(
    NAV_MIN_ZOOM,
    Math.min(1, (globalThis.innerHeight - least - NAV_EDGE) / natural, (globalThis.innerWidth * NAV_MAX_SHARE) / naturalWidth),
  );
  const top = Math.min(NAV_TOP, Math.max(least, globalThis.innerHeight - natural * zoom - NAV_EDGE));
  const zoomValue = zoom === 1 ? "" : zoom.toFixed(3);
  // `top` is a length on the zoomed element, so it is scaled too: divide to land on the intended screen offset.
  const topValue = zoom === 1 && top === NAV_TOP ? "" : `${(top / zoom).toFixed(1)}px`;
  if (nav.style.zoom !== zoomValue) nav.style.zoom = zoomValue;
  if (nav.style.top !== topValue) nav.style.top = topValue;
}

/**
 * Moves the sidebar (#site-nav-container) between the wide layout's sticky column and the narrow layout's bottom
 * drawer, and builds the drawer and its toggle. Renders nothing itself. Styles live in styles.css (.drawer*) rather
 * than Tailwind classes built here: under `astro dev`, classes that only appear in this file can be missing from the
 * CSS that client-side navigation swaps in.
 */
export default function ResizeDetector(): JSX.Element {
  const [isNarrow, setIsNarrow] = useState<boolean>(isNarrowWidth());
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    lastNarrow ??= isNarrowWidth();
    const updateScreenSize = () => {
      const narrow = isNarrowWidth();
      animateBreakpointSwap(narrow);
      setIsNarrow(narrow);
      isNarrowSignal.value = narrow;
    };
    globalThis.addEventListener("resize", updateScreenSize);
    return () => globalThis.removeEventListener("resize", updateScreenSize);
  }, []);

  // Keep the wide sidebar fitted: on window resizes, and when its content changes height (fonts loading, a post's
  // table of contents, the 3D back button mounting).
  useEffect(() => {
    globalThis.addEventListener("resize", fitWideNav);
    const content = document.getElementById("site-nav-container");
    const ro = new ResizeObserver(fitWideNav);
    if (content) ro.observe(content);
    fitWideNav();
    return () => {
      globalThis.removeEventListener("resize", fitWideNav);
      ro.disconnect();
    };
  }, []);

  useEffect(() => {
    const wideNavDiv = document.getElementById("wide-nav-container");
    const drawer = document.getElementById("wide-bottom-or-narrow-nav-container");
    const siteNavDiv = document.getElementById("site-nav-container");

    // Clicks inside the drawer: the toggle flips it; links (data-action="close") shut it.
    const handleSiteNavigation = (event: Event) => {
      const action = (event.target as HTMLElement).dataset.action;
      if (action === "toggle") setIsOpen((prev) => !prev);
      if (action === "close") setIsOpen(false);
    };

    if (isNarrow) {
      if (wideNavDiv) {
        wideNavDiv.innerHTML = "";
        wideNavDiv.className = "hidden";
      }
      if (drawer) {
        drawer.innerHTML = "";
        drawer.className = `drawer${isOpen ? " open" : ""}`;
        drawer.onclick = handleSiteNavigation;

        const toggleRow = document.createElement("div");
        toggleRow.className = "drawer-toggle-row";
        const button = document.createElement("button");
        button.className = "drawer-toggle";
        button.setAttribute("aria-label", isOpen ? "Close menu" : "Open menu");
        button.setAttribute("data-action", "toggle");
        button.innerHTML = `<span class="drawer-toggle-arrow${isOpen ? " open" : ""}">⌃</span>`;
        toggleRow.appendChild(button);
        drawer.appendChild(toggleRow);

        if (siteNavDiv) {
          drawer.appendChild(siteNavDiv);
          siteNavDiv.classList.remove("hidden");
          siteNavDiv.classList.add("px-6", "py-8", "drawer-scroll");
          watchScrollFades(siteNavDiv, true);
        }
      }
    } else {
      if (wideNavDiv) {
        wideNavDiv.className = "flex wide-nav";
        if (siteNavDiv) {
          wideNavDiv.appendChild(siteNavDiv);
          siteNavDiv.className = "";
          watchScrollFades(siteNavDiv, false);
        }
      }
      if (drawer) {
        drawer.innerHTML = "";
        drawer.className = "h-12";
      }
    }

    fitWideNav();
    // Islands inside the moved sidebar (BackButton3D, the 3D title) re-measure on resize.
    globalThis.dispatchEvent(new Event("resize"));
  }, [isNarrow, isOpen]);

  return <></>;
}
