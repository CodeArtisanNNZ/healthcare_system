"use client";
import {useState} from "react";
import {createAuthClient} from "@neon/auth/next";
import styles from "./hosted-pilot.module.css";
export function HostedPilotLogin(){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function signIn(){
  setBusy(true);setError("");
  try{const auth=createAuthClient();const result=await auth.signIn.social({provider:"google",callbackURL:window.location.origin+"/brain-pilot"});if(result.error)throw Error("Google sign-in could not be started.");}
  catch{setError("Google sign-in is unavailable. Verify the authorized identity configuration and retry.");setBusy(false);}
 }
 return <section className={styles.login}><span className={styles.eyebrow}>Private development workspace</span><h1>HCC Brain owner pilot</h1><p>Use your authorized Google identity. This is a separate, isolated synthetic vocabulary workspace; HCCBD patient accounts and clinical systems are not involved.</p><button className={styles.primary} type="button" disabled={busy} onClick={()=>void signIn()}>{busy?"Starting Google sign-in…":"Continue with Google"}</button><button type="button" disabled={busy} onClick={async()=>{setBusy(true);try{const result=await createAuthClient().signOut();if(result.error)throw Error();window.location.assign("/brain-pilot");}catch{setError("Unable to sign out. Please retry.");setBusy(false);}}}>Sign out of existing pilot session</button>{error&&<p className={styles.error} role="alert">{error}</p>}</section>;
}
export function HostedPilotSignOut(){
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 async function signOut(){setBusy(true);setError("");try{const result=await createAuthClient().signOut();if(result.error)throw Error();window.location.assign("/brain-pilot");}catch{setError("Unable to sign out; retry.");setBusy(false);}}
 return <div><button type="button" disabled={busy} onClick={()=>void signOut()}>{busy?"Signing out…":"Sign out"}</button>{error&&<small role="alert">{error}</small>}</div>;
}
