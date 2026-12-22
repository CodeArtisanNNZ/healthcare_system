import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLanguage } from "@/lib/language";
import { HealthcareAssistant } from "@/components/healthcare-assistant";

export default async function Patient({ searchParams }: { searchParams: Promise<{ lang?: string }> }) {
  const user = await requireUser();
  if (!["patient", "admin"].includes(user.role)) redirect("/dashboard");
  const language = await getLanguage(searchParams);
  return <HealthcareAssistant language={language} />;
}
