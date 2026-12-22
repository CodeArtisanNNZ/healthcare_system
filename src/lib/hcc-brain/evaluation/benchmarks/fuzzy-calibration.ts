import { editSimilarity, trigramSimilarity } from "../../search/fuzzy-matcher";

/** Independent calibration pairs: never added to the knowledge dictionary or the held-out evaluation set.
 * Positives are lexical typos, negatives are ordinary/other words, not medical claims. */
export const calibrationPairs: readonly {query:string;target:string;match:boolean}[]=[
 {query:"headach",target:"headache",match:true},{query:"hedache",target:"headache",match:true},
 {query:"fevr",target:"fever",match:true},{query:"matha betah",target:"matha betha",match:true},
 {query:"kasii",target:"kashi",match:true},{query:"sneeizng",target:"sneezing",match:true},
 {query:"vomting",target:"vomiting",match:true},{query:"chset pain",target:"chest pain",match:true},
 {query:"neeck pain",target:"neck pain",match:true},{query:"bomi bhaab",target:"bomi bhab",match:true},
 {query:"মাথাব্যথ",target:"মাথাব্যথা",match:true},{query:"চোখে ব্যাথা",target:"চোখে ব্যথা",match:true},
 {query:"কাশী",target:"কাশি",match:true},{query:"গলা বেথা",target:"গলা ব্যথা",match:true},
 {query:"ডুর্বলতা",target:"দুর্বলতা",match:true},{query:"pith batha",target:"pith betha",match:true},
 {query:"brethlessness",target:"breathlessness",match:true},{query:"dry couhg",target:"dry cough",match:true},
 {query:"ever",target:"fever",match:false},{query:"lever",target:"fever",match:false},
 {query:"feverfew",target:"fever",match:false},{query:"coach",target:"cough",match:false},
 {query:"cash",target:"kashi",match:false},{query:"early",target:"earache",match:false},
 {query:"matha boi",target:"matha betha",match:false},{query:"bomi baba",target:"bomi bhab",match:false},
 {query:"headphone",target:"headache",match:false},{query:"hot water",target:"watery eyes",match:false},
 {query:"চোখের বই",target:"চোখে ব্যথা",match:false},{query:"হাত",target:"হাঁটু",match:false},
 {query:"গলা গান",target:"গলা ব্যথা",match:false},{query:"মাথায় বই",target:"মাথাব্যথা",match:false},
 {query:"skin color",target:"skin rash",match:false},{query:"jar",target:"jor",match:false},
 {query:"cat",target:"kashi",match:false},{query:"cheer",target:"chills",match:false},
];
export function calibrate(rounds=1000) {
 const algorithms={levenshtein:(a:string,b:string)=>editSimilarity(a,b),damerauOSA:(a:string,b:string)=>editSimilarity(a,b,true),trigram:trigramSimilarity};
 const output=[];
 for(const [name,similarity] of Object.entries(algorithms)){
  const scores=calibrationPairs.map(x=>similarity(x.query,x.target));
  const start=performance.now();
  let checksum=0;for(let r=0;r<rounds;r++)for(const x of calibrationPairs)checksum+=similarity(x.query,x.target);
  const ms=performance.now()-start;
  for(const threshold of [.65,.70,.75,.78,.80,.85,.90]){
   let tp=0,fp=0,fn=0,tn=0;
   for(let i=0;i<scores.length;i++){const hit=scores[i]>=threshold,expected=calibrationPairs[i].match;if(hit&&expected)tp++;else if(hit)fp++;else if(expected)fn++;else tn++;}
   output.push({name,threshold,tp,fp,fn,tn,f1:(2*tp)/(2*tp+fp+fn),msPerPair:ms/(rounds*calibrationPairs.length),checksum});
  }
 }
 return output;
}
