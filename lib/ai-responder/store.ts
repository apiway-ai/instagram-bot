/** ai-responder's tables: knowledge, files, answers, handoffs, the per-chat pause. Server only. */
import { assistant as defaults } from "@/bot/assistant";
import { knowledgeSeed } from "@/bot/knowledge";
import { row as one, rows as query } from "@/lib/bot-core/rows";

import { AssistantSchema, type Assistant } from "./assistant-schema";

export type Fact = {
  id: number;
  topic: string;
  question: string;
  answer: string;
  source: string;
  source_ref: string;
  ai_may_answer: boolean;
  status: "active" | "proposed";
  seen: boolean;
  is_example: boolean;
  created_at: string;
};

export type Answer = {
  id: number;
  channel: string;
  chat: string;
  question: string;
  reply: string;
  fact_ids: number[];
  topic: string;
  status: "sent" | "draft" | "approved" | "edited" | "owner" | "dropped" | "test";
  reason: string;
  detail: string;
  rating: number | null;
  cost: string | null;
  request_kind: string;
  buttons: string[];
  created_at: string;
  decided_at: string | null;
  is_example: boolean;
};

export type Handoff = { id: number; channel: string; chat: string; reason: string; question: string; status: "open" | "closed"; created_at: string; is_example: boolean };

// The assistant: bot/assistant.ts, then what the owner changed on the tab ------------------------------------------

export async function getAssistant(): Promise<Assistant> {
  const row = await one<{ value: Partial<Assistant> }>("select value from app_settings where key = 'assistant'");
  const merged = { ...defaults, ...(row?.value ?? {}), handoff: { ...defaults.handoff, ...(row?.value?.handoff ?? {}) } };
  const r = AssistantSchema.safeParse(merged);
  return r.success ? r.data : defaults;
}

export async function saveAssistant(patch: Partial<Assistant>): Promise<Assistant> {
  const next = AssistantSchema.parse({ ...(await getAssistant()), ...patch });
  await query(
    "insert into app_settings (key, value, updated_at) values ('assistant', $1, now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
    [JSON.stringify(next)],
  );
  return next;
}

// Knowledge ----------------------------------------------------------------------------------------------------------

/** bot/knowledge.ts → the table, each row once. Called on start (instrumentation.ts). */
export async function seedKnowledge(): Promise<void> {
  for (const k of knowledgeSeed) {
    await query(
      `insert into knowledge (topic, question, answer, source, source_ref, ai_may_answer, seed_key, seen)
       values ($1, $2, $3, $4, $5, $6, $7, true) on conflict (seed_key) do nothing`,
      [k.topic, k.question, k.answer, k.source, k.sourceRef, k.aiMayAnswer, `seed:${k.key}`],
    );
  }
}

export async function listFacts(status: "active" | "proposed" | "all" = "all"): Promise<Fact[]> {
  return query<Fact>(`select * from knowledge ${status === "all" ? "" : "where status = $1"} order by topic, id`, status === "all" ? [] : [status]);
}

export async function addFact(f: { topic: string; question: string; answer: string; source?: string; sourceRef?: string; status?: "active" | "proposed" }): Promise<number> {
  const row = await one<{ id: number }>(
    "insert into knowledge (topic, question, answer, source, source_ref, status) values ($1, $2, $3, $4, $5, $6) returning id",
    [f.topic.trim().slice(0, 60) || "General", f.question.trim().slice(0, 300), f.answer.trim().slice(0, 2000), f.source ?? "owner", (f.sourceRef ?? "").slice(0, 500), f.status ?? "active"],
  );
  return row!.id;
}

export async function updateFact(id: number, patch: Partial<Pick<Fact, "topic" | "question" | "answer" | "ai_may_answer" | "status" | "seen">>): Promise<void> {
  const cols = Object.keys(patch).filter((k) => ["topic", "question", "answer", "ai_may_answer", "status", "seen"].includes(k));
  if (!cols.length) return;
  await query(`update knowledge set ${cols.map((c, i) => `${c} = $${i + 2}`).join(", ")}, updated_at = now() where id = $1`, [id, ...cols.map((c) => patch[c as keyof typeof patch])]);
}

export async function deleteFact(id: number): Promise<void> {
  await query("delete from knowledge where id = $1", [id]);
}

/** A 👎 on an answer: every fact of its topic goes back to "the owner approves first". */
export async function topicToDrafts(topic: string): Promise<void> {
  if (!topic) return;
  await query("update knowledge set ai_may_answer = false, updated_at = now() where topic = $1", [topic]);
  const a = await getAssistant();
  if (a.autoTopics.includes(topic)) await saveAssistant({ autoTopics: a.autoTopics.filter((t) => t !== topic) });
}

export async function replaceFacts(source: string, sourceRef: string, facts: { topic: string; question: string; answer: string }[]): Promise<number> {
  await query("delete from knowledge where source = $1 and source_ref = $2", [source, sourceRef]);
  for (const f of facts) await addFact({ ...f, source, sourceRef });
  return facts.length;
}

// Answers and handoffs -------------------------------------------------------------------------------------------------

export async function answersToday(): Promise<number> {
  return (await one<{ n: number }>("select count(*)::int as n from ai_answers where created_at >= date_trunc('day', now())"))?.n ?? 0;
}

export async function saveAnswer(a: Omit<Answer, "id" | "created_at" | "decided_at" | "rating" | "cost" | "is_example">): Promise<number> {
  const row = await one<{ id: number }>(
    `insert into ai_answers (channel, chat, question, reply, fact_ids, topic, status, reason, detail, request_kind, buttons)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11) returning id`,
    [a.channel, a.chat, a.question.slice(0, 2000), a.reply.slice(0, 2000), a.fact_ids, a.topic, a.status, a.reason, a.detail.slice(0, 500), a.request_kind, a.buttons],
  );
  return row!.id;
}

export async function getAnswer(id: number): Promise<Answer | null> {
  return one<Answer>("select * from ai_answers where id = $1", [id]);
}

export async function listAnswers(status: "draft" | "feed", limit = 100): Promise<Answer[]> {
  return status === "draft"
    ? query<Answer>("select * from ai_answers where status = 'draft' order by id desc limit $1", [limit])
    : query<Answer>("select * from ai_answers where status in ('sent', 'approved', 'edited') order by id desc limit $1", [limit]);
}

/** Moves a draft on. Returns the draft as it was, or null when it was already decided (two clicks, two tabs). */
export async function decide(id: number, status: "approved" | "edited" | "owner" | "dropped", reply?: string): Promise<Answer | null> {
  return one<Answer>(
    "update ai_answers set status = $2, reply = coalesce($3, reply), decided_at = now() where id = $1 and status = 'draft' returning *",
    [id, status, reply ?? null],
  );
}

export async function rate(id: number, rating: 1 | -1): Promise<void> {
  const a = await one<{ topic: string }>("update ai_answers set rating = $2 where id = $1 returning topic", [id, rating]);
  if (rating === -1 && a) await topicToDrafts(a.topic);
}

/** Per topic, what happened to the drafts — the ground for "let it answer this topic by itself". */
export async function draftOutcomes(): Promise<{ topic: string; outcome: "unchanged" | "edited" | "rejected" }[]> {
  return query(
    `select topic, case when status = 'approved' then 'unchanged' when status = 'edited' then 'edited' else 'rejected' end as outcome
     from ai_answers where status in ('approved', 'edited', 'owner', 'dropped') and topic <> '' order by id desc limit 2000`,
  );
}

export async function openHandoff(h: { channel: string; chat: string; reason: string; question: string }): Promise<number> {
  const row = await one<{ id: number }>("insert into handoffs (channel, chat, reason, question) values ($1, $2, $3, $4) returning id", [h.channel, h.chat, h.reason, h.question.slice(0, 2000)]);
  return row!.id;
}

export async function listHandoffs(): Promise<Handoff[]> {
  return query<Handoff>("select * from handoffs where status = 'open' order by id desc limit 100");
}

export async function closeHandoff(id: number): Promise<void> {
  await query("update handoffs set status = 'closed', closed_at = now() where id = $1", [id]);
}

/** The owner answers this chat himself: the assistant stays quiet for a while. */
export async function pause(channel: string, chat: string, minutes: number): Promise<void> {
  await query(
    `insert into conversations (channel, chat, paused_until) values ($1, $2, now() + make_interval(mins => $3::int))
     on conflict (channel, chat) do update set paused_until = excluded.paused_until`,
    [channel, chat, minutes],
  );
}

export async function isPaused(channel: string, chat: string): Promise<boolean> {
  return !!(await one("select 1 as x from conversations where channel = $1 and chat = $2 and paused_until > now()", [channel, chat]));
}

export async function touchConversation(channel: string, chat: string): Promise<void> {
  await query(
    "insert into conversations (channel, chat, last_in_at) values ($1, $2, now()) on conflict (channel, chat) do update set last_in_at = now()",
    [channel, chat],
  );
}

/** A question the assistant could not answer and the owner did → "The bot learned something new". */
export async function proposeFact(question: string, answer: string, topic: string): Promise<void> {
  if (!answer.trim() || !question.trim()) return;
  await addFact({ topic: topic || "Learned", question, answer, source: "learned", status: "proposed" });
}
