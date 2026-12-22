import {studioActor} from "@/lib/hcc-brain/studio/server-access";
import {authorizeStagingActor} from "@/lib/hcc-brain/staging/policy";
import AssistantPreview from "@/components/admin/brain-studio/AssistantPreview";
export const dynamic="force-dynamic";
export default async function AssistantPreviewPage(){
 if(!authorizeStagingActor(await studioActor(),process.env))return <section className="card"><h1>Workspace unavailable</h1><p>This isolated synthetic staging workspace requires an authorized HCCBD administrator. Live Assistant is unchanged.</p></section>;
 return <AssistantPreview/>;
}
