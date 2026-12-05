/**
 * The bot's scenario — the CONFIG layer (`bot/scenario.ts`). Apiway fills it from the brief before the
 * agent runs, the person approves it on the mock-up, the engine (`engine.ts`) executes it. Data only:
 * this file imports nothing but zod, so Apiway's core can import it to validate the analyst's JSON and to
 * render `bot/scenario.ts` (`scenarioSource`) without pulling in any of the app's runtime.
 */
import { z } from "zod";

export const FIELD_TYPES = ["phone", "email", "text", "photo", "choice"] as const;
export type FieldType = (typeof FIELD_TYPES)[number];

export const BUTTON_KINDS = ["answer", "request", "link", "handoff", "ask", "custom"] as const;

/** Ids become Telegram commands (`/prices`) and callback data: lowercase, digits, underscore. */
const id = z.string().regex(/^[a-z][a-z0-9_]{0,30}$/, "an id is lowercase latin letters, digits and _ (≤31)");

export const StepSchema = z
  .object({
    id,
    type: z.enum(FIELD_TYPES),
    /** What the bot asks: "What is your phone number?" */
    label: z.string().trim().min(1).max(300),
    /** Short name in the summary and the table: "Phone". */
    name: z.string().trim().min(1).max(40),
    required: z.boolean().default(true),
    /** choice: the options, ≤10. */
    options: z.array(z.string().trim().min(1).max(40)).max(10).optional(),
    /** email: send a code to the address and ask for it back (apiway.email.send). */
    confirmByCode: z.boolean().optional(),
  })
  .superRefine((s, ctx) => {
    if (s.type === "choice" && (s.options?.length ?? 0) < 2) ctx.addIssue({ code: "custom", message: `step ${s.id}: a choice needs at least 2 options` });
    if (s.confirmByCode && s.type !== "email") ctx.addIssue({ code: "custom", message: `step ${s.id}: only an email is confirmed by code` });
  });

export const RequestSchema = z.object({
  id,
  /** "Book a free measurement" — the request's name in the table and the notification. */
  title: z.string().trim().min(1).max(60),
  intro: z.string().trim().max(500).optional(),
  /** ≤4 steps: every extra question loses people. */
  steps: z.array(StepSchema).min(1).max(4),
  /** Sent after "Send". */
  done: z.string().trim().min(1).max(1000),
});

export const ButtonSchema = z
  .object({
    id,
    /** ≤25 characters so two fit side by side on a phone. */
    label: z.string().trim().min(1).max(25),
    kind: z.enum(BUTTON_KINDS),
    /** answer / link: the text sent. */
    answer: z.string().trim().max(4000).optional(),
    /** link: the https address of the button under the answer. */
    url: z.string().url().startsWith("https://").optional(),
    /** request: which request it starts. */
    request: id.optional(),
  })
  .superRefine((b, ctx) => {
    if ((b.kind === "answer" || b.kind === "link") && !b.answer) ctx.addIssue({ code: "custom", message: `button ${b.id}: needs an answer` });
    if (b.kind === "link" && !b.url) ctx.addIssue({ code: "custom", message: `button ${b.id}: needs a url` });
    if (b.kind === "request" && !b.request) ctx.addIssue({ code: "custom", message: `button ${b.id}: needs a request` });
  });

export const ScenarioSchema = z
  .object({
    version: z.literal(1).default(1),
    channel: z.enum(["telegram", "instagram"]),
    /** classic: menu and requests only; ai: free text goes to the assistant (ai-responder). */
    mode: z.enum(["classic", "ai"]),
    /** The language the bot writes in (ISO 639-1). Commands are also set in English for other clients. */
    language: z.string().regex(/^[a-z]{2}$/).default("en"),
    /** Default country for phone numbers typed without a code (ISO 3166-1 alpha-2), from the brand. */
    country: z.string().regex(/^[A-Z]{2}$/).default("US"),
    tone: z.enum(["friendly", "formal"]).default("friendly"),
    emoji: z.boolean().default(true),
    greeting: z.string().trim().min(1).max(4000),
    /** Telegram "What can this bot do?" (≤512) and the profile line (≤120). */
    description: z.object({ short: z.string().trim().max(120), full: z.string().trim().max(512) }).optional(),
    /** The grey hint in the message field while the menu keyboard is shown. */
    placeholder: z.string().trim().max(64).optional(),
    /** The menu: ≤6 buttons (≤3 on Instagram), the main action FIRST — it gets the full width. */
    buttons: z.array(ButtonSchema).min(1).max(6),
    requests: z.array(RequestSchema).max(5).default([]),
    /** classic mode: the answer to a message the menu does not cover. */
    fallback: z.string().trim().min(1).max(1000),
    /** Sent when the client asks for a person (button "handoff", or the assistant hands off). */
    handoffText: z.string().trim().min(1).max(1000),
    /** Where requests go: the owner's Telegram, the app's page, or both. */
    notify: z.enum(["telegram", "page", "both"]).default("both"),
    /** Telegram only — Instagram forbids broadcasts. */
    broadcasts: z.boolean().default(false),
    /** The owner answers a client by replying to the notification. */
    replyFromNotification: z.boolean().default(true),
  })
  .superRefine((s, ctx) => {
    const seen = new Set<string>();
    for (const b of s.buttons) {
      if (seen.has(b.id)) ctx.addIssue({ code: "custom", message: `duplicate button id ${b.id}` });
      seen.add(b.id);
      if (["start", "menu", "stop"].includes(b.id)) ctx.addIssue({ code: "custom", message: `button id ${b.id} is taken by a built-in command` });
      if (b.kind === "request" && !s.requests.some((r) => r.id === b.request)) ctx.addIssue({ code: "custom", message: `button ${b.id}: no request ${b.request}` });
    }
    const labels = new Set(s.buttons.map((b) => b.label.toLowerCase()));
    if (labels.size !== s.buttons.length) ctx.addIssue({ code: "custom", message: "two buttons have the same label" });
    const reqIds = new Set<string>();
    for (const r of s.requests) {
      if (reqIds.has(r.id)) ctx.addIssue({ code: "custom", message: `duplicate request id ${r.id}` });
      reqIds.add(r.id);
      const stepIds = new Set(r.steps.map((st) => st.id));
      if (stepIds.size !== r.steps.length) ctx.addIssue({ code: "custom", message: `request ${r.id}: duplicate step id` });
    }
    if (s.channel === "instagram") {
      if (s.buttons.length > 3) ctx.addIssue({ code: "custom", message: "Instagram shows at most 3 buttons" });
      if (s.broadcasts) ctx.addIssue({ code: "custom", message: "Instagram forbids broadcasts" });
    }
  });

export type Scenario = z.output<typeof ScenarioSchema>;
export type ScenarioInput = z.input<typeof ScenarioSchema>;
export type ScenarioButton = Scenario["buttons"][number];
export type ScenarioRequest = Scenario["requests"][number];
export type ScenarioStep = ScenarioRequest["steps"][number];

/** `bot/scenario.ts` calls this: a broken scenario stops the app at start with a readable reason. */
export function defineScenario(input: ScenarioInput): Scenario {
  const r = ScenarioSchema.safeParse(input);
  if (!r.success) throw new Error("bot/scenario.ts: " + r.error.issues.map((i) => `${i.path.join(".") || "scenario"}: ${i.message}`).join("; "));
  return r.data;
}

/** The whole `bot/scenario.ts` for a validated scenario — what Apiway writes into the app. Pure. */
export function scenarioSource(input: ScenarioInput): string {
  const s = ScenarioSchema.parse(input);
  return (
    "// The bot's scenario, approved by the person in Apiway. The menu, the requests and their steps live\n" +
    "// ONLY here; the engine (lib/bot-core) runs them. Change it only when the person asks.\n" +
    'import { defineScenario } from "@/lib/bot-core/scenario-schema";\n\n' +
    `export const scenario = defineScenario(${JSON.stringify(s, null, 2)});\n`
  );
}
