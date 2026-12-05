/**
 * The scenario engine: one incoming message (or button) + the chat's remembered step → what to send and
 * what to do. Pure and channel-agnostic — Telegram and Instagram only render `Out` differently
 * (deliver.ts); the runtime (runtime.ts) stores the
 * flow and carries out the effects. Keep every decision about the conversation here, so it is testable.
 */
import { checkEmail, parseChoice, parsePhone, parseText, phoneExample, type MxLookup, type PhoneValue } from "./fields";
import type { Scenario, ScenarioButton, ScenarioRequest, ScenarioStep } from "./scenario-schema";

export type FieldValue = string | PhoneValue | { photo: string };

type Pending = { kind: "email_fix"; email: string; suggestion: string } | { kind: "email_code"; email: string; code: string; tries: number };

/** Where the chat is in a request. Stored per chat (bot_subscribers.flow). */
export type Flow = { request: string; step: number; values: Record<string, FieldValue>; pending?: Pending; summary?: boolean };

/** What came in. `data` is a button's payload (Telegram callback_data / Instagram postback). */
export type Input = { text?: string; data?: string; contact?: string; photo?: string };

export type InlineButton = { text: string; data?: string; url?: string };

/**
 * What to send. `keyboard`: "main" — the menu keyboard; "flow" — Back / Main menu; "contact" — share my
 * number + Back / Main menu. A message with `inline` buttons keeps the keyboard that is already shown.
 */
export type Out = { text: string; inline?: InlineButton[][]; keyboard?: "main" | "flow" | "contact" };

export type Effect =
  | { type: "request"; request: ScenarioRequest; values: Record<string, FieldValue> }
  | { type: "ai"; text: string }
  | { type: "handoff"; text: string }
  | { type: "custom"; button: string; text: string }
  | { type: "email_code"; email: string; code: string }
  | { type: "unsubscribe"; broadcast: number | null }
  | { type: "resubscribe" };

export type Result = { flow: Flow | null; out: Out[]; effects: Effect[] };

export type Deps = { lookup?: MxLookup; code?: () => string };

// Words ----------------------------------------------------------------------------------------------------

const EN = {
  back: "⬅️ Back",
  menu: "🏠 Main menu",
  send: "✅ Send",
  cancel: "✖️ Cancel",
  skip: "Skip",
  sharePhone: "📱 Send my number",
  badPhone: "That does not look like a phone number. Type it like {example}, or press the button below.",
  badEmail: "That does not look like an email. Type it like name@example.com.",
  noMail: "This address cannot receive mail — check it and type it again.",
  typo: "Did you mean {s}?",
  keep: "No, keep as typed",
  codeSent: "We sent a code to {email}. Type it here.",
  badCode: "The code does not match — try again.",
  codeTries: "Too many tries. Type your email again.",
  needText: "Type your answer, please.",
  needPhoto: "Send a photo, please.",
  pick: "Pick one of the options below.",
  summary: "Check your request:",
  sendHint: "Reply «send» to confirm.",
  cancelled: "Cancelled. What else can I help with?",
  unsubscribed: "Done — you will not get newsletters any more. You can still write here.",
  resub: "🔔 Subscribe again",
  resubscribed: "You are subscribed again.",
  ask: "Write your question — I will answer.",
  photo: "photo",
  holding: "Got it — I will check and answer you here shortly.",
  unsubscribe: "🔕 Unsubscribe",
};

const RU: typeof EN = {
  back: "⬅️ Назад",
  menu: "🏠 В главное меню",
  send: "✅ Отправить",
  cancel: "✖️ Отмена",
  skip: "Пропустить",
  sharePhone: "📱 Отправить мой номер",
  badPhone: "Не похоже на номер телефона. Напишите его так: {example} — или нажмите кнопку ниже.",
  badEmail: "Не похоже на email. Напишите так: name@example.com.",
  noMail: "На этот адрес не доходит почта — проверьте и напишите ещё раз.",
  typo: "Вы имели в виду {s}?",
  keep: "Нет, оставить как есть",
  codeSent: "Мы отправили код на {email}. Напишите его сюда.",
  badCode: "Код не подходит — попробуйте ещё раз.",
  codeTries: "Слишком много попыток. Напишите email ещё раз.",
  needText: "Напишите ответ, пожалуйста.",
  needPhoto: "Пришлите фото, пожалуйста.",
  pick: "Выберите один из вариантов ниже.",
  summary: "Проверьте заявку:",
  sendHint: "Ответьте «отправить», чтобы подтвердить.",
  cancelled: "Отменили. Чем ещё помочь?",
  unsubscribed: "Готово — рассылки больше не придут. Писать сюда можно по-прежнему.",
  resub: "🔔 Подписаться снова",
  resubscribed: "Вы снова подписаны.",
  ask: "Напишите ваш вопрос — я отвечу.",
  photo: "фото",
  holding: "Принято — уточню и отвечу вам здесь в ближайшее время.",
  unsubscribe: "🔕 Отписаться",
};

export type Words = typeof EN;

export function words(lang: string): Words {
  return lang === "ru" ? RU : EN;
}

function fill(s: string, vars: Record<string, string>): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** A value as the summary and the notification show it. */
export function valueText(v: FieldValue | undefined, w: Words = EN): string {
  if (v === undefined) return "—";
  if (typeof v === "string") return v;
  if ("e164" in v) return v.display;
  return `📷 ${w.photo}`;
}

// Engine ---------------------------------------------------------------------------------------------------

const BACK_WORDS = new Set(["back", "назад", "/back"]);
// The summary is confirmed by its button — or by a word: Instagram on a computer shows no buttons under a
// message, and a client there could not send the request at all (2026-11-27).
const SKIP_WORDS = new Set(["skip", "пропустить", "пропуск", "saltar", "omitir", "passer", "überspringen", "pular"]);
const SEND_WORDS = new Set(["send", "yes", "ok", "okay", "confirm", "submit", "отправить", "отправь", "да", "ок", "подтверждаю", "enviar", "sí", "envoyer", "oui", "senden", "ja", "sim"]);
const MENU_WORDS = new Set(["menu", "меню", "/menu", "main menu", "главное меню"]);

function norm(s: string): string {
  return s.trim().toLowerCase();
}

export function mainMenu(s: Scenario, text = s.greeting): Out {
  return { text, keyboard: "main" };
}

function buttonFor(s: Scenario, input: Input): ScenarioButton | undefined {
  if (input.data?.startsWith("b:")) return s.buttons.find((b) => b.id === input.data!.slice(2));
  const text = norm(input.text ?? "");
  if (!text) return undefined;
  const cmd = /^\/([a-z0-9_]+)(@\w+)?$/.exec(text)?.[1];
  if (cmd) return s.buttons.find((b) => b.id === cmd);
  return s.buttons.find((b) => norm(b.label) === text);
}

/**
 * Only Telegram has a «share my phone» button. On Instagram (and any other channel) a line that points at a button
 * nobody sees is a lie (lesson 2.4, 2026-11-30): drop that sentence, the person just types the number.
 */
const PHONE_BUTTON_HINT = /\s*(?:Press the button below or type it\.|Нажмите кнопку ниже или напишите его\.)\s*$/;
const PHONE_BUTTON_TAIL = /(?:,\s*or press the button below| — или нажмите кнопку ниже)(?=\.$)/;

export function phoneLabel(channel: string, label: string): string {
  return channel === "telegram" ? label : label.replace(PHONE_BUTTON_HINT, "").trim() || label;
}

export function badPhoneText(channel: string, text: string): string {
  return channel === "telegram" ? text : text.replace(PHONE_BUTTON_TAIL, "");
}

function stepPrompt(s: Scenario, step: ScenarioStep, w: Words): Out {
  const skip = step.required ? [] : [[{ text: w.skip, data: "skip" }]];
  if (step.type === "choice") {
    const opts = step.options ?? [];
    return { text: step.label, inline: [...opts.map((o, i) => [{ text: o, data: `c:${i}` }]), ...skip] };
  }
  if (step.type === "phone") {
    const label = phoneLabel(s.channel, step.label);
    return skip.length ? { text: label, inline: skip } : { text: label, keyboard: s.channel === "telegram" ? "contact" : "flow" };
  }
  return skip.length ? { text: step.label, inline: skip } : { text: step.label, keyboard: "flow" };
}

function summary(req: ScenarioRequest, flow: Flow, w: Words): Out {
  const lines = req.steps.filter((st) => flow.values[st.id] !== undefined).map((st) => `• ${st.name}: ${valueText(flow.values[st.id], w)}`);
  return {
    text: `${w.summary}\n\n${req.title}\n${lines.join("\n")}\n\n${w.sendHint}`,
    inline: [[{ text: w.send, data: "send" }], [{ text: w.back, data: "back" }, { text: w.cancel, data: "cancel" }]],
  };
}

function startRequest(s: Scenario, req: ScenarioRequest, w: Words): Result {
  const flow: Flow = { request: req.id, step: 0, values: {} };
  // The first message puts Back / Main menu on the keyboard, whatever the first step is.
  return { flow, out: [{ text: req.intro || `📝 ${req.title}`, keyboard: "flow" }, stepPrompt(s, req.steps[0], w)], effects: [] };
}

function advance(s: Scenario, req: ScenarioRequest, flow: Flow, w: Words): Result {
  const next: Flow = { ...flow, step: flow.step + 1, pending: undefined };
  if (next.step >= req.steps.length) return { flow: { ...next, step: req.steps.length - 1, summary: true }, out: [summary(req, next, w)], effects: [] };
  return { flow: next, out: [stepPrompt(s, req.steps[next.step], w)], effects: [] };
}

function accept(s: Scenario, req: ScenarioRequest, flow: Flow, value: FieldValue, w: Words): Result {
  const step = req.steps[flow.step];
  return advance(s, req, { ...flow, values: { ...flow.values, [step.id]: value } }, w);
}

function randomCode(): string {
  return String(Math.floor(100000 + Math.random() * 900000));
}

async function emailAccepted(s: Scenario, req: ScenarioRequest, flow: Flow, email: string, w: Words, deps: Deps): Promise<Result> {
  const step = req.steps[flow.step];
  if (!step.confirmByCode) return accept(s, req, flow, email, w);
  const code = (deps.code ?? randomCode)();
  return { flow: { ...flow, pending: { kind: "email_code", email, code, tries: 0 } }, out: [{ text: fill(w.codeSent, { email }), keyboard: "flow" }], effects: [{ type: "email_code", email, code }] };
}

async function emailInput(s: Scenario, req: ScenarioRequest, flow: Flow, text: string, w: Words, deps: Deps, skipTypo = false): Promise<Result> {
  const r = await checkEmail(text, { lookup: deps.lookup, skipTypo });
  if (r.ok === true) return emailAccepted(s, req, flow, r.email, w, deps);
  if (r.ok === "suggest") {
    return {
      flow: { ...flow, pending: { kind: "email_fix", email: r.email, suggestion: r.suggestion } },
      out: [{ text: fill(w.typo, { s: r.suggestion }), inline: [[{ text: `✅ ${r.suggestion}`.slice(0, 64), data: "fix:y" }], [{ text: w.keep, data: "fix:n" }]] }],
      effects: [],
    };
  }
  return { flow: { ...flow, pending: undefined }, out: [{ text: r.reason === "no_mail" ? w.noMail : w.badEmail }], effects: [] };
}

async function stepInput(s: Scenario, req: ScenarioRequest, flow: Flow, input: Input, w: Words, deps: Deps): Promise<Result> {
  const step = req.steps[flow.step];
  const text = input.text ?? "";
  // «Type «skip»» — the typed word skips too: Instagram on a computer shows no buttons (2026-11-27).
  if (!step.required && (input.data === "skip" || SKIP_WORDS.has(norm(text)) || norm(text) === norm(w.skip))) return advance(s, req, flow, w);

  if (flow.pending?.kind === "email_fix") {
    if (input.data === "fix:y") return emailInput(s, req, flow, flow.pending.suggestion, w, deps, true);
    if (input.data === "fix:n") return emailInput(s, req, flow, flow.pending.email, w, deps, true);
  }
  if (flow.pending?.kind === "email_code") {
    const p = flow.pending;
    if (text.replace(/\D/g, "") === p.code) return accept(s, req, { ...flow, pending: undefined }, p.email, w);
    if (p.tries + 1 >= 3) return { flow: { ...flow, pending: undefined }, out: [{ text: w.codeTries }], effects: [] };
    return { flow: { ...flow, pending: { ...p, tries: p.tries + 1 } }, out: [{ text: w.badCode }], effects: [] };
  }

  switch (step.type) {
    case "phone": {
      const v = parsePhone(input.contact ?? text, s.country);
      if (v) return accept(s, req, flow, v, w);
      return { flow, out: [{ text: badPhoneText(s.channel, fill(w.badPhone, { example: phoneExample(s.country) })), keyboard: s.channel === "telegram" ? "contact" : undefined }], effects: [] };
    }
    case "email":
      if (!text.trim()) return { flow, out: [{ text: w.badEmail }], effects: [] };
      return emailInput(s, req, flow, text, w, deps);
    case "photo":
      if (input.photo) return accept(s, req, flow, { photo: input.photo }, w);
      return { flow, out: [{ text: w.needPhoto }], effects: [] };
    case "choice": {
      const opts = step.options ?? [];
      const picked = input.data?.startsWith("c:") ? opts[Number(input.data.slice(2))] : parseChoice(text, opts);
      if (picked) return accept(s, req, flow, picked, w);
      return { flow, out: [{ ...stepPrompt(s, step, w), text: `${w.pick}\n\n${step.label}` }], effects: [] };
    }
    default: {
      const v = parseText(text);
      if (v) return accept(s, req, flow, v, w);
      return { flow, out: [{ text: w.needText }], effects: [] };
    }
  }
}

function pressButton(s: Scenario, b: ScenarioButton, w: Words, text: string): Result {
  switch (b.kind) {
    case "request": {
      const req = s.requests.find((r) => r.id === b.request)!;
      return startRequest(s, req, w);
    }
    case "link":
      return { flow: null, out: [{ text: b.answer!, inline: [[{ text: b.label, url: b.url }]] }], effects: [] };
    case "handoff":
      return { flow: null, out: [{ text: s.handoffText, keyboard: "main" }], effects: [{ type: "handoff", text }] };
    case "ask":
      return { flow: null, out: [{ text: b.answer || w.ask, keyboard: "main" }], effects: [] };
    case "custom":
      return { flow: null, out: [], effects: [{ type: "custom", button: b.id, text }] };
    default:
      return { flow: null, out: [{ text: b.answer!, keyboard: "main" }], effects: [] };
  }
}

/** The assistant suggested a request: start it as if its button was pressed. */
export function startRequestFlow(s: Scenario, requestId: string): Result | null {
  const req = s.requests.find((r) => r.id === requestId);
  return req ? startRequest(s, req, words(s.language)) : null;
}

/** One step of the conversation. `flow` is what `run` returned last time for this chat (or null). */
export async function run(s: Scenario, flow: Flow | null, input: Input, deps: Deps = {}): Promise<Result> {
  const w = words(s.language);
  const text = (input.text ?? "").trim();
  const low = norm(text);

  if (/^\/start\b/.test(low)) return { flow: null, out: [mainMenu(s)], effects: [] };
  if (low === "/stop" || input.data === "unsub" || input.data?.startsWith("unsub:")) {
    const b = input.data?.startsWith("unsub:") ? Number(input.data.slice(6)) || null : null;
    return { flow, out: [{ text: w.unsubscribed, inline: [[{ text: w.resub, data: "resub" }]] }], effects: [{ type: "unsubscribe", broadcast: b }] };
  }
  if (input.data === "resub") return { flow, out: [{ text: w.resubscribed, keyboard: "main" }], effects: [{ type: "resubscribe" }] };
  if (MENU_WORDS.has(low) || low === norm(w.menu) || input.data === "menu" || (flow && (input.data === "cancel" || low === norm(w.cancel)))) {
    return { flow: null, out: [mainMenu(s, flow ? w.cancelled : s.greeting)], effects: [] };
  }

  const req = flow ? s.requests.find((r) => r.id === flow.request) : undefined;
  if (flow && req) {
    if (BACK_WORDS.has(low) || low === norm(w.back) || input.data === "back") {
      if (flow.summary) return { flow: { ...flow, summary: false, pending: undefined }, out: [stepPrompt(s, req.steps[flow.step], w)], effects: [] };
      if (flow.step === 0) return { flow: null, out: [mainMenu(s, w.cancelled)], effects: [] };
      const prev = { ...flow, step: flow.step - 1, pending: undefined };
      return { flow: prev, out: [stepPrompt(s, req.steps[prev.step], w)], effects: [] };
    }
    if (flow.summary) {
      if (input.data === "send" || SEND_WORDS.has(low) || low === norm(w.send)) return { flow: null, out: [{ text: req.done, keyboard: "main" }], effects: [{ type: "request", request: req, values: flow.values }] };
      // A menu button pressed on the summary leaves the request.
      const b = buttonFor(s, input);
      if (b) return pressButton(s, b, w, text);
      return { flow, out: [summary(req, flow, w)], effects: [] };
    }
    // An old inline menu button leaves the request; anything else answers the current step.
    if (input.data?.startsWith("b:")) {
      const b = buttonFor(s, input);
      if (b) return pressButton(s, b, w, text);
    }
    return stepInput(s, req, flow, input, w, deps);
  }

  const b = buttonFor(s, input);
  if (b) return pressButton(s, b, w, text);
  if (!text) return { flow: null, out: input.photo ? [mainMenu(s, s.fallback)] : [], effects: [] };
  if (s.mode === "ai") return { flow: null, out: [], effects: [{ type: "ai", text }] };
  return { flow: null, out: [mainMenu(s, s.fallback)], effects: [] };
}

/** The menu keyboard: the main action alone on the first row, then two per row. */
export function menuRows(s: Scenario): string[][] {
  const labels = s.buttons.map((b) => b.label);
  const rows: string[][] = [labels.slice(0, 1)];
  for (let i = 1; i < labels.length; i += 2) rows.push(labels.slice(i, i + 2));
  return rows;
}
