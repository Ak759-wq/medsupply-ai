import { NextResponse } from "next/server";
import type { z } from "zod";
import { aiRateLimiter, type RateLimiter } from "./rateLimit";

export const MAX_BODY_BYTES = 600_000;

/** JSON response with no-store caching (responses depend on the request body). */
export function json(data: unknown, init: ResponseInit = {}): NextResponse {
  const res = NextResponse.json(data, init);
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export function errorResponse(
  status: number,
  message: string,
  extra: Record<string, unknown> = {},
): NextResponse {
  return json({ error: message, ...extra }, { status });
}

/** Best-effort client id for rate limiting (Cloud Run sets X-Forwarded-For). */
export function clientId(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "anonymous").slice(0, 64);
}

/**
 * Read and validate a JSON body: content-type check, size cap, JSON parse and zod
 * validation. Returns the parsed data or a ready-made error response.
 */
export async function parseBody<S extends z.ZodType>(
  req: Request,
  schema: S,
): Promise<{ ok: true; data: z.infer<S> } | { ok: false; response: NextResponse }> {
  if (!req.headers.get("content-type")?.includes("application/json")) {
    return { ok: false, response: errorResponse(415, "Content-Type must be application/json") };
  }
  const declared = Number(req.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return { ok: false, response: errorResponse(413, "Request body too large") };
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES)
    return { ok: false, response: errorResponse(413, "Request body too large") };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, response: errorResponse(400, "Invalid JSON") };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      response: errorResponse(400, "Invalid request", {
        issues: parsed.error.issues.slice(0, 10).map((i) => ({ path: i.path.join("."), message: i.message })),
      }),
    };
  }
  return { ok: true, data: parsed.data };
}

/** Apply the AI rate limit; returns a 429 response when exceeded. */
export function rateLimit(req: Request, limiter: RateLimiter = aiRateLimiter): NextResponse | null {
  const r = limiter.check(clientId(req));
  if (r.ok) return null;
  const res = errorResponse(429, "Too many requests. Please wait a moment.");
  res.headers.set("Retry-After", String(r.retryAfterSec));
  return res;
}
