import type { ReactNode } from "react";
import { notFound } from "next/navigation";

import { StatusPill, card, pageTitle, panelTitle } from "@/apiway-kit/design-system";
import { scenario } from "@/bot/scenario";
import { Shell } from "@/components/Shell";
import { DeleteData, NoteForm, RequestStatus, WriteBox } from "@/components/bot-core/controls";
import { parsePhone } from "@/lib/bot-core/fields";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/bot-core/labels";
import { row } from "@/lib/bot-core/rows";
import { history, listRequests, type Subscriber } from "@/lib/bot-core/store";
import { t } from "@/lib/bot-core/t";
import { dateText } from "@/lib/i18n";

export default async function SubscriberPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const s = /^\d+$/.test(id) ? await row<Subscriber>("select * from bot_subscribers where id = $1", [Number(id)]) : null;
  if (!s) notFound();
  const [messages, requests] = await Promise.all([history(s.channel, s.chat, 200), listRequests({ channel: s.channel, chat: s.chat })]);
  const phone = s.phone ? parsePhone(s.phone, scenario.country) : null;
  const lastIn = s.last_in_at ? new Date(s.last_in_at).getTime() : 0;
  const closed = s.channel === "instagram" && Date.now() - lastIn > 24 * 3600_000 ? t("Instagram lets you answer only within 24 hours of the client's last message.") : s.status === "blocked" ? t("This client blocked the bot.") : "";
  const facts: [string, ReactNode][] = [
    [t("Phone"), phone ? <a href={phone.tel}>{phone.display}</a> : s.phone || "—"],
    [t("Email"), s.email ? <a href={`mailto:${s.email}`}>{s.email}</a> : "—"],
    [t("Username"), s.username ? (s.channel === "telegram" ? <a href={`https://t.me/${s.username}`}>@{s.username}</a> : `@${s.username}`) : "—"],
    [t("Source"), s.source || "—"],
    [t("First message"), dateText(s.first_seen_at, true)],
    [t("Last message"), dateText(s.last_seen_at, true)],
  ];
  return (
    <Shell active="subscribers" back={{ href: "/subscribers", label: t("Subscribers") }}>
      <h1 className={pageTitle}>{s.name || t("Client")}</h1>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
        <section className={card}>
          <h2 className={panelTitle}>{t("Conversation")}</h2>
          <div className="mt-3 flex max-h-[60vh] flex-col gap-2 overflow-y-auto pr-1">
            {messages.length === 0 ? <p className="text-[12px] text-app-ink-muted">{t("No messages yet.")}</p> : null}
            {messages.map((m) => (
              <div key={m.id} className={"max-w-[80%] rounded-[14px] px-3 py-2 text-[12px] leading-5 " + (m.direction === "in" ? "self-start bg-app-plane" : "self-end bg-app-foreground text-app-bg")}>
                <p className="whitespace-pre-wrap text-pretty">{m.text}</p>
                <p className={"mt-1 text-[11px] " + (m.direction === "in" ? "text-app-ink-muted" : "text-app-bg/70")}>
                  {m.direction === "out" ? (m.by_owner ? t("You") : t("Bot")) + " · " : ""}
                  {dateText(m.created_at, true)}
                </p>
              </div>
            ))}
          </div>
          <WriteBox id={s.id} disabled={closed || undefined} />
        </section>
        <div className="flex flex-col gap-4">
          <section className={card}>
            <div className="flex items-center justify-between gap-3">
              <h2 className={panelTitle}>{s.name || t("Client")}</h2>
              <StatusPill tone={STATUS_TONE[s.status] ?? "neutral"} size="row">
                {t(STATUS_LABEL[s.status] ?? s.status)}
              </StatusPill>
            </div>
            <dl className="mt-3 grid grid-cols-[110px_1fr] gap-y-1.5 text-[12px]">
              {facts.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-app-ink-muted">{k}</dt>
                  <dd className="truncate">{v}</dd>
                </div>
              ))}
            </dl>
            <NoteForm id={s.id} note={s.note} />
          </section>
          <section className={card}>
            <h2 className={panelTitle}>{t("Requests")}</h2>
            {requests.length === 0 ? <p className="mt-2 text-[12px] text-app-ink-muted">{t("No requests yet.")}</p> : null}
            <ul className="mt-2 space-y-3">
              {requests.map((r) => (
                <li key={r.id} className="text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">
                      №{r.id} · {r.title || t("Request")}
                    </span>
                    <RequestStatus id={r.id} status={r.status} />
                  </div>
                  <p className="mt-1 text-pretty text-app-ink-muted">
                    {Object.values(r.fields ?? {})
                      .map((f) => `${f.name}: ${f.display}`)
                      .join(" · ") || r.text}
                  </p>
                </li>
              ))}
            </ul>
          </section>
          <section className={card}>
            <h2 className={panelTitle}>{t("Personal data")}</h2>
            <p className="mt-2 text-pretty text-[12px] text-app-ink-muted">{t("If the client asks to be forgotten, delete everything the bot keeps about them.")}</p>
            <div className="mt-3">
              <DeleteData id={s.id} />
            </div>
          </section>
        </div>
      </div>
    </Shell>
  );
}
