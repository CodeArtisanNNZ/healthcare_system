/** Independent responsive screenshots of actual authenticated local workspace; synthetic only. */
import { createRequire } from "node:module";
import { createServerClient } from "@supabase/ssr";
import { mkdir,writeFile } from "node:fs/promises";
import { resolve } from "node:path";
const {chromium}=createRequire(import.meta.url)("playwright");
const base=process.env.HCC_STUDIO_DEMO_URL??"http://127.0.0.1:3105",auth=process.env.HCC_STUDIO_DEMO_AUTH??"http://127.0.0.1:54421";
if(process.env.NODE_ENV==="production"||![base,auth].every(x=>new URL(x).hostname==="127.0.0.1"))throw Error("Loopback synthetic preview only");
const target=resolve(process.env.HCC_STUDIO_SCREENSHOTS??"/tmp/hcc-studio-visuals");await mkdir(target,{recursive:true});
const jar=new Map();const client=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>Array.from(jar).map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(x=>jar.set(x.name,x.value))}});
const login=await client.auth.signInWithPassword({email:"editor@studio.invalid",password:"local-only-synthetic"});if(!login.data.session)throw Error("No fixture session");
const fixture=process.env.HCC_STUDIO_CHROMIUM_PACKAGE?(await import(process.env.HCC_STUDIO_CHROMIUM_PACKAGE)).default:null;
const binary=fixture?await fixture.executablePath():process.env.HCC_STUDIO_CHROMIUM_BINARY;
const browser=await chromium.launch({headless:true,...(binary?{executablePath:binary}:{}),args:[...(fixture?.args??[]).filter(arg=>!["--disable-web-security","--allow-running-insecure-content"].includes(arg)),"--no-sandbox","--disable-dev-shm-usage","--single-process","--no-zygote"]});
const ctx=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base})));
const page=await ctx.newPage();page.setDefaultTimeout(90000);
const results=[];
async function shot(name){
 await page.evaluate(()=>document.fonts.ready);
 const path=resolve(target,name+".png");
 try{
  const cdp=await ctx.newCDPSession(page);
  const data=await Promise.race([cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false}),new Promise((_,reject)=>setTimeout(()=>reject(Error("CDP screenshot timeout")),10000))]);
  await writeFile(path,Buffer.from(data.data,"base64"));await cdp.detach();
  const info=await page.evaluate(()=>({width:innerWidth,scrollWidth:document.documentElement.scrollWidth,height:innerHeight}));
  results.push({name,...info});console.log("CAPTURED",name,info);
 }catch(e){console.log("Screenshot not captured",name,e.message.slice(0,100));}
}
async function ready(){await page.goto(base+"/admin/brain-studio",{waitUntil:"domcontentloaded"});await page.getByText("Meet your knowledge base.",{exact:true}).first().waitFor();}
try{
 for(const [label,width,height] of [["mobile",390,844],["tablet",820,1180],["desktop",1440,1000]]){
  await page.setViewportSize({width,height});await ready();
  // Bring actual main dashboard content into view, not just the outer admin nav.
  await page.getByText("Meet your knowledge base.",{exact:true}).first().scrollIntoViewIfNeeded();
  await shot("dashboard-"+label);
 }
 const nav=page.getByRole("navigation",{name:"Brain Studio sections"});await nav.getByRole("button",{name:"Symptom Library",exact:true}).click();await page.getByRole("heading",{name:"Symptom Library",exact:true}).scrollIntoViewIfNeeded();await shot("symptom-library-desktop");
 await nav.getByRole("button",{name:"Brain Playground",exact:true}).click();await page.getByRole("checkbox",{name:/confirm all input/}).check();await page.getByLabel("Sample expression").fill("Amar nomuna onubhti ache.");await page.getByRole("button",{name:"Analyze synthetic expression"}).click();
 await page.getByText("Clinical evaluation: not performed",{exact:true}).scrollIntoViewIfNeeded();await shot("playground-desktop");
 await nav.getByRole("button",{name:"Review Queue",exact:true}).click();await page.getByRole("heading",{name:"Review Queue",exact:true}).scrollIntoViewIfNeeded();await shot("review-queue-desktop");
 await nav.getByRole("button",{name:"Knowledge Import",exact:true}).click();await page.getByRole("heading",{name:"Knowledge Import",exact:true}).scrollIntoViewIfNeeded();await shot("import-desktop");
}catch(e){console.error("Visual check incomplete:",e.message);}
finally{await writeFile(resolve(target,"visual-results.json"),JSON.stringify(results,null,2));await browser.close();}
