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
const ctx=await browser.newContext({viewport:{width:1440,height:1000},deviceScaleFactor:1,reducedMotion:"reduce"});await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base})));
const page=await ctx.newPage();page.setDefaultTimeout(60000);
async function ready(){await page.goto(base+"/admin/brain-studio/assistant-preview",{waitUntil:"domcontentloaded"});await page.getByRole("heading",{name:"Healthcare Assistant Preview"}).waitFor();await page.getByText(/Staging release /).first().waitFor();}
async function shot(name){const cdp=await ctx.newCDPSession(page);try{const data=await Promise.race([cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true,captureBeyondViewport:false}),new Promise((_,reject)=>setTimeout(()=>reject(Error("Screenshot timeout")),10000))]);await writeFile(resolve(dir,name+".png"),Buffer.from(data.data,"base64"));evidence.push({name,...await page.evaluate(()=>({viewport:innerWidth,documentWidth:document.documentElement.scrollWidth}))});console.log("CAPTURED",name);}catch(e){console.log("CAPTURE FAILED",name,e.message);}finally{await cdp.detach().catch(()=>{});}}
try{
 await ready();await page.getByRole("checkbox",{name:/I confirm these are invented/}).check();await page.getByLabel("Synthetic Assistant message").fill("I have a headache.");await page.getByRole("button",{name:"Send",exact:true}).click();await page.getByRole("heading",{name:"Recognized expressions (not diagnoses)"}).waitFor();assert.ok(await page.getByText("Clinical evaluation: not performed. No recommendations permitted.").first().isVisible());console.log("PASS browser actual lexical result");
 await page.getByLabel("Synthetic Assistant message").fill("Find doctor in Dhaka");await page.getByRole("button",{name:"Send",exact:true}).click();await page.getByText("Fixture Doctor Alpha",{exact:true}).waitFor();console.log("PASS browser actual synthetic directory result");
 const sizes=[["phone-360",360,800],["phone",390,844],["phone-412",412,915],["tablet-800",800,1280],["tablet",960,1536],["tablet-landscape",1280,800],["tablet-wide",1536,960],["desktop-1366",1366,768],["desktop",1440,900],["desktop-1920",1920,1080]];
 for(const [name,w,h] of sizes){await page.setViewportSize({width:w,height:h});await page.evaluate(()=>window.scrollTo(0,0));await page.waitForTimeout(200);const dims=await page.evaluate(()=>({viewport:innerWidth,width:document.documentElement.scrollWidth,height:innerHeight,prefersReduced:matchMedia("(prefers-reduced-motion: reduce)").matches}));assert.equal(dims.width,dims.viewport);assert.ok(dims.prefersReduced);console.log("RESPONSIVE",name,dims);if(["desktop","tablet","phone"].includes(name))await shot(name);}
 await page.getByLabel("Synthetic Assistant message").focus();const focus=await page.evaluate(()=>({focused:document.activeElement?.getAttribute("aria-label"),outline:getComputedStyle(document.activeElement).outlineStyle}));assert.equal(focus.focused,"Synthetic Assistant message");assert.notEqual(focus.outline,"none");console.log("PASS keyboard focus outline",focus);
 // Actual Studio editor interaction with the existing local-only auth fixture.
 await ctx.clearCookies();jar.clear();const editorClient=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>Array.from(jar).map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(x=>jar.set(x.name,x.value))}});assert.ok((await editorClient.auth.signInWithPassword({email:"editor@studio.invalid",password:"local-only-synthetic"})).data.session);await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base})));
 await page.setViewportSize({width:1440,height:900});await page.goto(base+"/admin/brain-studio",{waitUntil:"domcontentloaded"});await page.getByText("Meet your knowledge base.",{exact:true}).first().waitFor();
 await page.getByRole("button",{name:/Add symptom/}).first().click();const dialog=page.getByRole("dialog");await dialog.waitFor();
 const code="rc-browser-fixture";
 await dialog.getByLabel(/Stable code/).fill(code);await dialog.getByLabel(/^English name/).fill("Browser fixture signal");
 await dialog.getByLabel(/^Bangla name/).fill("ব্রাউজার নমুনা");
 await dialog.getByLabel(/^English description/).fill("Invented lexical QA only");
 await dialog.getByLabel(/^Bangla description/).fill("পরীক্ষামূলক শব্দ");
 await dialog.getByLabel(/^Category/).fill("Synthetic");
 await dialog.getByLabel(/^Knowledge source/).selectOption({index:1});
 await dialog.getByLabel("English synonyms").fill("browser sample signal");
 await dialog.getByLabel("Bangla synonyms").fill("ব্রাউজার সংকেত");
 await dialog.getByLabel("Banglish expressions").fill("browser nomuna");
 await dialog.getByRole("button",{name:"Save draft",exact:true}).click();await dialog.waitFor({state:"hidden"});console.log("PASS UI atomic concept and 3 alias tags");
 // Refresh from persistent DB, inspect record.
 await page.reload({waitUntil:"domcontentloaded"});await page.getByRole("navigation",{name:"Brain Studio sections"}).getByRole("button",{name:"Symptom Library",exact:true}).click();
 const search=page.getByPlaceholder(/Search/).last();await search.fill(code);await page.getByText("Browser fixture signal",{exact:true}).first().waitFor();console.log("PASS UI persistence after refresh");
 await shot("studio-desktop");

}catch(e){console.error("BROWSER INCOMPLETE",e.message);process.exitCode=1;}
finally{await writeFile(resolve(dir,"results.json"),JSON.stringify(evidence,null,2));await browser.close();}
