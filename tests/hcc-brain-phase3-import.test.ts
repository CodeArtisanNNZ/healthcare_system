import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { developmentVocabulary } from '../src/lib/hcc-brain/knowledge/database/development-vocabulary';
import { dryRunKnowledge, dryRunStoredKnowledge, exportKnowledge, exportStoredKnowledge, importDraftKnowledge, summarizeDryRun } from '../src/lib/hcc-brain/knowledge/database/import-export';
const data = developmentVocabulary();
const encoded = () => exportKnowledge(data,'json');
const versionId='10000000-0000-4000-8000-000000000001';

test('original vocabulary has 65 stable concepts, 325 aliases, no clinical content',()=>{
  assert.equal(data.symptoms.length,65);
  assert.equal(data.aliases.length,325);
  assert.equal(data.knowledge_sources.length,1);
  assert.equal(data.knowledge_sources[0].verification_status,'unreviewed');
  assert.equal(data.clinical_rules.length,0);
  assert.equal(data.specialty_mappings.length,0);
  assert.deepEqual(data,developmentVocabulary());
  assert.deepEqual(Object.fromEntries(['en','bn','banglish'].map(k=>[k,data.aliases.filter(a=>a.locale===k).length])),{en:130,bn:65,banglish:130});
});
test('JSON and CSV validated round trip, count records accurately',()=>{
  for(const format of ['json','csv'] as const){
    const result=dryRunKnowledge(exportKnowledge(data,format),format);
    assert.equal(result.valid,true,JSON.stringify(result.errors));
    assert.deepEqual(result.bundle,data);
    assert.equal(summarizeDryRun(result,true).importedRecords,391);
  }
});
test('reject malformed input, foreign entities and unsafe clinician approval',()=>{
  assert.equal(dryRunKnowledge('a,b\n1,2','csv').valid,false);
  const other={...data,patients:[{name:'unwanted'}]};
  assert.equal(dryRunKnowledge(JSON.stringify(other),'json').valid,false);
  const forged=structuredClone(data); (forged.knowledge_sources[0] as any).verification_status='verified';
  assert.equal(dryRunKnowledge(JSON.stringify(forged),'json').valid,false);
});
test('duplicate alias, missing source and invalid normalization blocked, conflict is reported not erased',()=>{
  const other=structuredClone(data);
  other.aliases.push({...other.aliases[0],id:'a0000000-0000-4000-8000-000000000001',symptom_id:other.symptoms[1].id});
  const report=dryRunKnowledge(JSON.stringify(other),'json');
  assert.equal(report.valid,true); assert.equal(report.conflicts.length,1);
  other.aliases.push({...other.aliases[0]});
  other.symptoms[0].source_id='a0000000-0000-4000-8000-000000000002';
  other.aliases[0].normalized_expression='bad';
  const bad=dryRunKnowledge(JSON.stringify(other),'json');
  assert.equal(bad.valid,false); for(const code of ['duplicate-id','missing-source','normalization']) assert.ok(bad.errors.some(e=>e.code===code),code);
});
test('isolated PostgreSQL import/export and rollback using actual migration (editor role)',async()=>{
  const db=new PGlite();
  try {
    await db.exec("create table public.specialties(id uuid primary key); create table public.medicines(id uuid primary key); insert into public.specialties values('a0000000-0000-4000-8000-000000000021');");
    await db.exec(await readFile('supabase/migrations/20261222230000_hcc_brain_knowledge_foundation.sql','utf8'));
    await db.exec("set role brain_editor");
    await db.query("insert into brain.knowledge_versions(id,scope) values($1,'development')",[versionId]);
    const reference=structuredClone(data);
    reference.specialty_mappings.push({id:'a0000000-0000-4000-8000-000000000022',symptom_id:reference.symptoms[0].id,specialty_id:'a0000000-0000-4000-8000-000000000021',source_id:reference.knowledge_sources[0].id,review_status:'draft'});
    assert.equal((await dryRunStoredKnowledge(db,JSON.stringify(reference),'json')).valid,true);
    reference.specialty_mappings[0].specialty_id='a0000000-0000-4000-8000-000000000099';
    assert.equal((await dryRunStoredKnowledge(db,JSON.stringify(reference),'json')).valid,false);
    assert.equal((await db.query<{n:number}>('select count(*)::int n from brain.symptoms')).rows[0].n,0);
    const imported=await importDraftKnowledge(db,versionId,encoded(),'json');
    assert.equal(imported.imported,true);
    assert.equal((await db.query<{n:number}>('select count(*)::int n from brain.symptoms')).rows[0].n,65);
    const snapshot=JSON.parse(await exportStoredKnowledge(db,versionId,'json'));
    assert.equal(snapshot.version.status,'draft');
    assert.equal(snapshot.records.aliases.length,325);
    assert.equal(dryRunKnowledge(JSON.stringify(snapshot),'json').valid,true);
    const csv=await exportStoredKnowledge(db,versionId,'csv');
    assert.equal(dryRunKnowledge(csv,'csv').valid,true);
    const candidate=structuredClone(data);
    candidate.knowledge_sources[0].id='a0000000-0000-4000-8000-000000000011';
    candidate.knowledge_sources[0].code='new-source';
    for(const s of candidate.symptoms) s.source_id=candidate.knowledge_sources[0].id;
    for(const a of candidate.aliases) a.source_id=candidate.knowledge_sources[0].id;
    // First source insert succeeds then concept duplicate fails; whole transaction must roll back.
    await assert.rejects(importDraftKnowledge(db,versionId,JSON.stringify(candidate),'json'));
    assert.equal((await db.query<{n:number}>("select count(*)::int n from brain.knowledge_sources where code='new-source'")).rows[0].n,0);
  } finally { await db.close(); }
});
