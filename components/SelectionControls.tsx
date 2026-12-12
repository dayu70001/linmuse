"use client";

import { Bookmark, Check } from "lucide-react";
import { toggleSelection, useSelection } from "@/lib/useSelection";
import { SelectionPageLink } from "./ProductNavigation";
import styles from "./Selection.module.css";

export function SelectionTrigger({ code, detail = false }: { code: string; detail?: boolean }) {
  const selected = useSelection().some(item => item.code === code);
  return <button type="button" className={detail ? styles.detailButton : styles.cardButton} aria-pressed={selected}
    aria-label={detail ? undefined : `${selected ? "Remove" : "Add"} ${code} ${selected ? "from" : "to"} My Selection`}
    onClick={() => toggleSelection(code)}>
    {!detail && <Bookmark size={16} strokeWidth={1.5} fill={selected ? "currentColor" : "none"} aria-hidden="true" />}
    {detail && (selected ? <><Check size={16} strokeWidth={1.5} aria-hidden="true" /><span>Added to Selection</span></> : <span>Add to Selection</span>)}
  </button>;
}

export function SelectionHeaderLink({ onClick }: { onClick: () => void }) {
  const count = useSelection().length;
  const display = count > 99 ? "99+" : count;
  return <SelectionPageLink className={styles.headerLink} onClick={onClick} aria-label={count ? `My Selection (${count})` : "My Selection"}>
    <Bookmark size={20} strokeWidth={1.5} aria-hidden="true" />
    {count > 0 && <span className={styles.badge} aria-hidden="true">{display}</span>}
    <span className={styles.headerLabel} aria-hidden="true">My Selection{count > 0 && ` (${display})`}</span>
  </SelectionPageLink>;
}
