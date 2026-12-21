import "server-only";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { checkMembership } from "./service";

export async function requireMembership() {
  const user = await requireUser("patient");
  if (!(await checkMembership(user.id))) redirect("/membership");
  return user;
}
