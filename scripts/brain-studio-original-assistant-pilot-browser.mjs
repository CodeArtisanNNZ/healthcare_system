import {createRequire} from "node:module";
import {createServerClient} from "@supabase/ssr";
import assert from "node:assert/strict";
import {mkdir,writeFile} from "node:fs/promises";
import {resolve} from "node:path";
const base=process.env.HCC_STUDIO_DEMO_URL??"http://127.0.0.1:3105",auth=process.env.HCC_STUDIO_DEMO_AUTH??"http://127.0.0.1:54421";
if(process.env.NODE_ENV==="production"||![base,auth].every(x=>new URL(x).hostname==="127.0.0.1"))throw Error("Loopback synthetic fixture only");
const {chromium}=createRequire(process.env.HCC_STUDIO_PLAYWRIGHT_REQUIRE??import.meta.url)("playwright");
const fixture=process.env.HCC_STUDIO_CHROMIUM_PACKAGE?(await import(process.env.HCC_STUDIO_CHROMIUM_PACKAGE)).default:null;
const browser=await chromium.launch({headless:true,...(fixture?{executablePath:await fixture.executablePath()}:{}),args:[...(fixture?.args??[]).filter(x=>!["--disable-web-security","--allow-running-insecure-content"].includes(x)),"--no-sandbox","--disable-dev-shm-usage","--single-process","--no-zygote"]});
const dir=resolve(process.env.HCC_STUDIO_SCREENSHOTS??"/tmp/hcc-original-assistant-pilot");await mkdir(dir,{recursive:true});
const jar=new Map();const client=createServerClient(auth,"local-fixture-key",{cookies:{getAll:()=>Array.from(jar).map(([name,value])=>({name,value})),setAll:xs=>xs.forEach(x=>jar.set(x.name,x.value))}});
assert.ok((await client.auth.signInWithPassword({email:"viewer@studio.invalid",password:"local-only-synthetic"})).data.session);
const ctx=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,reducedMotion:"reduce"});await ctx.addCookies([...jar].map(([name,value])=>({name,value,url:base})));
const page=await ctx.newPage();page.setDefaultTimeout(60000);
const routes=[];page.on("request",req=>{const p=new URL(req.url()).pathname;if(p.startsWith("/api/"))routes.push(p);});
try{
 await page.goto(base+"/admin/brain-studio/assistant-pilot",{waitUntil:"domcontentloaded"});
 await page.getByRole("heading",{name:"Which invented expression would you like to test?"}).waitFor();
 const textarea=page.getByPlaceholder("Enter an invented synthetic expression...");
 await page.waitForTimeout(2500);await textarea.fill("I have a headache.");assert.equal(await page.getByRole("button",{name:"Send message"}).isEnabled(),false);
 await page.getByRole("checkbox",{name:"I confirm this is invented synthetic test input."}).check();await textarea.fill("I have a headache. ");await page.getByRole("button",{name:"Send message"}).click();
 await page.getByText("Lexical recognition",{exact:true}).first().waitFor();await page.getByRole("heading",{name:"headache",exact:true}).first().waitFor();
 await textarea.fill("আমার মাথা ব্যথা।");await page.getByRole("button",{name:"Send message"}).click();await page.getByText("Lexical recognition",{exact:true}).nth(1).waitFor();
 await textarea.fill("Amar jor nai.");await page.getByRole("button",{name:"Send message"}).click();await page.getByText("Lexical recognition",{exact:true}).nth(2).waitFor();
 assert.ok(routes.filter(x=>x==="/api/brain/analyze").length>=3);assert.ok(!routes.includes("/api/assistant"));
 assert.ok(await page.getByText("Clinical evaluation: not performed. Recommendations not permitted.").first().isVisible());
 console.log("PASS actual existing HealthcareAssistant admin mode, consent, EN BN Banglish requests, no patient API fallback");
 for(const [name,w,h] of [["desktop",1440,900],["phone",390,844]]){await page.setViewportSize({width:w,height:h});const d=await page.evaluate(()=>({width:document.documentElement.scrollWidth,viewport:innerWidth}));console.log("VIEWPORT",name,d);const cdp=await ctx.newCDPSession(page);try{const out=await Promise.race([cdp.send("Page.captureScreenshot",{format:"png",fromSurface:true}),new Promise((_,reject)=>setTimeout(()=>reject(Error("capture timeout")),15000))]);await writeFile(resolve(dir,name+".png"),Buffer.from(out.data,"base64"));console.log("CAPTURED",name);}catch(e){console.log("CAPTURE FAILED",name,e.message);}finally{await cdp.detach().catch(()=>{});}}
}catch(e){console.error("BROWSER INCOMPLETE",e.message);process.exitCode=1;}finally{await browser.close();}
