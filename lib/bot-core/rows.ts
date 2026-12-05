/**
 * Rows as the bot's code expects them: ids as numbers. Postgres returns bigint columns as strings
 * (node-pg) or BigInt (the embedded database), and neither compares with a number nor goes to a page.
 */
import { query } from "@/lib/db";

function clean<T>(row: Record<string, unknown>): T {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === "bigint") out[k] = Number(v);
    else if ((k === "id" || k.endsWith("_id")) && typeof v === "string" && /^-?\d{1,15}$/.test(v)) out[k] = Number(v);
    else if (k === "fact_ids" && Array.isArray(v)) out[k] = v.map(Number);
    else out[k] = v;
  }
  return out as T;
}

export async function rows<T>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await query<Record<string, unknown>>(sql, params)).map((r) => clean<T>(r));
}

export async function row<T>(sql: string, params: unknown[] = []): Promise<T | null> {
  return (await rows<T>(sql, params))[0] ?? null;
}
