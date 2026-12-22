import "server-only";
import { currentUser } from "@/lib/auth";
import { authorizeStudioProfile,localStudioEnabled } from "./access";
import { resolve } from "node:path";
export async function studioActor(){
  if(!localStudioEnabled(process.env))return null;
  const actor=authorizeStudioProfile(await currentUser(),process.env);
  if(!actor)return null;
  // Administrator is a technical editor, NEVER an automatic clinical reviewer.
  return actor;
}
export function studioDirectory(){
  if(!localStudioEnabled(process.env))throw Error("Studio unavailable");
  return resolve(process.env.HCC_BRAIN_STUDIO_DEV_DIR!);
}
