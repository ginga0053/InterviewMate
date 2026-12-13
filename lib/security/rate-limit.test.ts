import { afterEach, describe, expect, it, vi } from "vitest";
import { enforceRateLimit } from "./rate-limit";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("enforceRateLimit", () => {
  it("上限を超えたクライアントへ429と再試行時刻を返す", async () => {
    vi.spyOn(Date, "now").mockReturnValue(1_000_000);
    const request = new Request("https://example.test/api", {
      headers: { "x-forwarded-for": "203.0.113.10" },
    });
    const options = { scope: "test-limit", limit: 2, windowMs: 60_000 };

    expect(enforceRateLimit(request, options)).toBeNull();
    expect(enforceRateLimit(request, options)).toBeNull();

    const response = enforceRateLimit(request, options);
    expect(response?.status).toBe(429);
    expect(response?.headers.get("Retry-After")).toBe("60");
    expect(response?.headers.get("Cache-Control")).toBe("no-store");
    await expect(response?.json()).resolves.toEqual({
      error: "リクエストが多すぎます。時間をおいて再度お試しください。",
    });
  });

  it("クライアントごとに回数を分離する", () => {
    vi.spyOn(Date, "now").mockReturnValue(2_000_000);
    const options = { scope: "test-clients", limit: 1, windowMs: 60_000 };
    const first = new Request("https://example.test/api", {
      headers: { "x-real-ip": "203.0.113.11" },
    });
    const second = new Request("https://example.test/api", {
      headers: { "x-real-ip": "203.0.113.12" },
    });

    expect(enforceRateLimit(first, options)).toBeNull();
    expect(enforceRateLimit(second, options)).toBeNull();
    expect(enforceRateLimit(first, options)?.status).toBe(429);
  });

  it("時間枠が過ぎたら回数をリセットする", () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(3_000_000);
    const request = new Request("https://example.test/api", {
      headers: { "x-real-ip": "203.0.113.13" },
    });
    const options = { scope: "test-reset", limit: 1, windowMs: 1_000 };

    expect(enforceRateLimit(request, options)).toBeNull();
    expect(enforceRateLimit(request, options)?.status).toBe(429);
    now.mockReturnValue(3_001_001);
    expect(enforceRateLimit(request, options)).toBeNull();
  });
});
