import Link from "next/link";
import {studioActor} from "@/lib/hcc-brain/studio/server-access";
import {authorizeStagingActor} from "@/lib/hcc-brain/staging/policy";
import {HealthcareAssistant} from "@/components/healthcare-assistant";
export const dynamic="force-dynamic";
export default async function AssistantPilotPage(){
 if(!authorizeStagingActor(await studioActor(),process.env))return <section className="card"><h1>Assistant pilot unavailable</h1><p>Only an authorized isolated staging principal may access this synthetic Assistant test. The public Assistant remains unchanged.</p></section>;
 return <div><Link href="/admin/brain-studio">‹ Brain Studio</Link><HealthcareAssistant pilot={{mode:"local"}}/></div>;
}
