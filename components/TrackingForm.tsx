"use client";

import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import type { TrackingEvent, TrackingFailure, TrackingResult, TrackingStatus } from "@/lib/tracking/types";
import styles from "./InformationPage.module.css";

type ApiState =
  | { status: "idle" | "loading" }
  | { status: "success"; result: TrackingResult | TrackingFailure }
  | { status: "error"; error: string };

const statusLabels: Record<TrackingStatus, string> = {
  delivered: "Delivered",
  in_transit: "In transit",
  out_for_delivery: "Out for delivery",
  exception: "Exception",
  unknown: "Unknown",
};

function formatDate(value: string) {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed)) return value;
  return new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short" }).format(parsed);
}

function EventDetails({ event }: { event: TrackingEvent }) {
  return <>
    {event.date && <p>{formatDate(event.date)}</p>}
    {event.location && <p>{event.location}</p>}
    {event.event && <p>{event.event}</p>}
  </>;
}

export function TrackingForm() {
  const [trackingNumber, setTrackingNumber] = useState("");
  const [state, setState] = useState<ApiState>({ status: "idle" });
  const result = state.status === "success" ? state.result : null;
  const busy = state.status === "loading";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const number = trackingNumber.trim();
    if (number.length < 5) {
      setState({ status: "error", error: "Please enter a valid tracking number." });
      return;
    }
    setState({ status: "loading" });
    try {
      const response = await fetch("/api/track-order", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tracking_number: number }),
      });
      const payload = await response.json();
      if (response.ok) {
        setState({ status: "success", result: payload });
      } else {
        setState({
          status: "error",
          error:
            payload.error === "tracking_number_required"
              ? "Please enter a valid tracking number."
              : payload.error === "rate_limited"
                ? "Too many tracking requests. Please wait a moment and try again."
                : "Tracking lookup failed. Please try again.",
        });
      }
    } catch {
      setState({ status: "error", error: "Tracking lookup failed. Please try again." });
    }
  }

  return <>
    <form onSubmit={handleSubmit} className={styles.form} aria-busy={busy}>
      <label htmlFor="tracking-number">Tracking number</label>
      <div className={styles.formRow}>
        <input id="tracking-number" name="tracking_number" autoCapitalize="characters" autoComplete="off" spellCheck={false}
          placeholder="Enter tracking number" value={trackingNumber} onChange={event => setTrackingNumber(event.target.value)} />
        <button className={styles.primary} type="submit" disabled={busy}>{busy ? "Checking…" : "Track Shipment"}</button>
      </div>
    </form>
    {state.status === "error" && <p className={styles.result} role="alert">{state.error}</p>}
    {result && !result.found && <section className={styles.result} role="status">
      <h2>Tracking details unavailable</h2>
      <p>No tracking updates are available for {result.tracking_number}. Check the number and try again later.</p>
    </section>}
    {result?.found && <section className={styles.result} aria-live="polite">
      <h2>{statusLabels[result.status] || (typeof result.status === "string" && result.status.trim() ? result.status : "Unknown")}</h2>
      <p>{result.tracking_number}</p>
      <dl className={styles.resultMeta}>
        <div><dt>Source</dt><dd>{result.source}</dd></div>
        {result.carrier && <div><dt>Carrier</dt><dd>{result.carrier}</dd></div>}
        {result.destination && <div><dt>Destination</dt><dd>{result.destination}</dd></div>}
      </dl>
      {result.latest_update && <div className={styles.section}>
        <h3>Latest update</h3>
        <EventDetails event={result.latest_update} />
      </div>}
      {result.history.length > 0 && <div className={styles.section}>
        <h3>Shipment history</h3>
        <ol className={styles.events}>
          {result.history.map((event, index) => <li key={`${event.date}-${index}`}><EventDetails event={event} /></li>)}
        </ol>
      </div>}
    </section>}
    <Link className={styles.back} href="/help"><ArrowLeft size={15} aria-hidden="true" /> Back to Help Centre</Link>
  </>;
}
