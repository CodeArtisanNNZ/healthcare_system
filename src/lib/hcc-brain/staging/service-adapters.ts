/** Isolated Phase 7 directory fixtures. No live data, network, booking, SMS or clinical selection. */
import { z } from "zod";
import type { Row } from "../../entities";
import type { DirectoryQuery, DoctorSearchPort, SpecialtyLookupPort, HospitalSearchPort, MedicineInformationPort, LocationFilterPort } from "../adapters/service-ports";
import { healthcareLocations } from "../../locations";
export const EXISTING_EMERGENCY_PATH="/emergency" as const;
const audience="isolated-synthetic-staging";
const intentSchema=z.enum(["doctor_search","specialty_lookup","location_filter","hospital_search","medicine_information_search","caregiver_search","ambulance_information","appointment_request"]);
export type StagingServiceIntent=z.infer<typeof intentSchema>;
const querySchema=z.object({q:z.string().max(160),page:z.number().int().min(1).max(10000),location:z.string().max(100),specialty:z.string().max(120).optional(),category:z.string().max(100).optional()}).strict();
const requestSchema=z.object({intent:intentSchema,query:querySchema,audience:z.literal(audience),explicit:z.literal(true),synthetic:z.literal(true)}).strict();
export type StagingServiceRequest=z.infer<typeof requestSchema>;
const norm=(s:string)=>s.normalize("NFC").toLowerCase().replace(/\s+/gu," ").trim();
const locAliases:Record<string,string>={"dhaka":"Dhaka","ঢাকা":"Dhaka","ঢাকায়":"Dhaka","ঢাকায়":"Dhaka","dhanmondi":"Dhanmondi","ধানমন্ডি":"Dhanmondi","ধানমণ্ডি":"Dhanmondi","ধানমন্ডিতে":"Dhanmondi","ধানমণ্ডিতে":"Dhanmondi","mirpur":"Mirpur","মিরপুর":"Mirpur","মিরপুরে":"Mirpur","uttara":"Uttara","উত্তরা":"Uttara","banani":"Banani","বনানী":"Banani","gulshan":"Gulshan","গুলশান":"Gulshan"};
const specAliases:Record<string,string>={"fixture specialty alpha":"Fixture Specialty Alpha","ফিক্সচার স্পেশালিটি আলফা":"Fixture Specialty Alpha","fixture specialty alfa":"Fixture Specialty Alpha","fixture specialty beta":"Fixture Specialty Beta","ফিক্সচার স্পেশালিটি বেটা":"Fixture Specialty Beta"};
const aliases:Record<string,string>={"ফিক্সচার ডাক্তার আলফা":"Fixture Doctor Alpha","fixture daktar alpha":"Fixture Doctor Alpha","ফিক্সচার ডাক্তার বেটা":"Fixture Doctor Beta","fixture daktar beta":"Fixture Doctor Beta","ফিক্সচার হাসপাতাল আলফা":"Fixture Hospital Alpha","fixture hashpatal alpha":"Fixture Hospital Alpha","ফিক্সচার ব্র্যান্ড আলফা":"Fixture Brand Alpha","fixture brand alfa":"Fixture Brand Alpha","ফিক্সচার জেনেরিক এ":"Fixture Generic A","ফিক্সচার কেয়ারগিভার আলফা":"Fixture Caregiver Alpha","ফিক্সচার অ্যাম্বুলেন্স আলফা":"Fixture Ambulance Alpha"};
const loc=(s:string)=>locAliases[norm(s)]??healthcareLocations.find(x=>norm(x)===norm(s))??null;
const term=(s:string)=>norm(aliases[norm(s)]??s);
const doctors:readonly Row[]=[
 {id:"fixture-doctor-alpha",full_name:"Fixture Doctor Alpha",specialty_id:"fixture-specialty-alpha",specialization:"Fixture Specialty Alpha",location:"Dhaka",hospital_name:"Fixture Hospital Alpha"},
 {id:"fixture-doctor-beta",full_name:"Fixture Doctor Beta",specialty_id:"fixture-specialty-beta",specialization:"Fixture Specialty Beta",location:"Dhanmondi",hospital_name:"Fixture Hospital Beta"}];
const specialties:readonly Row[]=[{id:"fixture-specialty-alpha",name:"Fixture Specialty Alpha"},{id:"fixture-specialty-beta",name:"Fixture Specialty Beta"}];
const hospitals:readonly Row[]=[{id:"fixture-hospital-alpha",name:"Fixture Hospital Alpha",location:"Dhaka",category:"Fixture Category Alpha"},{id:"fixture-hospital-beta",name:"Fixture Hospital Beta",location:"Dhanmondi",category:"Fixture Category Beta"}];
const medicines:readonly Row[]=[{id:"fixture-medicine-alpha",name:"Fixture Brand Alpha",generic:"Fixture Generic A"},{id:"fixture-medicine-beta",name:"Fixture Brand Beta",generic:"Fixture Generic A"},{id:"fixture-medicine-gamma",name:"Fixture Brand Gamma",generic:"Fixture Generic B"}];
const caregivers:readonly Row[]=[{id:"fixture-caregiver-alpha",full_name:"Fixture Caregiver Alpha",location:"Dhaka",provider_type:"Fixture Provider"}];
const ambulances:readonly Row[]=[{id:"fixture-ambulance-alpha",service_name:"Fixture Ambulance Alpha",location:"Dhaka"}];
const paginate=(rows:readonly Row[],page:number)=>rows.slice((page-1)*20,page*20);
const filter=(rows:readonly Row[],q:DirectoryQuery,fields:string[])=>{
 const location=q.location?loc(q.location):null;if(q.location&&!location)return [];
 return paginate(rows.filter(r=>(!location||r.location===location)&&(!q.q||fields.some(f=>norm(String(r[f]??""))===term(q.q)))&&(!q.specialty||norm(String(r.specialization??""))===norm(specAliases[norm(q.specialty)]??q.specialty)||r.specialty_id===q.specialty)&&(!q.category||norm(String(r.category??""))===norm(q.category))),q.page);
};
/** Existing Phase 2 ports are implemented by fixed fixtures; no real directory calls. */
export class IsolatedStagingDirectory implements DoctorSearchPort,SpecialtyLookupPort,HospitalSearchPort,MedicineInformationPort,LocationFilterPort {
 private check(s:AbortSignal){s.throwIfAborted();if(process.env.NODE_ENV==="production")throw Error("staging disabled");}
 async searchDoctors(q:DirectoryQuery,s:AbortSignal){this.check(s);return filter(doctors,q,["full_name"]);}
 async lookupSpecialties(s:AbortSignal){this.check(s);return [...specialties];}
 async searchHospitals(q:DirectoryQuery,s:AbortSignal){this.check(s);return filter(hospitals,q,["name"]);}
 async lookupConfirmedNames(names:readonly string[],s:AbortSignal){this.check(s);const keys=new Set(names.map(term));return medicines.filter(r=>keys.has(norm(String(r.name)))||keys.has(norm(String(r.generic))));}
 async resolveLocationId(id:string,s:AbortSignal){this.check(s);return loc(id);}
 async searchCaregivers(q:DirectoryQuery,s:AbortSignal){this.check(s);return filter(caregivers,q,["full_name"]);}
 async searchAmbulances(q:DirectoryQuery,s:AbortSignal){this.check(s);return filter(ambulances,q,["service_name"]);}
}
const paths:Record<StagingServiceIntent,{path:string;auth:"public"|"patient"|"authenticated"}>={
 doctor_search:{path:"/doctors",auth:"patient"},specialty_lookup:{path:"/doctors",auth:"patient"},location_filter:{path:"/doctors",auth:"patient"},hospital_search:{path:"/hospitals",auth:"patient"},medicine_information_search:{path:"/medicines",auth:"authenticated"},caregiver_search:{path:"/caregivers",auth:"patient"},ambulance_information:{path:EXISTING_EMERGENCY_PATH,auth:"public"},appointment_request:{path:"/appointments/request",auth:"patient"}};
const keys:Record<StagingServiceIntent,string[]>={doctor_search:["id","full_name","specialty_id","specialization","location","hospital_name"],specialty_lookup:["id","name"],location_filter:["id","name"],hospital_search:["id","name","category","location"],medicine_information_search:["id","name","generic"],caregiver_search:["id","full_name","provider_type","location"],ambulance_information:["id","service_name","location"],appointment_request:[]};
export type StagingServiceResult={status:"results"|"empty"|"unavailable"|"blocked"|"information-only";intent:StagingServiceIntent|null;items:readonly Row[];servicePath:string|null;serviceAccess:"public"|"patient"|"authenticated"|null;emergencyPath:typeof EXISTING_EMERGENCY_PATH;externalCalls:0;clinicalEvaluation:"not_performed";recommendationsPermitted:false;fixtureOnly:true;message:string};
const out=(status:StagingServiceResult["status"],intent:StagingServiceIntent|null,items:Row[]=[],message="Isolated synthetic directory fixture. No live availability or clinical recommendation."):StagingServiceResult=>({status,intent,items,servicePath:intent&&status!=="blocked"&&status!=="unavailable"?paths[intent].path:null,serviceAccess:intent&&status!=="blocked"&&status!=="unavailable"?paths[intent].auth:null,emergencyPath:EXISTING_EMERGENCY_PATH,externalCalls:0,clinicalEvaluation:"not_performed",recommendationsPermitted:false,fixtureOnly:true,message});
export async function runStagingServiceRequest(raw:unknown,signal=new AbortController().signal):Promise<StagingServiceResult>{
 if(process.env.NODE_ENV==="production")return out("blocked",null,[],"Staging directory disabled.");
 const validated=requestSchema.safeParse(raw);if(!validated.success)return out("blocked",null,[],"Explicit synthetic directory request required.");
 const {intent,query}=validated.data;if(signal.aborted)return out("unavailable",intent,[],"Staging directory request canceled.");
 const p=new IsolatedStagingDirectory();try{
 let rows:readonly Row[]=[];
 if(intent==="appointment_request")return out("information-only",intent,[],"Appointment request information only; no booking or patient record created.");
 if(intent==="doctor_search")rows=await p.searchDoctors(query,signal);
 if(intent==="specialty_lookup"){const key=norm(specAliases[norm(query.q)]??query.q);rows=paginate((await p.lookupSpecialties(signal)).filter(r=>!key||norm(String(r.name))===key),query.page);}
 if(intent==="location_filter"){const name=await p.resolveLocationId(query.location||query.q,signal);rows=name?[{id:"fixture-location",name}]:[];}
 if(intent==="hospital_search")rows=await p.searchHospitals(query,signal);
 if(intent==="medicine_information_search")rows=query.q?await p.lookupConfirmedNames(query.q.split(/[,;\n]/u).map(x=>x.trim()).filter(Boolean).slice(0,10),signal):[];
 if(intent==="caregiver_search")rows=await p.searchCaregivers(query,signal);
 if(intent==="ambulance_information")rows=await p.searchAmbulances(query,signal);
 const safe=rows.filter(r=>/^fixture-[a-z0-9-]{1,64}$/u.test(r.id)).map(r=>Object.fromEntries(keys[intent].filter(k=>r[k]!==undefined).map(k=>[k,r[k]])) as Row);
 return out(safe.length?"results":"empty",intent,safe,safe.length?undefined:"No synthetic fixture matches; no conclusion about real services or medical status.");
 }catch{return out("unavailable",intent,[],"Staging directory unavailable.");}
}
const boundary=(p:string)=>new RegExp("(?<![\\p{L}\\p{M}\\p{N}])(?:"+p+")(?![\\p{L}\\p{M}\\p{N}])","giu");
const patterns:readonly (readonly [StagingServiceIntent,string])[]=[["appointment_request","appointment|appointments|serial|sirial|অ্যাপয়েন্টমেন্ট|অ্যাপয়েন্টমেন্ট|সিরিয়াল|সিরিয়াল"],["ambulance_information","ambulance|ambulens|অ্যাম্বুলেন্স"],["caregiver_search","caregiver|caregivers|home care|nurse|কেয়ারগিভার|কেয়ারগিভার|নার্স"],["medicine_information_search","medicine|medicines|medicine info|generic|brand|oshudh|osudh|ওষুধ|ঔষধ|জেনেরিক|ব্র্যান্ড"],["hospital_search","hospital|hospitals|hashpatal|haspatal|হাসপাতাল"],["doctor_search","doctor|doctors|daktar|ডাক্তার|চিকিৎসক"],["specialty_lookup","specialty|specialties|speciality|স্পেশালিটি|বিশেষজ্ঞ বিভাগ"],["location_filter","location|area|elaka|এলাকা|লোকেশন"]];
const blocked=boundary("which doctor|what doctor|what medicine|which medicine|medicine for|doctor for|hospital for|caregiver for|should i take|should i see|recommend|diagnose|diagnosis|treat|treatment|dosage|dose|prescribe|medicine khabo|kon oshudh|ki oshudh|kon daktar|কোন ডাক্তার|কোন ওষুধ|কি ওষুধ|কী ওষুধ|চিকিৎসা|ডোজ|খাবো|খাব|রোগ নির্ণয়|cancel booking|cancel appointment|pay|payment|send sms|subscribe|unsubscribe|charge|পেমেন্ট|চার্জ|বাতিল|এসএমএস");
const verbs=boundary("find|search|look up|lookup|list|show|browse|information|info|book|request|where|near|available|filter|khujchi|khujo|khojo|dekhao|dekhte chai|chai|kothay|খুঁজছি|খুঁজে দাও|খুঁজো|দেখাও|তথ্য|চাই|কোথায়|কোথায়|দেখতে চাই|তালিকা|নিব|নিতে চাই");
const has=(s:string,r:RegExp)=>{r.lastIndex=0;return r.test(s);};
const escape=(s:string)=>s.replace(/[.*+?^$\u007b\u007d()|[\]\\]/gu,"\\$&");
const findTerm=(s:string,terms:readonly string[])=>[...terms].sort((a,b)=>b.length-a.length).find(t=>has(s,boundary(escape(t))));
export type StagingParseResult={status:"recognized"|"ambiguous"|"blocked"|"unknown";requests:StagingServiceRequest[];emergencyPath:typeof EXISTING_EMERGENCY_PATH};
export function parseStagingServiceRequest(input:unknown):StagingParseResult{
 const result=(status:StagingParseResult["status"],requests:StagingServiceRequest[]=[]):StagingParseResult=>({status,requests,emergencyPath:EXISTING_EMERGENCY_PATH});
 if(process.env.NODE_ENV==="production")return result("blocked");
 if(typeof input!=="string"||!input.trim()||input.length>500)return result("unknown");
 const text=norm(input);if(has(text,blocked))return result("blocked");
 let intents=patterns.filter(([,p])=>has(text,boundary(p))).map(([i])=>i);if(!intents.length)return result("unknown");
 if(intents.includes("appointment_request"))intents=intents.filter(i=>i!=="doctor_search");
 if(intents.includes("doctor_search"))intents=intents.filter(i=>i!=="specialty_lookup"&&i!=="location_filter");
 if(intents.some(i=>i!=="location_filter"))intents=intents.filter(i=>i!=="location_filter");
 if(intents.length!==1)return result("ambiguous");
 const intent=intents[0], locationName=findTerm(text,Object.keys(locAliases)),location=locationName?loc(locationName)??"":"",specialtyTerm=findTerm(text,Object.keys(specAliases));
 const categoryTerm=intent==="hospital_search"?findTerm(text,hospitals.map(r=>String(r.category))):undefined;
 const fixtureRows=intent==="doctor_search"?doctors:intent==="hospital_search"?hospitals:intent==="medicine_information_search"?medicines:intent==="caregiver_search"?caregivers:intent==="ambulance_information"?ambulances:specialties;
 const names=fixtureRows.flatMap(r=>["name","full_name","generic","service_name"].map(k=>r[k]).filter((v):v is string=>typeof v==="string"));
 const match=findTerm(text,[...names,...Object.keys(aliases).filter(a=>names.some(v=>norm(v)===norm(aliases[a])))]);
 const standalone=patterns.some(([i,p])=>i===intent&&new RegExp("^(?:"+p+")$","iu").test(text));
 if(!standalone&&!has(text,verbs)&&!match&&!location&&!specialtyTerm&&!categoryTerm)return result("unknown");
 const query:DirectoryQuery={q:match?aliases[match]??match:"",location,page:1,...(intent==="doctor_search"&&specialtyTerm?{specialty:specAliases[specialtyTerm]}:{}),...(categoryTerm?{category:categoryTerm}:{})};
 if(intent==="specialty_lookup"&&specialtyTerm)query.q=specAliases[specialtyTerm];if(intent==="location_filter")query.q=location;
 let residual=text;for(const phrase of [match,locationName,specialtyTerm,categoryTerm].filter((v):v is string=>!!v))residual=residual.replace(boundary(escape(phrase))," ");
 for(const [,p] of patterns)residual=residual.replace(boundary(p)," ");
 residual=residual.replace(verbs," ").replace(boundary("a|an|the|in|at|for|of|about|please|me|to|nearby|today|te|e|er|jonno|আমাকে|একটা|একজন|জন্য|এর|তে|এ|দাও|করে|আমার|amar|amake")," ").replace(/[.,?!।;:\s-]+/gu,"");
 if(residual)return result("unknown");
 return result("recognized",[{intent,query,audience,explicit:true,synthetic:true}]);
}
export async function searchStagingServices(text:unknown,signal=new AbortController().signal){
 const parsed=parseStagingServiceRequest(text);if(parsed.status!=="recognized")return {status:parsed.status,results:[] as StagingServiceResult[],emergencyPath:EXISTING_EMERGENCY_PATH};
 return {status:parsed.status,results:await Promise.all(parsed.requests.map(r=>runStagingServiceRequest(r,signal))),emergencyPath:EXISTING_EMERGENCY_PATH};
}

