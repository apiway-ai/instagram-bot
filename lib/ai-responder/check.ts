/**
 * What the code checks after the model answered — the model is never trusted on its own: the answer
 * must be valid JSON of the agreed shape, cite facts that exist, and carry no number that is not in the
 * facts it cites. Anything else becomes a draft for the owner instead of a message to the client. Pure.
 */
import { z } from "zod";

import type { PromptFact } from "./prompt";

const ReplySchema = z.object({
  reply: z.string().trim().min(1).max(2000),
  fact_ids: z.array(z.coerce.number().int()).default([]),
  handoff: z.boolean().default(false),
  request: z.string().trim().max(40).nullish(),
  buttons: z.array(z.string().trim().max(40)).max(3).nullish(),
});

export type AiReply = { reply: string; factIds: number[]; handoff: boolean; request: string | null; buttons: string[] };

/**
 * The model's answer, or null when it holds no reply at all. One field off the agreed shape (a request id
 * that is too long, a fact id written as "f3", four buttons) no longer throws the whole answer away: the
 * reply is kept and the bad field is cleaned or dropped (2026-11-26, a live bot lost its first answer this way).
 */
export function parseReply(raw: string): AiReply | null {
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  let json: unknown;
  try {
    // The facts are shown as [F11]; a model now and then writes F11 bare inside fact_ids, which is not JSON
    // (2026-11-27, a live bot lost its timing answer this way). Unquoted F-ids become their numbers.
    json = JSON.parse(raw.slice(start, end + 1).replace(/(?<=[[,]\s*)"?F(\d+)"?(?=\s*[,\]])/g, "$1"));
  } catch {
    return null;
  }
  const r = ReplySchema.safeParse(json);
  if (r.success) return { reply: r.data.reply, factIds: [...new Set(r.data.fact_ids)], handoff: r.data.handoff, request: r.data.request ?? null, buttons: r.data.buttons ?? [] };
  if (!json || typeof json !== "object") return null;
  const o = json as Record<string, unknown>;
  const reply = typeof o.reply === "string" ? o.reply.trim().slice(0, 2000) : "";
  if (!reply) return null;
  const ids = Array.isArray(o.fact_ids) ? o.fact_ids : [];
  const factIds = [...new Set(ids.map((x) => Number(String(x).replace(/\D+/g, ""))).filter((n) => Number.isInteger(n) && n > 0))];
  const handoff = o.handoff === true || o.handoff === "true";
  const request = typeof o.request === "string" && o.request.trim() ? o.request.trim().slice(0, 40) : null;
  const buttons = Array.isArray(o.buttons) ? o.buttons.filter((b): b is string => typeof b === "string").map((b) => b.trim().slice(0, 40)).filter(Boolean).slice(0, 3) : [];
  return { reply, factIds, handoff, request, buttons };
}

/**
 * The numbers in a text, normalised: "1 500", "1 500", "1,500" and "1500" are one number; "2,5" is
 * "2.5"; a time "10:30" gives 10 and 30; a phone gives its digits as one number.
 */
export function numbersIn(text: string): string[] {
  const joined = text
    // A range "3-5", "3–5", "9 - 18" is two numbers, not one phone: a short number, one dash, a short number,
    // and no more dash-number groups after it (a phone "123-45-67" keeps its chain).
    .replace(/(?<![\d\-–—])(\d{1,4})\s?[-–—]\s?(\d{1,4})(?!\d|\s?[-–—]\s?\d)/g, "$1 ~ $2")
    // Thousands separators between digit groups: spaces, thin/nbsp, commas and dots before exactly 3 digits.
    .replace(/(\d)[\s   ,.](?=\d{3}(?!\d))/g, "$1")
    // Phone punctuation between digits: +7 (916) 123-45-67 → 79161234567.
    .replace(/(\d)[\s()-]+(?=\d)/g, "$1");
  return [...joined.matchAll(/\d+(?:[.,]\d+)?/g)].map((m) => m[0].replace(",", ".").replace(/^0+(?=\d)/, ""));
}

/**
 * Numbers of the reply that none of the cited facts (nor the client's own message) contain. A price
 * worked out from them is not invented: "60 m² at 2 500 per m²" → 150 000 is the fact times the
 * client's own number, so products of a fact number and a client number count as known too.
 */
export function unsupportedNumbers(reply: string, cited: PromptFact[], clientMessage = ""): string[] {
  const factNums = numbersIn(cited.map((f) => `${f.question} ${f.answer}`).join(" \n "));
  const clientNums = numbersIn(clientMessage);
  const known = new Set([...factNums, ...clientNums]);
  for (const a of factNums) for (const b of clientNums) {
    const p = Number(a) * Number(b);
    if (Number.isFinite(p)) known.add(String(Math.round(p * 100) / 100));
  }
  return [...new Set(numbersIn(reply))].filter((n) => !known.has(n));
}

export type Verdict =
  | { send: true; topic: string | null }
  | { send: false; reason: "bad_json" | "unknown_fact" | "numbers" | "not_allowed" | "review" | "handoff"; detail?: string; topic: string | null };

/**
 * Send it to the client, or make it a draft for the owner — and why.
 * `allowed` = facts the assistant may answer from by itself (ai_may_answer; in review mode only the
 * owner's auto topics).
 */
export function verdict(p: { reply: AiReply | null; facts: PromptFact[]; allowedIds: ReadonlySet<number>; clientMessage: string; review: boolean }): Verdict {
  if (!p.reply) return { send: false, reason: "bad_json", topic: null };
  const byId = new Map(p.facts.map((f) => [f.id, f]));
  const cited = p.reply.factIds.map((id) => byId.get(id));
  const topic = cited.find(Boolean)?.topic ?? null;
  if (p.reply.handoff) return { send: false, reason: "handoff", topic };
  if (cited.some((f) => !f)) return { send: false, reason: "unknown_fact", topic };
  const citedFacts = cited as PromptFact[];
  const bad = unsupportedNumbers(p.reply.reply, citedFacts, p.clientMessage);
  if (bad.length) return { send: false, reason: "numbers", detail: bad.join(", "), topic };
  if (citedFacts.some((f) => !p.allowedIds.has(f.id))) return { send: false, reason: p.review ? "review" : "not_allowed", topic };
  // A reply that cites nothing may only be small talk — no numbers (checked above) and no facts claimed.
  if (p.review && !citedFacts.length) return { send: false, reason: "review", topic };
  return { send: true, topic };
}

/** "18 of the last 20 drafts on this topic went out unchanged" → offer to let it answer by itself. Pure. */
export function autonomySuggestions(rows: { topic: string | null; outcome: "unchanged" | "edited" | "rejected" }[], need = 18, window = 20): { topic: string; unchanged: number; total: number }[] {
  const byTopic = new Map<string, ("unchanged" | "edited" | "rejected")[]>();
  for (const r of rows) {
    if (!r.topic) continue;
    const list = byTopic.get(r.topic) ?? [];
    if (list.length < window) list.push(r.outcome);
    byTopic.set(r.topic, list);
  }
  return [...byTopic]
    .map(([topic, list]) => ({ topic, unchanged: list.filter((o) => o === "unchanged").length, total: list.length }))
    .filter((x) => x.total >= window && x.unchanged >= need);
}
