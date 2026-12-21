import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { Heading } from "@/components/ui";
import { requireMembership } from "@/lib/applink/guard";
import { supabase } from "@/lib/supabase/server";
import { requestLabBooking } from "./actions";

export default async function RequestLabBooking({
  searchParams,
}: {
  searchParams: Promise<{ test?: string }>;
}) {
  await requireMembership();
  const testId = z.uuid().safeParse((await searchParams).test);
  if (!testId.success) notFound();
  const db = await supabase();
  const { data: test, error } = await db.from("lab_tests").select("id,test_name,laboratory_name,location")
    .eq("id", testId.data).eq("status", "Active").maybeSingle();
  if (error) throw new Error("Lab booking is temporarily unavailable.");
  if (!test) notFound();
  const today = new Date(Date.now() + 6 * 60 * 60 * 1000).toISOString().slice(0, 10);

  return (
    <div className="container section">
      <Link className="button secondary" href="/lab-tests">Back to lab tests</Link>
      <Heading eyebrow="LAB BOOKING" title={test.test_name}>{[test.laboratory_name, test.location].filter(Boolean).join(" · ")}</Heading>
      <article className="card">
        <p>A booking request is not a confirmed appointment. The laboratory may have different preparation or scheduling requirements.</p>
        <ActionForm action={requestLabBooking} label="Request booking">
          <input type="hidden" name="test" value={test.id} />
          <label>Preferred date <input name="preferred_date" type="date" min={today} required /></label>
        </ActionForm>
      </article>
      <p><Link href="/patient/lab-bookings">View my lab booking requests</Link></p>
    </div>
  );
}
