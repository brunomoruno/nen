import fs from "node:fs";

function loadEnvFromFile(path) {
  const out = {};
  if (!fs.existsSync(path)) return out;
  const lines = fs.readFileSync(path, "utf8").split(/\r?\n/);
  for (const raw of lines) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const idx = line.indexOf("=");
    if (idx <= 0) continue;
    const key = line.slice(0, idx).trim();
    const val = line.slice(idx + 1).trim();
    out[key] = val;
  }
  return out;
}

const env = loadEnvFromFile(".env.local");
for (const [k, v] of Object.entries(env)) {
  if (!process.env[k]) process.env[k] = v;
}

const table = process.argv[2];
if (!table) {
  console.error("usage: node scripts/checkSupabaseTable.mjs \"table name\"");
  process.exit(1);
}

const url = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(2);
}

const { createClient } = await import("@supabase/supabase-js");
const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const { data, error } = await supabase.from(table).select("*").limit(1);
if (error) {
  console.error("ERROR:", error.message);
  process.exit(3);
}

console.log("OK table:", table);
console.log("rows:", data?.length ?? 0);
if (data && data[0]) {
  console.log("columns:", Object.keys(data[0]).join(", "));
} else {
  console.log("columns: (no rows to infer columns from)");
}

