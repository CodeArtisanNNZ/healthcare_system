import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const id=(n:number)=>'c3000000-0000-4000-8000-'+n.toString().padStart(12,'0');
const A=id(1), B=id(2), C=id(3), source=id(10), symptom=id(20), other=id(21), specialty=id(100), medicine=id(101);
const digest='1'.repeat(64);
test('isolated PostgreSQL knowledge governance', async t=>{
 const db=new PGlite();
 const exec=(sql:string)=>db.exec(sql);
 const use=async(login:string,role?:string)=>{await exec('RESET ROLE; SET SESSION AUTHORIZATION '+login+';'+(role?' SET ROLE '+role+';':''));};
 const query=(sql:string,params:unknown[]=[])=>db.query<Record<string,unknown>>(sql,params);
 const count=async(sql:string)=>Number((await query(sql)).rows[0]?.n);
 const addVersion=(v:string, predecessor:string|null=null,scope='development')=>query('INSERT INTO brain.knowledge_versions(id,scope,replaces_version_id) VALUES($1,$2,$3)',[v,scope,predecessor]);
 const addSource=(v:string)=>query("INSERT INTO brain.knowledge_sources(version_id,id,code,title,license) VALUES($1,$2,'lexical','Unreviewed original examples','original')",[v,source]);
 const addSymptom=(v:string,s:string,code:string)=>query("INSERT INTO brain.symptoms(version_id,id,code,name_en,name_bn,category,body_system,source_id) VALUES($1,$2,$3,'Fixture','উদাহরণ','Vocabulary','Unreviewed',$4)",[v,s,code,source]);
 const addAlias=(v:string,i:string,s:string,expression='test')=>query("INSERT INTO brain.aliases(version_id,id,symptom_id,locale,expression,normalized_expression,kind,source_id) VALUES($1,$2,$3,'en',$4,$4,'synonym',$5)",[v,i,s,expression,source]);
 try{
  // Minimal schema-only directory stubs match existing PKs; no real data or production credentials.
  await exec("CREATE TABLE public.specialties(id uuid PRIMARY KEY); CREATE TABLE public.medicines(id uuid PRIMARY KEY);CREATE ROLE anon;CREATE ROLE authenticated;CREATE ROLE service_role;");
  await query("INSERT INTO public.specialties VALUES($1)",[specialty]); await query("INSERT INTO public.medicines VALUES($1)",[medicine]);
  await exec(await readFile('supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql','utf8'));
  await exec('CREATE ROLE editor_login LOGIN; CREATE ROLE reviewer_login LOGIN; CREATE ROLE publisher_login LOGIN; CREATE ROLE reader_login LOGIN; GRANT brain_editor TO editor_login;GRANT brain_clinician,brain_publisher TO reviewer_login; GRANT brain_publisher TO publisher_login;GRANT brain_reader TO reader_login;');
  await t.test('web roles lack private schema access',async()=>{
   for(const r of ['anon','authenticated','service_role']){await use(r);await assert.rejects(query('SELECT * FROM brain.knowledge_versions'),/permission denied/);}
  });
  await use('editor_login','brain_editor');
  await t.test('editor creates draft but cannot set status, approve, or publish',async()=>{
   await addVersion(A);await addSource(A);await addSymptom(A,symptom,'concept-one');await addSymptom(A,other,'concept-two');
   await assert.rejects(query("UPDATE brain.knowledge_versions SET status='published' WHERE id=$1",[A]),/permission denied/);
   await assert.rejects(query('SELECT brain.approve_development_version($1,$2,$3)',[A,digest,'test']),/permission denied/);
   await assert.rejects(query('SELECT brain.publish_development_version($1)',[A]),/permission denied/);
  });
  await t.test('alias uniqueness allows cross-concept conflict; derived view lists conflict',async()=>{
   await addAlias(A,id(30),symptom);await addAlias(A,id(31),other);
   await assert.rejects(addAlias(A,id(32),symptom),/duplicate key/);
   assert.equal(await count('SELECT concept_count AS n FROM brain.alias_conflicts'),2);
  });
  await t.test('source and concept foreign keys reject dangling references',async()=>{
   await assert.rejects(addAlias(A,id(33),id(88)),/foreign key/);
   await assert.rejects(query("INSERT INTO brain.symptoms(version_id,id,code,name_en,name_bn,category,body_system,source_id) VALUES($1,$2,'missing-source','Fixture','উদাহরণ','Vocabulary','Unreviewed',$3)",[A,id(90),id(89)]),/foreign key/);
  });
  await t.test('editor can check only existence of directory IDs and FK enforces them',async()=>{
   assert.equal((await query("SELECT brain.directory_reference_exists('specialty',$1) AS present",[specialty])).rows[0]?.present,true);
   assert.equal((await query("SELECT brain.directory_reference_exists('medicine',$1) AS present",[medicine])).rows[0]?.present,true);
   assert.equal((await query("SELECT brain.directory_reference_exists('medicine',$1) AS present",[id(99)])).rows[0]?.present,false);
   await assert.rejects(query('SELECT * FROM public.medicines'),/permission denied/);
   await assert.rejects(query("INSERT INTO brain.medicine_aliases(version_id,id,medicine_id,locale,expression,normalized_expression,source_id) VALUES($1,$2,$3,'en','x','x',$4)",[A,id(70),id(99),source]),/foreign key/);
  });
  await t.test('direct editor cannot spoof clinical review or source verification',async()=>{
   await assert.rejects(query("UPDATE brain.symptoms SET review_status='approved' WHERE version_id=$1",[A]),/clinical approval unavailable/);
   await assert.rejects(query("UPDATE brain.knowledge_sources SET verification_status='verified' WHERE version_id=$1",[A]),/source verification unavailable/);
  });
  await t.test('direct SQL rejects nondeclarative/approved rule definitions and unsafe templates',async()=>{
   const insertRule=(definition:unknown)=>query("INSERT INTO brain.clinical_rules(version_id,id,code,rule_version,source_id,definition) VALUES($1,$2,'reserved',1,$3,$4::jsonb)",[A,id(71),source,JSON.stringify(definition)]);
   await assert.rejects(insertRule({js:'alert(1)'}),/declarative_draft_rule/);
   const rule={id:'reserved',version:1,scope:'synthetic-nonclinical',condition:{op:'NOT',condition:{op:'language-is',value:'en'}},priority:1,expectedContext:'synthetic-development',action:{kind:'record-fixture-marker',markerId:'fixture'},sourceReferences:['test'],reviewStatus:'draft',clinicalReviewer:null,publicationStatus:'draft'};
   await assert.rejects(insertRule({...rule,publicationStatus:'published'}),/declarative_draft_rule/);
   await insertRule(rule);
   await query('DELETE FROM brain.clinical_rules WHERE version_id=$1',[A]);
   await assert.rejects(query("INSERT INTO brain.response_templates(version_id,id,locale,kind,text,source_id) VALUES($1,$2,'en','match','{{unknown}}',$3)",[A,id(72),source]),/recognized_template_variables/);
  });
  await t.test('reader cannot see draft or raw rules',async()=>{
   await use('reader_login','brain_reader');
   assert.equal(await count('SELECT count(*) AS n FROM brain.symptoms'),0);
   await assert.rejects(query('SELECT * FROM brain.clinical_rules'),/permission denied/);
   await assert.rejects(query('SELECT * FROM brain.specialty_mappings'),/permission denied/);
  });
  await t.test('submission freezes draft; review and publisher are different actors',async()=>{
   await use('editor_login','brain_editor');await query('SELECT brain.submit_development_version($1)',[A]);
   await assert.rejects(addAlias(A,id(34),symptom),/immutable|row-level security/);
   await use('reviewer_login','brain_clinician'); await query('SELECT brain.approve_development_version($1,$2,$3)',[A,digest,'Development lexical review only']);
   await use('reviewer_login','brain_publisher'); await assert.rejects(query('SELECT brain.publish_development_version($1)',[A]),/reviewer cannot publish/);
   await use('publisher_login','brain_publisher'); await query('SELECT brain.publish_development_version($1)',[A]);
  });
  await t.test('published snapshot is readable, immutable and audit remembers identities',async()=>{
   await use('reader_login','brain_reader');assert.equal(await count('SELECT count(*) AS n FROM brain.symptoms'),2);
   await use('editor_login','brain_editor');
   assert.equal((await query("UPDATE brain.symptoms SET name_en='changed' WHERE version_id=$1 RETURNING id",[A])).rows.length,0);
   await assert.rejects(addAlias(A,id(35),symptom),/immutable|row-level security/);
   const rows=(await query("SELECT actor,action FROM brain.audit_events WHERE version_id=$1 AND entity='knowledge_versions' ORDER BY created_at",[A])).rows;
   assert.ok(rows.some(x=>x.actor==='reviewer_login'&&x.action==='approve-development'));
   assert.ok(rows.some(x=>x.actor==='publisher_login'&&x.action==='publish-development'));
  });
  await t.test('stable code/ID cross-version and atomic rollback',async()=>{
   await addVersion(B,A);await addSource(B);
   await assert.rejects(addSymptom(B,id(91),'concept-one'),/stable concept code/);
   await assert.rejects(db.transaction(async tx=>{await tx.query("INSERT INTO brain.language_expressions(version_id,id,locale,expression,normalized_expression,kind,source_id) VALUES($1,$2,'en','x','x','word',$3)",[B,id(92),source]);await tx.query("INSERT INTO brain.language_expressions(version_id,id,locale,expression,normalized_expression,kind,source_id) VALUES($1,$2,'xx','x','x','word',$3)",[B,id(93),source]);}),/check constraint/);
   assert.equal(await count("SELECT count(*) AS n FROM brain.language_expressions"),0);
   await addSymptom(B,symptom,'concept-one');await query('SELECT brain.submit_development_version($1)',[B]);
   await use('reviewer_login','brain_clinician');await query('SELECT brain.approve_development_version($1,$2,$3)',[B,digest,'Development lexical review only']);
   await use('publisher_login','brain_publisher');await query('SELECT brain.publish_development_version($1)',[B]);
   await query('SELECT brain.rollback_development_version($1)',[A]);
   assert.equal((await query("SELECT version_id FROM brain.release_pointer WHERE scope='development'")).rows[0]?.version_id,A);
   assert.equal(await count("SELECT count(*) AS n FROM brain.knowledge_versions WHERE status='published'"),2);
   await query('SELECT brain.archive_development_version($1)',[B]);
   await use('reader_login','brain_reader');assert.equal(await count('SELECT count(*) AS n FROM brain.knowledge_versions'),1);
  });
  await t.test('medical guidance may be stored as a draft but blocks development publication',async()=>{
   const D=id(4); await use('editor_login','brain_editor'); await addVersion(D,A); await addSource(D); await addSymptom(D,symptom,'concept-one');
   await query("INSERT INTO brain.response_templates(version_id,id,locale,kind,text,source_id) VALUES($1,$2,'en','medical-guidance','Reserved draft placeholder only',$3)",[D,id(78),source]);
   await query('SELECT brain.submit_development_version($1)',[D]);
   await use('reviewer_login','brain_clinician'); await assert.rejects(query('SELECT brain.approve_development_version($1,$2,$3)',[D,digest,'not an approval']),/medical guidance cannot be published/);
   await query('SELECT brain.reject_development_version($1,$2)',[D,'Draft may not be published']);
   await use('editor_login','brain_editor'); assert.equal((await query('select status from brain.knowledge_versions where id=$1',[D])).rows[0]?.status,'draft');
  });
  await t.test('clinical scope stays ineligible for approval',async()=>{
   await use('editor_login','brain_editor');await addVersion(C,null,'clinical');await addSource(C);await addSymptom(C,symptom,'concept-one');
   await use('reviewer_login','brain_clinician');await assert.rejects(query('SELECT brain.approve_development_version($1,$2,$3)',[C,digest,'not an approval']),/only submitted development versions/);
  });
 }finally{await db.close();}
});
