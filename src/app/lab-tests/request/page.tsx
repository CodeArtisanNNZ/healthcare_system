import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireMembership } from "@/lib/membership-guard";
import { supabase } from "@/lib/supabase/server";
import { ActionForm } from "@/components/action-form";
import { bookLab } from "./actions";
export default async function LabRequest({
  searchParams,
}: {
  searchParams: Promise<{ test?: string }>;
}) {
  await requireMembership();
  const parsed = z.uuid().safeParse((await searchParams).test);
  if (!parsed.success) notFound();
  const id = parsed.data;
  const db = await supabase();
  const { data } = await db
    .from("lab_tests")
    .select("id,test_name,laboratory_name,price")
    .eq("id", id)
    .eq("status", "Active")
    .maybeSingle();
  if (!data) notFound();
  return (
    <section className="auth card">
      <h1>Request a lab test</h1>
      <p>
        {data.test_name} · {data.laboratory_name}
      </p>
      <p>
        Listed price:{" "}
        {data.price != null ? `৳${data.price}` : "Contact laboratory"}. Paid
        separately.
      </p>
      <ActionForm action={bookLab} label="Request lab booking">
        <input name="test" type="hidden" value={data.id} />
        <label>
          Preferred date
          <input
            type="date"
            name="date"
            required
            min={new Date(Date.now() + 21600000).toISOString().slice(0, 10)}
          />
        </label>
      </ActionForm>
      <p>Requests require confirmation.</p>
      <Link href="/patient/lab-bookings">My lab requests</Link>
    </section>
  );
}
