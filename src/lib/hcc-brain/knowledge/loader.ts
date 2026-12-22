import { z } from "zod";
import { knowledgeContentSchema, knowledgeVersionSchema, type KnowledgeProvider, type KnowledgeSnapshot } from "../contracts/knowledge-provider";
import { BrainError } from "../errors/brain-error";
import { contentHash, deepFreeze } from "../utils/immutable";

/** Verify every received snapshot against its immutable version and explicit development scope. */
export class KnowledgeLoader {
  private readonly fingerprints = new Map<string, string>();
  constructor(private readonly provider: KnowledgeProvider) {}
  async load(id: string, signal: AbortSignal): Promise<KnowledgeSnapshot> {
    try {
      const versions = z.array(knowledgeVersionSchema).max(100).parse(await this.provider.listVersions(signal));
      if (new Set(versions.map(item => item.id)).size !== versions.length) throw new BrainError("knowledge-provider-failure");
      const version = versions.find(item => item.id === id);
      // Approved/published are modeled but deliberately unavailable at Phase 2.
      if (!version || version.provenance !== "synthetic-fixture" || version.status !== "draft") throw new BrainError("knowledge-provider-failure");
      const [symptoms, aliases, dictionaries, rules, specialtyMappings, followUpQuestions, responseTemplates] =
        await Promise.all([
          this.provider.getSymptoms(id, signal), this.provider.getAliases(id, signal),
          this.provider.getDictionaries(id, signal), this.provider.getRules(id, signal),
          this.provider.getSpecialtyMappings(id, signal), this.provider.getFollowUpQuestions(id, signal),
          this.provider.getResponseTemplates(id, signal),
        ]);
      signal.throwIfAborted();
      const content = knowledgeContentSchema.parse({ symptoms, aliases, dictionaries, rules, specialtyMappings, followUpQuestions, responseTemplates });
      const symptomIds = new Set(content.symptoms.map(item => item.id));
      for (const items of Object.values(content)) {
        if (new Set(items.map(item => item.id)).size !== items.length) throw new BrainError("knowledge-provider-failure");
      }
      if ([...content.aliases, ...content.specialtyMappings, ...content.followUpQuestions].some(item => !symptomIds.has(item.symptomId))) {
        throw new BrainError("knowledge-provider-failure");
      }
      if (!content.symptoms.every(item => item.id.startsWith("fixture-") &&
        item.canonicalName.startsWith("Fixture ") && item.canonicalName.endsWith("(not a symptom)") &&
        item.expression.startsWith("fixture ")) ||
        !content.aliases.every(item => item.id.startsWith("fixture-") && /^(fixture |ফিক্সচার )/u.test(item.expression)) ||
        content.rules.some(item => item.scope !== "synthetic-nonclinical" ||
          item.reviewStatus !== "draft" || item.publicationStatus !== "draft" ||
          item.expectedContext !== "synthetic-development" || item.clinicalReviewer !== null ||
          item.action.kind !== "record-fixture-marker")) {
        throw new BrainError("knowledge-provider-failure");
      }
      const digest = contentHash(content);
      if (digest !== version.contentHash || (this.fingerprints.has(id) && this.fingerprints.get(id) !== digest)) {
        throw new BrainError("knowledge-provider-failure");
      }
      this.fingerprints.set(id, digest);
      return deepFreeze({ version, ...content });
    } catch {
      if (signal.aborted) throw new BrainError("timeout");
      throw new BrainError("knowledge-provider-failure");
    }
  }
}
