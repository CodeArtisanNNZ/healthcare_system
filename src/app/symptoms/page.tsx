import Link from "next/link";
import { HealthcareAssistant } from "@/components/healthcare-assistant";
import { Heading } from "@/components/ui";
import { getLanguage } from "@/lib/language";

export default async function PublicSymptomSearch({
  searchParams,
}: {
  searchParams: Promise<{ lang?: string }>;
}) {
  const language = await getLanguage(searchParams);
  const bangla = language === "bn";

  return (
    <div className="container section">
      <Heading title={bangla ? "উপসর্গ ও সেবা খুঁজুন" : "Search symptoms and services"}>
        {bangla ? "সাইন ইন ছাড়াই উপযুক্ত সেবা খুঁজুন।" : "Find a type of care without signing in."}{" "}
        <Link href="/emergency">{bangla ? "জরুরি সহায়তা" : "Emergency help"}</Link>
      </Heading>
      <HealthcareAssistant language={language} privateSession />
    </div>
  );
}
