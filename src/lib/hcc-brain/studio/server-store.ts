import "server-only";
import { StudioStore } from "./store";
import { studioDirectory } from "./server-access";
const globalStore=globalThis as typeof globalThis & {__hccBrainStudioStores?:Map<string,Promise<StudioStore>>};
export function getStudioStore(){
  const dir=studioDirectory();
  const entries=globalStore.__hccBrainStudioStores??=new Map();
  let pending=entries.get(dir);
  if(!pending){
    pending=StudioStore.open(dir);
    entries.set(dir,pending);
    pending.catch(()=>entries.delete(dir));
  }
  return pending;
}
