import test from "node:test";
import assert from "node:assert/strict";
import { authorizeStudioProfile,localStudioEnabled } from "../src/lib/hcc-brain/studio/access";
const id="55000000-0000-4000-8000-000000000001";
const local={NODE_ENV:"development",HCC_BRAIN_STUDIO_DEV_DIR:"/tmp/isolation",NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:5555",HCC_BRAIN_STUDIO_ROLES:JSON.stringify({[id]:"editor"})};
const admin={id,role:"admin",status:"Active"};
test("Studio only enabled for explicit local development and local auth service",()=>{
 assert.equal(localStudioEnabled(local),true);
 for(const change of [{NODE_ENV:"production"},{NODE_ENV:"test"},{NEXT_PUBLIC_SUPABASE_URL:"https://production.supabase.co"},{HCC_BRAIN_STUDIO_DEV_DIR:""},{NEXT_PUBLIC_SUPABASE_URL:"http://localhost@remote.example"}])assert.equal(localStudioEnabled({...local,...change}),false);
});
test("auth requires active verified admin and explicit Studio privilege mapping",()=>{
 assert.deepEqual(authorizeStudioProfile(admin,local),{id,role:"editor"});
 assert.equal(authorizeStudioProfile({...admin,role:"patient"},local),null);
 assert.equal(authorizeStudioProfile({...admin,role:"doctor"},local),null);
 assert.equal(authorizeStudioProfile({...admin,status:"Inactive"},local),null);
 assert.equal(authorizeStudioProfile(null,local),null);
 assert.equal(authorizeStudioProfile(admin,{...local,HCC_BRAIN_STUDIO_ROLES:"{}"}),null);
 assert.equal(authorizeStudioProfile(admin,{...local,HCC_BRAIN_STUDIO_ROLES:'{"bad":"reviewer"}'}),null);
});
test("technical administrator does not inherit clinical reviewer privilege",()=>{
 assert.equal(authorizeStudioProfile(admin,{...local,HCC_BRAIN_STUDIO_ROLES:JSON.stringify({[id]:"administrator"})})?.role,"administrator");
});
