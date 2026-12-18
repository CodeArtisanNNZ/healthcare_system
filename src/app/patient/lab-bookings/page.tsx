import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { supabase } from "@/lib/supabase/server";
import { ActionForm } from "@/components/action-form";
import { updateLab } from "@/app/lab-tests/request/actions";
export default async function LabBookings() {
  const user = await requireUser("patient"),
    db = await supabase();
  const { data, error } = await db
    .from("lab_booking_requests")
    .select("id,preferred_date,status,lab_tests(test_name,laboratory_name)")
    .eq("patient_id", user.id)
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) throw new Error("Unable to load requests.");
  return (
    <>
      <h1>My lab bookings</h1>
      <Link href="/lab-tests">Browse tests</Link>
      {(data || []).map((r) => (
        <article className="card" key={r.id}>
          <p>
            {(Array.isArray(r.lab_tests) ? r.lab_tests : [r.lab_tests])
              .map((t) =>
                t
                  ? [t.test_name, t.laboratory_name].filter(Boolean).join(" · ")
                  : "Lab test",
              )
              .join(", ")}
          </p>
          <p>
            {r.preferred_date} · {r.status}
          </p>
          {r.status === "Requested" && (
            <ActionForm action={updateLab} label="Cancel request">
              <input type="hidden" name="id" value={r.id} />
              <input type="hidden" name="status" value="Cancelled" />
            </ActionForm>
          )}
        </article>
      ))}
      {!data?.length && <p>No lab requests.</p>}
    </>
  );
}
