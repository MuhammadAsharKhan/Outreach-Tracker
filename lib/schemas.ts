import { z } from "zod";
import { CHANNELS, STATUSES } from "./constants.js";
import { isValidDate } from "./dates.js";

const dateOrEmpty = z.union([
  z.literal(""),
  z.string().refine(isValidDate, "Use a real date in YYYY-MM-DD form"),
]);

const text = (max: number, message?: string) => z.string().trim().max(max, message);

export const leadCreateSchema = z
  .object({
    company: z.string().trim().min(1, "Company is required").max(200, "Company is too long"),
    contact: text(200, "Contact is too long").default(""),
    reach: text(200, "Phone or email is too long").default(""),
    channel: z.enum(CHANNELS).default(""),
    sentOn: dateOrEmpty.default(""),
    nextOn: dateOrEmpty.default(""),
    status: z.enum(STATUSES).default("Not sent"),
    notes: text(2000, "Notes are too long").default(""),
  })
  .strict();

export const leadPatchSchema = leadCreateSchema
  .partial()
  .extend({ today: dateOrEmpty.optional() })
  .strict()
  .refine(
    (value) => Object.keys(value).some((key) => key !== "today"),
    "Nothing to update",
  );

export const loginSchema = z
  .object({ password: z.string().min(1, "Password is required").max(200, "Password is too long") })
  .strict();

export const importSchema = z
  .object({
    mode: z.enum(["add", "replace"]),
    rows: z.array(leadCreateSchema).max(5000, "Import limit is 5,000 rows per request"),
  })
  .strict();

export const undoSchema = z
  .object({ kind: z.enum(["import-replace", "delete-all"]) })
  .strict();

export const backupSchema = z.object({ date: dateOrEmpty.refine((v) => v !== "", "A date is required") }).strict();

export const leadsQuerySchema = z
  .object({
    q: z.string().max(200, "Search is too long").default(""),
    status: z.union([z.literal(""), z.enum(STATUSES)]).default(""),
    channel: z.union([z.literal(""), z.literal("none"), z.enum(CHANNELS)]).default(""),
    due: z.enum(["", "0", "1", "true", "false"]).default(""),
    sort: z.enum(["followup", "recent", "company"]).default("followup"),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(1000).default(500),
    today: z.union([z.literal(""), z.string().refine(isValidDate, "Use a real date")]).default(""),
  })
  .strict();

export type LeadInput = z.infer<typeof leadCreateSchema>;
export type LeadPatchInput = z.infer<typeof leadPatchSchema>;
export type LeadsQuery = z.infer<typeof leadsQuerySchema>;
export type ImportInput = z.infer<typeof importSchema>;
