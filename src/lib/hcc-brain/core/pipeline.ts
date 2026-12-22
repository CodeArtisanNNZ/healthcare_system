import { BrainError, safeErrorCategory, type ErrorCategory } from "../errors/brain-error";

export const PIPELINE_STAGES = [
  "validate", "normalize", "language", "extract", "knowledge", "match",
  "context", "safety", "rules", "care-category", "response",
] as const;
export type PipelineStage = typeof PIPELINE_STAGES[number];
export const BRAIN_ENGINE_VERSION = "0.2.0-dev";

export interface StageEvent {
  readonly requestId: string;
  readonly stage: PipelineStage;
  readonly durationMs: number;
  readonly engineVersion: string;
  readonly knowledgeVersion: string | null;
  readonly errorCategory?: ErrorCategory;
}
export interface BrainLogger { record(event: StageEvent): void; }
export const noopBrainLogger: BrainLogger = { record() {} };

const stageErrors: Record<PipelineStage, ErrorCategory> = {
  validate: "invalid-input", normalize: "internal-error", language: "unsupported-input",
  extract: "internal-error", knowledge: "knowledge-provider-failure", match: "search-failure",
  context: "internal-error", safety: "safety-engine-failure", rules: "rule-engine-failure",
  "care-category": "internal-error", response: "internal-error",
};

/** One bounded pipeline clock. Abort is cooperative; race bounds the caller even if a port ignores it. */
export class Pipeline {
  private readonly controller = new AbortController();
  private readonly timer: ReturnType<typeof setTimeout>;
  private readonly deadline: number;
  knowledgeVersion: string | null = null;
  constructor(
    private readonly requestId: string,
    timerMs: number,
    private readonly logger: BrainLogger,
    private readonly debug: boolean,
  ) {
    this.deadline = performance.now() + timerMs;
    this.timer = setTimeout(() => this.controller.abort(), timerMs);
  }
  get signal() { return this.controller.signal; }
  close() { clearTimeout(this.timer); }

  private record(stage: PipelineStage, began: number, errorCategory?: ErrorCategory) {
    if (!this.debug && !errorCategory) return;
    const event: StageEvent = Object.freeze({
      requestId: this.requestId, stage,
      durationMs: Math.max(0, Math.round(performance.now() - began)),
      engineVersion: BRAIN_ENGINE_VERSION, knowledgeVersion: this.knowledgeVersion,
      ...(errorCategory ? { errorCategory } : {}),
    });
    try { this.logger.record(event); } catch { /* Logging is not a clinical decision. */ }
  }

  async run<T>(stage: PipelineStage, task: (signal: AbortSignal) => T | Promise<T>): Promise<T> {
    const began = performance.now();
    let abortListener: (() => void) | undefined;
    try {
      if (this.signal.aborted || performance.now() >= this.deadline) {
        this.controller.abort();
        throw new BrainError("timeout");
      }
      const abort = new Promise<never>((_, reject) => {
        abortListener = () => reject(new BrainError("timeout"));
        this.signal.addEventListener("abort", abortListener, { once: true });
      });
      const result = await Promise.race([Promise.resolve().then(() => task(this.signal)), abort]);
      if (this.signal.aborted || performance.now() >= this.deadline) {
        this.controller.abort();
        throw new BrainError("timeout");
      }
      this.record(stage, began);
      return result;
    } catch (error) {
      const category = this.signal.aborted || safeErrorCategory(error, stageErrors[stage]) === "timeout"
        ? "timeout" : stageErrors[stage];
      this.record(stage, began, category);
      throw new BrainError(category);
    } finally {
      if (abortListener) this.signal.removeEventListener("abort", abortListener);
    }
  }
}
