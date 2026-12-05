/**
 * One answer of the assistant: the knowledge base → the layered prompt → Apiway's AI (apiway.ai.text,
 * billed to the owner's credits; no provider key in the app) → the checks → "send it" or "draft for the
 * owner". Channel-agnostic: bot-core delivers what this returns. The AI has no tools: all it can do is
 * reply, hand off, or suggest starting one of the scenario's requests.
 */
import { apiway } from "@/apiway-kit/sdk";

import { verdict, parseReply, type AiReply } from "./check";
import { buildPrompt, type Channel, type PromptFact } from "./prompt";
import { answersToday, getAssistant, isPaused, listFacts, openHandoff, saveAnswer } from "./store";

export type RespondInput = {
  channel: Channel;
  chat: string;
  text: string;
  clientName?: string;
  language: string;
  history: { from: "client" | "bot"; text: string }[];
  requests: { id: string; title: string }[];
  buttons: { id: string; label: string }[];
  /** From bot/hooks.ts extraFacts: computed now, trusted like the owner's own facts. */
  extraFacts?: { topic: string; question?: string; answer: string }[];
};

export type RespondResult =
  | { kind: "reply"; answerId: number; text: string; factIds: number[]; buttons: string[]; request: string | null }
  | { kind: "draft"; answerId: number; text: string; reason: string; detail: string; factIds: number[] }
  | { kind: "handoff"; answerId: number; handoffId: number; text: string }
  /** No AI now: over the daily limit, the AI failed, or the owner took over this chat. */
  | { kind: "off"; why: "limit" | "error" | "paused" };

const MAX_FACTS = 80;

/** At most MAX_FACTS facts, the ones sharing most words with the question first. */
function relevant(facts: PromptFact[], text: string): PromptFact[] {
  if (facts.length <= MAX_FACTS) return facts;
  const wordsOf = (s: string) => new Set(s.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length > 2));
  const q = wordsOf(text);
  const score = (f: PromptFact) => [...wordsOf(`${f.topic} ${f.question} ${f.answer}`)].filter((w) => q.has(w)).length;
  return [...facts].sort((a, b) => score(b) - score(a)).slice(0, MAX_FACTS);
}

export async function respond(input: RespondInput): Promise<RespondResult & { verdictReply?: AiReply | null }> {
  const test = input.channel === "test";
  if (!test && (await isPaused(input.channel, input.chat))) return { kind: "off", why: "paused" };
  const assistant = await getAssistant();
  if ((await answersToday()) >= assistant.dailyLimit) return { kind: "off", why: "limit" };

  const known = (await listFacts("active")).map((f) => ({ ...f, id: Number(f.id) }));
  const extra: PromptFact[] = (input.extraFacts ?? []).map((f, i) => ({ id: -(i + 1), topic: f.topic, question: f.question ?? "", answer: f.answer }));
  const facts = [...relevant(known, input.text), ...extra];
  const review = assistant.answerMode === "review";
  const allowedIds = new Set<number>([
    ...known.filter((f) => f.ai_may_answer && (!review || assistant.autoTopics.includes(f.topic))).map((f) => f.id),
    ...extra.map((f) => f.id),
  ]);

  const prompt = buildPrompt({ assistant, channel: input.channel, language: input.language, facts, requests: input.requests, buttons: input.buttons, history: input.history, message: input.text, clientName: input.clientName, today: new Date().toISOString().slice(0, 10) });
  let raw: string;
  try {
    raw = await apiway.ai.text({ prompt, maxTokens: 2000 });
  } catch (e) {
    console.error("[ai] no answer:", e);
    return { kind: "off", why: "error" };
  }
  let reply = parseReply(raw);
  // A model now and then cuts its JSON short: one more try costs a second, a lost answer costs the client.
  if (!reply) {
    const again = await apiway.ai.text({ prompt, maxTokens: 2000 }).catch(() => "");
    reply = parseReply(again);
    // Without this line "could not answer properly" has no trace in the logs at all.
    if (!reply) console.error("[ai] answer not usable:", JSON.stringify((again || raw).slice(0, 500)));
  }
  const v = verdict({ reply, facts, allowedIds, clientMessage: input.text, review });
  const topic = v.topic ?? "";
  const factIds = (reply?.factIds ?? []).filter((id) => id > 0);
  const request = reply?.request && input.requests.some((r) => r.id === reply.request) ? reply.request : null;
  const buttons = (reply?.buttons ?? []).filter((b) => input.buttons.some((x) => x.id === b)).slice(0, 2);
  const base = { channel: input.channel, chat: input.chat, question: input.text, reply: reply?.reply ?? "", fact_ids: factIds, topic, request_kind: request ?? "", buttons };

  if (v.send) {
    const answerId = await saveAnswer({ ...base, status: test ? "test" : "sent", reason: "", detail: "" });
    return { kind: "reply", answerId, text: reply!.reply, factIds, buttons, request, verdictReply: reply };
  }
  if (v.reason === "handoff") {
    const answerId = await saveAnswer({ ...base, status: test ? "test" : "owner", reason: "handoff", detail: "" });
    const handoffId = test ? 0 : await openHandoff({ channel: input.channel, chat: input.chat, reason: "handoff", question: input.text });
    return { kind: "handoff", answerId, handoffId, text: reply!.reply, verdictReply: reply };
  }
  const answerId = await saveAnswer({ ...base, status: test ? "test" : "draft", reason: v.reason, detail: v.detail ?? "" });
  return { kind: "draft", answerId, text: reply?.reply ?? "", reason: v.reason, detail: v.detail ?? "", factIds, verdictReply: reply };
}
