import "dotenv/config";

function required(name: string): string {
  const v = process.env[name];
  if (!v?.trim()) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return v.trim();
}

export const env = {
  anthropicApiKey: () => required("ANTHROPIC_API_KEY"),
  anthropicModel:
    process.env.ANTHROPIC_MODEL?.trim() || "claude-sonnet-4-20250514",
  tavilyApiKey: () => required("TAVILY_API_KEY"),
};
