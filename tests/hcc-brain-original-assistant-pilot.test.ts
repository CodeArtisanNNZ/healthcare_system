import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {projectAssistantPilotResult,pilotReply,requestAssistantPilot} from "../src/components/healthcare-assistant-pilot";

const valid={requestId:"fixture-request",sessionId:"fixture-session",knowledgeVersion:"fixture-version",status:"recognized",language:"en",clinicalEvaluation:"not_performed",recommendationsPermitted:false,mentions:[{id:"fixture-headache",name:"Headache",assertion:"present",temporal:"current",subject:"self",uncertain:false,phone:"999",href:"/appointments/request"}],message:"unsafe untrusted response string",directory:{results:[{phone:"999",href:"/appointments/request"}]},urgent:true};
test("original Assistant pilot projection drops directory, medical/action and arbitrary message fields",()=>{
 const result=projectAssistantPilotResult(valid);
 assert.deepEqual(result.mentions,[{id:"fixture-headache",name:"Headache",assertion:"present",temporal:"current",subject:"self",uncertain:false}]);
 assert.equal("directory" in result,false);assert.equal("urgent" in result,false);assert.equal("message" in result,false);assert.match(pilotReply(result,"en"),/not a diagnosis/);
 assert.throws(()=>projectAssistantPilotResult({...valid,recommendationsPermitted:true}));
 assert.throws(()=>projectAssistantPilotResult({...valid,clinicalEvaluation:"performed"}));
 assert.deepEqual(projectAssistantPilotResult({...valid,status:"unavailable"}).mentions,[]);
});
test("consent gate and exact endpoint/body keep pilot out of ordinary assistant requests",async()=>{
 const calls:{url:string;body:unknown}[]=[];
 const fake=async(url:RequestInfo|URL,options?:RequestInit)=>{calls.push({url:String(url),body:JSON.parse(String(options?.body))});return new Response(JSON.stringify({ok:true,data:valid}));};
 await assert.rejects(requestAssistantPilot("local","fixture phrase",false,undefined,fake));assert.equal(calls.length,0);
 await requestAssistantPilot("local","fixture phrase",true,"fixture-session",fake);
 await requestAssistantPilot("hosted","fixture phrase",true,"fixture-session",fake);
 assert.deepEqual(calls,[{url:"/api/brain/analyze",body:{text:"fixture phrase",synthetic:true}},{url:"/api/brain-pilot/analyze",body:{text:"fixture phrase",synthetic:true}}]);
});
test("pilot failures never fall back to the patient endpoint",async()=>{
 const urls:string[]=[];const fail=async(url:RequestInfo|URL)=>{urls.push(String(url));return new Response(JSON.stringify({ok:false,error:"outside clinical scope"}),{status:503});};
 await assert.rejects(requestAssistantPilot("local","fixture phrase",true,undefined,fail));
 assert.deepEqual(urls,["/api/brain/analyze"]);
});
test("patient route remains non-pilot and dedicated route explicitly mounts the original component",async()=>{
 const patient=await readFile("src/app/patient/page.tsx","utf8");assert.match(patient,/<HealthcareAssistant language=\{language\} \/>/);assert.doesNotMatch(patient,/<HealthcareAssistant[^>]*pilot=/);
 const page=await readFile("src/app/admin/brain-studio/assistant-pilot/page.tsx","utf8");assert.match(page,/<HealthcareAssistant pilot=/);
 const component=await readFile("src/components/healthcare-assistant.tsx","utf8");assert.ok(component.indexOf("if(pilot){")<component.indexOf('fetch("/api/assistant"'));
});
test("hosted page gates workspace behind server owner check; Google only begins on explicit button",async()=>{
 const page=await readFile("src/app/brain-pilot/page.tsx","utf8");
 assert.ok(page.indexOf("if(!pilotRuntimeConfig())")<page.indexOf("await getHostedPilotOwner()"));
 assert.ok(page.indexOf("if(!owner)return <HostedPilotLogin/>")<page.indexOf("return <HostedPilotWorkspace/>"));
 const auth=await readFile("src/components/brain-pilot/HostedPilotAuth.tsx","utf8");
 assert.match(auth,/signIn\.social\(\{provider:"google"/);assert.match(auth,/onClick=\{\(\)=>void signIn\(\)\}/);assert.doesNotMatch(auth,/useEffect/);
 const workspace=await readFile("src/components/brain-pilot/HostedPilotWorkspace.tsx","utf8");
 assert.match(workspace,/<HealthcareAssistant pilot=\{\{mode:"hosted"\}\}\/>/);assert.match(workspace,/expectedRevision:state\.revision/);
 assert.doesNotMatch(workspace,/operation:"publish"|\/api\/assistant/);
});
