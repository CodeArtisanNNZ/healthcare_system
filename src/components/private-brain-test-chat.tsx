"use client";
import {useEffect,useRef,useState,type FormEvent,type KeyboardEvent} from "react";
import {HealthcareAssistant} from "./healthcare-assistant";
import {PrivateBrainSymptomPicker} from "./private-brain-symptom-picker";
import type {LexicalOption} from "@/lib/hcc-brain/pilot/selection-search";
import styles from "./healthcare-assistant.module.css";
type Mention={id:string;name:string;assertion:string;temporal:string;subject:string;uncertain:boolean;alternatives?:{id:string;name:string}[];duration?:{kind:string;value?:number;unit?:string}};
type Result={requestId:string;knowledgeVersion:string;language:string;status:"recognized"|"clarification";mentions:Mention[];clarificationReason?:"ambiguous-period-wording";clinicalEvaluation:"not_performed";recommendationsPermitted:false;knowledge:{source:"bundled-development-seed";persistedCustomKnowledge:false;concepts:number;aliases:number;sourceRevision:string}};
type Turn={id:string;text:string;result?:Result;error?:string};

/** The normal Assistant is unchanged, mounted separately from synthetic chat.
 * The server page renders this wrapper only for the verified owner. */
export function OwnerAssistantWorkspace({language,options}:{language:"en"|"bn";options:readonly LexicalOption[]}){
 const [brainMode,setBrainMode]=useState(false);
 return <>
  <div className={styles.privateBrainModes} aria-label="Assistant mode">
   <button type="button" className={brainMode?"button secondary":"button"} aria-pressed={!brainMode} onClick={()=>setBrainMode(false)}>Standard Assistant</button>
   <button type="button" className={brainMode?"button":"button secondary"} aria-pressed={brainMode} onClick={()=>setBrainMode(true)}>Brain test (private, synthetic only)</button>
  </div>
  <div hidden={brainMode}><HealthcareAssistant language={language}/></div>
  {brainMode&&<PrivateBrainTestChat language={language} options={options}/>}
 </>;
}

function PrivateBrainTestChat({language,options}:{language:"en"|"bn";options:readonly LexicalOption[]}){
 const bn=language==="bn";
 const [picker,setPicker]=useState(false);
 const [query,setQuery]=useState(""),[synthetic,setSynthetic]=useState(false),[busy,setBusy]=useState(false),[turns,setTurns]=useState<Turn[]>([]),[notice,setNotice]=useState("");
 const latest=useRef<HTMLDivElement|null>(null),active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 useEffect(()=>{latest.current?.scrollIntoView({block:"nearest"});},[turns,busy]);
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();const text=query.trim();
  if(busy||!synthetic||!text||text.length>500){setNotice("Confirm fictional test text before sending.");return;}
  const id=crypto.randomUUID(),controller=new AbortController();active.current=controller;
  setBusy(true);setNotice("");setSynthetic(false);setQuery("");setTurns(old=>[...old.slice(-9),{id,text}]);
  const timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch("/api/brain/private-test",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",body:JSON.stringify({text,synthetic:true}),signal:controller.signal});
   const result=await response.json() as {ok?:boolean;data?:Result;error?:string};
   if(!response.ok||!result.ok||!result.data||result.data.clinicalEvaluation!=="not_performed"||result.data.recommendationsPermitted!==false)throw Error(result.error||"Private test unavailable.");
   setTurns(old=>old.map(t=>t.id===id?{...t,result:result.data}:t));
  }catch{setTurns(old=>old.map(t=>t.id===id?{...t,error:"Private test unavailable or rate limit reached. Try again in a minute."}:t));}
  finally{clearTimeout(timer);active.current=null;setBusy(false);}
 }
 function enter(event:KeyboardEvent<HTMLTextAreaElement>){if(event.key==="Enter"&&!event.shiftKey&&!event.nativeEvent.isComposing){event.preventDefault();event.currentTarget.form?.requestSubmit();}}
 return <section className={styles.shell+" "+styles.privateBrainShell} aria-labelledby="private-brain-title" data-hc-brain-private="true">
  <div className={styles.heading}>
   <span className={styles.label}>PRIVATE • SYNTHETIC TEST</span><h2 id="private-brain-title">HCC Brain language test</h2>
   <p className={styles.headingCopy}>English, বাংলা and Banglish vocabulary matching only. Use invented examples, never personal medical information.</p>
   <p className={styles.privateBrainSource}><strong>Knowledge source:</strong> Expanded multilingual observation vocabulary (original, unreviewed lexical labels). Saved Brain Studio edits are not connected to this test. Clinical evaluation is disabled.</p>
  </div>
  <div className={styles.pickerMode} aria-label="Private input format">
   <button type="button" className={picker?"button secondary":"button"} aria-pressed={!picker} disabled={busy} onClick={()=>{setPicker(false);setSynthetic(false);}}>Type wording</button>
   <button type="button" className={picker?"button":"button secondary"} aria-pressed={picker} disabled={busy} onClick={()=>{setPicker(true);setSynthetic(false);}}>Choose symptoms</button>
  </div>
  {picker&&<PrivateBrainSymptomPicker options={options} language={language}/>}
  <div hidden={picker}>
  <div className={styles.chatWindow} aria-live="polite">
   {turns.map(turn=><div key={turn.id}>
    <div className={styles.userRow}><div className={styles.userBubble}>{turn.text}</div></div>
    {turn.result&&<div className={styles.assistantRow}><div className={styles.assistantBubble}>
     <p className={styles.replyText}><strong>{turn.result.status==="recognized"?"Lexical label recognized.":"Uncertain or unknown wording — clarification required."}</strong> This is text matching, not a medical evaluation.</p>
     <p className={styles.privateBrainMeta}>Language: {turn.result.language} · Seed: {turn.result.knowledge.concepts} concepts / {turn.result.knowledge.aliases} aliases</p>
     {turn.result.clarificationReason==="ambiguous-period-wording"&&<p className={styles.replyText}>{bn?"‘পিরিয়ড অফ’ বলতে কী বোঝানো হয়েছে—দেরি, মিস হয়েছে, বন্ধ হয়েছে, নাকি অন্য কোনো অর্থ?":"What does “period off” mean in this fictional example: late, missed, stopped, or a different meaning?"}</p>}
     {turn.result.mentions.length?<div className={styles.results}>{turn.result.mentions.map((m,i)=><article className={styles.resultCard} key={m.id+"-"+i}><div className={styles.resultMain}><h4>{m.name}</h4><p className={styles.subtitle}>Assertion: {m.assertion} · Time: {m.temporal} · Subject: {m.subject}{m.uncertain?" · Uncertain":""}{m.duration?.value&&m.duration.unit? " · Duration wording: "+m.duration.value+" "+m.duration.unit:""}</p>{m.alternatives?.length?<p className={styles.subtitle}>Possible wording labels: {m.alternatives.map(x=>x.name).join(" / ")}</p>:null}</div></article>)}</div>:<p className={styles.replyText}>No vocabulary label was recognized. There is no medical safety conclusion.</p>}
     <p className={styles.privateBrainMeta}>Clinical evaluation: not performed · Recommendations: disabled</p>
    </div></div>}
    {turn.error&&<p className={styles.privateBrainError} role="alert">{turn.error}</p>}
   </div>)}
   {busy&&<p className={styles.replyText}>Matching fictional text…</p>}<div ref={latest}/>
  </div>
  <form className={styles.composer+" "+styles.privateBrainComposer} onSubmit={submit}>
   <label className={styles.privateBrainConsent}><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)} disabled={busy}/> I confirm this is fictional test text, not anyone's medical information.</label>
   <div className={styles.inputRow}>
    <textarea aria-label="Fictional Brain test text" placeholder={bn?"কাল্পনিক উদাহরণ লিখুন":"Type a fictional example (e.g. amar jor nai kintu matha betha)"} value={query} maxLength={500} onChange={e=>setQuery(e.target.value)} onKeyDown={enter} disabled={busy}/>
    <button type="submit" className="button" disabled={!synthetic||!query.trim()||busy}>{busy?"Testing…":"Test wording"}</button>
   </div>
   {notice&&<p role="alert" className={styles.privateBrainError}>{notice}</p>}
   <p className={styles.privateBrainMeta}>Private test only. Up to 5 requests/min shared with your account's search quota. No clinical evaluation, booking, saved chat or external AI call.</p>
  </form>
  </div>
 </section>;
}
