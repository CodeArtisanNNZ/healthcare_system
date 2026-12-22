import { studioActor } from "@/lib/hcc-brain/studio/server-access";
import BrainStudio from "@/components/admin/brain-studio/BrainStudio";
export const dynamic="force-dynamic";
export default async function BrainStudioPage(){
  const actor=await studioActor();
  if(!actor)return <section className="card"><p className="eyebrow">Brain Studio / Development</p><h1>Workspace unavailable</h1><p>This isolated development workspace requires an active HCCBD administrator with a separate Brain Studio permission. No production database is connected.</p></section>;
  return <BrainStudio actorRole={actor.role}/>;
}
