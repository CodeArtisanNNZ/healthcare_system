import { BrainEngine } from "../src/lib/hcc-brain";
import { FIXTURE_VERSION_ID } from "../src/lib/hcc-brain/knowledge/fixture-provider";

// Fixed synthetic inputs only. No CLI patient text, network, database or AI service.
async function main() {
  const engine = new BrainEngine({ enabled: true, developmentMode: true, knowledgeVersionId: FIXTURE_VERSION_ID });
  const input = { requestId: "cc000000-0000-4000-8000-000000000099", message: "fixture alpha", languagePreference: "en" as const };
  const output = await engine.process(input, "isolated-development");
  console.log(JSON.stringify({ input, output }, null, 2)); // intentionally hardcoded synthetic example
  if (output.processingStatus !== "success-text" || output.safety.recommendationsPermitted) process.exitCode = 1;
}
main().catch(() => { process.exitCode = 1; });
