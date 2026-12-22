import {createRequire} from "node:module";
import {createServerClient} from "@supabase/ssr";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
import assert from "node:assert/strict";
const base=process.env.HCC_STUDIO_DEMO_URL??"http://127.0.0.1:3105",auth=process.env.HCC_STUDIO_DEMO_AUTH??"http://127.0.0.1:54421";
if(process.env.NODE_ENV==="production"||![base,auth].every(x=>new URL(x).hostname==="127.0.0.1"))throw Error("Local synthetic test only");
const {chromium}=createRequire(process.env.HCC_STUDIO_PLAYWRIGHT_REQUIRE??import.meta.url)("playwright");
const fixture=process.env.HCC_STUDIO_CHROMIUM_PACKAGE?(await import(process.env.HCC_STUDIO_CHROMIUM_PACKAGE)).default:null;
const browser=await chromium.launch({headless:true,...(fixture?{executablePath:await fixture.executablePath()}:{}),args:[...(fixture?.args??[]).filter(x=>!["--disable-web-security","--allow-running-insecure-content"].includes(x)),"--no-sandbox","--disable-dev-shm-usage","--single-process","--no-zygote"]});
const dir=resolve(process.env.HCC_STUDIO_SCREENSHOTS??"/tmp/hcc-staging-shots");await mkdir(dir,{recursive:true});const evidence=[];
const jar=new Map();const client=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>Array.from(jar).map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(x=>jar.set(x.name,x.value))}});
assert.ok((await client.auth.signInWithPassword({email:"viewer@studio.invalid",password:"local-only-synthetic"})).data.session);
const ctx=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1});await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base})));
const page=await ctx.newPage();page.setDefaultTimeout(25000);
async function ready(){await page.goto(base+"/admin/brain-studio/assistant-preview",{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"Healthcare Assistant Preview"}).waitFor();await page.getByText(/Staging release /).first().waitFor();}
async function shot(name){const cdp=await ctx.newCDPSession(page);try{const data=await Promise.race([cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false}),new Promise((_,reject)=>setTimeout(()=>reject(Error("Screenshot timeout")),10000))]);await writeFile(resolve(dir,name+".png"),Buffer.from(data.data,"base64"));evidence.push({name,...await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}))});console.log("CAPTURED",name);}catch(e){console.log("CAPTURE FAILED",name,e.message);}finally{await cdp.detach().catch(()=>{});}}
try{
 await ready();await page.getByRole("checkbox",{name:/I confirm these are invented/}).check();await page.getByLabel("Synthetic Assistant message").fill("I have a headache.");await page.getByRole("button",{name:"Send",exact:true}).click();await page.getByRole("heading",{name:"Recognized expressions (not diagnoses)"}).waitFor();assert.ok(await page.getByText("Clinical evaluation: not performed. No recommendations permitted.").first().isVisible());console.log("PASS browser actual lexical result");
 await page.getByLabel("Synthetic Assistant message").fill("Find doctor in Dhaka");await page.getByRole("button",{name:"Send",exact:true}).click();await page.getByText("Fixture Doctor Alpha",{exact:true}).waitFor();console.log("PASS browser actual synthetic directory result");
 for(const [name,w,h] of [["desktop",1440,1000],["tablet",820,1180],["phone",390,844]]){await page.setViewportSize({width:w,height:h});await ready();const dims=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth}));console.log("RESPONSIVE",name,dims);await shot(name);}
}catch(e){console.error("BROWSER INCOMPLETE",e.message);process.exitCode=1;}
finally{await writeFile(resolve(dir,"results.json"),JSON.stringify(evidence,null,2));await browser.close();}
