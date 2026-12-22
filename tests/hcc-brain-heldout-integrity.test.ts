import {test} from 'node:test';
import assert from 'node:assert/strict';
import {heldoutCases} from '../src/lib/hcc-brain/evaluation/datasets/heldout';
import {developmentVocabulary} from '../src/lib/hcc-brain/knowledge/database/development-vocabulary';

test('Phase 4 held-out dataset has stable unique phrases/IDs, valid independent labels and requested coverage',()=>{
  const codes=new Set(developmentVocabulary().symptoms.map(s=>s.code));
  const cases=heldoutCases;
  assert.ok(cases.length>=500);
  assert.equal(new Set(cases.map(c=>c.id)).size,cases.length);
  assert.equal(new Set(cases.map(c=>c.text)).size,cases.length);
  for(const c of cases){
    assert.ok(c.text.trim().length>0,c.id);
    for(const m of c.expectedMentions){
      assert.ok(codes.has(m.code),c.id+':'+m.code);
      assert.ok(['present','absent','uncertain'].includes(m.assertion));
      assert.ok(['current','historical','resolved','recurring','hypothetical','uncertain'].includes(m.temporal));
      assert.ok(['self','other','unknown'].includes(m.subject));
      if(m.duration){assert.ok(Number.isFinite(m.duration.value)&&m.duration.value>0);assert.ok(['second','minute','hour','day','week','month','year'].includes(m.duration.unit));}
    }
    for(const alt of c.ambiguityAlternatives??[]) for(const code of alt) assert.ok(codes.has(code),c.id+':'+code);
    if(c.category==='negative') assert.equal(c.expectedMentions.length,0);
    if(c.unknown) assert.equal(c.expectedMentions.length,0);
  }
  for(const [lang,min] of Object.entries({en:80,bn:80,banglish:80,mixed:60})) assert.ok(cases.filter(c=>c.language===lang).length>=min,lang);
  for(const [category,min] of Object.entries({typo:50,negation:40,temporal:30,multiple:30,ambiguity:25,subject:25,negative:30})) assert.ok(cases.filter(c=>c.category===category).length>=min,category);
});
