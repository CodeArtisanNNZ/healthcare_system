import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { ActionForm } from "@/components/action-form";
import { Empty, Heading } from "@/components/ui";
import { reviewLabBooking } from "./actions";

export default async function AdminLabBookings() {
  await requireUser("admin");
  const db = await supabase();
  const { data, error } = await db.from("lab_booking_requests")
    .select("id,preferred_date,status,test:lab_tests(test_name,laboratory_name)")
    .order("created_at", { ascending: false }).limit(100);
  const rows = (data || []) as unknown as { id: string; preferred_date: string; status: string; test: { test_name: string; laboratory_name: string | null } | null }[];
  return (
    <div className="section">
      <Heading eyebrow="ADMIN WORKSPACE" title="Lab booking requests">Review requested bookings once the laboratory has confirmed availability. Patient contact details are not shown here.</Heading>
      {error ? <p className="notice error" role="alert">Lab booking records are temporarily unavailable.</p> :
        rows.length ? <div className="stack">{rows.map(row => (
          <article className="card" key={row.id}>
            <p className="eyebrow">{row.status} · Ref {row.id.slice(0, 8)}</p>
            <h2>{row.test?.test_name || "Lab test"}</h2>
            <p>{[row.test?.laboratory_name, row.preferred_date].filter(Boolean).join(" · ")}</p>
            {(row.status === "Requested" || row.status === "Confirmed") && <ActionForm action={reviewLabBooking} label="Update status">
              <input type="hidden" name="id" value={row.id} />
              <label>Next status<select name="status" required>
                {row.status === "Requested" ? <><option value="Confirmed">Confirm</option><option value="Declined">Decline</option></> : <option value="Completed">Complete</option>}
              </select></label>
            </ActionForm>}
          </article>
        ))}</div> : <Empty>No lab bookings yet.</Empty>}
    </div>
  );
}
