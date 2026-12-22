import {randomUUID} from "node:crypto";
import {z} from "zod";
import {bundledSeedInfo,getBundledLexicalCatalog} from "./bundled-seed";
import {selectionLimit,type LexicalOption} from "./selection-search";
export const selectionInputSchema=z.object({
 mode:z.literal("selection"),selectedIds:z.array(z.string().uuid()).min(1).max(selectionLimit),
 needsClarification:z.boolean(),synthetic:z.literal(true)
}).strict().refine(x=>new Set(x.selectedIds).size===x.selectedIds.length,"Duplicate selection");
const catalog=getBundledLexicalCatalog();
const byId=new Map(catalog.map(row=>[row.id,row]));
/** Only lexical labels/aliases; the full knowledge snapshot is not serialized. */
export function getPickerOptions():LexicalOption[]{
 return catalog.map(row=>({id:row.id,en:row.name_en,bn:row.name_bn,aliases:[...new Set(row.aliases.map(a=>a.expression))]}));
}
export function resolveSelection(input:unknown){
 const parsed=selectionInputSchema.parse(input);
 const selected=parsed.selectedIds.map(id=>{const row=byId.get(id);if(!row)throw new RangeError("Unknown lexical option");return {id:row.id,en:row.name_en,bn:row.name_bn};});
 return {mode:"selection" as const,requestId:randomUUID(),status:parsed.needsClarification?"clarification" as const:"selected" as const,
  selected,needsClarification:parsed.needsClarification,clinicalEvaluation:"not_performed" as const,recommendationsPermitted:false as const,knowledge:bundledSeedInfo};
}
