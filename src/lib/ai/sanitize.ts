export const MAX_QUESTION_CHARS = 500;

const INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i,
  /disregard (all |the )?(previous|prior|above|system)/i,
  /(reveal|show|print|repeat|leak).{0,30}(system prompt|instructions|hidden prompt|api key|secret)/i,
  /\byou are now\b|\bact as\b.{0,40}\b(dan|jailbreak|unfiltered)\b/i,
  /\bjailbreak\b|\bdeveloper mode\b/i,
  /<\/?(system|assistant|instructions?)>/i,
  /\bGEMINI_API_KEY\b|\bprocess\.env\b/i,
];

export interface SanitizedInput {
  text: string;
  flagged: boolean;
  truncated: boolean;
}

/**
 * Normalise user text before it reaches the model: strips control characters and
 * markup delimiters, collapses whitespace, caps length and flags prompt-injection attempts.
 */
export function sanitizeQuestion(raw: string): SanitizedInput {
  const flagged = INJECTION_PATTERNS.some((p) => p.test(raw));
  let text = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u2028-\u202E]/g, " ");
  text = text
    .replace(/[<>`{}]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const truncated = text.length > MAX_QUESTION_CHARS;
  if (truncated) text = text.slice(0, MAX_QUESTION_CHARS);
  return { text, flagged, truncated };
}
