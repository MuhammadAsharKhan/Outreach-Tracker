import type { IncomingMessage } from "node:http";
import { afterEach, describe, expect, it } from "vitest";
import { isSameOrigin } from "../lib/http";
import { escapeRegex } from "../lib/search";

function request(headers: Record<string, string>): IncomingMessage {
  return { headers } as unknown as IncomingMessage;
}

const originalOrigin = process.env.APP_ORIGIN;

afterEach(() => {
  if (originalOrigin === undefined) delete process.env.APP_ORIGIN;
  else process.env.APP_ORIGIN = originalOrigin;
});

describe("isSameOrigin", () => {
  it("accepts a browser request from the same host", () => {
    expect(
      isSameOrigin(
        request({
          host: "tracker.example.com",
          origin: "https://tracker.example.com",
          "sec-fetch-site": "same-origin",
        }),
      ),
    ).toBe(true);
  });

  it("accepts the configured APP_ORIGIN", () => {
    process.env.APP_ORIGIN = "https://tracker.vercel.app";
    expect(
      isSameOrigin(
        request({
          host: "tracker.vercel.app",
          origin: "https://tracker.vercel.app",
          "sec-fetch-site": "same-origin",
        }),
      ),
    ).toBe(true);
  });

  it("rejects another origin and cross-site navigations", () => {
    expect(
      isSameOrigin(request({ host: "tracker.example.com", origin: "https://evil.example" })),
    ).toBe(false);
    expect(
      isSameOrigin(
        request({
          host: "tracker.example.com",
          origin: "https://tracker.example.com",
          "sec-fetch-site": "cross-site",
        }),
      ),
    ).toBe(false);
  });

  it("rejects requests without any origin signal", () => {
    expect(isSameOrigin(request({ host: "tracker.example.com" }))).toBe(false);
    expect(isSameOrigin(request({ host: "tracker.example.com", origin: "null" }))).toBe(false);
  });

  it("accepts same-origin fetch metadata when Origin is absent", () => {
    expect(
      isSameOrigin(request({ host: "tracker.example.com", "sec-fetch-site": "same-origin" })),
    ).toBe(true);
  });
});

describe("escapeRegex", () => {
  it("neutralises regex metacharacters from search input", () => {
    expect(escapeRegex("a+b")).toBe("a\\+b");
    expect(escapeRegex(".*")).toBe("\\.\\*");
    expect(escapeRegex("(x)[y]")).toBe("\\(x\\)\\[y\\]");
    const pattern = new RegExp(escapeRegex("a.*b"), "i");
    expect(pattern.test("a.*b")).toBe(true);
    expect(pattern.test("axxb")).toBe(false);
  });
});
