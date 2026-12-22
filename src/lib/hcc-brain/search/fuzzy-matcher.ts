/** Unicode code-point edit distance. Optimal string alignment (restricted Damerau),
 * with one adjacent transposition. Never removes Bengali vowel signs. */
export function editDistance(a:string,b:string,transpose=false):number {
 const x=Array.from(a), y=Array.from(b);
 const m=x.length,n=y.length;
 let older:number[]|undefined, previous=Array.from({length:n+1},(_,i)=>i);
 for(let i=1;i<=m;i++){
  const row=[i];
  for(let j=1;j<=n;j++){
   let v=Math.min(previous[j]+1,row[j-1]+1,previous[j-1]+Number(x[i-1]!==y[j-1]));
   if(transpose&&older&&i>1&&j>1&&x[i-1]===y[j-2]&&x[i-2]===y[j-1]) v=Math.min(v,older[j-2]+1);
   row[j]=v;
  }
  older=previous;previous=row;
 }
 return previous[n];
}
export function editSimilarity(a:string,b:string,transpose=false):number {
 const length=Math.max(Array.from(a).length,Array.from(b).length);
 return length?1-editDistance(a,b,transpose)/length:1;
}
export function trigramSimilarity(a:string,b:string):number {
 const grams=(s:string)=>{const c=Array.from("^"+s+"$"), set=new Set<string>();for(let i=0;i+2<c.length;i++)set.add(c.slice(i,i+3).join(""));return set;};
 const x=grams(a),y=grams(b);let common=0;for(const g of x)if(y.has(g))common++;
 return x.size+y.size?2*common/(x.size+y.size):Number(a===b);
}

