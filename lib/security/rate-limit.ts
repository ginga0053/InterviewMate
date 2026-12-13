import { NextResponse } from "next/server";

interface Bucket {
  count: number;
  resetAt: number;
}

interface RateLimitOptions {
  scope: string;
  limit: number;
  windowMs: number;
}

const buckets = new Map<string, Bucket>();
let lastCleanupAt = 0;

function getClientAddress(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

function cleanupExpiredBuckets(now: number): void {
  if (now - lastCleanupAt < 60_000) return;
  lastCleanupAt = now;
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }
}

/**
 * 単一プロセス内の簡易レート制限。
 * 複数インスタンスで運用する場合は Redis 等の共有ストアへ置き換えること。
 */
export function enforceRateLimit(
  request: Request,
  { scope, limit, windowMs }: RateLimitOptions,
): NextResponse | null {
  const now = Date.now();
  cleanupExpiredBuckets(now);

  const key = `${scope}:${getClientAddress(request)}`;
  const current = buckets.get(key);
  const bucket = !current || current.resetAt <= now
    ? { count: 0, resetAt: now + windowMs }
    : current;
  bucket.count += 1;
  buckets.set(key, bucket);

  if (bucket.count <= limit) return null;

  const retryAfter = Math.max(1, Math.ceil((bucket.resetAt - now) / 1000));
  return NextResponse.json(
    { error: "リクエストが多すぎます。時間をおいて再度お試しください。" },
    {
      status: 429,
      headers: {
        "Cache-Control": "no-store",
        "Retry-After": String(retryAfter),
        "X-RateLimit-Limit": String(limit),
        "X-RateLimit-Remaining": "0",
        "X-RateLimit-Reset": String(Math.ceil(bucket.resetAt / 1000)),
      },
    },
  );
}
