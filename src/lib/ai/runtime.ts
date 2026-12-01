import "server-only";

/** AI parsing is opt-in: needs ENABLE_AI_PARSE=true AND a key. Otherwise the rule-based parser is used. */
export function aiParseConfig() {
  const apiKey = process.env.GEMINI_API_KEY;
  const available = process.env.ENABLE_AI_PARSE === "true" && Boolean(apiKey);
  return {
    available,
    apiKey: apiKey ?? "",
    // Google renames/retires models; override with GEMINI_MODEL if this default is unavailable on your free tier.
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  };
}
