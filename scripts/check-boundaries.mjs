import { readFileSync, readdirSync } from "node:fs";
import assert from "node:assert/strict";
const read = (p) => readFileSync(p, "utf8");
const paths = readdirSync("src", { recursive: true }).filter((p) =>
  /\.tsx?$/.test(p),
);
for (const path of paths) {
  const s = read("src/" + path);
  assert.doesNotMatch(
    s,
    /NEXT_PUBLIC_\w*(PASSWORD|SECRET|SERVICE_ROLE|PRIVATE_KEY)/,
    path,
  );
  if (/^["']use client["']/.test(s.trim()))
    assert.doesNotMatch(
      s,
      /supabase\/admin|process\.env\.(APPLINK_|SUPABASE_SERVICE_ROLE|OPENAI_API_KEY)/,
      path,
    );
  if (path.startsWith("models/"))
    assert.doesNotMatch(s, /@\/(views|controllers|components)\//, path);
}
for (const path of [
  "lib/applink",
  "lib/supabase/admin",
  "models/directory",
  "lib/storage",
])
  assert.match(read("src/" + path + ".ts"), /import "server-only"/);
for (const path of ["appointments", "caregivers", "records"])
  assert.match(
    read("src/controllers/" + path + ".ts"),
    /await requireMembership\(\)/,
  );
assert.match(read("src/app/admin/layout.tsx"), /await requireUser\("admin"\)/);
console.log("Static boundary checks passed for", paths.length, "source files");
