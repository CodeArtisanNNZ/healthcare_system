"use client";

import { useEffect, useState } from "react";
import styles from "./language-toggle.module.css";

type Language = "en" | "bn";

export function LanguageToggle({ language: initialLanguage }: { language: Language }) {
  const [language, setLanguage] = useState(initialLanguage);

  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    const next = fromUrl === "bn" || fromUrl === "en" ? fromUrl : initialLanguage;
    setLanguage(next);
    document.documentElement.lang = next;
    document.cookie = `hc_lang=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }, [initialLanguage]);
  function choose(next: Language) {
    if (next === language) return;
    setLanguage(next);
    document.cookie = `hc_lang=${next}; Path=/; Max-Age=31536000; SameSite=Lax`;

    const url = new URL(window.location.href);
    url.searchParams.set("lang", next);
    window.location.assign(url.toString());
  }

  return (
    <div className={`${styles.switcher} hc-segmented`} role="group" aria-label={language === "bn" ? "ভাষা" : "Language"} data-selection={language === "en" ? "first" : "second"}>
      <button
        type="button"
        lang="en"
        onClick={() => choose("en")}
        aria-pressed={language === "en"}
      >
        EN
      </button>
      <button
        type="button"
        lang="bn"
        onClick={() => choose("bn")}
        aria-pressed={language === "bn"}
      >
        বাংলা
      </button>
    </div>
  );
}
