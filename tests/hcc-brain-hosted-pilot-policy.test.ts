import test from "node:test";
import assert from "node:assert/strict";
import {pilotRuntimeConfig,isolatedPilotDeployment,verifiedOwnerEmail,isPilotPath,exactPilotOrigin} from "../src/lib/hcc-brain/pilot/runtime-policy";
import {analyzePilotDraft} from "../src/lib/hcc-brain/pilot/lexical";
import {developmentVocabulary} from "../src/lib/hcc-brain/knowledge/database/development-vocabulary";
import {contentHash} from "../src/lib/hcc-brain/utils/immutable";
import {randomUUID} from "node:crypto";
import type {KnowledgeSnapshot} from "../src/lib/hcc-brain/contracts/knowledge-provider";
const env={NODE_ENV:"production",VERCEL_ENV:"preview",VERCEL_PROJECT_ID:"prj_fixture",HCC_BRAIN_PILOT_PROJECT_ID:"prj_fixture",HCC_BRAIN_HOSTED_PILOT:"1",HCC_BRAIN_PILOT_ORIGIN:"https://fixture.vercel.app",HCC_BRAIN_PILOT_OWNER_EMAIL:"owner@example.invalid",NEON_AUTH_COOKIE_SECRET:"x".repeat(32),NEON_AUTH_BASE_URL:"https://ep-delicate-rain-bi76bf45.neonauth.c-5.ap-southeast-1.aws.neon.tech/hcc_brain_pilot/auth"};
test("hosted config can never activate original project, patient production, inherited keys or forged auth origin",()=>{
 assert.ok(pilotRuntimeConfig(env));assert.equal(pilotRuntimeConfig({...env,VERCEL_ENV:"production"}),null);
 assert.equal(isolatedPilotDeployment({...env,VERCEL_PROJECT_ID:"prj_nHW2WOyuBuCH8vuYshKQTAxgEnif",HCC_BRAIN_PILOT_PROJECT_ID:"prj_nHW2WOyuBuCH8vuYshKQTAxgEnif"}),false);
 for(const e of [{SUPABASE_SERVICE_ROLE_KEY:"secret"},{NEXT_PUBLIC_SUPABASE_URL:"https://example.invalid"},{APPLINK_MODE:"paid"},{NEON_AUTH_BASE_URL:"https://attacker.invalid/auth"},{HCC_BRAIN_PILOT_ORIGIN:"http://example.invalid"},{NEON_AUTH_COOKIE_SECRET:"short"}])assert.equal(pilotRuntimeConfig({...env,...e}),null);
 assert.equal(exactPilotOrigin("https://other.vercel.app",env.HCC_BRAIN_PILOT_ORIGIN),false);
 for(const path of ["/patient","/api/assistant","/admin","/appointments/request","/api/medicines/search"])assert.equal(isPilotPath(path),false);
});
test("only exact verified owner email identity accepted; forged/unverified denied",()=>{
 for(const v of [null,{email:"owner@example.invalid",emailVerified:false,id:"x"},{email:"other@example.invalid",emailVerified:true,id:"x"},{email:"owner@example.invalid",emailVerified:true}])assert.equal(verifiedOwnerEmail(v,"owner@example.invalid"),false);
 assert.equal(verifiedOwnerEmail({id:"session-user",email:"Owner@example.invalid",emailVerified:true},"owner@example.invalid"),true);
});
test("dedicated draft lexical analyzer validates integrity, strips raw traces, refuses clinical payload/published knowledge",()=>{
 const b=developmentVocabulary(),content={symptoms:b.symptoms.map(x=>({id:x.id,canonicalName:x.name_en,expression:x.name_en,locale:"en" as const})),aliases:b.aliases.map(x=>({id:x.id,symptomId:x.symptom_id,expression:x.expression,locale:x.locale})),dictionaries:[],rules:[],specialtyMappings:[],followUpQuestions:[],responseTemplates:[]};
 const snapshot:KnowledgeSnapshot={...content,version:{id:randomUUID(),status:"draft",provenance:"studio-development-draft",contentHash:contentHash(content),replacesVersionId:null}};
 for(const text of ["I have a headache.","আমার মাথা ব্যথা।","Amar jor nai."]){const a=analyzePilotDraft(snapshot,{text,synthetic:true});assert.ok(a.mentions.length);assert.equal(a.clinicalEvaluation,"not_performed");assert.equal(a.recommendationsPermitted,false);assert.ok(!("explanation" in a));}
 assert.throws(()=>analyzePilotDraft(snapshot,{text:"hi",synthetic:false}));assert.throws(()=>analyzePilotDraft({...snapshot,version:{...snapshot.version,status:"published"}},{text:"hi",synthetic:true}));
 assert.throws(()=>analyzePilotDraft({...snapshot,version:{...snapshot.version,contentHash:"a".repeat(64)}},{text:"hi",synthetic:true}));
});
