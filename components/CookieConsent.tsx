"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { lockBodyScroll } from "@/lib/scrollLock";
import {
  closeCookieSettings,
  openCookieSettings,
  setCookieConsent,
  useCookieConsent,
  useCookieSettingsOpen,
} from "@/lib/cookieConsent";
import styles from "./CookieConsent.module.css";

function statusLabel(state: ReturnType<typeof useCookieConsent>) {
  if (state === "accepted") return "Accepted";
  if (state === "rejected") return "Rejected";
  return "Not set";
}

export function CookieConsentManager() {
  const pathname = usePathname() || "/";
  const consent = useCookieConsent();
  const isSettingsOpen = useCookieSettingsOpen();
  const dialogRef = useRef<HTMLDialogElement>(null);

  const isAdminRoute = pathname.startsWith("/admin") || pathname.startsWith("/homepage-admin");
  const isPrivateSelectionRoute = pathname === "/my-selection" || pathname.startsWith("/selection/s/");
  const showBanner = consent === "unset" && !isSettingsOpen && !isAdminRoute && !isPrivateSelectionRoute;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (isSettingsOpen) {
      const release = lockBodyScroll();
      if (!dlg.open) dlg.showModal();
      return () => {
        if (dlg.open) dlg.close();
        release();
      };
    } else if (dlg.open) {
      dlg.close();
    }
  }, [isSettingsOpen]);

  return (
    <>
      {showBanner && (
        <aside className={styles.banner} role="region" aria-label="Cookie consent">
          <div className={styles.bannerInner}>
            <p className={styles.bannerText}>
              We use optional analytics cookies to understand how our website is used. You can accept or reject these cookies.
              <Link className={styles.policyLink} href="/cookie-policy">
                Cookie Policy
              </Link>
            </p>
            <div className={styles.actions}>
              <button
                type="button"
                className={styles.secondary}
                onClick={() => setCookieConsent("rejected")}
              >
                Reject
              </button>
              <button
                type="button"
                className={styles.primary}
                onClick={() => setCookieConsent("accepted")}
              >
                Accept
              </button>
            </div>
          </div>
        </aside>
      )}

      <dialog
        ref={dialogRef}
        className={styles.dialog}
        aria-labelledby="cookie-settings-title"
        onCancel={(event) => {
          event.preventDefault();
          closeCookieSettings();
        }}
        onClick={(event) => {
          if (event.target === dialogRef.current) closeCookieSettings();
        }}
      >
        <div className={styles.dialogHeader}>
          <h2 id="cookie-settings-title">Cookie Settings</h2>
          <button
            type="button"
            className={styles.dialogClose}
            aria-label="Close cookie settings"
            onClick={closeCookieSettings}
          >
            <X size={18} strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <p className={styles.dialogIntro}>
          Manage optional analytics preferences for LINMUSE. Essential browser storage used for My Selection is unaffected.
        </p>

        <div className={styles.group}>
          <div className={styles.groupRow}>
            <h3 className={styles.groupTitle}>Essential site storage</h3>
            <span className={styles.badge}>Always active</span>
          </div>
          <p className={styles.groupDesc}>
            Saves your local My Selection list, return navigation links, and this cookie preference in your browser.
          </p>
        </div>

        <div className={styles.group}>
          <div className={styles.groupRow}>
            <h3 className={styles.groupTitle}>Optional analytics cookies</h3>
            <span className={styles.badge}>{statusLabel(consent)}</span>
          </div>
          <p className={styles.groupDesc}>
            Optional Google Analytics cookies measure public page visits. Analytics is never loaded on My Selection or Shared Selection pages, and only runs after you choose Accept.
          </p>
        </div>

        <div className={styles.dialogFooter}>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.secondary}
              onClick={() => {
                setCookieConsent("rejected");
                closeCookieSettings();
              }}
            >
              Reject
            </button>
            <button
              type="button"
              className={styles.primary}
              onClick={() => {
                setCookieConsent("accepted");
                closeCookieSettings();
              }}
            >
              Accept
            </button>
          </div>
          <Link
            className={styles.dialogMetaLink}
            href="/cookie-policy"
            onClick={closeCookieSettings}
          >
            Read Cookie Policy
          </Link>
        </div>
      </dialog>
    </>
  );
}

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button
      type="button"
      className={className}
      onClick={openCookieSettings}
    >
      Cookie Settings
    </button>
  );
}
