/** Reserved healthcare navigation adapter. Phase 6 never invokes a service or maps a real specialty. */
import { z } from "zod";
const fixtureId=z.string().regex(/^fixture-nav-[a-z0-9][a-z0-9-]{0,55}$/);
const requestSchema=z.object({id:fixtureId,kind:z.enum(["fixture-doctor","fixture-hospital","fixture-caregiver","fixture-ambulance","fixture-medicine-information"]),audience:z.literal("isolated-synthetic-development")}).strict();
export type SyntheticNavigationRequest=z.infer<typeof requestSchema>;
export function validateSyntheticNavigation(input:unknown){
 if(process.env.NODE_ENV==="production")return {status:"blocked" as const,referenceIds:[],externalCalls:0 as const};
 const parsed=requestSchema.safeParse(input);
 if(!parsed.success)return {status:"blocked" as const,referenceIds:[],externalCalls:0 as const};
 return {status:"synthetic-only" as const,referenceIds:[parsed.data.id],externalCalls:0 as const};
}
