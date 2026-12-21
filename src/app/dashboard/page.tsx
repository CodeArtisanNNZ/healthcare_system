import { requireUser } from "@/lib/auth";
import { canBook } from "@/lib/applink";
import { redirect } from "next/navigation";
export default async function Dashboard() {
  const user = await requireUser();
  if (user.role === "patient" && !await canBook(user.id)) redirect("/membership");
  redirect(
    user.role === "admin"
      ? "/admin"
      : user.role === "doctor"
        ? "/doctor"
        : "/patient",
  );
}
