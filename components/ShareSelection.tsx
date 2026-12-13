"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy, Link2, Share2, X } from "lucide-react";
import { lockBodyScroll } from "@/lib/scrollLock";
import { SHARE_LIMIT } from "@/lib/selectionContract";
import styles from "./Selection.module.css";

export function ShareSelection({ codes }: { codes: string[] }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [copied, setCopied] = useState(false);
  const [nativeShare, setNativeShare] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const creating = useRef(false);
  const releaseScroll = useRef<(() => void) | null>(null);

  function releaseLock() {
    if (!releaseScroll.current) return;
    releaseScroll.current();
    releaseScroll.current = null;
  }

  useEffect(() => () => releaseLock(), []);

  async function create() {
    if (creating.current) return;
    setError("");
    setFeedback("");
    setCopied(false);
    setUrl("");
    if (!dialog.current?.open) {
      releaseScroll.current = lockBodyScroll();
      dialog.current?.showModal();
      dialog.current?.focus({ preventScroll: true });
    }
    if (codes.length > SHARE_LIMIT) {
      setError(`Share up to ${SHARE_LIMIT} products at a time. Remove some products and try again.`);
      return;
    }
    creating.current = true;
    setBusy(true);
    try {
      const response = await fetch("/api/selection/share", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ codes }),
      });
      const data = await response.json();
      if (!response.ok || typeof data.url !== "string") {
        setError(data.error || "Could not share your selection. Please try again.");
        return;
      }
      setUrl(data.url);
      setNativeShare(typeof navigator.share === "function" && (navigator.canShare?.({ url: data.url }) ?? true));
    } catch {
      setError("Could not share your selection. Please try again.");
    } finally {
      creating.current = false;
      setBusy(false);
    }
  }

  return <>
    <button className={`${styles.primary} ${styles.shareTrigger}`} ref={trigger} type="button" onClick={create} disabled={busy}>
      <Share2 size={16} strokeWidth={1.5} aria-hidden="true" />
      <span>{busy ? "Generating link…" : "Share Selection"}</span>
    </button>
    <dialog
      ref={dialog}
      tabIndex={-1}
      className={styles.shareDialog}
      aria-labelledby="share-selection-title"
      onClick={event => {
        if (event.target === dialog.current) dialog.current.close();
      }}
      onClose={() => {
        releaseLock();
        trigger.current?.focus({ preventScroll: true });
      }}
    >
      <div className={styles.dialogHeader}>
        <h2 id="share-selection-title">Share Selection</h2>
        <button
          type="button"
          className={styles.dialogClose}
          onClick={() => dialog.current?.close()}
          aria-label="Close share dialog"
        >
          <X size={19} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>
      <p className={styles.dialogBody}>Share all your selected products with a single link.</p>
      <p className={styles.expiryNote}>This link is valid for 24 hours.</p>
      {busy && <p className={styles.statusNote} role="status">Generating link…</p>}
      {error && <p className={styles.statusNote} role="alert">{error}</p>}
      {url && <>
        <div className={styles.shareLinkBox}>
          <Link2 size={16} strokeWidth={1.5} aria-hidden="true" />
          <input
            ref={input}
            value={url}
            readOnly
            aria-label="Selection link"
            onFocus={event => event.target.select()}
          />
        </div>
        <div className={nativeShare ? styles.dialogActions : styles.dialogActionsSingle}>
          <button
            type="button"
            className={`${styles.primary} ${styles.dialogButton}`}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(url);
                setCopied(true);
                setFeedback("Copied");
              } catch {
                input.current?.focus();
                setCopied(false);
                setFeedback("Copy the selected link to share it.");
              }
            }}
          >
            {copied ? <Check size={16} strokeWidth={1.6} aria-hidden="true" /> : <Copy size={16} strokeWidth={1.5} aria-hidden="true" />}
            <span>Copy Link</span>
          </button>
          {nativeShare && (
            <button
              type="button"
              className={`${styles.secondary} ${styles.dialogButton}`}
              onClick={async () => {
                try {
                  await navigator.share({ title: "LINMUSE Shared Selection", url });
                } catch (cause) {
                  setFeedback(
                    cause instanceof DOMException && cause.name === "AbortError"
                      ? "Sharing canceled."
                      : "You can still share using Copy Link.",
                  );
                }
              }}
            >
              <Share2 size={16} strokeWidth={1.5} aria-hidden="true" />
              <span>Share Link</span>
            </button>
          )}
        </div>
        {feedback && <p className={styles.statusNote} role="status">{feedback}</p>}
      </>}
    </dialog>
  </>;
}
