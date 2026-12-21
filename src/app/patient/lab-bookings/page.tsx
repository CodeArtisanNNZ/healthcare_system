import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Empty, Heading } from "@/components/ui";
import { requireMembership } from "@/lib/applink/guard";
import { supabase } from "@/lib/supabase/server";
import { cancelLabBooking } from "@/app/lab-tests/request/actions";

export default async function MyLabBookings() {
  const patient = await requireMembership();
  const db = await supabase();
  const { data, error } = await db.from("lab_booking_requests")
    .select("id,preferred_date,status,test:lab_tests(test_name,laboratory_name)")
    .eq("patient_id", patient.id).order("created_at", { ascending: false }).limit(100);
  const rows = (data || []) as unknown as { id: string; preferred_date: string; status: string; test: { test_name: string; laboratory_name: string | null } | null }[];
  return (
    <div className="container section">
      <Heading eyebrow="LAB BOOKING" title="My lab booking requests">Track your requests. Please follow instructions from the laboratory after confirmation.</Heading>
      <Link className="button secondary" href="/lab-tests">Browse lab tests</Link>
      {error ? <p className="notice error" role="alert">Lab bookings are temporarily unavailable.</p> :
        rows.length ? <div className="stack section">{rows.map(row => (
          <article className="card" key={row.id}>
            <p className="eyebrow">{row.status}</p>
            <h2>{row.test?.test_name ?? "Lab test"}</h2>
            <p>{[row.test?.laboratory_name, row.preferred_date].filter(Boolean).join(" · ")}</p>
            {row.status === "Requested" && <ActionForm action={cancelLabBooking} label="Cancel request" confirm="Cancel this pending request?">
              <input type="hidden" value={row.id} name="id" />
            </ActionForm>}
          </article>
        ))}</div> : <Empty>No lab bookings requested yet.</Empty>}
    </div>
  );
}
