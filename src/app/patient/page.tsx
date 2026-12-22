import { requireUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getLanguage } from "@/lib/language";
import { HealthcareAssistant } from "@/components/healthcare-assistant";
import { OwnerAssistantWorkspace } from "@/components/private-brain-test-chat";
import { privateBrainOwnerClient } from "@/lib/private-brain-access";

import {getPickerOptions} from "@/lib/hcc-brain/pilot/selection";

export default async function Patient({searchParams}:{searchParams:Promise<{lang?:string}>}){
 const user=await requireUser();
 if(!["patient","admin"].includes(user.role))redirect("/dashboard");
 const language=await getLanguage(searchParams);
 const allowed=Boolean(await privateBrainOwnerClient(user));
 return allowed?<OwnerAssistantWorkspace language={language} options={getPickerOptions()}/>:<HealthcareAssistant language={language}/>;
}
