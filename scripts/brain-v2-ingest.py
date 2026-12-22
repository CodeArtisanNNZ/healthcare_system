"""Consolidate original candidate rows before build. No medical rules or patient data."""
import json, pathlib, unicodedata, re, collections, subprocess
root=pathlib.Path('docs/hcc-brain/v2-sources')
core=json.loads(subprocess.check_output(['node','--import','tsx','-e',"const {trainingVocabulary}=require('./src/lib/hcc-brain/knowledge/database/training-vocabulary.ts'); console.log(JSON.stringify(trainingVocabulary().symptoms.map(s=>[s.code,s.name_en,s.name_bn])))"],text=True))
def clean(s):
 return ' '.join(unicodedata.normalize('NFC',s).replace('\u200c','').replace('\u200d','').replace('-',' ').replace('–',' ').strip().split())
def norm(s):return clean(s).casefold()
# Explicit editorial consolidations only. No interpretation of medical cause.
merge={
 'whistling-breath':'wheezing','voice-loss':'loss-of-voice','yellow-skin':'skin-yellowing',
 'night-sweats':'night-sweating','pallor':'skin-pallor','mottled-skin':'skin-mottling','delayed-wound-healing':'slow-healing-wound',
 'pitting-swelling':'skin-indent-after-pressure','skin-light-patches':'white-skin-patches',
 'groin-skin-lumps':'groin-lump','neck-skin-lumps':'neck-lump','groin-bulge':'groin-lump',
 'head-tremor':'head-shaking','sudden-muscle-jerks':'jerking-movements','slowed-movements':'slow-movement','slower-than-usual-movements':'slow-movement',
 'shuffling-walk':'shuffling-steps','shuffling-walking':'shuffling-steps','short-stepped-walking':'shuffling-steps',
 'difficulty-sensing-temperature':'reduced-temperature-sensation','difficulty-coordinating-hands':'poor-finger-coordination',
 'difficulty-recognizing-objects':'object-recognition-difficulty','difficulty-recognizing-faces':'person-recognition-difficulty',
 'disorientation-to-place':'place-disorientation','mental-slowness':'slowed-thinking','difficulty-planning-familiar-tasks':'difficulty-planning',
 'difficulty-following-sequence':'difficulty-following-instructions','self-reported-hearing-voices':'hearing-voices-without-source',
 'frequent-throat-clearing':'throat-clearing','food-sticking-in-throat':'food-stuck-sensation','excessive-saliva':'excess-salivation',
 'jaw-clicking':'joint-clicking','jaw-locking':'joint-locking',
 'repeated-night-waking':'frequent-awakenings','early-morning-waking':'early-morning-awakening','excessive-sleep-duration':'increased-sleep-duration',
 'observed-breath-pauses-sleep':'breathing-pauses-during-sleep','waking-with-gasp':'waking-breathless',
 'sweating-during-sleep':'night-sweating','difficulty-standing-from-chair':'difficulty-standing',
 'slowed-walking':'slow-movement','difficulty-climbing-stairs':'difficulty-climbing-stairs',
 'reduced-exercise-tolerance':'exercise-intolerance','difficulty-standing-from-floor':'difficulty-standing',
 'self-reported-hot-flashes':'hot-flashes','pain-during-intercourse':'painful-sexual-intercourse',
 'bleeding-after-intercourse':'vaginal-bleeding-after-intercourse','changed-vaginal-discharge-odor':'vaginal-discharge-odor',
 'blood-stained-vaginal-discharge':'bloody-vaginal-discharge',
 'hair-shedding':'hair-shedding','visible-abdominal-distension':'bloating',
}
# Some specific distinctions were retained rather than merging with broad labels:
# jaw vs general joint, and standing from floor/chair are distinct functions.
for x in ['jaw-clicking','jaw-locking','difficulty-standing-from-floor','difficulty-standing-from-chair','visible-abdominal-distension','skin-light-patches','groin-bulge','slowed-walking','short-stepped-walking','waking-with-gasp','difficulty-coordinating-hands','difficulty-recognizing-faces']:
 merge.pop(x,None)
files=['head','trunk','skin-limbs','function','reproductive','lab']
raw=[]
reject=[]
for shard in files:
 for lineno,line in enumerate((root/f'brain-v2-{shard}.tsv').read_text().splitlines(),1):
  parts=line.split('|') if '|' in line else line.split('\t')
  if len(parts)!=6:reject.append([shard,lineno,'invalid fields']);continue
  code,en,bn,bl,system,cat=map(clean,parts)
  # Codes must retain original hyphens.
  code=parts[0].strip()
  cat=parts[5].strip()
  cat={'symptom':'subjective-symptom','finding':'observable-finding'}.get(cat,cat)
  if cat not in ('subjective-symptom','observable-finding','reported-test-finding'):reject.append([shard,code,'unknown category']);continue
  if not re.fullmatch('[a-z][a-z0-9-]{0,79}',code):reject.append([shard,code,'invalid code']);continue
  if any(not s or len(s)>120 or len(s.split())>8 or any(not(c==' ' or unicodedata.category(c)[0] in 'LM') for c in s) for s in [en,bn,bl]):
   reject.append([shard,code,'expression length, punctuation, or >8 words']);continue
  if not any('\u0980'<=c<='\u09ff' for c in bn):
   reject.append([shard,code,'Bangla expression not Bangla']);continue
  raw.append([code,en,bn,bl,system,cat,shard])
def resolve(code):
 seen=set()
 while code in merge and merge[code]!=code:
  if code in seen:raise ValueError('merge cycle')
  seen.add(code);code=merge[code]
 return code
allCodes={r[0] for r in raw}|{r[0] for r in core}
new=[];aliases=[];byCode={r[0]:r for r in core};enKeys={norm(r[1]):r[0] for r in core};bnKeys={norm(r[2]):r[0] for r in core}
deferred=[]
for row in raw:
 code,en,bn,bl,system,cat,shard=row
 target=resolve(code)
 if target!=code and target in allCodes:deferred.append((row,target));continue
 target=code if code in byCode else enKeys.get(norm(en))
 if target:
  aliases.append([code,target,en,bn,bl]);continue
 if norm(bn) in bnKeys:
  # Same translated surface with different English may be ambiguous, not a reliable new concept.
  reject.append([shard,code,'duplicate Bangla canonical; needs editor review',bnKeys[norm(bn)]]);continue
 new.append(row[:6]);byCode[code]=row;enKeys[norm(en)]=code;bnKeys[norm(bn)]=code
for row,target in deferred:
 code,en,bn,bl,system,cat,shard=row
 if target not in byCode:
  target=enKeys.get(norm(en)) or bnKeys.get(norm(bn))
 if not target or target not in byCode:
  reject.append([shard,code,'editorial target unavailable']);continue
 if code in byCode and code!=target:reject.append([shard,code,'code conflict']);continue
 aliases.append([code,target,en,bn,bl])
# Additional independently authored natural paraphrases are aliases, never new concepts.
paraphrase_rows=0
for file in sorted(root.glob('*-aliases.tsv')):
 for line in file.read_text().splitlines():
  parts=line.split('|') if '|' in line else line.split('\t')
  if len(parts)!=4:reject.append([file.name,'invalid alias fields']);continue
  code=parts[0].strip();target=resolve(code)
  if target not in byCode:target=code
  en,bn,bl=map(clean,parts[1:])
  if target not in byCode or any(not s or len(s)>120 or len(s.split())>8 or any(not(c==' ' or unicodedata.category(c)[0] in 'LM') for c in s) for s in [en,bn,bl]):
   reject.append([file.name,code,'invalid variant or missing target']);continue
  aliases.append([target,target,en,bn,bl]);paraphrase_rows+=1
out=pathlib.Path('src/lib/hcc-brain/knowledge/database/v2-catalog.ts')
out.write_text('// Original unreviewed authored lexical labels; generated by scripts/brain-v2-ingest.py; no clinical rules.\nexport const v2Catalog = '+json.dumps(new,ensure_ascii=False,indent=1)+' as const;\nexport const v2MergedAliases = '+json.dumps(aliases,ensure_ascii=False,indent=1)+' as const;\n')
pathlib.Path('docs/hcc-brain/v2-consolidation.json').write_text(json.dumps({'authoredRows':len(raw)+len(reject), 'acceptedNew':len(new),'consolidatedRows':len(aliases)-paraphrase_rows,'paraphraseRows':paraphrase_rows,'rejected':reject,'categories':collections.Counter(r[5] for r in new),'systems':collections.Counter(r[4] for r in new),'merges':[(a[0],a[1]) for a in aliases]},ensure_ascii=False,indent=2))
print('raw valid',len(raw),'new distinct',len(new),'merged',len(aliases)-paraphrase_rows,'paraphrases',paraphrase_rows,'reject',len(reject),'total with core',len(new)+len(core))
print('categories',collections.Counter(r[5] for r in new))
print('rejects',reject)
