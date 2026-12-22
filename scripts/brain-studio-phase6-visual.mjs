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
const page=await ctx.newPage();page.setDefaultTimeout(25000);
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
 await ready();const nav=page.getByRole("navigation",{name:"Brain Studio sections"});
 await nav.getByRole("button",{name:"Clinical Rule Builder",exact:true}).click();
 await page.getByText("2 · Declarative draft rule builder",{exact:true}).waitFor();console.log("PASS visual builder rendered");
 await page.getByRole("checkbox",{name:/I confirm inputs/}).check();
 await page.getByLabel("Stable rule ID").fill("fixture-browser-neutral");
 await page.getByLabel("Rule name").fill("Browser neutral fixture");
 await page.locator("form").filter({has:page.getByRole("button",{name:"Save new synthetic rule revision"})}).locator("textarea").first().fill("Original synthetic browser test");
 await page.getByLabel("Unreviewed source reference").selectOption({index:1});
 await page.getByRole("checkbox",{name:"HTTP neutral fixture baseline",exact:true}).check();
 await page.getByRole("button",{name:"Save new synthetic rule revision"}).click();
 await page.getByText("Browser neutral fixture · v1",{exact:true}).waitFor();
 console.log("PASS actual browser saved visual rule");
 await page.getByLabel("Fixture flag",{exact:true}).selectOption("true");
 await page.getByRole("button",{name:"Evaluate synthetic rules"}).click();
 await page.getByText(/Evaluation result:/).waitFor();await page.getByText(/Evaluation result:/).scrollIntoViewIfNeeded();await shot("clinical-evaluation-desktop");
 console.log("PASS actual browser evaluation rendered");await nav.getByRole("button",{name:"Clinical Rule Builder",exact:true}).click();await page.getByText("2 · Declarative draft rule builder",{exact:true}).scrollIntoViewIfNeeded();await shot("clinical-builder-desktop");
}catch(e){console.error("Visual check incomplete:",e.message);process.exitCode=1;}
finally{await writeFile(resolve(target,"visual-results.json"),JSON.stringify(results,null,2));await browser.close();}
