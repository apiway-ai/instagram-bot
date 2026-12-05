"use client";

/** "How the assistant behaves": name, tone, how it answers, who takes over, the owner's special instructions. */
import { useState, useTransition } from "react";

import { btn, card, input, label, panelTitle, Select, Switch, textarea, useToast } from "@/apiway-kit/design-system";
import { saveAssistantSettings } from "@/lib/ai-responder/actions";
import type { Assistant } from "@/lib/ai-responder/assistant-schema";
import { t } from "@/lib/ai-responder/t";

export function AssistantForm({ initial, usedToday }: { initial: Assistant; usedToday: number }) {
  const [a, setA] = useState(initial);
  const [pending, start] = useTransition();
  const toast = useToast();
  const dirty = JSON.stringify(a) !== JSON.stringify(initial);
  const set = <K extends keyof Assistant>(k: K, v: Assistant[K]) => setA({ ...a, [k]: v });
  return (
    <form
      className="grid grid-cols-1 gap-4 lg:grid-cols-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await saveAssistantSettings(a);
          toast(r.error ?? t("Saved"), r.error ? "error" : "success");
        });
      }}
    >
      <section className={card}>
        <h2 className={panelTitle}>{t("How it answers")}</h2>
        <div className="mt-3 space-y-2">
          {(
            [
              ["auto", "By itself, only from your data (recommended)", "Answers what the facts cover; anything else, and any number not in your data, comes to you first."],
              ["review", "Shows me first", "Every answer comes to you as a draft: Send, Edit or answer yourself. Topics it gets right can be switched to “by itself”."],
            ] as const
          ).map(([v, title, hint]) => (
            <label key={v} className={"flex cursor-pointer gap-3 rounded-[16px] border px-4 py-3 " + (a.answerMode === v ? "border-app-foreground" : "border-app-rule")}>
              <input type="radio" name="mode" className="mt-1" checked={a.answerMode === v} onChange={() => set("answerMode", v)} />
              <span>
                <span className="block text-[13px] font-medium">{t(title)}</span>
                <span className="block text-pretty text-[12px] text-app-ink-muted">{t(hint)}</span>
              </span>
            </label>
          ))}
        </div>
        <label className="mt-4 block">
          <span className={label}>{t("AI answers a day")}</span>
          <input className={input + " max-w-[160px]"} type="number" min={0} max={5000} value={a.dailyLimit} onChange={(e) => set("dailyLimit", Math.max(0, Math.min(5000, Number(e.target.value) || 0)))} />
          <span className="mt-1 block text-[12px] text-app-ink-soft">{t("{n} used today. Over the limit the bot answers from its menu until tomorrow.", { n: usedToday })}</span>
        </label>
      </section>

      <section className={card}>
        <h2 className={panelTitle}>{t("Who it is")}</h2>
        <label className="mt-3 block">
          <span className={label}>{t("Name (optional)")}</span>
          <input className={input} value={a.name} maxLength={40} placeholder={t("e.g. Anna — or leave empty to speak as the company")} onChange={(e) => set("name", e.target.value)} />
        </label>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block">
            <span className={label}>{t("Tone")}</span>
            <Select
              ariaLabel={t("Tone")}
              value={a.tone}
              onChange={(v) => set("tone", v as Assistant["tone"])}
              options={[
                { value: "friendly", label: t("Friendly") },
                { value: "formal", label: t("Formal") },
                { value: "neutral", label: t("Neutral") },
              ]}
            />
          </label>
          <span className="flex items-center gap-2 pt-5 text-[12px]">
            <Switch on={a.emoji} onToggle={(v) => set("emoji", v)} ariaLabel={t("Emoji")} />
            {t("Emoji now and then")}
          </span>
        </div>
      </section>

      <section className={card}>
        <h2 className={panelTitle}>{t("When a person is needed")}</h2>
        <p className="mt-1 text-pretty text-[12px] text-app-ink-muted">{t("A complaint, a refund, “call a manager”, or a question your data does not answer — the assistant passes it on and tells the client what happens next.")}</p>
        <label className="mt-3 block">
          <span className={label}>{t("Who takes over")}</span>
          <input className={input} value={a.handoff.who} maxLength={80} placeholder={t("e.g. our manager Anna")} onChange={(e) => set("handoff", { ...a.handoff, who: e.target.value })} />
        </label>
        <label className="mt-3 block">
          <span className={label}>{t("What the client is told")}</span>
          <input className={input} value={a.handoff.how} maxLength={200} placeholder={t("e.g. will reply here within an hour")} onChange={(e) => set("handoff", { ...a.handoff, how: e.target.value })} />
        </label>
      </section>

      <section className={card}>
        <h2 className={panelTitle}>{t("Special instructions")}</h2>
        <p className="mt-1 text-pretty text-[12px] text-app-ink-muted">{t("Your wishes: what to stress, what to avoid. They never let it invent prices or discounts and never switch off its rules.")}</p>
        <textarea className={textarea + " mt-3 min-h-32"} maxLength={2000} value={a.instructions} placeholder={t("e.g. Always mention that the first measurement is free. Do not discuss delivery to other cities.")} onChange={(e) => set("instructions", e.target.value)} />
      </section>

      <div className="lg:col-span-2">
        <button type="submit" className={btn} disabled={pending || !dirty}>
          {t("Save")}
        </button>
      </div>
    </form>
  );
}
