import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLanguage } from "@/lib/language";
import { HealthcareAssistant } from "@/components/healthcare-assistant";
import { supabase } from "@/lib/supabase/server";
import { isOwnerBrainPilotIdentity } from "@/lib/brain-pilot-identity";

export default async function Patient({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const user = await requireUser();
  if (!["patient", "admin"].includes(user.role)) redirect("/dashboard");
  const language = await getLanguage(searchParams);
  // The separate pilot stays owner-only and test-only. No medical data or
  // credentials are transferred; its own sign-in is still required.
  const configuredOwner = process.env.HCC_BRAIN_PILOT_OWNER_EMAIL;
  let showOwnerPilot = false;
  if (configuredOwner?.trim() && user.role === "patient" && user.status === "Active") {
    try {
      const db = await supabase();
      const { data: { user: verified }, error } = await db.auth.getUser();
      if (!error) showOwnerPilot = isOwnerBrainPilotIdentity(user, verified, configuredOwner);
    } catch {
      // An unavailable auth service must not expose the private pilot link.
    }
  }
  return <>
    {showOwnerPilot && (
      <section className="card" style={{ marginBottom: "var(--hc-space-4)" }} aria-label="Private Brain test">
        <a className="button secondary" href="https://hcc-brain-pilot-i9pqpk1v1-healthcarecentral.vercel.app/brain-pilot" target="_blank" rel="noopener noreferrer">Brain test (private, synthetic only)</a>
        <p className="muted" style={{ margin: "12px 0 0" }}>Separate pilot sign-in required. Use fictional test data only; clinical evaluation is disabled.</p>
      </section>
    )}
    <HealthcareAssistant language={language} />
  </>;
}
