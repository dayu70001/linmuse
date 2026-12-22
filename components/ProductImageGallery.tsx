"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { lockBodyScroll } from "@/lib/scrollLock";
import styles from "./ProductDetail.module.css";

export function ProductImageGallery({ images, title }: { images: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const [displayedIndex, setDisplayedIndex] = useState(0);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [primaryLoaded, setPrimaryLoaded] = useState(false);

  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const mainImgRef = useRef<HTMLImageElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const releaseScrollLock = useRef<(() => void) | null>(null);

  // Per-gallery deduplicated preload & decoded bitmap cache
  const inflightRef = useRef<Map<string, Promise<void>>>(new Map());
  const readyUrlsRef = useRef<Set<string>>(new Set());
  const decodedCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());
  const switchTokenRef = useRef(0);

  const unlock = useCallback(() => {
    if (!releaseScrollLock.current) return;
    releaseScrollLock.current();
    releaseScrollLock.current = null;
  }, []);

  useEffect(() => () => {
    unlock();
  }, [unlock]);

  // Deduplicated, decode-aware image preloader (never requests the same URL twice)
  const warmImage = useCallback((url: string, priority: "low" | "auto" = "low"): Promise<void> => {
    if (!url || typeof window === "undefined") return Promise.resolve();
    if (readyUrlsRef.current.has(url)) return Promise.resolve();
    const existing = inflightRef.current.get(url);
    if (existing) return existing;

    const promise = new Promise<void>((resolve) => {
      const img = new window.Image();
      img.decoding = "async";
      (img as HTMLImageElement & { fetchPriority?: string }).fetchPriority = priority;

      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (ok) {
          readyUrlsRef.current.add(url);
          decodedCacheRef.current.set(url, img);
        }
        inflightRef.current.delete(url);
        resolve();
      };

      img.onload = () => {
        if (typeof img.decode === "function") {
          img.decode().then(() => finish(true)).catch(() => finish(true));
        } else {
          finish(true);
        }
      };
      img.onerror = () => finish(false);
      img.src = url;

      if (img.complete && img.naturalWidth > 0) {
        if (typeof img.decode === "function") {
          img.decode().then(() => finish(true)).catch(() => finish(true));
        } else {
          finish(true);
        }
      }
    });

    inflightRef.current.set(url, promise);
    return promise;
  }, []);

  // Mark initial image ready if already cached by the browser on hydration
  useEffect(() => {
    const img = mainImgRef.current;
    const firstUrl = images[0];
    if (img && firstUrl && img.complete && img.naturalWidth > 0) {
      readyUrlsRef.current.add(firstUrl);
      setPrimaryLoaded(true);
    }
  }, [images]);

  // Low-priority preload ONLY the immediate previous & next images after current image is loaded
  useEffect(() => {
    if (!primaryLoaded || images.length < 2) return;
    const nextIdx = (index + 1) % images.length;
    const prevIdx = (index - 1 + images.length) % images.length;
    const nextUrl = images[nextIdx];
    const prevUrl = images[prevIdx];

    let cancelled = false;
    const schedule = () => {
      if (cancelled) return;
      if (nextUrl) void warmImage(nextUrl, "low");
      if (prevUrl && prevUrl !== nextUrl) void warmImage(prevUrl, "low");
    };

    const idleWindow = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof idleWindow.requestIdleCallback === "function") {
      const id = idleWindow.requestIdleCallback(schedule, { timeout: 250 });
      return () => {
        cancelled = true;
        idleWindow.cancelIdleCallback?.(id);
      };
    }
    const timer = window.setTimeout(schedule, 32);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [primaryLoaded, index, images, warmImage]);

  // Smooth decode-ready swap: keep previous crisp frame visible until target image is decoded
  useEffect(() => {
    if (displayedIndex === index) return;
    const targetUrl = images[index];
    if (!targetUrl) return;

    if (readyUrlsRef.current.has(targetUrl)) {
      switchTokenRef.current += 1;
      setDisplayedIndex(index);
      return;
    }

    const token = ++switchTokenRef.current;
    void warmImage(targetUrl, "auto").then(() => {
      if (switchTokenRef.current === token) {
        setDisplayedIndex(index);
      }
    });
  }, [index, displayedIndex, images, warmImage]);

  function move(direction: number) {
    if (images.length < 2) return;
    setIndex((current) => (current + direction + images.length) % images.length);
  }

  function onKey(event: KeyboardEvent) {
    if (images.length < 2 || (event.key !== "ArrowLeft" && event.key !== "ArrowRight")) return;
    event.preventDefault();
    move(event.key === "ArrowLeft" ? -1 : 1);
  }

  function onTouchStart(event: TouchEvent) {
    swiped.current = false;
    const point = event.touches[0];
    touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY } : null;
  }

  function onTouchEnd(event: TouchEvent) {
    const start = touch.current;
    touch.current = null;
    if (!start || images.length < 2) return;
    const point = event.changedTouches[0];
    const dx = point.clientX - start.x;
    const dy = point.clientY - start.y;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy) * 1.4) return;
    swiped.current = true;
    move(dx < 0 ? 1 : -1);
  }

  function openViewer() {
    if (!dialog.current || dialog.current.open) return;
    setViewerOpen(true);
    releaseScrollLock.current = lockBodyScroll();
    dialog.current.showModal();
    // Focus the dialog container instead of the X button so iOS Safari never draws a focus box around X.
    dialog.current.focus({ preventScroll: true });
  }

  function closeViewer() {
    dialog.current?.close();
    setViewerOpen(false);
    unlock();
    opener.current?.focus({ preventScroll: true });
  }

  function controls() {
    return (
      images.length > 1 && (
        <>
          <button
            type="button"
            className={`${styles.imageButton} ${styles.previous}`}
            onClick={() => move(-1)}
            aria-label="Previous image"
          >
            <ChevronLeft size={17} strokeWidth={1.45} />
          </button>
          <button
            type="button"
            className={`${styles.imageButton} ${styles.next}`}
            onClick={() => move(1)}
            aria-label="Next image"
          >
            <ChevronRight size={17} strokeWidth={1.45} />
          </button>
        </>
      )
    );
  }

  if (!images.length) return null;
  const displayedSrc = images[displayedIndex] || images[0];

  return (
    <section className={styles.gallery} aria-label="Product images" onKeyDown={onKey}>
      <div className={styles.frame}>
        <button
          type="button"
          className={styles.imageOpen}
          ref={opener}
          onClick={(event) => {
            if (!swiped.current || event.detail === 0) openViewer();
          }}
          onPointerDown={(event) => {
            if (event.pointerType === "mouse") swiped.current = false;
          }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
          aria-label="View full-size image"
        >
          <img
            ref={mainImgRef}
            src={displayedSrc}
            alt={title}
            decoding="async"
            fetchPriority={displayedIndex === 0 ? "high" : "auto"}
            onLoad={() => {
              readyUrlsRef.current.add(displayedSrc);
              if (!primaryLoaded) setPrimaryLoaded(true);
            }}
            onError={() => {
              if (!primaryLoaded) setPrimaryLoaded(true);
            }}
          />
        </button>
        {controls()}
        <span className={styles.imageCount} aria-live="polite">
          {index + 1} / {images.length}
        </span>
      </div>
      <dialog
        aria-label="Full-size product image"
        className={styles.viewer}
        ref={dialog}
        tabIndex={-1}
        onClick={(event) => {
          if (event.target === dialog.current || event.target === stage.current) closeViewer();
        }}
        onCancel={(event) => {
          event.preventDefault();
          closeViewer();
        }}
        onClose={() => {
          setViewerOpen(false);
          unlock();
        }}
      >
        <div className={styles.viewerStage} ref={stage} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className={styles.viewerMedia}>
            <div className={styles.viewerImageBox}>
              {viewerOpen && <img src={displayedSrc} alt={title} decoding="async" />}
              {controls()}
            </div>
            <span className={styles.viewerCount} aria-live="polite">
              {index + 1} / {images.length}
            </span>
          </div>
        </div>
        <button
          className={`${styles.imageButton} ${styles.viewerClose}`}
          type="button"
          onClick={closeViewer}
          aria-label="Close image viewer"
        >
          <X size={20} strokeWidth={1.5} />
        </button>
      </dialog>
    </section>
  );
}
