import { z } from "zod";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { Heading } from "@/components/ui";

const count = z.number().finite().nonnegative().int();
const stamp = z.iso.datetime({ offset: true });
const event = z.object({
  kind: z.string().regex(/^[a-z_]{1,36}$/i),
  outcome: z.string().regex(/^[a-z_]{1,36}$/i),
  code: z.string().regex(/^(?:[ES]\d{4}|[1-5]\d{2}|[a-z_]{1,32})$/i).nullable().optional(),
  at: stamp,
});
const stats = z.object({
  active: count, pending: count, inactive: count, failed: count,
  total: count.optional(), errors: count.optional(),
  lastSync: stamp.nullable(),
  sms: z.record(z.string().regex(/^(?:queued|accepted|sent|delivered|failed|rejected|skipped|disabled|unknown|pending|total|cancelled|not_sent|not_eligible|sending|uncertain)$/i), count).nullable().optional(),
  recent: z.array(z.unknown()).max(50).transform(rows => rows.flatMap(row => { const result = event.safeParse(row); return result.success ? [result.data] : []; })),
});

function when(at: string) {
  return new Intl.DateTimeFormat("en-GB", {dateStyle:"short",timeStyle:"short",timeZone:"Asia/Dhaka"}).format(new Date(at)) + " (Dhaka)";
}

export default async function AdminAppLink() {
  await requireUser("admin");
  const db = await supabase();
  const { data, error } = await db.rpc("applink_admin_snapshot");
  const result = stats.safeParse(data);
  if (error || !result.success) return (
    <div className="section">
      <Heading eyebrow="ADMIN WORKSPACE" title="AppLink monitoring">HCC_BD membership and messaging operations.</Heading>
      <p className="notice error" role="alert">AppLink monitoring is unavailable. Check migration and administrator access. No patient identifiers or provider details are displayed here.</p>
    </div>
  );
  const item = result.data;
  const totals: [string, number | string][] = [
    ["Subscribers", item.total ?? "Unavailable"],
    ["Last seen active", item.active], ["Pending", item.pending], ["Inactive", item.inactive],
    ["Failed requests", item.failed], ["API errors", item.errors ?? "See events"],
  ];
  return (
    <div className="section">
      <Heading eyebrow="ADMIN WORKSPACE" title="AppLink monitoring">HCC_BD. Figures reflect last verified provider status, not a live provider query. No phone numbers, user identifiers, or raw payloads are displayed.</Heading>
      <p>Last synchronization: <strong>{item.lastSync ? when(item.lastSync) : "No successful sync recorded"}</strong></p>
      <div className="cards">{totals.map(([label, value]) => <article key={label} className="card"><p>{label}</p><h2>{value}</h2></article>)}</div>
      <section className="card section" aria-labelledby="sms-operational">
        <h2 id="sms-operational">SMS delivery status</h2>
        <p className="muted">An accepted or sent message is not counted as delivered without trusted delivery evidence.</p>
        {item.sms && Object.keys(item.sms).length ? <dl>{Object.entries(item.sms).map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl> : <p>No SMS delivery data available.</p>}
      </section>
      <section className="card section" aria-labelledby="applink-events">
        <h2 id="applink-events">Recent events</h2>
        {item.recent.length ? <ul className="stack">{item.recent.map((entry, i) => <li key={entry.at + i}>{when(entry.at)} · {entry.kind} · {entry.outcome}{entry.code ? " · " + entry.code : ""}</li>)}</ul> : <p>No events recorded.</p>}
      </section>
    </div>
  );
}
