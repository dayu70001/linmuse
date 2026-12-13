"use client";

import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useEffect, useRef, useState, type KeyboardEvent, type TouchEvent } from "react";
import { lockBodyScroll } from "@/lib/scrollLock";
import styles from "./ProductDetail.module.css";

export function ProductImageGallery({ images, title }: { images: string[]; title: string }) {
  const [index, setIndex] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const touch = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);
  const releaseScrollLock = useRef<(() => void) | null>(null);

  function unlock() {
    if (!releaseScrollLock.current) return;
    releaseScrollLock.current();
    releaseScrollLock.current = null;
  }

  useEffect(() => () => {
    unlock();
  }, []);

  function move(direction: number) {
    if (images.length < 2) return;
    setIndex(current => (current + direction + images.length) % images.length);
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
    releaseScrollLock.current = lockBodyScroll();
    dialog.current.showModal();
    // Focus the dialog container instead of the X button so iOS Safari never draws a focus box around X.
    dialog.current.focus({ preventScroll: true });
  }

  function closeViewer() {
    dialog.current?.close();
    unlock();
    opener.current?.focus({ preventScroll: true });
  }

  function controls() {
    return images.length > 1 && <>
      <button type="button" className={`${styles.imageButton} ${styles.previous}`} onClick={() => move(-1)} aria-label="Previous image"><ChevronLeft size={17} strokeWidth={1.45} /></button>
      <button type="button" className={`${styles.imageButton} ${styles.next}`} onClick={() => move(1)} aria-label="Next image"><ChevronRight size={17} strokeWidth={1.45} /></button>
    </>;
  }

  if (!images.length) return null;
  return (
    <section className={styles.gallery} aria-label="Product images" onKeyDown={onKey}>
      <div className={styles.frame}>
        <button type="button" className={styles.imageOpen} ref={opener} onClick={event => { if (!swiped.current || event.detail === 0) openViewer(); }}
          onPointerDown={event => { if (event.pointerType === "mouse") swiped.current = false; }}
          onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} aria-label="View full-size image">
          <img src={images[index]} alt={title} fetchPriority={index === 0 ? "high" : "auto"} />
        </button>
        {controls()}
        <span className={styles.imageCount} aria-live="polite">{index + 1} / {images.length}</span>
      </div>
      <dialog
        aria-label="Full-size product image"
        className={styles.viewer}
        ref={dialog}
        tabIndex={-1}
        onClick={event => {
          if (event.target === dialog.current || event.target === stage.current) closeViewer();
        }}
        onCancel={event => { event.preventDefault(); closeViewer(); }}
        onClose={() => unlock()}
      >
        <div className={styles.viewerStage} ref={stage} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <div className={styles.viewerMedia}>
            <div className={styles.viewerImageBox}>
              <img src={images[index]} alt={title} />
              {controls()}
            </div>
            <span className={styles.viewerCount} aria-live="polite">{index + 1} / {images.length}</span>
          </div>
        </div>
        <button className={`${styles.imageButton} ${styles.viewerClose}`} type="button" onClick={closeViewer} aria-label="Close image viewer"><X size={20} strokeWidth={1.5} /></button>
      </dialog>
    </section>
  );
}
