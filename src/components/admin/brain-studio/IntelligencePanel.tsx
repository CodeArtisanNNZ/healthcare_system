"use client";
import { useEffect, useState, type FormEvent } from "react";
import type { ConfigHistory, CaseHistory, BatchResult } from "@/lib/hcc-brain/studio/intelligence";
import type { MultilingualSearchConfig } from "@/lib/hcc-brain/search/multilingual-search";
import type { DevelopmentAnalysis } from "@/lib/hcc-brain/language/development-analyzer";
import styles from "./intelligence.module.css";
type Data={configs:ConfigHistory;cases:CaseHistory;batches:{runs:BatchResult[]};defaultConfig:MultilingualSearchConfig};
type Comparison={current:DevelopmentAnalysis;comparison:DevelopmentAnalysis;added:string[];removed:string[];clarificationChanged:boolean};
type Props={section:string;versionId:string;records:{symptoms:readonly Record<string,unknown>[]};onRefresh:()=>Promise<unknown>;request:(body:Record<string,unknown>)=>Promise<unknown>;revision?:number;versions?:readonly {id:string;status:string}[]};
const pretty=(v:unknown)=>JSON.stringify(v,null,2);
const num=(v:number|null)=>v==null?"Not measured":(v*100).toFixed(1)+"%";
function download(value:unknown,name:string){const url=URL.createObjectURL(new Blob([pretty(value)],{type:"application/json"}));const a=document.createElement("a");a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function MatchReport({result}:{result:DevelopmentAnalysis}){
 return <div className={styles.result}>
   <div className={styles.badges}><span>Language: {result.language}</span><span>Subject: {result.subject}</span><span>{result.clarificationRequired?"Clarification needed":"Linguistic match"}</span><span>Clinical evaluation: not performed</span></div>
   <p><b>Intent:</b> {result.intents.join(", ")} · <b>Elapsed:</b> {result.explanation.elapsedMs.toFixed(1)} ms</p>
   <p><b>Normalized expression:</b> {result.explanation.normalized}</p>
   <div className={styles.grid}>{result.mentions.map((m,i)=><article className={styles.card} key={m.start+"-"+i}><h4>{m.canonicalName}</h4><p>“{m.originalExpression}” · {m.matchMethod} · text similarity {m.textSimilarityScore.toFixed(3)}</p><p>{m.assertion} / {m.temporal} / {m.subject}{m.duration?" · "+m.duration.originalExpression:""}{m.intensity?" · "+m.intensity:""}</p>{m.ambiguity&&<p className={styles.warning}>Ambiguous: {m.candidates.map(c=>c.canonicalName).join(", ")}</p>}<details><summary>Matching and context evidence</summary><pre>{pretty({match:m.matchEvidence,context:m.evidence,candidates:m.candidates})}</pre></details></article>)}</div>
   {!result.mentions.length&&<p>No symptom expression matched. This does not establish clinical absence.</p>}
   <details><summary>Tokens, rejected candidates and complete explanation</summary><pre>{pretty(result.explanation)}</pre></details>
   <button className={styles.secondary} type="button" onClick={()=>download(result,"brain-playground-synthetic.json")}>Export synthetic result</button>
 </div>;
}
const sections:Record<string,{key:keyof MultilingualSearchConfig;label:string;step:number;min:number;max:number}[]>={
 "Search Configuration":[{key:"exactPriority",label:"Canonical priority",step:1,min:4,max:9},{key:"aliasPriority",label:"Alias priority",step:1,min:3,max:8},{key:"maxCandidates",label:"Maximum candidates",step:1,min:2,max:12},{key:"maxMentions",label:"Maximum mentions",step:1,min:1,max:50},{key:"maxInputLength",label:"Search input limit",step:1,min:20,max:3000},{key:"maxTokens",label:"Token limit",step:1,min:5,max:250},{key:"timeoutMs",label:"Search timeout (ms)",step:1,min:10,max:2000},{key:"maxComparisons",label:"Comparison budget",step:100,min:100,max:50000}],
 "Fuzzy Search Rules":[{key:"fuzzyThreshold",label:"Text similarity threshold",step:.01,min:.70,max:1},{key:"shortFuzzyThreshold",label:"Short-term threshold",step:.01,min:.75,max:1},{key:"minFuzzyChars",label:"Minimum fuzzy characters",step:1,min:4,max:20},{key:"maxEdits",label:"Maximum character edits",step:1,min:1,max:2},{key:"minCompactChars",label:"Minimum compact characters",step:1,min:5,max:30},{key:"ambiguityGap",label:"Ambiguity similarity gap",step:.01,min:.02,max:.20},{key:"maxPhraseTokens",label:"Maximum phrase tokens",step:1,min:1,max:8}],
};
export default function IntelligencePanel({section,versionId,records,onRefresh,request,revision,versions=[]}:Props){
 const [data,setData]=useState<Data|null>(null); const [config,setConfig]=useState<MultilingualSearchConfig|null>(null);
 const [selectedConfig,setSelectedConfig]=useState("");const [comparisonConfig,setComparisonConfig]=useState("");const [comparisonVersion,setComparisonVersion]=useState("");
 const [sample,setSample]=useState("Amar 3 din dhore matha betha but jor nai.");const [synthetic,setSynthetic]=useState(false);
 const [result,setResult]=useState<DevelopmentAnalysis|null>(null);const [comparison,setComparison]=useState<Comparison|null>(null);
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [notice,setNotice]=useState("");
 const [caseName,setCaseName]=useState("");const [expected,setExpected]=useState<string[]>([]);
 const [assertions,setAssertions]=useState<Record<string,"present"|"negated"|"unknown">>({});
 const [clarification,setClarification]=useState<""|"yes"|"no">("");
 const [run,setRun]=useState<BatchResult|null>(null);const [reviewNote,setReviewNote]=useState("");
 const [transSource,setTransSource]=useState("");const [transTarget,setTransTarget]=useState("");const [transConcept,setTransConcept]=useState("");
 const concepts=records.symptoms.map(r=>({id:String(r.id??""),name:String(r.name_en??r.code??r.id)})).filter(x=>x.id);
 function load(){return request({operation:"get-intelligence"}).then(value=>{const d=value as Data;setData(d);setConfig(old=>old??d.configs.revisions[0]?.config??d.defaultConfig);return d;});}
 useEffect(()=>{let live=true;request({operation:"get-intelligence"}).then(value=>{if(live){const d=value as Data;setData(d);setConfig(d.configs.revisions[0]?.config??d.defaultConfig);}}).catch(e=>{if(live)setError(e instanceof Error?e.message:"Unable to load intelligence");});return()=>{live=false;};},[request]);
 const write=async(body:Record<string,unknown>)=>{const response=await request({...(revision===undefined?{}:{expectedRevision:revision}),...body});await onRefresh();await load();return response;};
 async function action(fn:()=>Promise<unknown>,success?:string){setBusy(true);setError("");setNotice("");try{await fn();if(success)setNotice(success);}catch(e){setError(e instanceof Error?e.message:"Request failed");}finally{setBusy(false);}}
 const configId=selectedConfig||undefined;
 const runOne=()=>action(async()=>{setComparison(null);setResult(await request({operation:"playground",versionId,configId,text:sample,synthetic}) as DevelopmentAnalysis);});
 const runCompare=()=>action(async()=>{setResult(null);setComparison(await request({operation:"compare-analysis",versionId,compareVersionId:comparisonVersion||undefined,configId,compareConfigId:comparisonConfig||undefined,text:sample,synthetic}) as Comparison);});
 const updateConfig=(key:keyof MultilingualSearchConfig,value:unknown)=>setConfig(v=>v?{...v,[key]:value}:v);
 const saveConfig=(e:FormEvent)=>{e.preventDefault();if(config)void action(async()=>{await write({operation:"save-search-config",config});},"New configuration revision saved.");};
 const saveCase=(e:FormEvent)=>{e.preventDefault();void action(async()=>{await write({operation:"save-test-case",case:{name:caseName,text:sample,synthetic,expectedIds:expected,expectedAssertions:assertions,...(clarification?{expectedClarification:clarification==="yes"}:{})}});setCaseName("");},"Synthetic regression case saved.");};
 const runBatch=()=>action(async()=>{setRun(await write({operation:"batch-test",versionId,configId,synthetic}) as BatchResult);},"Batch results saved.");
 const reviewed=(caseId:string,status:string)=>action(async()=>{await write({operation:"case-review",caseId,status,note:reviewNote||undefined});setReviewNote("");},"Case review saved.");
 const selectedRun=run??data?.batches.runs[0];
 const configuration=sections[section]||section==="Language Processing Rules";
 const revisionOptions=<><option value="">Latest saved / default</option>{data?.configs.revisions.map(r=><option key={r.id} value={r.id}>{r.createdAt.slice(0,19).replace("T"," ")} · {r.id.slice(0,8)}</option>)}</>;
 return <section className={styles.panel}>
  <header><p className={styles.eyebrow}>Brain Studio · Intelligence</p><h2>{section}</h2><p>Only isolated, synthetic development testing. No diagnosis, triage, patient record, or live assistant modification.</p></header>
  {error&&<p className={styles.warning} role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  {!data&&<p>Loading saved intelligence settings…</p>}
  {configuration&&config&&<form onSubmit={saveConfig} className={styles.card}>
   <p>Save creates a new revision. Clinical safety controls cannot be changed here.</p>
   <label>Load prior configuration<select defaultValue="" onChange={e=>{const revision=data?.configs.revisions.find(r=>r.id===e.target.value);setConfig(revision?.config??data?.defaultConfig??config);}}><option value="">Default configuration</option>{data?.configs.revisions.map(r=><option key={r.id} value={r.id}>{r.createdAt} · {r.id.slice(0,8)}</option>)}</select></label>
   {section==="Fuzzy Search Rules"&&<label className={styles.check}><input type="checkbox" checked={config.fuzzy} onChange={e=>updateConfig("fuzzy",e.target.checked)}/>Enable fuzzy text matching</label>}
   <div className={styles.grid}>{(sections[section]??[]).map(f=><label key={f.key}>{f.label}<input type="number" value={Number(config[f.key])} min={f.min} max={f.max} step={f.step} onChange={e=>updateConfig(f.key,Number(e.target.value))} required/></label>)}</div>
   {section==="Language Processing Rules"&&<>
     <h3>Per-language fuzzy threshold</h3><p>Blank uses general threshold. These are similarity thresholds, not clinical confidence.</p>
     <div className={styles.grid}>{(["en","bn","banglish","mixed"] as const).map(locale=><label key={locale}>{locale}<input type="number" min=".75" max="1" step=".01" value={config.languageThresholds[locale]??""} onChange={e=>{const next={...config.languageThresholds};if(e.target.value==="")delete next[locale];else next[locale]=Number(e.target.value);updateConfig("languageThresholds",next);}}/></label>)}</div>
     <h3>Controlled transliterations</h3><p>Targets must match an existing exact vocabulary expression. Draft entries are not clinical approval.</p>
     {config.transliterations.map((r,i)=><div className={styles.inline} key={i}><span>{r.expression} → {r.targetExpression}</span><button type="button" className={styles.secondary} onClick={()=>updateConfig("transliterations",config.transliterations.filter((_,n)=>n!==i))}>Remove</button></div>)}
     <div className={styles.grid}><label>Typed form<input value={transSource} onChange={e=>setTransSource(e.target.value)}/></label><label>Dictionary form<input value={transTarget} onChange={e=>setTransTarget(e.target.value)}/></label><label>Restrict concept (optional)<select value={transConcept} onChange={e=>setTransConcept(e.target.value)}><option value="">Any exact target</option>{concepts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div>
     <button type="button" className={styles.secondary} disabled={!transSource.trim()||!transTarget.trim()} onClick={()=>{updateConfig("transliterations",[...config.transliterations,{expression:transSource,targetExpression:transTarget,...(transConcept?{symptomId:transConcept}:{})}]);setTransSource("");setTransTarget("");setTransConcept("");}}>Add transliteration</button>
   </>}
   <button className={styles.primary} disabled={busy}>Save configuration revision</button>
  </form>}
  {(section==="Brain Playground"||section==="Batch Testing")&&<article className={styles.card}>
   <label className={styles.check}><input type="checkbox" checked={synthetic} onChange={e=>setSynthetic(e.target.checked)}/>I confirm all input is invented synthetic text and contains no patient information.</label>
   <label>Configuration revision<select value={selectedConfig} onChange={e=>setSelectedConfig(e.target.value)}>{revisionOptions}</select></label>
   <label>Sample expression<textarea value={sample} rows={3} maxLength={500} onChange={e=>setSample(e.target.value)}/></label>
   {section==="Brain Playground"&&<><div className={styles.inline}><button className={styles.primary} disabled={busy||!synthetic||!sample.trim()} onClick={runOne}>Analyze synthetic expression</button></div><h3>Compare</h3><div className={styles.grid}><label>Other configuration<select value={comparisonConfig} onChange={e=>setComparisonConfig(e.target.value)}>{revisionOptions}</select></label><label>Other draft version<select value={comparisonVersion} onChange={e=>setComparisonVersion(e.target.value)}><option value="">Current draft</option>{versions.filter(v=>["draft","in_review"].includes(v.status)).map(v=><option key={v.id} value={v.id}>{v.id.slice(0,8)} · {v.status}</option>)}</select></label></div><button className={styles.secondary} disabled={busy||!synthetic} onClick={runCompare}>Compare analyses</button></>}
   <form className={styles.caseForm} onSubmit={saveCase}><h3>Save regression case</h3><label>Case name<input value={caseName} onChange={e=>setCaseName(e.target.value)} maxLength={100} required/></label><label>Expected concept(s)<select value="" onChange={e=>{const id=e.target.value;if(id&&!expected.includes(id))setExpected([...expected,id]);}}><option value="">Add expected concept (none = negative case)</option>{concepts.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
     {expected.map(id=><div className={styles.inline} key={id}><span>{concepts.find(c=>c.id===id)?.name??id}</span><select aria-label="Expected assertion" value={assertions[id]??""} onChange={e=>{const next={...assertions};if(!e.target.value)delete next[id];else next[id]=e.target.value as typeof next[string];setAssertions(next);}}><option value="">No assertion label</option><option value="present">Present</option><option value="negated">Negated</option><option value="unknown">Unknown</option></select><button type="button" className={styles.secondary} onClick={()=>{setExpected(expected.filter(v=>v!==id));const next={...assertions};delete next[id];setAssertions(next);}}>Remove</button></div>)}
     <label>Expected clarification<select value={clarification} onChange={e=>setClarification(e.target.value as typeof clarification)}><option value="">Not labeled</option><option value="yes">Yes</option><option value="no">No</option></select></label><button className={styles.secondary} disabled={busy||!synthetic||!sample.trim()||!caseName.trim()}>Save synthetic case</button></form>
  </article>}
  {section==="Brain Playground"&&result&&<MatchReport result={result}/>}
  {section==="Brain Playground"&&comparison&&<div><h3>Comparison</h3><p>Added {comparison.added.length} · Removed {comparison.removed.length} · Clarification changed: {comparison.clarificationChanged?"Yes":"No"}</p><div className={styles.grid}><div><h4>Current</h4><MatchReport result={comparison.current}/></div><div><h4>Comparison</h4><MatchReport result={comparison.comparison}/></div></div></div>}
  {section==="Batch Testing"&&<article className={styles.card}><h3>Saved synthetic cases ({data?.cases.cases.length??0})</h3>{data?.cases.cases.map(c=><div key={c.id} className={styles.inline}><b>{c.name}</b><span>{c.text}</span><small>{c.reviewStatus}</small></div>)}<button className={styles.primary} disabled={busy||!synthetic||!data?.cases.cases.length} onClick={runBatch}>Run saved synthetic cases</button>{selectedRun&&<><h3>Latest batch results</h3><div className={styles.badges}><span>{selectedRun.passed}/{selectedRun.cases} pass</span><span>Precision {num(selectedRun.precision)}</span><span>Recall {num(selectedRun.recall)}</span><span>F1 {num(selectedRun.f1)}</span><span>Assertion accuracy {num(selectedRun.assertionAccuracy)}</span><span>p95 {selectedRun.p95Ms?.toFixed(1)} ms</span><span>{selectedRun.ambiguous} ambiguous</span></div><button className={styles.secondary} onClick={()=>download(selectedRun,"brain-batch-results.json")}>Export batch report</button></>}</article>}
  {(section==="Failed Matches"||section==="Ambiguous Expressions")&&<article className={styles.card}><h3>Review latest batch</h3>{!selectedRun&&<p>No synthetic batch has been run.</p>}{selectedRun&&<><label>Review note (no patient data)<textarea value={reviewNote} maxLength={300} onChange={e=>setReviewNote(e.target.value)}/></label>{(section==="Failed Matches"?selectedRun.failures.map(f=>f.caseId):selectedRun.ambiguousCases).map(id=>{const c=data?.cases.cases.find(v=>v.id===id);const failure=selectedRun.failures.find(f=>f.caseId===id);return <div className={styles.result} key={id}><b>{c?.name??id}</b><p>{c?.text}</p><p>{failure?.issues.join(", ")??"Ambiguous candidate selection"}</p><div className={styles.inline}><small>{c?.reviewStatus}</small><button type="button" className={styles.secondary} disabled={busy} onClick={()=>reviewed(id,"reviewed")}>Mark reviewed</button><button type="button" className={styles.secondary} disabled={busy} onClick={()=>reviewed(id,"needs-work")}>Needs work</button></div></div>;})}{(section==="Failed Matches"?selectedRun.failures.length:selectedRun.ambiguousCases.length)===0&&<p>No cases in this category for the latest run.</p>}</>}</article>}
 </section>;
}
