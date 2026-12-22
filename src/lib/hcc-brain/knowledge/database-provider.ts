import { z } from "zod";
import {
  knowledgeContentSchema, knowledgeVersionSchema,
  type KnowledgeContent, type KnowledgeProvider, type KnowledgeVersion, type KnowledgeSnapshot,
} from "../contracts/knowledge-provider";
import { BrainError } from "../errors/brain-error";
import { contentHash, deepFreeze } from "../utils/immutable";

/**
 * Parameterized PostgreSQL query interface. The isolated harness injects PGlite;
 * no database credentials, network transport or Supabase service-role key is
 * loaded here. A reader connection must be restricted to brain_reader.
 */
export interface BrainSqlReader {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
}

const versionRowSchema = z.object({
  id: z.string().uuid(), status: z.enum(["draft", "in_review", "approved", "published", "archived"]),
  scope: z.enum(["development", "clinical"]),
  content_hash: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  replaces_version_id: z.string().uuid().nullable(),
}).strict();

const snapshotRowSchema = versionRowSchema.extend({
  content: knowledgeContentSchema,
});

function assertDevelopment(signal: AbortSignal) {
  signal.throwIfAborted();
  if (process.env.NODE_ENV === "production") throw new BrainError("knowledge-provider-failure");
}

async function guarded<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
  try {
    assertDevelopment(signal);
    const value = await fn();
    assertDevelopment(signal);
    return value;
  } catch {
    if (signal.aborted) throw new BrainError("timeout");
    // Never reveal driver errors (they may contain SQL/connection metadata).
    throw new BrainError("knowledge-provider-failure");
  }
}

/**
 * The same ordered projection is hashed before reviewer approval and on every
 * published read. Only language vocabulary and development text are included;
 * clinical rules and specialty mappings are never handed to Phase 2.
 * Retired concepts and links to those concepts are excluded.
 */
const projectionSql = (status: "in_review" | "published") => `
SELECT v.id, v.status, v.scope, v.content_hash, v.replaces_version_id,
  jsonb_build_object(
    'symptoms', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', s.id, 'canonicalName', s.name_en, 'expression', s.name_en, 'locale', 'en'
    ) ORDER BY s.id) FROM brain.symptoms s WHERE s.version_id = v.id AND s.status <> 'retired'), '[]'::jsonb),
    'aliases', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', a.id, 'symptomId', a.symptom_id, 'expression', a.expression, 'locale', a.locale
    ) ORDER BY a.id) FROM brain.aliases a JOIN brain.symptoms s ON s.version_id = a.version_id AND s.id = a.symptom_id
      WHERE a.version_id = v.id AND a.status = 'active' AND s.status <> 'retired'), '[]'::jsonb),
    'dictionaries', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', d.id, 'locale', d.locale, 'expression', d.expression, 'normalizedExpression', d.normalized_expression
    ) ORDER BY d.id) FROM brain.language_expressions d WHERE d.version_id = v.id), '[]'::jsonb),
    'rules', '[]'::jsonb,
    'specialtyMappings', '[]'::jsonb,
    'followUpQuestions', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', f.id, 'symptomId', f.symptom_id, 'locale', f.locale, 'text', f.text, 'developmentOnly', true
    ) ORDER BY f.id) FROM brain.follow_up_questions f JOIN brain.symptoms s ON s.version_id = f.version_id AND s.id = f.symptom_id
      WHERE f.version_id = v.id AND f.category = 'development-only' AND s.status <> 'retired'), '[]'::jsonb),
    'responseTemplates', COALESCE((SELECT jsonb_agg(jsonb_build_object(
      'id', t.id, 'locale', t.locale, 'kind', t.kind, 'text', t.text, 'developmentOnly', true
    ) ORDER BY t.id) FROM brain.response_templates t WHERE t.version_id = v.id AND t.safe_markup = 'plain'
      AND t.kind IN ('match','clarify','unsupported','unavailable')), '[]'::jsonb)
  ) AS content
FROM brain.knowledge_versions v
WHERE v.id = $1::uuid AND v.scope = 'development' AND v.status = '${status}'
`;

function checkProjection(content: KnowledgeContent) {
  const symptomIds = new Set(content.symptoms.map(item => item.id));
  if (content.rules.length || content.specialtyMappings.length ||
      [...content.aliases, ...content.followUpQuestions].some(item => !symptomIds.has(item.symptomId))) {
    throw new BrainError("knowledge-provider-failure");
  }
  for (const entries of Object.values(content)) {
    if (entries.length !== new Set(entries.map(item => item.id)).size) throw new BrainError("knowledge-provider-failure");
  }
}

/** An internal reviewer operation, NOT a reader method. RLS still requires a privileged review connection after editor submission freezes the version. */
export async function computeDraftProjectionHash(db: BrainSqlReader, versionId: string, signal: AbortSignal): Promise<string> {
  return guarded(signal, async () => {
    const rows = (await db.query(projectionSql("in_review"), [z.string().uuid().parse(versionId)])).rows;
    if (rows.length !== 1) throw new BrainError("knowledge-provider-failure");
    const row = snapshotRowSchema.parse(rows[0]);
    if (row.id !== versionId || row.status !== "in_review" || row.scope !== "development") throw new BrainError("knowledge-provider-failure");
    checkProjection(row.content);
    return contentHash(row.content);
  });
}

function toPublishedVersion(row: z.infer<typeof versionRowSchema>): KnowledgeVersion {
  if (row.status !== "published" || row.scope !== "development" || !row.content_hash) throw new BrainError("knowledge-provider-failure");
  return knowledgeVersionSchema.parse({
    id: row.id, status: row.status, provenance: "development-database",
    contentHash: row.content_hash, replacesVersionId: row.replaces_version_id,
  });
}

/**
 * Isolated Phase 3 development reader. Each query explicitly restricts the
 * version to published development, in addition to PostgreSQL role/RLS checks.
 * Phase 2 KnowledgeLoader still rejects database provenance; no BrainEngine
 * configuration, Assistant route or patient response can activate this reader.
 */
export class DatabaseKnowledgeProvider implements KnowledgeProvider {
  readonly id = "development-database";
  private readonly fingerprints = new Map<string, string>();

  constructor(private readonly db: BrainSqlReader) {}

  async listVersions(signal: AbortSignal): Promise<readonly KnowledgeVersion[]> {
    return guarded(signal, async () => {
      const { rows } = await this.db.query(`
        SELECT id, status, scope, content_hash, replaces_version_id
        FROM brain.knowledge_versions
        WHERE status = 'published' AND scope = 'development'
        ORDER BY id LIMIT 101
      `);
      const versions = z.array(versionRowSchema).max(100).parse(rows).map(toPublishedVersion);
      if (versions.length !== new Set(versions.map(item => item.id)).size) throw new BrainError("knowledge-provider-failure");
      return deepFreeze(versions);
    });
  }

  /** Current release pointer; historical published versions remain addressable by ID. */
  async getActiveVersion(signal: AbortSignal): Promise<KnowledgeVersion | null> {
    return guarded(signal, async () => {
      const { rows } = await this.db.query(`
        SELECT v.id, v.status, v.scope, v.content_hash, v.replaces_version_id
        FROM brain.release_pointer p JOIN brain.knowledge_versions v ON v.id = p.version_id
        WHERE p.scope = 'development' AND v.scope = 'development' AND v.status = 'published'
      `);
      if (rows.length === 0) return null;
      if (rows.length !== 1) throw new BrainError("knowledge-provider-failure");
      return deepFreeze(toPublishedVersion(versionRowSchema.parse(rows[0])));
    });
  }

  /** Reads only the immutable version selected by the development pointer. */
  async readActiveSnapshot(signal: AbortSignal): Promise<KnowledgeSnapshot | null> {
    const version = await this.getActiveVersion(signal);
    return version ? this.readSnapshot(version.id, signal) : null;
  }

  /** Atomic PostgreSQL statement for one immutable, hash-checked projection. */
  async readSnapshot(versionId: string, signal: AbortSignal): Promise<KnowledgeSnapshot> {
    return guarded(signal, async () => {
      const { rows } = await this.db.query(projectionSql("published"), [z.string().uuid().parse(versionId)]);
      if (rows.length !== 1) throw new BrainError("knowledge-provider-failure");
      const row = snapshotRowSchema.parse(rows[0]);
      const version = toPublishedVersion(row);
      if (version.id !== versionId) throw new BrainError("knowledge-provider-failure");
      checkProjection(row.content);
      const hash = contentHash(row.content);
      const previous = this.fingerprints.get(versionId);
      if (hash !== version.contentHash || (previous !== undefined && previous !== hash)) throw new BrainError("knowledge-provider-failure");
      this.fingerprints.set(versionId, hash);
      return deepFreeze({ version, ...row.content });
    });
  }

  private async data<K extends keyof KnowledgeContent>(versionId: string, signal: AbortSignal, key: K): Promise<KnowledgeContent[K]> {
    return (await this.readSnapshot(versionId, signal))[key];
  }

  getSymptoms(id: string, s: AbortSignal) { return this.data(id, s, "symptoms"); }
  getAliases(id: string, s: AbortSignal) { return this.data(id, s, "aliases"); }
  getDictionaries(id: string, s: AbortSignal) { return this.data(id, s, "dictionaries"); }
  getRules(id: string, s: AbortSignal) { return this.data(id, s, "rules"); }
  getSpecialtyMappings(id: string, s: AbortSignal) { return this.data(id, s, "specialtyMappings"); }
  getFollowUpQuestions(id: string, s: AbortSignal) { return this.data(id, s, "followUpQuestions"); }
  getResponseTemplates(id: string, s: AbortSignal) { return this.data(id, s, "responseTemplates"); }
}
