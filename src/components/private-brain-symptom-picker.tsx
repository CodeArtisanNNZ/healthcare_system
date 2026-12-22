"use client";
import {useEffect,useMemo,useRef,useState,type FormEvent} from "react";
import {indexPicker,searchPicker,selectionLimit,type LexicalOption} from "@/lib/hcc-brain/pilot/selection-search";
import styles from "./healthcare-assistant.module.css";
type SelectionResult={mode:"selection";selected:{id:string;en:string;bn:string}[];needsClarification:boolean;status:"selected"|"clarification";clinicalEvaluation:"not_performed";recommendationsPermitted:false;knowledge:{concepts:number;aliases:number}};
export function PrivateBrainSymptomPicker({options,language}:{options:readonly LexicalOption[];language:"en"|"bn"}){
 const bn=language==="bn",label=(option:LexicalOption)=>bn?option.bn:option.en;
 const [query,setQuery]=useState(""),[selected,setSelected]=useState<string[]>([]),[clarify,setClarify]=useState(false),[synthetic,setSynthetic]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(""),[result,setResult]=useState<SelectionResult|null>(null);
 const active=useRef<AbortController|null>(null);
 useEffect(()=>()=>active.current?.abort(),[]);
 const index=useMemo(()=>indexPicker(options),[options]);
 const byId=useMemo(()=>new Map(options.map(o=>[o.id,o])),[options]);
 const suggestions=useMemo(()=>searchPicker(index,query,selected),[index,query,selected]);
 function change(ids:string[]){setSelected(ids);setSynthetic(false);setResult(null);setError("");}
 function reset(){change([]);setQuery("");setClarify(false);}
 async function submit(event:FormEvent<HTMLFormElement>){
  event.preventDefault();if(busy||!synthetic||!selected.length||selected.length>selectionLimit)return;
  const controller=new AbortController();active.current=controller;setBusy(true);setSynthetic(false);setError("");setResult(null);
  const timer=setTimeout(()=>controller.abort(),10000);
  try{
   const response=await fetch("/api/brain/private-test",{method:"POST",headers:{"Content-Type":"application/json"},cache:"no-store",signal:controller.signal,body:JSON.stringify({mode:"selection",selectedIds:selected,needsClarification:clarify,synthetic:true})});
   const payload=await response.json() as {ok?:boolean;data?:SelectionResult};
   const data=payload.data;
   if(!response.ok||!payload.ok||data?.mode!=="selection"||data.clinicalEvaluation!=="not_performed"||data.recommendationsPermitted!==false)throw Error();
   setResult(data);
  }catch{setError("Private test unavailable or rate limit reached. Try again in a minute.");}
  finally{clearTimeout(timer);active.current=null;setBusy(false);}
 }
 return <form className={styles.pickerForm} onSubmit={submit} aria-label="Choose fictional symptoms">
  <div className={styles.pickerTop}><div><h3>{bn?"কাল্পনিক উপসর্গ বেছে নিন":"Choose fictional symptoms"}</h3><p className={styles.privateBrainMeta}>English, বাংলা or Banglish · {options.length} selectable wording labels. Search and choose up to {selectionLimit} labels; the search is not a medical assessment.</p></div><button type="button" className="button secondary" onClick={reset} disabled={busy}>Reset</button></div>
  <div className={styles.pickerChips} aria-label="Selected fictional symptoms">
   {selected.map(id=>{const o=byId.get(id);return o?<button type="button" className="button secondary" key={id} disabled={busy} aria-label={"Remove "+label(o)} onClick={()=>change(selected.filter(x=>x!==id))}>{label(o)} <span aria-hidden="true">×</span></button>:null;})}
   <span className={styles.privateBrainMeta} role="status">{selected.length} / {selectionLimit} selected</span>
  </div>
  <label className={styles.pickerSearch}>Search vocabulary<input type="search" value={query} onChange={e=>setQuery(e.target.value)} maxLength={120} placeholder="e.g. মাথা ব্যথা, matha betha, headache" disabled={busy}/></label>
  <div className={styles.pickerSuggestions} aria-label="Vocabulary suggestions">
   {suggestions.map(o=><button type="button" key={o.id} className="button secondary" onClick={()=>{if(selected.length<selectionLimit)change([...selected,o.id]);}} disabled={busy||selected.length>=selectionLimit}><span>{label(o)}</span><small>{bn?o.en:o.bn}</small></button>)}
  </div>
  {!suggestions.length&&<p role="status">No matching wording found. Try another spelling or use typed mode for clarification.</p>}
  {selected.length>=selectionLimit&&<p role="status">Limit reached. Remove a label to choose another.</p>}
  <label className={styles.privateBrainConsent}><input type="checkbox" checked={clarify} onChange={e=>{setClarify(e.target.checked);setSynthetic(false);setResult(null);}} disabled={busy}/> There are additional symptoms or unclear wording not captured in these selections.</label>
  {clarify&&<p className={styles.privateBrainMeta}>The result will explicitly mark clarification needed. You can also use Type wording to test an invented extra phrase instead of overlooking it.</p>}
  <label className={styles.privateBrainConsent}><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)} disabled={busy}/> I confirm these are fictional labels, not anyone's medical information.</label>
  <button type="submit" className="button" disabled={!selected.length||!synthetic||busy}>{busy?"Testing…":"Test selected labels"}</button>
  <p className={styles.privateBrainMeta}>Up to 5 tests/min shared with your account's search quota. No clinical evaluation or recommendations.</p>
  {error&&<p role="alert" className={styles.privateBrainError}>{error}</p>}
  {result&&<section className={styles.pickerResult} aria-live="polite"><h4>{result.needsClarification?"Clarification needed — extra wording is not evaluated":"Selected fictional vocabulary labels confirmed"}</h4><ul>{result.selected.map(o=><li key={o.id}>{bn?o.bn:o.en}</li>)}</ul><p className={styles.privateBrainMeta}>These are explicit choices, not inferred positive findings. No timing, assertion, cause or diagnosis was evaluated. Clinical evaluation: not performed · Recommendations: disabled.</p></section>}
 </form>
}
