import {test} from "node:test";
import assert from "node:assert/strict";
import {mkdtemp,rm,stat} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {randomBytes} from "node:crypto";
import {StudioStore,StudioForbidden} from "../src/lib/hcc-brain/studio/store";
import {StagingReleaseStore,StagingForbidden,bundleFromStudioRecords} from "../src/lib/hcc-brain/staging/release";
import {restoreLocalBackup,writeLocalBackup,readLocalBackup} from "../src/lib/hcc-brain/recovery/backup";
import {stagingFlags} from "../src/lib/hcc-brain/staging/policy";
const editor={id:"fixture-editor",role:"editor" as const},reviewer={id:"fixture-reviewer",role:"reviewer" as const},publisher={id:"fixture-publisher",role:"publisher" as const},reader={id:"fixture-reader",role:"reader" as const};
const principals={editorId:editor.id,reviewerId:reviewer.id,publisherId:publisher.id,readerId:reader.id};
test("Phase8 isolated Studio and staging backup/restore drill",async t=>{
 const dir=await mkdtemp(join(tmpdir(),"hcc-brain-recovery8-")),key=randomBytes(32);
 let studio:StudioStore|undefined,staging:StagingReleaseStore|undefined,restoredStudio:StudioStore|undefined,restoredStaging:StagingReleaseStore|undefined;
 try{
  studio=await StudioStore.open(join(dir,"studio"));
  let state=await studio.read(editor);const v=state.versionId;
  const source=String(state.records.knowledge_sources[0].id);
  const r=state.records.symptoms[0];
  const row=Object.fromEntries(["id","source_id","code","name_en","name_bn","description_en","description_bn","category","body_system","status","review_status"].map(k=>[k,r[k]]));
  const alias={source_id:source,locale:"en",expression:"technical fixture alias",normalized_expression:"technical fixture alias",kind:"synonym"};
  await t.test("atomic compound edit and aliases, duplicate rollback",async()=>{
   const initial=state.revision;row.name_en="technical fixture label";
   state=await studio!.mutate(editor,{action:"save-symptom-with-aliases",versionId:v,expectedRevision:initial,row,aliases:[alias]});
   assert.equal(state.revision,initial+1);assert.equal(state.records.aliases.filter(x=>x.expression===alias.expression).length,1);
   const before=state.revision;
   await assert.rejects(studio!.mutate(editor,{action:"save-symptom-with-aliases",versionId:v,expectedRevision:before,row:{...row,name_en:"should rollback"},aliases:[alias]}));
   assert.equal((await studio!.read(editor,v)).revision,before);
   assert.equal((await studio!.read(editor,v)).records.symptoms.find(x=>x.id===r.id)?.name_en,"technical fixture label");
  });
  await studio.writeArtifact(editor,{expectedRevision:state.revision,key:"search-config",value:{revisions:[{id:"fixture-revision",config:{fuzzy:true}}]}});
  state=await studio.read(editor,v);
  const bundle=bundleFromStudioRecords(state.records).bundle;
  staging=await StagingReleaseStore.open(join(dir,"staging"),principals);
  const a=(await staging.createDraft(editor,{bundle})).createdVersionId;
  await staging.submit(editor,a);await staging.approveTechnical(reviewer,a);await staging.publish(publisher,a);
  const old=await staging.pinActive(reader);assert.ok(old);
  const secondBundle=structuredClone(bundle);secondBundle.symptoms[0].name_en="technical fixture label v2";
  const b=(await staging.createDraft(editor,{bundle:secondBundle})).createdVersionId;
  await staging.submit(editor,b);await staging.approveTechnical(reviewer,b);await staging.publish(publisher,b);
  const active=await staging.pinActive(reader);assert.ok(active);assert.equal(active.version.id,b);
  await t.test("only authorized roles can backup; auth/digest/kind and occupied path fail closed",async()=>{
   await assert.rejects(studio!.backupLocal({id:"fixture-viewer",role:"viewer"},key),StudioForbidden);
   await assert.rejects(staging!.backupLocal(editor,key),StagingForbidden);
  });
  const start=performance.now(),sBackup=await studio.backupLocal(editor,key),rBackup=await staging.backupLocal(publisher,key);const backupMs=performance.now()-start;
  await writeLocalBackup(join(dir,"s-backup"),sBackup,key);await writeLocalBackup(join(dir,"r-backup"),rBackup,key);
  const storedS=await readLocalBackup(join(dir,"s-backup"),key),storedR=await readLocalBackup(join(dir,"r-backup"),key);
  await t.test("authenticated backup files owner-only; reject tamper and wrong key/kind/target",async()=>{
   assert.equal((await stat(join(dir,"s-backup","db.tar.gz"))).mode&0o777,0o600);
   await assert.rejects(readLocalBackup(join(dir,"s-backup"),randomBytes(32)),/authentication failed/);
   await assert.rejects(restoreLocalBackup({backup:storedR,key,targetDirectory:join(dir,"mismatch"),expectedKind:"studio"}),/Wrong backup/);
   await assert.rejects(restoreLocalBackup({backup:storedS,key,targetDirectory:join(dir,"studio"),expectedKind:"studio"}));
   const bytes=new Uint8Array(await storedS.data.arrayBuffer());bytes[0]^=1;
   await assert.rejects(restoreLocalBackup({backup:{...storedS,data:new Blob([bytes])},key,targetDirectory:join(dir,"tampered"),expectedKind:"studio"}),/digest mismatch/);
  });
  await studio.close();studio=undefined;await staging.close();staging=undefined;
  const restoreStart=performance.now();
  await restoreLocalBackup({backup:storedS,key,targetDirectory:join(dir,"studio-restored"),expectedKind:"studio"});
  await restoreLocalBackup({backup:storedR,key,targetDirectory:join(dir,"staging-restored"),expectedKind:"staging"});
  restoredStudio=await StudioStore.open(join(dir,"studio-restored"));restoredStaging=await StagingReleaseStore.open(join(dir,"staging-restored"),principals);
  const restoreMs=performance.now()-restoreStart;
  await t.test("actual restored draft and config, staging pointer/hash, rollback",async()=>{
   const restored=await restoredStudio!.read(editor,v);
   assert.equal(restored.revision,state.revision);assert.equal(restored.records.symptoms.find(x=>x.id===r.id)?.name_en,"technical fixture label");
   assert.deepEqual(await restoredStudio!.readArtifact(editor,"search-config"),{revisions:[{id:"fixture-revision",config:{fuzzy:true}}]});
   const pinned=await restoredStaging!.pinActive(reader);assert.equal(pinned?.version.id,b);assert.equal(pinned?.version.contentHash,active.version.contentHash);
   await assert.rejects(restoredStaging!.rollback(editor,a),StagingForbidden);
   await restoredStaging!.rollback(publisher,a);
   assert.equal((await restoredStaging!.pinActive(reader))?.version.contentHash,old.version.contentHash);
   assert.equal((await restoredStaging!.list(reader)).versions.length,2);
  });
  await t.test("production flag always disabled",async()=>{
   assert.equal(stagingFlags({NODE_ENV:"production",HCC_BRAIN_STAGING_ENABLED:"1",HCC_BRAIN_STAGING_DIR:join(dir,"x"),HCC_BRAIN_STUDIO_DEV_DIR:join(dir,"y"),NEXT_PUBLIC_SUPABASE_URL:"http://127.0.0.1:54321"}).integration,false);
  });
  t.diagnostic(`local gzip backups: studio ${sBackup.manifest.bytes} bytes + staging ${rBackup.manifest.bytes} bytes; dump latency ${backupMs.toFixed(1)}ms; restore+reopen ${restoreMs.toFixed(1)}ms`);
 }finally{if(studio)await studio.close();if(staging)await staging.close();if(restoredStudio)await restoredStudio.close();if(restoredStaging)await restoredStaging.close();await rm(dir,{recursive:true,force:true});}
});
