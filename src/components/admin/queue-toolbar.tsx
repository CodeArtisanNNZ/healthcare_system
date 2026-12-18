import Link from "next/link";
import { Pager } from "@/components/ui";
import styles from "./queue-toolbar.module.css";

export const queueStatuses = ["pending", "Requested", "Reviewing", "Confirmed", "Declined", "Completed", "all"] as const;
export function queueFilters(params: { status?: string | string[]; page?: string | string[] }) {
  const status = queueStatuses.find(value => value === params.status) || "pending";
  const number = typeof params.page === "string" ? Number(params.page) : 1;
  const page = Number.isSafeInteger(number) ? Math.min(10000, Math.max(1, number)) : 1;
  return { status, page, offset: (page - 1) * 20 };
}
export function QueueToolbar({ path, status, page, total }: { path: string; status: string; page: number; total: number | null }) {
  return <div className={styles.toolbar}>
    <nav className={styles.tabs} aria-label="Request status">{queueStatuses.map(value => <Link key={value} href={path + "?status=" + encodeURIComponent(value)} aria-current={status === value ? "page" : undefined} className={status === value ? styles.active : styles.tab}>{value === "pending" ? "Needs attention" : value === "all" ? "All requests" : value}</Link>)}</nav>
    <p className={styles.count}>{total === null ? "Request queue" : total + " matching requests"} · Page {page}</p>
  </div>;
}
export function QueuePager({ path, status, page, total, rows }: { path: string; status: string; page: number; total: number | null; rows: number }) {
  return <Pager path={path} page={page} hasNext={total === null ? rows === 20 : page * 20 < total} filters={{ status }} />;
}