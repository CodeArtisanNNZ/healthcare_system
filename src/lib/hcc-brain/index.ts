// Development foundation only. Intentionally not imported by the application UI/API.
export { BrainEngine, type BrainDependencies, type ProcessingAudience } from "./core/brain-engine";
export { brainInputSchema, type BrainInput } from "./contracts/input";
export { brainOutputSchema, type BrainOutput } from "./contracts/output";
export { symptomMatchSchema, type SymptomMatch } from "./contracts/symptom";
export { clinicalRuleSchema, type ClinicalRule } from "./contracts/clinical-rule";
export type { KnowledgeProvider, KnowledgeVersion, KnowledgeSnapshot } from "./contracts/knowledge-provider";
export { parseBrainConfig, brainConfigFromEnvironment, type BrainConfig } from "./config/config";
export { BrainError, type ErrorCategory } from "./errors/brain-error";
