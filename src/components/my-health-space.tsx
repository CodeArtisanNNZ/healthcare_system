"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import styles from "./my-health-space.module.css";

export type HealthDetails = {
  birth_time: string | null;
  birth_offset_minutes: number;
  height_cm: number | null;
  weight_kg: number | null;
  allergies: string;
  conditions: string;
  medications: string;
  family_history: string;
  vaccinations: string;
  body_notes: Record<string, string>;
};

const regions = [
  { key: "brain", label: "Brain & nerves", x: 100, y: 34 },
  { key: "lungs", label: "Lungs & breathing", x: 78, y: 90 },
  { key: "heart", label: "Heart & circulation", x: 112, y: 107 },
  { key: "digestion", label: "Digestive system", x: 100, y: 148 },
  { key: "urinary", label: "Kidneys & urinary", x: 118, y: 177 },
  { key: "bones", label: "Bones & muscles", x: 83, y: 245 },
  { key: "skin", label: "Skin & allergies", x: 149, y: 144 },
  { key: "other", label: "Other body systems", x: 100, y: 198 },
];

function dateAt(year: number, month: number, day: number, h: number, m: number, offset: number) {
  const date = new Date(0);
  date.setUTCFullYear(year, month + 1, 0);
  const lastDay = date.getUTCDate();
  date.setUTCFullYear(year, month, Math.min(day, lastDay));
  date.setUTCHours(h, m, 0, 0);
  return date.getTime() - offset * 60000;
}

export function LifeClock({ dob, birthTime, offset }: { dob: string | null; birthTime: string | null; offset: number }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);
  const match = dob?.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const [year, month, day] = match ? match.slice(1).map(Number) : [0, 0, 0];
  const [h, m] = (birthTime || "00:00").split(":").map(Number);
  const birth = dateAt(year, month - 1, day, h, m, offset);
  if (!match || (now !== null && birth > now)) {
    return <div className={styles.clock}><span className={styles.eyebrow}>LIFE CLOCK</span><h3>Every second tells your story.</h3><p>Add a valid date of birth in your profile to see your lifetime counter.</p></div>;
  }
  if (now === null) return <div className={styles.clock}><h3>Life Clock</h3><p>Calculating your age…</p></div>;
  const local = new Date(now + offset * 60000);
  let months = (local.getUTCFullYear() - year) * 12 + local.getUTCMonth() - (month - 1);
  if (dateAt(year, month - 1 + months, day, h, m, offset) > now) months--;
  months = Math.max(0, months);
  const seconds = Math.floor((now - birth) / 1000);
  let nextBirthday = dateAt(local.getUTCFullYear(), month - 1, day, h, m, offset);
  if (nextBirthday <= now) nextBirthday = dateAt(local.getUTCFullYear() + 1, month - 1, day, h, m, offset);
  const remaining = Math.max(0, Math.floor((nextBirthday - now) / 1000));
  const metrics = [["Months", months], ["Weeks", Math.floor(seconds / 604800)], ["Days", Math.floor(seconds / 86400)], ["Hours", Math.floor(seconds / 3600)], ["Minutes", Math.floor(seconds / 60)], ["Seconds", seconds]] as const;
  return <div className={styles.clock}>
    <span className={styles.eyebrow}>LIFE CLOCK <span className={styles.live}>● LIVE</span></span>
    <h3>{Math.floor(months / 12)} years <small>{months % 12} months</small></h3>
    <div className={styles.metrics}>{metrics.map(([label, value]) => <div key={label}><span>{label} lived</span><strong>{value.toLocaleString("en-US")}</strong></div>)}</div>
    <p>Next birthday in {Math.floor(remaining / 86400)} days, {Math.floor(remaining / 3600) % 24} hours and {Math.floor(remaining / 60) % 60} minutes.</p>
    <small>{birthTime ? "Based on your recorded birth time (minute precision)." : "Approximate time-based totals: birth time unknown; midnight assumed."} Birth offset UTC{offset >= 0 ? "+" : "−"}{Math.floor(Math.abs(offset) / 60)}:{String(Math.abs(offset) % 60).padStart(2, "0")}.</small>
  </div>;
}

export function MyHealthSpace({ dob, bloodGroup, details }: { dob: string | null; bloodGroup: string | null; details: HealthDetails | null }) {
  const [active, setActive] = useState("heart");
  const [mode, setMode] = useState<"atlas" | "map">("atlas");
  const frame = useRef<HTMLIFrameElement>(null);
  const selected = regions.find(r => r.key === active)!;
  const height = details?.height_cm ? Number(details.height_cm) : null;
  const weight = details?.weight_kg ? Number(details.weight_kg) : null;
  const bmi = height && weight ? (weight / Math.pow(height / 100, 2)).toFixed(1) : null;
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (event.source !== frame.current?.contentWindow || event.origin !== "null" || event.data?.type !== "hccbd:atlas-selected") return;
      if (regions.some(r => r.key === event.data.key)) setActive(event.data.key);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  function selectRegion(key: string) {
    setActive(key);
    // Only an anatomical region identifier is sent; no patient information enters the sandboxed atlas.
    frame.current?.contentWindow?.postMessage({type:"hccbd:select-system",key},"*");
  }
  const entries = [["Known allergies", details?.allergies], ["Diagnosed conditions", details?.conditions], ["Current medications", details?.medications], ["Family medical history", details?.family_history], ["Vaccinations", details?.vaccinations]] as const;
  return <section className={styles.space} aria-labelledby="my-health-space-title">
    <header className={styles.intro}><div><span className={styles.eyebrow}>MY PERSONAL HEALTH SPACE</span><h2 id="my-health-space-title">The human in you.</h2><p>Your health, all in one place.</p></div><a className={styles.editLink} href="#health-details">Edit health details ↗</a></header>
    <nav className={styles.nav} aria-label="Health profile navigation"><a aria-current="page" href="/patient/profile">Overview</a><Link href="/patient/reports">Health reports</Link><Link href="/patient/appointments">Appointments</Link><Link href="/patient/prescriptions">Prescriptions</Link></nav>
    <div className={styles.dashboard}>
      <aside className={styles.left} aria-label="Health identity and records">
        <div className={styles.identity}>
          <div><span>Blood group</span><strong>{bloodGroup || "Not recorded"}</strong><small>Self-reported</small></div>
          <div><span>Body mass index</span><strong>{bmi || "—"}</strong><small>{bmi ? "kg/m² · calculated" : "Add height & weight"}</small></div>
        </div>
        <LifeClock dob={dob} birthTime={details?.birth_time || null} offset={details?.birth_offset_minutes ?? 360}/>
        <div className={styles.records}><h3>My medical records</h3><Link href="/patient/prescriptions"><span>▤</span> Prescriptions <b>↗</b></Link><Link href="/patient/reports"><span>▥</span> Lab reports <b>↗</b></Link></div>
      </aside>
      <div className={styles.bodyCard}>
        <div className={styles.bodyHeading}><div><span className={styles.eyebrow}>MY ANATOMY</span><h3>Explore your body</h3></div><div className={styles.segment}><button type="button" aria-pressed={mode==="atlas"} onClick={()=>setMode("atlas")}>3D</button><button type="button" aria-pressed={mode==="map"} onClick={()=>setMode("map")}>Map</button></div></div>
        {mode === "atlas" ? <div className={styles.atlas}><iframe ref={frame} src="/anatomy-explorer-v13.html?view=profile&lang=en" title="Interactive educational 3D anatomy atlas" sandbox="allow-scripts" referrerPolicy="no-referrer" loading="lazy" /></div> : <div className={styles.figure}>
          <svg viewBox="0 0 200 340" role="img" aria-label="Illustrative human body, front view">
            <g fill="#e6d8ce" stroke="#a98378" strokeWidth="1.5"><ellipse cx="100" cy="31" rx="21" ry="25"/><path d="M88 53 L88 65 Q55 65 48 87 L30 160 Q27 173 35 176 Q44 177 48 163 L68 108 L65 172 Q65 191 77 211 L70 310 Q68 325 80 326 Q90 326 91 310 L100 224 L109 310 Q110 326 120 326 Q132 325 130 310 L123 211 Q135 191 135 172 L132 108 L152 163 Q156 177 165 176 Q173 173 170 160 L152 87 Q145 65 112 65 L112 53 Z"/></g>
            <g fill="#b66d77" opacity=".85"><ellipse cx="100" cy="30" rx="14" ry="16"/><path d="M92 77 Q68 76 67 106 Q69 120 92 115Z M108 77 Q132 76 133 106 Q131 120 108 115Z"/><path d="M100 101 Q94 89 86 99 Q82 109 100 122 Q118 109 114 99 Q106 89 100 101Z" fill="#8b3348"/><path d="M103 129 Q125 122 124 138 Q122 152 104 151 Q89 151 91 140Z"/><rect x="83" y="153" width="34" height="31" rx="10" fill="none" stroke="#b66d77" strokeWidth="5"/></g>
          </svg>
          {regions.map(r => <button key={r.key} type="button" title={r.label} aria-label={r.label} aria-pressed={active === r.key} className={styles.hotspot} data-hc-native-control="" style={{left: r.x / 2 + "%", top: r.y / 340 * 100 + "%"}} onClick={() => selectRegion(r.key)}>{details?.body_notes?.[r.key]?.trim() ? "•" : "+"}</button>)}
        </div>}
        <p className={styles.atlasNote}>Educational male anatomy atlas, not a scan or model of your individual body. If 3D is unavailable, switch to Map.</p>
        <div className={styles.measurements}><div><span>Height</span><strong>{height ? height+" cm" : "Not recorded"}</strong></div><div><span>Weight</span><strong>{weight ? weight+" kg" : "Not recorded"}</strong></div></div>
        <div className={styles.systemButtons}>{regions.map(r => <button key={r.key} type="button" aria-pressed={active === r.key} onClick={() => selectRegion(r.key)}>{r.label}</button>)}</div>
        <div className={styles.selected}><h4>{selected.label}</h4><p>{details?.body_notes?.[active]?.trim() || "No information recorded for this system."}</p><a href="#health-details">Update personal notes ↗</a></div>
      </div>
      <aside className={styles.right} aria-label="Personal health information">
        <div className={styles.records}><h3>My appointments</h3><p>View your booked and requested visits.</p><Link href="/patient/appointments">View appointments <b>↗</b></Link></div>
        <div className={styles.summary}>{entries.map(([label,value],i) => <div key={label} data-kind={i===0?"allergy":undefined}><h3>{label}</h3><p>{value?.trim() || "Not recorded"}</p></div>)}</div>
      </aside>
    </div>
    <p className={styles.privacy}>Private, self-reported information. Unrecorded does not mean healthy or allergy-free. Do not rely on this profile for emergency diagnosis.</p>
  </section>;
}
