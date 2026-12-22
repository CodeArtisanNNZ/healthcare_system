import {getHostedPilotOwner,pilotRuntimeConfig} from "@/lib/hcc-brain/pilot/server-auth";
import HostedPilotWorkspace from "@/components/brain-pilot/HostedPilotWorkspace";
import {HostedPilotLogin} from "@/components/brain-pilot/HostedPilotAuth";
export const dynamic="force-dynamic";
export const metadata={title:"HCC Brain · Owner pilot",robots:{index:false,follow:false}};
export default async function BrainPilotPage(){
 if(!pilotRuntimeConfig())return <section className="card"><h1>Owner pilot unavailable</h1><p>The isolated synthetic pilot is not configured. The regular HCCBD healthcare application is unchanged.</p></section>;
 const owner=await getHostedPilotOwner();
 if(!owner)return <HostedPilotLogin/>;
 return <HostedPilotWorkspace/>;
}
