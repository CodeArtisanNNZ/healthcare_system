"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { GlassIcon, type IconKind } from "@/components/design-system";
import styles from "./admin-shell.module.css";

const groupIcons: Record<string, IconKind> = {"/admin":"grid","/admin/appointments":"appointment","/admin/caregiver-requests":"care","/admin/chats":"assistant","/admin/doctors":"doctor","/admin/hospitals":"hospital","/admin/caregivers":"care","/admin/ambulances":"emergency","/admin/lab_tests":"lab","/admin/medicines":"medicine","/admin/medicine_offers":"medicine","/admin/users":"profile","/admin/specialties":"grid","/admin/symptom_rules":"settings"};
const groups = [
  { title: "Workspace", links: [["/admin", "Overview", "▦"], ["/admin/appointments", "Appointments", "▤"], ["/admin/caregiver-requests", "Care requests", "♡"], ["/admin/chats", "Patient chats", "▢"]] },
  { title: "Healthcare directory", links: [["/admin/doctors", "Doctors", "✚"], ["/admin/hospitals", "Hospitals", "▥"], ["/admin/caregivers", "Caregivers", "♡"], ["/admin/ambulances", "Ambulances", "✚"], ["/admin/lab_tests", "Lab tests", "◉"], ["/admin/medicines", "Medicines", "◈"], ["/admin/medicine_offers", "Medicine offers", "◇"]] },
  { title: "Administration", links: [["/admin/users", "User accounts", "◎"], ["/admin/specialties", "Specialties", "▦"], ["/admin/symptom_rules", "Symptom rules", "≡"]] },
];

export function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [expanded, setExpanded] = useState(false);
  const active = groups.flatMap(group => group.links).find(([href]) => pathname === href);
  return (
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Administration sidebar">
        <div className={styles.brand}><span className={styles.mark}>HC</span><div><strong>Admin workspace</strong><small>Healthcare Central</small></div>
          <button className={styles.mobileToggle} type="button" aria-expanded={expanded} aria-controls="admin-navigation" onClick={() => setExpanded(value => !value)}>{expanded ? "Close" : "Menu"}</button>
        </div>
        <div id="admin-navigation" className={expanded ? styles.navigationOpen : styles.navigation}>
          <input className={styles.navSearch} aria-label="Find an admin section" placeholder="Find a section…" value={search} onChange={event => setSearch(event.target.value)} />
          <nav aria-label="Admin sections">
            {groups.map(group => {
              const links = group.links.filter(([, label]) => label.toLowerCase().includes(search.trim().toLowerCase()));
              if (!links.length) return null;
              return <div className={styles.group} key={group.title}><p>{group.title}</p>{links.map(([href,label]) => <Link className={pathname === href ? styles.active : styles.navLink} aria-current={pathname === href ? "page" : undefined} key={href} href={href} onClick={() => {setExpanded(false); setSearch("");}}><GlassIcon kind={groupIcons[href] || "grid"}/>{label}</Link>)}</div>;
            })}
            {!groups.some(group => group.links.some(([,label]) => label.toLowerCase().includes(search.trim().toLowerCase()))) && <p className={styles.noMatch}>No matching section.</p>}
          </nav>
          <div className={styles.external}><Link href="/">View website ↗</Link><Link href="/patient">Patient workspace ↗</Link></div>
        </div>
      </aside>
      <section className={styles.content}>
        <div className={styles.breadcrumb}><Link href="/admin">Admin</Link><span aria-hidden="true">/</span><span>{active?.[1] || "Workspace"}</span></div>
        {children}
      </section>
    </div>
  );
}
