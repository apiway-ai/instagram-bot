"use client";

/**
 * "What the bot knows": the facts by topic (source, "AI answers by itself" switch, New), what the bot
 * learned (✓ / ✕), adding, a price list, a refresh from the site — and "Test the bot", which lights
 * up the facts an answer used.
 */
import { Plus, Send } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { btn, btnCard, btnGhost, btnRow, card, Dialog, input, label, panelTitle, StatusPill, Switch, textarea, useToast } from "@/apiway-kit/design-system";
import { acceptLearned, markAllSeen, refreshFromSite, removeFact, saveFact, setAiMayAnswer, testAsk, uploadPriceList } from "@/lib/ai-responder/actions";
import type { Fact } from "@/lib/ai-responder/store";
import { t } from "@/lib/ai-responder/t";

const SOURCE: Record<string, string> = { brand: "From your brand", site: "From your website", file: "From a file", owner: "Added by you", brief: "From the brief", learned: "Learned from a chat" };

type Draft = { id?: number; topic: string; question: string; answer: string };

function FactDialog({ fact, topics, onClose }: { fact: Draft; topics: string[]; onClose: () => void }) {
  const [f, setF] = useState(fact);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <Dialog
      open
      title={fact.id ? t("Edit") : t("New fact")}
      size="question"
      onClose={onClose}
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          {fact.id ? (
            <button type="button" className={btnGhost} disabled={pending} onClick={() => start(async () => (await removeFact(fact.id!), onClose()))}>
              {t("Delete")}
            </button>
          ) : (
            <span />
          )}
          <button
            type="button"
            className={btn}
            disabled={pending || !f.answer.trim()}
            onClick={() =>
              start(async () => {
                const r = await saveFact(f);
                if (r.error) return toast(r.error, "error");
                toast(t("Saved"));
                onClose();
              })
            }
          >
            {t("Save")}
          </button>
        </div>
      }
    >
      <label className="block">
        <span className={label}>{t("Topic")}</span>
        <input className={input} list="knowledge-topics" value={f.topic} placeholder={t("Prices, Hours, Delivery…")} onChange={(e) => setF({ ...f, topic: e.target.value })} />
        <datalist id="knowledge-topics">
          {topics.map((x) => (
            <option key={x} value={x} />
          ))}
        </datalist>
      </label>
      <label className="mt-3 block">
        <span className={label}>{t("How a client asks (optional)")}</span>
        <input className={input} value={f.question} onChange={(e) => setF({ ...f, question: e.target.value })} />
      </label>
      <label className="mt-3 block">
        <span className={label}>{t("The answer — exactly as it is true for you")}</span>
        <textarea className={textarea} value={f.answer} onChange={(e) => setF({ ...f, answer: e.target.value })} />
      </label>
    </Dialog>
  );
}

function TestPanel({ onUsed }: { onUsed: (ids: number[]) => void }) {
  const [text, setText] = useState("");
  const [chat, setChat] = useState<{ from: "client" | "bot"; text: string; note?: string }[]>([]);
  const [pending, start] = useTransition();
  const NOTE: Record<string, string> = {
    send: "It would send this by itself.",
    draft: "It would show you this first.",
    handoff: "It would pass this to you.",
    off: "No AI now — the bot answers from the menu.",
  };
  return (
    <section className={card + " flex flex-col"}>
      <h2 className={panelTitle}>{t("Test the bot")}</h2>
      <p className="mt-1 text-[12px] text-app-ink-muted">{t("Ask as a client would. Nothing is sent to anyone; the facts it used light up in the list.")}</p>
      <div className="mt-3 flex min-h-40 flex-1 flex-col gap-2 overflow-y-auto">
        {chat.map((m, i) => (
          <div key={i} className={"max-w-[85%] rounded-[14px] px-3 py-2 text-[12px] leading-5 " + (m.from === "client" ? "self-end bg-app-foreground text-app-bg" : "self-start bg-app-plane")}>
            <p className="whitespace-pre-wrap text-pretty">{m.text || "—"}</p>
            {m.note ? <p className="mt-1 text-[11px] text-app-ink-muted">{m.note}</p> : null}
          </div>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          const q = text.trim();
          if (!q) return;
          setText("");
          const past = chat.map(({ from, text: tx }) => ({ from, text: tx }));
          setChat((c) => [...c, { from: "client", text: q }]);
          start(async () => {
            const r = await testAsk(q, past);
            onUsed(r.factIds);
            setChat((c) => [...c, { from: "bot", text: r.reply, note: t(NOTE[r.outcome] ?? "") }]);
          });
        }}
      >
        <input className={input} value={text} placeholder={t("How much is…?")} aria-label={t("Question")} onChange={(e) => setText(e.target.value)} />
        <button type="submit" className={btnCard} disabled={pending || !text.trim()} aria-label={t("Ask")}>
          <Send size={14} aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}

function ImportCard() {
  const [url, setUrl] = useState("");
  const [pasted, setPasted] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [pending, start] = useTransition();
  const toast = useToast();
  const say = (r: { found?: number; error?: string }) => (r.error ? toast(r.error, "error") : toast(t("Found {n}", { n: r.found ?? 0 })));
  return (
    <section className={card}>
      <h2 className={panelTitle}>{t("Add from your material")}</h2>
      <form className="mt-3 flex gap-2" onSubmit={(e) => (e.preventDefault(), start(async () => say(await refreshFromSite(url))))}>
        <input className={input} placeholder="https://" aria-label={t("Your website")} value={url} onChange={(e) => setUrl(e.target.value)} />
        <button type="submit" className={btnCard} disabled={pending || !url.trim()}>
          {t("Refresh from the site")}
        </button>
      </form>
      <div
        className={"mt-3 rounded-[16px] border border-dashed px-4 py-3 text-[12px] " + (drag ? "border-app-foreground bg-app-hover" : "border-app-rule")}
        onDragOver={(e) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => (e.preventDefault(), setDrag(false), setFile(e.dataTransfer.files[0] ?? null))}
      >
        <label className="flex cursor-pointer items-center gap-2">
          <span className="flex-1 text-app-ink-muted">{file ? file.name : t("Drop a price list here (TXT or CSV — save Excel as CSV) or choose it")}</span>
          <input type="file" accept=".txt,.csv,.tsv,.md,text/*" className="hidden" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <span className="underline">{t("Choose")}</span>
        </label>
      </div>
      <textarea className={textarea + " mt-2 min-h-16"} placeholder={t("…or paste the price list here")} value={pasted} onChange={(e) => setPasted(e.target.value)} />
      <button
        type="button"
        className={btnCard + " mt-2"}
        disabled={pending || (!file && !pasted.trim())}
        onClick={() =>
          start(async () => {
            const f = new FormData();
            if (file) f.set("file", file);
            f.set("text", pasted);
            const r = await uploadPriceList(f);
            say(r);
            if (!r.error) (setFile(null), setPasted(""));
          })
        }
      >
        {t("Upload the price list")}
      </button>
    </section>
  );
}

export function KnowledgeScreen({ facts, learned }: { facts: Fact[]; learned: Fact[] }) {
  const [used, setUsed] = useState<number[]>([]);
  const [editing, setEditing] = useState<Draft | null>(null);
  const [, start] = useTransition();
  const router = useRouter();
  const topics = [...new Set(facts.map((f) => f.topic || t("General")))];
  const fresh = facts.filter((f) => !f.seen).length;
  const counters = [
    { n: facts.length, label: t("facts") },
    { n: topics.length, label: t("topics") },
    { n: facts.filter((f) => f.ai_may_answer).length, label: t("the AI answers by itself") },
    { n: fresh, label: t("new") },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {counters.map((c) => (
          <span key={c.label} className="whitespace-nowrap rounded-full bg-white px-3 py-1.5 text-[12px] shadow-app-card-soft">
            <b className="font-medium">{c.n}</b> {c.label}
          </span>
        ))}
        {fresh ? (
          <button type="button" className={btnRow} onClick={() => start(async () => (await markAllSeen(), router.refresh()))}>
            {t("Mark all as seen")}
          </button>
        ) : null}
        <button type="button" className={btnCard + " ml-auto"} onClick={() => setEditing({ topic: "", question: "", answer: "" })}>
          <Plus size={14} aria-hidden="true" />
          {t("Add a fact")}
        </button>
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex flex-col gap-4">
          {learned.length ? (
            <section className={card}>
              <h2 className={panelTitle}>{t("The bot learned something new")}</h2>
              <p className="mt-1 text-[12px] text-app-ink-muted">{t("Your answers to questions it could not answer. Keep them, and it answers them next time.")}</p>
              <ul className="mt-3 space-y-3">
                {learned.map((f) => (
                  <li key={f.id} className="flex items-start gap-3 text-[12px]">
                    <div className="min-w-0 flex-1">
                      <p className="font-medium">{f.question}</p>
                      <p className="text-pretty text-app-ink-muted">{f.answer}</p>
                    </div>
                    <button type="button" className={btnRow} onClick={() => start(() => acceptLearned(f.id, true))} aria-label={t("Keep")}>
                      ✓ {t("Keep")}
                    </button>
                    <button type="button" className={btnRow} onClick={() => start(() => acceptLearned(f.id, false))} aria-label={t("Forget")}>
                      ✕
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {facts.length === 0 ? (
            <section className={card}>
              <p className="text-pretty text-[13px] text-app-ink-muted">{t("The bot knows nothing yet. Add prices, hours and conditions — or take them from your site or a price list.")}</p>
            </section>
          ) : null}
          {topics.map((topic) => (
            <section key={topic} className={card}>
              <h2 className={panelTitle}>{topic}</h2>
              <ul className="mt-2 divide-y divide-app-rule">
                {facts
                  .filter((f) => (f.topic || t("General")) === topic)
                  .map((f) => (
                    <li key={f.id} className={"flex items-start gap-3 py-2.5 text-[12px] transition-colors " + (used.includes(f.id) ? "-mx-2 rounded-[12px] bg-app-info/40 px-2" : "")}>
                      <button type="button" className="min-w-0 flex-1 text-left" onClick={() => setEditing({ id: f.id, topic: f.topic, question: f.question, answer: f.answer })}>
                        {f.question ? <span className="block font-medium">{f.question}</span> : null}
                        <span className="block text-pretty text-app-ink-muted">{f.answer}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-app-ink-soft">
                          <span title={f.source_ref || undefined}>{t(SOURCE[f.source] ?? f.source)}</span>
                          {!f.seen ? <StatusPill tone="info" size="compact">{t("New")}</StatusPill> : null}
                          {f.is_example ? <span>{t("Example")}</span> : null}
                        </span>
                      </button>
                      <span className="flex shrink-0 items-center gap-2 whitespace-nowrap text-[11px] text-app-ink-muted">
                        {t("AI answers by itself")}
                        <Switch on={f.ai_may_answer} ariaLabel={t("AI answers by itself")} onToggle={(on) => start(() => setAiMayAnswer(f.id, on))} />
                      </span>
                    </li>
                  ))}
              </ul>
            </section>
          ))}
        </div>
        <div className="flex flex-col gap-4">
          <TestPanel onUsed={setUsed} />
          <ImportCard />
        </div>
      </div>
      {editing ? <FactDialog fact={editing} topics={topics} onClose={() => (setEditing(null), router.refresh())} /> : null}
    </>
  );
}
