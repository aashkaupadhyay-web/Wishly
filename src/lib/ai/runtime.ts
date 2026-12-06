import "server-only";

/**
 * AI reading of a handbag photo is a separate opt-in: ENABLE_AI_VISION=true AND a key. The image is
 * only sent when the user clicks the button, and is never stored.
 */
export function aiVisionConfig() {
  const apiKey = process.env.GEMINI_API_KEY;
  return {
    available: process.env.ENABLE_AI_VISION === "true" && Boolean(apiKey),
    apiKey: apiKey ?? "",
    model: process.env.GEMINI_MODEL || "gemini-3.5-flash-lite",
  };
}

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
