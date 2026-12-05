/**
 * The assistant's config (`bot/assistant.ts`) and the knowledge seed (`bot/knowledge.ts`) — the CONFIG
 * layer, filled by Apiway from the brief and the brand before the agent runs. Data only (zod), so the
 * core can import it to validate and render the files (`assistantSource`, `knowledgeSource`). The owner
 * changes the assistant later on the "How the assistant behaves" tab (stored over these defaults).
 */
import { z } from "zod";

export const AssistantSchema = z.object({
  /** The assistant's name in the chat ("Anna from Studio Nova"). Empty — it speaks as the company. */
  name: z.string().trim().max(40).default(""),
  company: z.string().trim().min(1).max(80),
  /** What the company does, in the owner's words — the first line of "who you are". */
  about: z.string().trim().max(500).default(""),
  tone: z.enum(["friendly", "formal", "neutral"]).default("friendly"),
  emoji: z.boolean().default(false),
  /** Up to three short replies in the owner's own voice (from the brand). */
  voiceSamples: z.array(z.string().trim().max(300)).max(3).default([]),
  /** auto — answers by itself, only from the knowledge base; review — every answer is a draft to the owner first. */
  answerMode: z.enum(["auto", "review"]).default("auto"),
  /** Topics the owner let the assistant answer by itself in review mode (autonomy suggestions). */
  autoTopics: z.array(z.string().trim().max(60)).default([]),
  handoff: z
    .object({
      /** Who takes over: "our manager Anna". */
      who: z.string().trim().max(80).default(""),
      /** What happens next: "will reply here within an hour". */
      how: z.string().trim().max(200).default(""),
    })
    .default({ who: "", how: "" }),
  /** The owner's special instructions — a separate layer that never overrides the rules. */
  instructions: z.string().trim().max(2000).default(""),
  /** AI answers per day; over the limit the bot runs the classic scenario until tomorrow. */
  dailyLimit: z.number().int().min(0).max(5000).default(200),
});

export type Assistant = z.output<typeof AssistantSchema>;
export type AssistantInput = z.input<typeof AssistantSchema>;

export const KNOWLEDGE_SOURCES = ["brand", "site", "file", "owner", "brief", "learned"] as const;

export const KnowledgeSeedSchema = z.object({
  /** Stable key: a seed row is inserted once, never twice, and never over the owner's edits. */
  key: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(60),
  question: z.string().trim().max(300).default(""),
  answer: z.string().trim().min(1).max(2000),
  source: z.enum(KNOWLEDGE_SOURCES).default("brand"),
  /** Where exactly it came from: a page address, a file name. */
  sourceRef: z.string().trim().max(500).default(""),
  aiMayAnswer: z.boolean().default(true),
});

export type KnowledgeSeed = z.output<typeof KnowledgeSeedSchema>;

export function defineAssistant(input: AssistantInput): Assistant {
  const r = AssistantSchema.safeParse(input);
  if (!r.success) throw new Error("bot/assistant.ts: " + r.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  return r.data;
}

export function defineKnowledge(input: z.input<typeof KnowledgeSeedSchema>[]): KnowledgeSeed[] {
  return z.array(KnowledgeSeedSchema).max(500).parse(input);
}

export function assistantSource(input: AssistantInput): string {
  return (
    "// The assistant, filled by Apiway from the brief. The owner changes it on the “How the assistant\n" +
    "// behaves” tab (saved over these defaults). The rules it follows live in lib/ai-responder — not here.\n" +
    'import { defineAssistant } from "@/lib/ai-responder/assistant-schema";\n\n' +
    `export const assistant = defineAssistant(${JSON.stringify(AssistantSchema.parse(input), null, 2)});\n`
  );
}

export function knowledgeSource(input: z.input<typeof KnowledgeSeedSchema>[]): string {
  return (
    "// What the bot knows at the start — filled by Apiway from the brand and the brief. Each row is inserted\n" +
    "// once (by `key`) into the `knowledge` table; after that the owner edits it on “What the bot knows”.\n" +
    'import { defineKnowledge } from "@/lib/ai-responder/assistant-schema";\n\n' +
    `export const knowledgeSeed = defineKnowledge(${JSON.stringify(defineKnowledge(input), null, 2)});\n`
  );
}
