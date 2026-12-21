import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import styles from "@/components/admin/admin-dashboard.module.css";

const directoryLinks = [
  ["doctors", "Doctors", "Manage doctor profiles and chambers"],
  ["hospitals", "Hospitals", "Manage facilities and locations"],
  ["caregivers", "Caregivers", "Manage providers and nurses"],
  ["ambulances", "Ambulances", "Manage emergency transport"],
  ["lab_tests", "Lab tests", "Manage tests and laboratories"],
  ["medicines", "Medicines", "Manage the medicine catalog"],
] as const;

export default async function Admin() {
  await requireUser("admin");
  const db = await supabase();
  const [labs, appointments, caregivers, verification, profiles, stats] =
    await Promise.all([
      db
        .from("lab_booking_requests")
        .select("id", { count: "exact", head: true })
        .eq("status", "Requested"),
      db
        .from("appointment_requests")
        .select("id", { count: "exact", head: true })
        .in("status", ["Requested", "Reviewing"]),
      db
        .from("caregiver_requests")
        .select("id", { count: "exact", head: true })
        .in("status", ["Requested", "Reviewing"]),
      db
        .from("doctors")
        .select("id", { count: "exact", head: true })
        .in("verification_status", ["Needs review", "Unverified"]),
      db.from("profiles").select("id", { count: "exact", head: true }),
      Promise.all(
        directoryLinks.map(async ([key, title, description]) => {
          const result = await db
            .from(key)
            .select("id", { count: "exact", head: true });
          return {
            key,
            title,
            description,
            count: result.error ? null : result.count,
          };
        }),
      ),
    ]);
  const tasks = [
    {
      label: "Lab bookings",
      description: "Awaiting review",
      href: "/admin/lab-bookings",
      count: labs.error ? null : labs.count,
    },
    {
      label: "Appointment requests",
      description: "Requested or under review",
      href: "/admin/appointments?status=pending",
      count: appointments.error ? null : appointments.count,
    },
    {
      label: "Caregiver requests",
      description: "Waiting for a match or review",
      href: "/admin/caregiver-requests?status=pending",
      count: caregivers.error ? null : caregivers.count,
    },
    {
      label: "Doctor verification",
      description: "Profiles requiring verification",
      href: "/admin/doctors?verification=pending",
      count: verification.error ? null : verification.count,
    },
  ];
  return (
    <div className={styles.dashboard}>
      <div className={styles.hero}>
        <div>
          <p className={styles.kicker}>Healthcare Central / Administration</p>
          <h1>Workspace overview</h1>
          <p>
            Review requests, keep your directory accurate and manage daily
            operations.
          </p>
        </div>
        <Link
          className={styles.primary}
          href="/admin/doctors?add=1#record-editor"
        >
          + Add doctor
        </Link>
      </div>
      <section aria-labelledby="attention-heading">
        <div className={styles.heading}>
          <h2 id="attention-heading">Needs your attention</h2>
          <span>Live database counts</span>
        </div>
        <div className={styles.taskGrid}>
          {tasks.map((task) => (
            <Link key={task.href} href={task.href} className={styles.task}>
              <div className={styles.taskTop}>
                <strong>{task.label}</strong>
                <span aria-hidden="true">↗</span>
              </div>
              <span className={styles.number}>{task.count ?? "—"}</span>
              <small>{task.description}</small>
            </Link>
          ))}
        </div>
      </section>
      <section aria-labelledby="directory-heading">
        <div className={styles.heading}>
          <h2 id="directory-heading">Healthcare directory</h2>
          <span>Browse and edit</span>
        </div>
        <div className={styles.directoryGrid}>
          {stats.map((item) => (
            <Link
              className={styles.directoryCard}
              key={item.key}
              href={"/admin/" + item.key}
            >
              <div>
                <strong>{item.title}</strong>
                <small>{item.description}</small>
              </div>
              <span>{item.count ?? "—"}</span>
            </Link>
          ))}
        </div>
      </section>
      <section aria-labelledby="management-heading">
        <div className={styles.heading}>
          <h2 id="management-heading">Administration</h2>
        </div>
        <div className={styles.directoryGrid}>
          <Link className={styles.directoryCard} href="/admin/users">
            <div>
              <strong>User accounts</strong>
              <small>Roles, access and account management</small>
            </div>
            <span>{profiles.error ? "—" : (profiles.count ?? "—")}</span>
          </Link>
          <Link className={styles.directoryCard} href="/admin/chats">
            <div>
              <strong>Patient chats</strong>
              <small>Review assistant conversations</small>
            </div>
            <span>↗</span>
          </Link>
          <Link className={styles.directoryCard} href="/admin/specialties">
            <div>
              <strong>Specialties</strong>
              <small>Manage clinical categories</small>
            </div>
            <span>↗</span>
          </Link>
          <Link className={styles.directoryCard} href="/admin/symptom_rules">
            <div>
              <strong>Symptom rules</strong>
              <small>Manage routing rules</small>
            </div>
            <span>↗</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
