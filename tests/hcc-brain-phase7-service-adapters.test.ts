import assert from "node:assert/strict";
import test from "node:test";
import { EXISTING_EMERGENCY_PATH, parseStagingServiceRequest, runStagingServiceRequest, searchStagingServices, IsolatedStagingDirectory } from "../src/lib/hcc-brain/staging/service-adapters";
const request=(intent:string,q="",location="",specialty?:string)=>({intent,query:{q,location,page:1,...(specialty?{specialty}:{})},audience:"isolated-synthetic-staging",explicit:true,synthetic:true});
test("existing directory query contract and fixture doctor name/specialty/location filtering",async()=>{
 const r=await runStagingServiceRequest(request("doctor_search","","Dhaka","Fixture Specialty Alpha"));
 assert.equal(r.status,"results");assert.equal(r.items.length,1);assert.equal(r.items[0].id,"fixture-doctor-alpha");assert.equal(r.servicePath,"/doctors");assert.equal(r.serviceAccess,"patient");
 assert.equal((await runStagingServiceRequest(request("doctor_search","Fixture Doctor Beta","Dhaka"))).status,"empty");
 assert.equal((await runStagingServiceRequest(request("specialty_lookup","Fixture Specialty Alpha"))).items.length,1);
 assert.equal((await runStagingServiceRequest(request("location_filter","Dhanmondi"))).items[0].name,"Dhanmondi");
});
test("English Bangla Banglish explicit directory requests",async()=>{
 for(const phrase of ["Find doctor in Dhaka","ঢাকায় ডাক্তার দেখাও","daktar khujo Dhaka te"]){const r=await searchStagingServices(phrase);assert.equal(r.status,"recognized",phrase);assert.equal(r.results[0].items[0].id,"fixture-doctor-alpha");}
 for(const phrase of ["Find hospital in Dhanmondi","ধানমণ্ডিতে হাসপাতাল দেখাও","hashpatal khujo Dhanmondi te"]){const r=await searchStagingServices(phrase);assert.equal(r.status,"recognized",phrase);assert.equal(r.results[0].items[0].id,"fixture-hospital-beta");}
});
test("generic and brand name information only",async()=>{
 const generic=await runStagingServiceRequest(request("medicine_information_search","Fixture Generic A"));assert.deepEqual(generic.items.map(r=>r.id),["fixture-medicine-alpha","fixture-medicine-beta"]);
 const brand=await searchStagingServices("Show medicine Fixture Brand Alpha");assert.equal(brand.status,"recognized");assert.equal(brand.results[0].items.length,1);assert.equal(brand.results[0].items[0].generic,"Fixture Generic A");assert.ok(!("strength" in brand.results[0].items[0]));assert.equal(brand.results[0].recommendationsPermitted,false);
 assert.equal((await runStagingServiceRequest(request("medicine_information_search",""))).status,"empty");
});
test("caregiver/ambulance no contact, always public emergency route",async()=>{
 const caregiver=await searchStagingServices("Find caregiver in Dhaka");assert.equal(caregiver.results[0].items[0].id,"fixture-caregiver-alpha");
 const ambulance=await searchStagingServices("অ্যাম্বুলেন্স দেখাও ঢাকা");assert.equal(ambulance.results[0].servicePath,EXISTING_EMERGENCY_PATH);assert.equal(ambulance.results[0].serviceAccess,"public");
 for(const r of [...caregiver.results,...ambulance.results]){assert.equal(r.externalCalls,0);assert.ok(r.items.every(x=>!Object.keys(x).some(k=>/phone|email|contact|driver|address|fee|price|vehicle/i.test(k))));}assert.equal(parseStagingServiceRequest("unknown phrase").emergencyPath,"/emergency");
});
test("clinical intent/unrelated residuals never trigger mapping; multi service ambiguous",()=>{
 for(const phrase of ["Which doctor should I see","medicine for headache","কোন ওষুধ খাব","recommend hospital","doctor appointment cancel booking"])assert.equal(parseStagingServiceRequest(phrase).status,"blocked");
 assert.equal(parseStagingServiceRequest("find doctor headache").status,"unknown");assert.equal(parseStagingServiceRequest("search hospital and caregiver").status,"ambiguous");assert.equal(parseStagingServiceRequest("I have a headache").status,"unknown");
});
test("appointment info only, payment blocked",async()=>{
 const r=await searchStagingServices("book doctor appointment");assert.equal(r.results[0].status,"information-only");assert.equal(r.results[0].servicePath,"/appointments/request");assert.equal(r.results[0].externalCalls,0);assert.deepEqual(r.results[0].items,[]);assert.equal(parseStagingServiceRequest("pay appointment").status,"blocked");
});
test("invalid structured request, abort, limits and production block",async()=>{
 assert.equal((await runStagingServiceRequest({...request("doctor_search"),explicit:false})).status,"blocked");assert.equal((await runStagingServiceRequest({...request("doctor_search"),synthetic:false})).status,"blocked");assert.equal((await runStagingServiceRequest(request("doctor_search","x".repeat(161)))).status,"blocked");
 const ac=new AbortController();ac.abort();const result=await runStagingServiceRequest(request("doctor_search"),ac.signal);assert.equal(result.status,"unavailable");assert.equal(result.emergencyPath,"/emergency");const old=process.env.NODE_ENV;
 try{Object.assign(process.env,{NODE_ENV:"production"});assert.equal((await runStagingServiceRequest(request("doctor_search"))).status,"blocked");assert.equal(parseStagingServiceRequest("find doctor").status,"blocked");await assert.rejects(new IsolatedStagingDirectory().searchDoctors({q:"",location:"",page:1},new AbortController().signal));}finally{if(old===undefined)Reflect.deleteProperty(process.env,"NODE_ENV");else Object.assign(process.env,{NODE_ENV:old});}
});

