/** Offline, authenticated PGlite backup/recovery for isolated synthetic stores only. */
import {PGlite} from "@electric-sql/pglite";
import {createHash,createHmac,timingSafeEqual} from "node:crypto";
import {mkdir,readFile,writeFile,lstat} from "node:fs/promises";
import {resolve,isAbsolute,join} from "node:path";
import {z} from "zod";
export type BackupKind="studio"|"staging";
const format="hcc-brain-local-pglite-gzip-v1";
const manifestSchema=z.object({format:z.literal(format),kind:z.enum(["studio","staging"]),createdAt:z.string().datetime(),databaseVersion:z.string().min(1).max(400),bytes:z.number().int().positive().max(100*1024*1024),digest:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
const envelopeSchema=z.object({manifest:manifestSchema,authentication:z.string().regex(/^[a-f0-9]{64}$/)}).strict();
export type LocalBackup={manifest:z.infer<typeof manifestSchema>;authentication:string;data:Blob};
const check=()=>{if(process.env.NODE_ENV==="production")throw Error("Isolated recovery disabled");};
const keyCheck=(key:Uint8Array)=>{if(!(key instanceof Uint8Array)||key.byteLength!==32)throw Error("32-byte offline recovery key required");return key;};
const digest=(bytes:Uint8Array)=>createHash("sha256").update(bytes).digest("hex");
const mac=(manifest:z.infer<typeof manifestSchema>,key:Uint8Array)=>createHmac("sha256",keyCheck(key)).update(JSON.stringify([manifest.format,manifest.kind,manifest.createdAt,manifest.databaseVersion,manifest.bytes,manifest.digest])).digest("hex");
const equal=(a:string,b:string)=>timingSafeEqual(Buffer.from(a,"hex"),Buffer.from(b,"hex"));
function localPath(path:string){if(!isAbsolute(path)||resolve(path)==="/")throw Error("Explicit local directory required");return resolve(path);}
const marker=(kind:BackupKind)=>kind==="studio"?"brain_studio_local.workspace":"brain_staging_local.principals";
async function requireMarker(db:PGlite,kind:BackupKind){
 const rows=(await db.query<{present:boolean;other:boolean}>("select to_regclass($1) is not null as present,to_regclass($2) is not null as other",[marker(kind),marker(kind==="studio"?"staging":"studio")])).rows;
 if(rows[0]?.present!==true||rows[0]?.other!==false)throw Error("Backup store type mismatch");
}
export async function makeLocalBackup(db:PGlite,kind:BackupKind,key:Uint8Array):Promise<LocalBackup>{
 check();keyCheck(key);await requireMarker(db,kind);
 const databaseVersion=(await db.query<{version:string}>("select version()")).rows[0]?.version;
 const data=await db.dumpDataDir("gzip");if(data.size>100*1024*1024)throw Error("Backup size exceeds local limit");
 const bytes=new Uint8Array(await data.arrayBuffer());
 const manifest=manifestSchema.parse({format,kind,createdAt:new Date().toISOString(),databaseVersion,bytes:bytes.byteLength,digest:digest(bytes)});
 return {manifest,authentication:mac(manifest,key),data};
}
async function verifyBackup(backup:LocalBackup,key:Uint8Array,expectedKind?:BackupKind){
 check();const {manifest,authentication}=envelopeSchema.parse({manifest:backup.manifest,authentication:backup.authentication});
 if(expectedKind&&manifest.kind!==expectedKind)throw Error("Wrong backup store kind");
 if(!(backup.data instanceof Blob)||backup.data.size!==manifest.bytes)throw Error("Backup size mismatch");
 if(!equal(authentication,mac(manifest,key)))throw Error("Backup authentication failed");
 if(!equal(digest(new Uint8Array(await backup.data.arrayBuffer())),manifest.digest))throw Error("Backup digest mismatch");
 return manifest;
}
/** Optional offline persistence: new directory/files only, owner-only permissions. */
export async function writeLocalBackup(directory:string,backup:LocalBackup,key:Uint8Array){
 await verifyBackup(backup,key);const path=localPath(directory);
 await mkdir(path,{mode:0o700});
 await writeFile(join(path,"manifest.json"),JSON.stringify({manifest:backup.manifest,authentication:backup.authentication},null,2),{flag:"wx",mode:0o600});
 await writeFile(join(path,"db.tar.gz"),new Uint8Array(await backup.data.arrayBuffer()),{flag:"wx",mode:0o600});
}
export async function readLocalBackup(directory:string,key:Uint8Array):Promise<LocalBackup>{
 check();const path=localPath(directory),metadataPath=join(path,"manifest.json"),dataPath=join(path,"db.tar.gz");
 const [metaStat,dataStat]=await Promise.all([lstat(metadataPath),lstat(dataPath)]);
 if(!metaStat.isFile()||!dataStat.isFile()||metaStat.size>10_000||dataStat.size>100*1024*1024)throw Error("Invalid local backup files");
 const raw=envelopeSchema.parse(JSON.parse(await readFile(metadataPath,"utf8")));
 const data=new Blob([new Uint8Array(await readFile(dataPath))]);const backup={...raw,data};
 await verifyBackup(backup,key);return backup;
}
/** Restore an authenticated local backup into an entirely new directory.
 * Never overwrite or merge into the live/active data directory. No HTTP upload endpoint.
 * The operator must keep the source DB paused/closed for a coordinated two-store backup. */
export async function restoreLocalBackup(args:{backup:LocalBackup;key:Uint8Array;targetDirectory:string;expectedKind:BackupKind}){
 const manifest=await verifyBackup(args.backup,args.key,args.expectedKind);
 const target=localPath(args.targetDirectory);
 await mkdir(target,{mode:0o700}); // fails if ANY existing file or directory
 const db=new PGlite({dataDir:target,loadDataDir:args.backup.data});
 try{
  await requireMarker(db,args.expectedKind);
  const current=(await db.query<{version:string}>("select version()")).rows[0]?.version;
  if(current!==manifest.databaseVersion)throw Error("Database version mismatch");
 }finally{await db.close();}
 return {restored:true as const,kind:manifest.kind,digest:manifest.digest,bytes:manifest.bytes};
}

