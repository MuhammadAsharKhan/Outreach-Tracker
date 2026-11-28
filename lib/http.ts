import type { IncomingMessage, ServerResponse } from "node:http";
import type { z } from "zod";

export const MAX_BODY_BYTES = 2 * 1024 * 1024;

export class HttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

export function sendJson(res: ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(body);
}

export function sendError(res: ServerResponse, status: number, error: string): void {
  sendJson(res, status, { error });
}

export function sendCsv(res: ServerResponse, filename: string, csv: string): void {
  res.statusCode = 200;
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(csv);
}

type RequestWithBody = IncomingMessage & { body?: unknown };

export async function readJsonBody(req: RequestWithBody): Promise<unknown> {
  const contentLength = Number(req.headers["content-length"] ?? 0);
  if (contentLength && contentLength > MAX_BODY_BYTES) {
    throw new HttpError(413, "Request body is too large (maximum 2 MB).");
  }

  if (req.body !== undefined) {
    if (typeof req.body === "string") {
      if (Buffer.byteLength(req.body, "utf8") > MAX_BODY_BYTES) {
        throw new HttpError(413, "Request body is too large (maximum 2 MB).");
      }
      return parseJson(req.body);
    }
    return req.body;
  }

  let raw = "";
  for await (const chunk of req) {
    raw += typeof chunk === "string" ? chunk : chunk.toString("utf8");
    if (Buffer.byteLength(raw, "utf8") > MAX_BODY_BYTES) {
      throw new HttpError(413, "Request body is too large (maximum 2 MB).");
    }
  }
  return parseJson(raw);
}

function parseJson(raw: string): unknown {
  if (!raw.trim()) throw new HttpError(400, "A JSON body is required.");
  try {
    return JSON.parse(raw);
  } catch {
    throw new HttpError(400, "The request body is not valid JSON.");
  }
}

export function readCookies(req: IncomingMessage): Record<string, string> {
  const header = req.headers.cookie;
  if (typeof header !== "string" || !header) return {};
  const cookies: Record<string, string> = {};
  for (const part of header.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    cookies[part.slice(0, index).trim()] = part.slice(index + 1).trim();
  }
  return cookies;
}

export function clientIp(req: IncomingMessage): string {
  const forwarded = req.headers["x-forwarded-for"];
  const first = Array.isArray(forwarded) ? forwarded[0] : forwarded;
  if (typeof first === "string" && first.trim()) return first.split(",")[0].trim();
  const real = req.headers["x-real-ip"];
  if (typeof real === "string" && real.trim()) return real.trim();
  return req.socket?.remoteAddress ?? "unknown";
}

export function isSecureRequest(req: IncomingMessage): boolean {
  const proto = req.headers["x-forwarded-proto"];
  const value = Array.isArray(proto) ? proto[0] : proto;
  if (typeof value === "string" && value.split(",")[0].trim() === "https") return true;
  return process.env.NODE_ENV === "production";
}

/**
 * CSRF protection: a write is only accepted when the browser tells us it came
 * from our own origin. Requests without a matching signal are rejected.
 */
export function isSameOrigin(req: IncomingMessage): boolean {
  const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
  const site = typeof req.headers["sec-fetch-site"] === "string" ? req.headers["sec-fetch-site"] : "";
  if (site && site !== "same-origin") return false;

  const rawHost = req.headers["x-forwarded-host"] ?? req.headers.host ?? "";
  const host = String(rawHost).split(",")[0].trim().toLowerCase();
  const appOrigin = (process.env.APP_ORIGIN ?? "").trim().toLowerCase();

  if (origin) {
    if (appOrigin && origin.toLowerCase() === appOrigin) return true;
    if (!host) return false;
    try {
      return new URL(origin).host.toLowerCase() === host;
    } catch {
      return false;
    }
  }

  return site === "same-origin" && host !== "";
}

export function parseBody<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(422, describeIssue(result.error));
  return result.data;
}

export function parseQuery<T extends z.ZodTypeAny>(schema: T, params: URLSearchParams): z.infer<T> {
  const raw: Record<string, string> = {};
  for (const [key, value] of params) raw[key] = value;
  return parseBody(schema, raw);
}

function describeIssue(error: z.ZodError): string {
  const first = error.issues[0];
  if (!first) return "Invalid request.";
  const path = first.path.join(".");
  if (path) return `${path}: ${first.message}`;
  return first.message;
}
