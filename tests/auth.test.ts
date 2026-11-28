import { hash } from "bcryptjs";
import { beforeAll, describe, expect, it } from "vitest";
import {
  createSessionToken,
  hashIp,
  sessionCookie,
  verifyPassword,
  verifySessionToken,
} from "../lib/auth";

const DAY = 24 * 60 * 60 * 1000;

beforeAll(() => {
  process.env.JWT_SECRET = "unit-test-secret-value-that-is-long-enough";
  process.env.OWNER_PASSWORD_HASH = "";
});

describe("session tokens", () => {
  it("round-trips a fresh token", () => {
    expect(verifySessionToken(createSessionToken())).toBe(true);
  });

  it("rejects a token older than seven days", () => {
    const old = createSessionToken(Date.now() - 8 * DAY);
    expect(verifySessionToken(old)).toBe(false);
  });

  it("rejects tampered payloads", () => {
    const token = createSessionToken();
    const [header, , signature] = token.split(".");
    const forgedPayload = Buffer.from(
      JSON.stringify({ sub: "owner", exp: Math.floor(Date.now() / 1000) + 99999 }),
    ).toString("base64url");
    expect(verifySessionToken(`${header}.${forgedPayload}.${signature}`)).toBe(false);
  });

  it("rejects malformed tokens", () => {
    expect(verifySessionToken("")).toBe(false);
    expect(verifySessionToken("a.b")).toBe(false);
    expect(verifySessionToken("a.b.c")).toBe(false);
  });
});

describe("verifyPassword", () => {
  it("accepts the matching password and rejects others", async () => {
    process.env.OWNER_PASSWORD_HASH = await hash("correct horse battery", 4);
    expect(await verifyPassword("correct horse battery")).toBe(true);
    expect(await verifyPassword("wrong")).toBe(false);
  });

  it("fails closed when the stored hash is unusable", async () => {
    process.env.OWNER_PASSWORD_HASH = "not-a-bcrypt-hash";
    expect(await verifyPassword("anything")).toBe(false);
  });
});

describe("cookie and ip helpers", () => {
  it("marks the session cookie httpOnly, SameSite=Strict and Secure in production", () => {
    const value = sessionCookie("token", 604800, true);
    expect(value).toContain("HttpOnly");
    expect(value).toContain("SameSite=Strict");
    expect(value).toContain("Secure");
    expect(value).toContain("Max-Age=604800");
    expect(sessionCookie("token", 604800, false)).not.toContain("Secure");
  });

  it("hashes the IP so raw addresses are never stored", () => {
    const one = hashIp("203.0.113.9");
    const two = hashIp("203.0.113.10");
    expect(one).not.toBe(two);
    expect(one).not.toContain("203.0.113.9");
    expect(one).toMatch(/^[a-f0-9]{64}$/);
  });
});
