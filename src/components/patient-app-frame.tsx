"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { GlassIcon, type IconKind } from "./design-system";
import { NewConversationLink } from "./new-conversation-link";
import styles from "./patient-app-frame.module.css";

const groups: { href: string; match: string; en: string; bn: string; icon: IconKind; compact?: boolean }[] = [
  { href: "/patient", match: "/patient", en: "Assistant", bn: "সহকারী", icon: "assistant", compact: true },
  { href: "/patient/search", match: "/doctors", en: "Find a doctor", bn: "ডাক্তার খুঁজুন", icon: "doctor" },
  { href: "/patient/appointments", match: "/patient/appointments", en: "Appointments", bn: "অ্যাপয়েন্টমেন্ট", icon: "appointment", compact: true },
  { href: "/medicines", match: "/medicines", en: "Medicines", bn: "ওষুধ", icon: "medicine" },
  { href: "/patient/hospitals", match: "/hospitals", en: "Hospitals", bn: "হাসপাতাল", icon: "hospital" },
  { href: "/patient/lab_tests", match: "/lab-tests", en: "Lab tests", bn: "ল্যাব টেস্ট", icon: "lab" },
  { href: "/caregivers", match: "/caregivers", en: "Home care", bn: "হোম কেয়ার", icon: "care" },
  { href: "/patient/caregiver-requests", match: "/patient/caregiver-requests", en: "Care requests", bn: "কেয়ার অনুরোধ", icon: "care" },
  { href: "/patient/prescriptions", match: "/patient/prescriptions", en: "Prescriptions", bn: "প্রেসক্রিপশন", icon: "file", compact: true },
  { href: "/patient/reports", match: "/patient/reports", en: "Lab reports", bn: "ল্যাব রিপোর্ট", icon: "file", compact: true },
];
const matches = (path: string, prefix: string) => path === prefix || path.startsWith(prefix + "/");

export function PatientAppFrame({ user, bn, children }: {
  user: { name: string; avatar: string | null };
  bn: boolean;
  children: React.ReactNode;
}) {
  const path = usePathname() || "/";
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [path]);
  // This is a presentation frame only: root layout sends it only for active
  // patients. Every route keeps its existing server-side authorization.
  if (!["/patient", "/doctors", "/hospitals", "/lab-tests", "/caregivers", "/medicines", "/appointments/request"].some(prefix => matches(path, prefix))) return <>{children}</>;
  const active = groups.find(item => item.match === "/patient" ? path === "/patient" : matches(path, item.match));
  const assistant = path === "/patient";
  const profile = path === "/patient/profile";
  const current = profile ? (bn ? "আমার প্রোফাইল" : "My profile") : path === "/appointments/request" ? (bn ? "অ্যাপয়েন্টমেন্টের অনুরোধ" : "Request an appointment") : active ? (bn ? active.bn : active.en) : (bn ? "আমার স্বাস্থ্যসেবা" : "My healthcare");
  return <div className={styles.frame} lang={bn ? "bn" : "en"} data-hc-patient-frame="" data-hc-assistant-workspace={assistant ? "true" : undefined}>
    <aside className={styles.sidebar} aria-label={bn ? "রোগীর কর্মক্ষেত্র" : "Patient workspace"}>
      <div className={styles.sideHeading}><span className={styles.sideTitle}>{bn ? "আমার স্বাস্থ্যসেবা" : "My healthcare"}</span>
        <ButtonToggle expanded={expanded} setExpanded={setExpanded} bn={bn}/>
      </div>
      <nav id="hc-patient-navigation" className={styles.navigation} data-expanded={expanded} aria-label={bn ? "রোগীর নেভিগেশন" : "Patient navigation"}>
        {groups.map(item => <Link href={item.href} key={item.href} className={styles.navLink} data-compact={item.compact || undefined} aria-current={active === item ? "page" : undefined} onClick={() => setExpanded(false)}>
          <GlassIcon kind={item.icon}/><span>{bn ? item.bn : item.en}</span>
        </Link>)}
      </nav>
      <Link className={styles.emergency} href="/emergency" data-action="emergency"><GlassIcon kind="emergency"/><span>{bn ? "জরুরি সহায়তা" : "Emergency help"}</span></Link>
    </aside>
    <div className={styles.content}>
      <header className={styles.workspaceHeader}>
        <div className={styles.workspaceTitle}>
          {assistant ? <strong>{bn ? `স্বাগতম, ${user.name}` : `Welcome, ${user.name}`}</strong> : <nav aria-label={bn ? "বর্তমান অবস্থান" : "Current location"}><Link href="/patient">{bn ? "সহকারী" : "Assistant"}</Link><span aria-hidden="true">/</span><span aria-current="page">{current}</span></nav>}
          <span className={styles.workspaceLabel}>{bn ? "Healthcare Central · ব্যক্তিগত স্বাস্থ্যসেবা" : "Healthcare Central · Patient workspace"}</span>
        </div>
        <Link className={styles.profile} href="/patient/profile" aria-current={profile ? "page" : undefined} aria-label={bn ? "আমার প্রোফাইল" : "My profile"}>
          {user.avatar ? <img src={user.avatar} alt="" className={styles.avatar}/> : <GlassIcon kind="profile"/>}
          <span>{bn ? "প্রোফাইল" : "Profile"}</span>
        </Link>
      </header>
      {assistant && <div className={styles.newConversation}><NewConversationLink className="button secondary" iconClassName={styles.newIcon} label={bn ? "নতুন কথোপকথন" : "New conversation"}/></div>}
      <section aria-label={current} className={styles.pageContent}>{children}</section>
    </div>
  </div>;
}

function ButtonToggle({ expanded, setExpanded, bn }: { expanded: boolean; setExpanded: (value: boolean) => void; bn: boolean }) {
  return <button className={styles.menuToggle} type="button" aria-expanded={expanded} aria-controls="hc-patient-navigation" onClick={() => setExpanded(!expanded)}><GlassIcon kind="menu"/><span>{expanded ? (bn ? "বন্ধ করুন" : "Less") : (bn ? "সব সেবা" : "All services")}</span></button>;
}
