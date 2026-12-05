"use client";

/** Drafts waiting for the owner, the feed "What the AI answered" with 👍 / 👎, open handoffs, autonomy offers. */
import Link from "next/link";
import { useState, useTransition } from "react";

import { btn, btnCard, btnGhost, btnRow, card, panelTitle, textarea, useToast } from "@/apiway-kit/design-system";
import { allowTopic, answerInstead, approveDraft, dropDraft, finishHandoff, rateAnswer } from "@/lib/ai-responder/actions";
import { t } from "@/lib/ai-responder/t";

export type DraftView = { id: number; question: string; reply: string; reason: string; detail: string; topic: string; who: string; subscriberId: number | null; closesAt: string | null; when: string };
export type FeedView = { id: number; question: string; reply: string; topic: string; rating: number | null; status: string; who: string; when: string };
export type HandoffView = { id: number; question: string; who: string; subscriberId: number | null; when: string };

const REASON: Record<string, string> = {
  review: "you asked to see answers first",
  numbers: "it has a number that is not in your data",
  not_allowed: "the topic is set to “you approve first”",
  unknown_fact: "it cites data that does not exist",
  bad_json: "the assistant could not answer properly",
};

function DraftCard({ d }: { d: DraftView }) {
  const [mode, setMode] = useState<"view" | "edit" | "own">("view");
  const [text, setText] = useState(d.reply);
  const [pending, start] = useTransition();
  const toast = useToast();
  const run = (fn: () => Promise<{ error?: string } | void>) => start(async () => {
    const r = await fn();
    if (r && r.error) toast(r.error, "error");
    else toast(t("Sent"));
  });
  return (
    <li className="py-3 text-[12px]">
      <p className="text-app-ink-muted">
        {d.subscriberId ? (
          <Link className="text-app-foreground underline-offset-2 hover:underline" href={`/subscribers/${d.subscriberId}`}>
            {d.who}
          </Link>
        ) : (
          d.who
        )}{" "}
        · {d.when}
        {d.closesAt ? <span className="ml-1 text-app-warn">· {t("Instagram closes the chat at {time}", { time: d.closesAt })}</span> : null}
      </p>
      <p className="mt-1 font-medium">{d.question}</p>
      {mode === "view" ? (
        <p className="mt-1 whitespace-pre-wrap text-pretty rounded-[12px] bg-app-plane px-3 py-2">{d.reply || t("The assistant has no answer — write yours.")}</p>
      ) : (
        <textarea className={textarea + " mt-1"} value={text} onChange={(e) => setText(e.target.value)} placeholder={t("Your answer")} />
      )}
      <p className="mt-1 text-[11px] text-app-ink-soft">
        {t("Waits for you because")} {t(REASON[d.reason] ?? d.reason)}
        {d.detail ? ` (${d.detail})` : ""}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {mode === "view" ? (
          <>
            {d.reply ? (
              <button type="button" className={btnCard} disabled={pending} onClick={() => run(() => approveDraft(d.id))}>
                {t("Send")}
              </button>
            ) : null}
            {d.reply ? (
              <button type="button" className={btnRow} onClick={() => setMode("edit")}>
                {t("Edit")}
              </button>
            ) : null}
            <button type="button" className={btnRow} onClick={() => (setText(""), setMode("own"))}>
              {t("I'll answer")}
            </button>
            <button type="button" className={btnRow} disabled={pending} onClick={() => start(() => dropDraft(d.id))}>
              {t("Skip")}
            </button>
          </>
        ) : (
          <>
            <button type="button" className={btnCard} disabled={pending || !text.trim()} onClick={() => run(() => answerInstead(d.id, text, mode === "edit"))}>
              {t("Send")}
            </button>
            <button type="button" className={btnRow} onClick={() => setMode("view")}>
              {t("Cancel")}
            </button>
          </>
        )}
      </div>
    </li>
  );
}

export function AnswersScreen({ drafts, feed, handoffs, offers }: { drafts: DraftView[]; feed: FeedView[]; handoffs: HandoffView[]; offers: { topic: string; unchanged: number; total: number }[] }) {
  const [, start] = useTransition();
  const [rated, setRated] = useState<Record<number, number>>({});
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      <div className="flex flex-col gap-4">
        {offers.map((o) => (
          <section key={o.topic} className={card}>
            <h2 className={panelTitle}>{t("Let it answer “{topic}” by itself?", { topic: o.topic })}</h2>
            <p className="mt-1 text-[12px] text-app-ink-muted">{t("{a} of the last {b} answers on this topic you sent without changes.", { a: o.unchanged, b: o.total })}</p>
            <button type="button" className={btn + " mt-3"} onClick={() => start(() => allowTopic(o.topic))}>
              {t("Yes, let it answer")}
            </button>
          </section>
        ))}
        <section className={card}>
          <h2 className={panelTitle}>{t("Waiting for you")}</h2>
          {drafts.length === 0 && handoffs.length === 0 ? <p className="mt-2 text-[12px] text-app-ink-muted">{t("Nothing waits for you. Drafts of the assistant and clients asking for a person appear here.")}</p> : null}
          <ul className="divide-y divide-app-rule">
            {drafts.map((d) => (
              <DraftCard key={d.id} d={d} />
            ))}
            {handoffs.map((h) => (
              <li key={`h${h.id}`} className="py-3 text-[12px]">
                <p className="text-app-ink-muted">
                  🙋 {h.who} · {h.when}
                </p>
                <p className="mt-1 font-medium">{h.question || t("Asked for a person")}</p>
                <div className="mt-2 flex gap-2">
                  {h.subscriberId ? (
                    <Link className={btnCard} href={`/subscribers/${h.subscriberId}`}>
                      {t("Answer")}
                    </Link>
                  ) : null}
                  <button type="button" className={btnRow} onClick={() => start(() => finishHandoff(h.id))}>
                    {t("Done")}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <section className={card + " self-start"}>
        <h2 className={panelTitle}>{t("What the AI answered")}</h2>
        <p className="mt-1 text-[12px] text-app-ink-muted">{t("👎 on a wrong answer sends its topic back to “you approve first”.")}</p>
        {feed.length === 0 ? <p className="mt-2 text-[12px] text-app-ink-muted">{t("The assistant's answers to clients will appear here.")}</p> : null}
        <ul className="mt-2 divide-y divide-app-rule">
          {feed.map((a) => {
            const r = rated[a.id] ?? a.rating;
            return (
              <li key={a.id} className="py-3 text-[12px]">
                <p className="text-app-ink-muted">
                  {a.who} · {a.when}
                  {a.topic ? ` · ${a.topic}` : ""}
                  {a.status !== "sent" ? ` · ${t("after your OK")}` : ""}
                </p>
                <p className="mt-1 font-medium">{a.question}</p>
                <p className="mt-1 whitespace-pre-wrap text-pretty text-app-ink-muted">{a.reply}</p>
                <div className="mt-2 flex gap-2">
                  {[1, -1].map((v) => (
                    <button
                      key={v}
                      type="button"
                      className={v === r ? btnGhost + " h-[34px] border-app-foreground px-3" : btnRow}
                      aria-pressed={v === r}
                      onClick={() => (setRated({ ...rated, [a.id]: v }), start(() => rateAnswer(a.id, v as 1 | -1)))}
                    >
                      {v === 1 ? "👍" : "👎"}
                    </button>
                  ))}
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
