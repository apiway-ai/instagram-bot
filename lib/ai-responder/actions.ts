"use server";

import { revalidatePath } from "next/cache";

import { scenario } from "@/bot/scenario";
import { deliver, sendAsOwner } from "@/lib/bot-core/deliver";
import { requireOwner, requireViewer } from "@/lib/viewer";

import type { Assistant } from "./assistant-schema";
import { importFile, importFromSite } from "./import";
import { respond } from "./respond";
import { addFact, closeHandoff, decide, deleteFact, getAssistant, pause, proposeFact, rate, saveAssistant, updateFact } from "./store";
import { t } from "./t";

const done = () => {
  revalidatePath("/knowledge");
  revalidatePath("/answers");
};

export async function saveFact(f: { id?: number; topic: string; question: string; answer: string }): Promise<{ error?: string }> {
  await requireViewer();
  if (!String(f.answer ?? "").trim()) return { error: t("Write the answer.") };
  if (f.id) await updateFact(Number(f.id), { topic: String(f.topic).slice(0, 60), question: String(f.question ?? "").slice(0, 300), answer: String(f.answer).slice(0, 2000) });
  else await addFact({ topic: String(f.topic ?? ""), question: String(f.question ?? ""), answer: String(f.answer) });
  done();
  return {};
}

export async function removeFact(id: number): Promise<void> {
  await requireViewer();
  await deleteFact(Number(id));
  done();
}

export async function setAiMayAnswer(id: number, on: boolean): Promise<void> {
  await requireViewer();
  await updateFact(Number(id), { ai_may_answer: !!on });
  done();
}

/** "The bot learned something new": ✓ makes it a fact, ✕ forgets it. */
export async function acceptLearned(id: number, keep: boolean): Promise<void> {
  await requireViewer();
  if (keep) await updateFact(Number(id), { status: "active", seen: true });
  else await deleteFact(Number(id));
  done();
}

export async function markAllSeen(): Promise<void> {
  await requireViewer();
  const { rows } = await import("@/lib/bot-core/rows");
  await rows("update knowledge set seen = true where not seen and status = 'active'");
  done();
}

export async function refreshFromSite(url: string): Promise<{ found?: number; error?: string }> {
  await requireViewer();
  try {
    const found = await importFromSite(String(url ?? "").trim());
    done();
    return { found };
  } catch (e) {
    return { error: t(e instanceof Error ? e.message : "Could not read the site.") };
  }
}

export async function uploadPriceList(form: FormData): Promise<{ found?: number; error?: string }> {
  await requireViewer();
  const file = form.get("file");
  const pasted = String(form.get("text") ?? "");
  try {
    if (file && typeof file === "object" && "text" in file && file.size > 0) {
      if (!/\.(txt|csv|tsv|md)$/i.test(file.name) && !/^text\//.test(file.type)) return { error: t("Upload a text or CSV file (save Excel as CSV), or paste the price list as text.") };
      if (file.size > 700 * 1024) return { error: t("The file is too big — keep it under 700 KB.") };
      const found = await importFile(file.name, file.type, await file.text());
      done();
      return { found };
    }
    if (pasted.trim()) {
      const found = await importFile(t("Pasted price list"), "text/plain", pasted);
      done();
      return { found };
    }
    return { error: t("Choose a file or paste the text.") };
  } catch (e) {
    return { error: t(e instanceof Error ? e.message : "Could not read the file.") };
  }
}

/** "Test the bot": the assistant answers as it would a client, without sending anything. */
export async function testAsk(text: string, past: { from: "client" | "bot"; text: string }[] = []): Promise<{ reply: string; factIds: number[]; outcome: string; reason?: string }> {
  await requireViewer();
  const r = await respond({
    channel: "test",
    chat: "test",
    text: String(text ?? "").slice(0, 1000),
    language: scenario.language,
    history: past.slice(-8).map((h) => ({ from: h.from === "bot" ? "bot" : "client", text: String(h.text).slice(0, 500) })),
    requests: scenario.requests.map((q) => ({ id: q.id, title: q.title })),
    buttons: scenario.buttons.map((b) => ({ id: b.id, label: b.label })),
  });
  if (r.kind === "off") return { reply: "", factIds: [], outcome: "off", reason: r.why };
  if (r.kind === "reply") return { reply: r.text, factIds: r.factIds, outcome: "send" };
  if (r.kind === "handoff") return { reply: r.text, factIds: [], outcome: "handoff" };
  return { reply: r.text, factIds: r.factIds, outcome: "draft", reason: r.reason };
}

// Drafts -----------------------------------------------------------------------------------------------------

export async function approveDraft(id: number): Promise<{ error?: string }> {
  await requireViewer();
  const a = await decide(Number(id), "approved");
  if (!a) return { error: t("This draft is already decided.") };
  try {
    await deliver(a.channel as "telegram" | "instagram", a.chat, { text: a.reply, keyboard: "main" });
  } catch (e) {
    return { error: /window_closed/.test(String(e)) ? t("Instagram lets you answer only within 24 hours of the client's last message.") : String(e).slice(0, 200) };
  }
  done();
  return {};
}

/** The owner's own text instead of the draft: sent, and remembered as a proposed fact. */
export async function answerInstead(id: number, text: string, edited: boolean): Promise<{ error?: string }> {
  await requireViewer();
  const body = String(text ?? "").trim().slice(0, 4000);
  if (!body) return { error: t("Write the answer.") };
  const a = await decide(Number(id), edited ? "edited" : "owner", body);
  if (!a) return { error: t("This draft is already decided.") };
  try {
    await sendAsOwner(a.channel as "telegram" | "instagram", a.chat, body);
  } catch (e) {
    return { error: /window_closed/.test(String(e)) ? t("Instagram lets you answer only within 24 hours of the client's last message.") : String(e).slice(0, 200) };
  }
  await pause(a.channel, a.chat, 30);
  await proposeFact(a.question, body, a.topic);
  done();
  return {};
}

export async function dropDraft(id: number): Promise<void> {
  await requireViewer();
  await decide(Number(id), "dropped");
  done();
}

export async function rateAnswer(id: number, rating: 1 | -1): Promise<void> {
  await requireViewer();
  await rate(Number(id), rating === -1 ? -1 : 1);
  done();
}

export async function finishHandoff(id: number): Promise<void> {
  await requireViewer();
  await closeHandoff(Number(id));
  done();
}

// The assistant ---------------------------------------------------------------------------------------------------

export async function saveAssistantSettings(patch: Partial<Assistant>): Promise<{ error?: string }> {
  await requireOwner();
  const allowed: (keyof Assistant)[] = ["name", "tone", "emoji", "answerMode", "handoff", "instructions", "dailyLimit"];
  const clean = Object.fromEntries(Object.entries(patch ?? {}).filter(([k]) => allowed.includes(k as keyof Assistant)));
  try {
    await saveAssistant(clean);
  } catch {
    return { error: t("Something in the form is too long — shorten it.") };
  }
  revalidatePath("/assistant");
  return {};
}

/** "Let it answer this topic by itself" after the owner saw it get it right. */
export async function allowTopic(topic: string): Promise<void> {
  await requireOwner();
  const a = await getAssistant();
  if (!a.autoTopics.includes(topic)) await saveAssistant({ autoTopics: [...a.autoTopics, String(topic).slice(0, 60)] });
  done();
}
