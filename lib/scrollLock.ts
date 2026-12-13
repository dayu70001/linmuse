"use client";

let lockCount = 0;
let savedScrollY = 0;
let savedStyles: {
  htmlOverflow: string;
  bodyPosition: string;
  bodyTop: string;
  bodyLeft: string;
  bodyRight: string;
  bodyWidth: string;
  bodyOverflow: string;
} | null = null;

/**
 * Ref-counted, iOS-Safari-safe modal scroll lock.
 * Preserves exact scroll position and leaves zero residual inline styles on release.
 */
export function lockBodyScroll(): () => void {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return () => {};
  }

  let released = false;

  if (lockCount === 0) {
    const html = document.documentElement;
    const body = document.body;
    savedScrollY = window.scrollY || window.pageYOffset || 0;
    savedStyles = {
      htmlOverflow: html.style.overflow,
      bodyPosition: body.style.position,
      bodyTop: body.style.top,
      bodyLeft: body.style.left,
      bodyRight: body.style.right,
      bodyWidth: body.style.width,
      bodyOverflow: body.style.overflow,
    };

    html.style.overflow = "hidden";
    body.style.position = "fixed";
    body.style.top = `-${savedScrollY}px`;
    body.style.left = "0";
    body.style.right = "0";
    body.style.width = "100%";
    body.style.overflow = "hidden";
  }

  lockCount += 1;

  return () => {
    if (released) return;
    released = true;
    lockCount = Math.max(0, lockCount - 1);
    if (lockCount !== 0) return;

    const html = document.documentElement;
    const body = document.body;
    const prevBehavior = html.style.scrollBehavior;

    if (savedStyles) {
      html.style.overflow = savedStyles.htmlOverflow;
      body.style.position = savedStyles.bodyPosition;
      body.style.top = savedStyles.bodyTop;
      body.style.left = savedStyles.bodyLeft;
      body.style.right = savedStyles.bodyRight;
      body.style.width = savedStyles.bodyWidth;
      body.style.overflow = savedStyles.bodyOverflow;
      savedStyles = null;
    }

    html.style.scrollBehavior = "auto";
    window.scrollTo(0, savedScrollY);
    html.style.scrollBehavior = prevBehavior;
  };
}
