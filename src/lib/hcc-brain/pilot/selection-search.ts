/** Client-safe lexical projection, no clinical metadata or private information. */
export type LexicalOption={id:string;en:string;bn:string;aliases:readonly string[]};
export const selectionLimit=10;
export const suggestionLimit=12;
export const normalizePicker=(value:string)=>value.normalize("NFKC").toLowerCase().trim().replace(/\s+/gu," ");
export function indexPicker(options:readonly LexicalOption[]){
 return options.map(option=>({option,labels:[option.en,option.bn,...option.aliases].map(normalizePicker)}));
}
export function searchPicker(index:ReturnType<typeof indexPicker>,query:string,selected:readonly string[]){
 const q=normalizePicker(query.slice(0,120));const exclude=new Set(selected);
 const compact=(value:string)=>value.replace(/\s+/gu,"");
 const bangla=/[\u0980-\u09ff]/u.test(q);
 const ranked=index.filter(row=>!exclude.has(row.option.id)).map(row=>{
  let rank=q?0:1;
  for(const label of row.labels){if(label===q)rank=Math.max(rank,4);else if(label.startsWith(q))rank=Math.max(rank,3);else if(label.includes(q))rank=Math.max(rank,2);else if(bangla&&compact(label).includes(compact(q)))rank=Math.max(rank,compact(label)===compact(q)?4:2);}
  return {...row,rank};
 }).filter(row=>row.rank>0);
 return ranked.sort((a,b)=>b.rank-a.rank||a.option.en.localeCompare(b.option.en)).slice(0,suggestionLimit).map(row=>row.option);
}
