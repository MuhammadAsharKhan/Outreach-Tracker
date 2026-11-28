import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import bcrypt from "bcryptjs";

export const SESSION_COOKIE = "ot_session";
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60;

function secret(): string {
  const value = process.env.JWT_SECRET;
  if (!value || value.length < 16) throw new Error("JWT_SECRET is missing or too short");
  return value;
}

function base64url(input: string): string {
  return Buffer.from(input, "utf8").toString("base64url");
}

function sign(data: string): string {
  return createHmac("sha256", secret()).update(data).digest("base64url");
}

function safeEqual(left: string, right: string): boolean {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/** Compact HS256 token for the single owner session. */
export function createSessionToken(nowMs: number = Date.now()): string {
  const issuedAt = Math.floor(nowMs / 1000);
  const header = base64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = base64url(
    JSON.stringify({ sub: "owner", iat: issuedAt, exp: issuedAt + SESSION_TTL_SECONDS }),
  );
  const body = `${header}.${payload}`;
  return `${body}.${sign(body)}`;
}

export function verifySessionToken(token: string): boolean {
  const parts = token.split(".");
  if (parts.length !== 3) return false;
  const [header, payload, signature] = parts;
  if (!safeEqual(signature, sign(`${header}.${payload}`))) return false;

  try {
    const head = JSON.parse(Buffer.from(header, "base64url").toString("utf8")) as { alg?: string };
    if (head.alg !== "HS256") return false;
    const body = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as {
      sub?: string;
      exp?: number;
    };
    if (body.sub !== "owner") return false;
    if (typeof body.exp !== "number") return false;
    return body.exp * 1000 > Date.now();
  } catch {
    return false;
  }
}

/** bcrypt comparison; the hash never leaves the server. */
export async function verifyPassword(password: string): Promise<boolean> {
  const hash = process.env.OWNER_PASSWORD_HASH ?? "";
  if (!hash) throw new Error("OWNER_PASSWORD_HASH is not set");
  if (!hash.startsWith("$2")) return false;
  try {
    return await bcrypt.compare(password, hash);
  } catch {
    return false;
  }
}

export function hashIp(ip: string): string {
  return createHash("sha256").update(`${ip}|${process.env.JWT_SECRET ?? "unsigned"}`).digest("hex");
}

export function sessionCookie(value: string, maxAgeSeconds: number, secure: boolean): string {
  const parts = [
    `${SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (secure) parts.push("Secure");
  return parts.join("; ");
}

export function clearSessionCookie(secure: boolean): string {
  return sessionCookie("", 0, secure);
}
