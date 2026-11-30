"use client";

import { useEffect, useRef, useState } from "react";
import type { Language } from "@/lib/language";
import styles from "./home.module.css";

export function AnatomyViewer({ language }: { language: Language }) {
  const viewer = useRef<HTMLDivElement>(null);
  const [fullscreen, setFullscreen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const bn = language === "bn";
  const isOpen = fullscreen || expanded;
  const label = isOpen
    ? bn
      ? "বড় ভিউ বন্ধ করুন"
      : "Exit expanded view"
    : bn
      ? "বড় করে দেখুন"
      : "Expand view";

  useEffect(() => {
    function syncFullscreen() {
      setFullscreen(document.fullscreenElement === viewer.current);
    }
    document.addEventListener("fullscreenchange", syncFullscreen);
    return () =>
      document.removeEventListener("fullscreenchange", syncFullscreen);
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setExpanded(false);
    }
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [expanded]);

  async function toggleView() {
    const element = viewer.current;
    if (!element) return;
    if (document.fullscreenElement === element) {
      await document.exitFullscreen();
      return;
    }
    if (expanded) {
      setExpanded(false);
      return;
    }
    if (typeof element.requestFullscreen === "function") {
      try {
        await element.requestFullscreen();
        return;
      } catch {
        // Older mobile browsers may reject fullscreen for page elements.
      }
    }
    setExpanded(true);
  }

  return (
    <div
      ref={viewer}
      className={`${styles.anatomyViewer}${expanded ? ` ${styles.anatomyExpanded}` : ""}`}
    >
      <div className={styles.anatomyToolbar}>
        <button
          type="button"
          className={styles.anatomyExpand}
          aria-expanded={isOpen}
          onClick={toggleView}
        >
          <span aria-hidden="true">{isOpen ? "×" : "⛶"}</span>
          {label}
        </button>
      </div>
      <iframe
        className={styles.anatomyFrame}
        src={`/anatomy-explorer-v13.html?lang=${language}`}
        title={
          bn ? "ইন্টারঅ্যাকটিভ থ্রিডি মানবদেহ" : "Interactive 3D human anatomy"
        }
        loading="lazy"
        allowFullScreen
      />
    </div>
  );
}
