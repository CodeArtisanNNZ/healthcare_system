/** Development-only vocabulary variants, not clinically or independently reviewed.
 * No phonetic global rewriting; each entire phrase targets an exact existing alias. */
export interface TransliterationRule { expression:string; targetExpression:string; symptomId?:string }
export const developmentTransliterations: readonly TransliterationRule[] = Object.freeze([
 {expression:"matha batha",targetExpression:"matha betha"},
 {expression:"mathay betha",targetExpression:"matha betha"},
 {expression:"kaashi",targetExpression:"kashi"},
 {expression:"jhor",targetExpression:"jor"},
] satisfies TransliterationRule[]);

