import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { canBook } from "@/lib/applink";
export async function requireMembership() {
  const user = await requireUser("patient");
  if (!(await canBook(user.id))) redirect("/membership");
  return user;
}
