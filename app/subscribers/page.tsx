import { Download, MessageCircle, Search } from "lucide-react";
import Link from "next/link";

import { StatusPill, btnHeaderWhite, btnRow, pageTitle, search, tableWrap, td, th, tr } from "@/apiway-kit/design-system";
import { scenario } from "@/bot/scenario";
import { Shell } from "@/components/Shell";
import { SubscriberTabs } from "@/components/bot-core/Tabs";
import { parsePhone } from "@/lib/bot-core/fields";
import { STATUS_LABEL, STATUS_TONE } from "@/lib/bot-core/labels";
import { countSubscribers, listSubscribers, sourcesInUse, type SubscriberFilter } from "@/lib/bot-core/store";
import { t } from "@/lib/bot-core/t";
import { dateText } from "@/lib/i18n";

type Params = { q?: string; status?: string; source?: string };


function href(p: Params, patch: Partial<Params>): string {
  const next = { ...p, ...patch };
  const qs = new URLSearchParams(Object.entries(next).filter(([, v]) => v) as [string, string][]).toString();
  return `/subscribers${qs ? `?${qs}` : ""}`;
}

export default async function SubscribersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const p = await searchParams;
  const filter: SubscriberFilter = { q: p.q, status: p.status && STATUS_LABEL[p.status] ? p.status : undefined, source: p.source || undefined };
  const [list, total, sources] = await Promise.all([listSubscribers(filter), countSubscribers(filter), sourcesInUse()]);
  const csv = `/subscribers/export?${new URLSearchParams(Object.entries(p).filter(([, v]) => v) as [string, string][]).toString()}`;
  const chip = (on: boolean) => "whitespace-nowrap rounded-full px-3 py-1.5 text-[12px] " + (on ? "bg-app-foreground text-app-bg" : "bg-white text-app-foreground shadow-app-card-soft hover:bg-app-hover");
  return (
    <Shell
      active="subscribers"
      action={
        <a className={btnHeaderWhite} href={csv}>
          <Download size={16} aria-hidden="true" />
          {t("Export CSV")}
        </a>
      }
    >
      <h1 className={pageTitle}>{t("Subscribers")}</h1>
      <SubscriberTabs active="list" />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <form className="relative w-full max-w-xs" action="/subscribers">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-app-ink-muted" aria-hidden="true" />
          <input name="q" defaultValue={p.q ?? ""} className={search} placeholder={t("Name, phone, email, note")} aria-label={t("Search")} />
          {p.status ? <input type="hidden" name="status" value={p.status} /> : null}
          {p.source ? <input type="hidden" name="source" value={p.source} /> : null}
        </form>
        <Link className={chip(!p.status)} href={href(p, { status: "" })}>
          {t("All")}
        </Link>
        {Object.keys(STATUS_LABEL).map((s) => (
          <Link key={s} className={chip(p.status === s)} href={href(p, { status: s })}>
            {t(STATUS_LABEL[s])}
          </Link>
        ))}
        {sources.map((s) => (
          <Link key={s} className={chip(p.source === s)} href={href(p, { source: p.source === s ? "" : s })}>
            {t("from “{label}”", { label: s })}
          </Link>
        ))}
      </div>
      <div className={tableWrap}>
        <p className="px-5 pb-1 pt-4 text-[12px] text-app-ink-muted">{t("{n} people", { n: total })}</p>
        {list.length === 0 ? (
          <p className="px-5 pb-8 text-[13px] text-app-ink-muted">{t("Everyone who writes to the bot appears here.")}</p>
        ) : (
          <table className="w-full table-fixed">
            <thead>
              <tr>
                <th className={th + " w-[26%]"}>{t("Name")}</th>
                <th className={th + " w-[20%]"}>{t("Phone")}</th>
                <th className={th + " hidden md:table-cell"}>{t("Email")}</th>
                <th className={th + " hidden w-[14%] lg:table-cell"}>{t("Source")}</th>
                <th className={th + " w-[140px]"}>{t("Status")}</th>
                <th className={th + " hidden w-[16%] sm:table-cell"}>{t("Last message")}</th>
                <th className={th + " w-[176px]"}>
                  <span className="sr-only">{t("Chat")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {list.map((s) => {
                const phone = s.phone ? parsePhone(s.phone, scenario.country) : null;
                return (
                  <tr key={s.id} className={tr}>
                    <td className={td}>
                      <Link className="underline-offset-2 hover:underline" href={`/subscribers/${s.id}`}>
                        {s.name || (s.username ? `@${s.username}` : t("Someone"))}
                      </Link>
                      {s.is_example ? <span className="ml-2 text-[11px] text-app-ink-soft">{t("Example")}</span> : null}
                      {s.requests ? <span className="block text-[11px] text-app-ink-muted">{t("{n} requests", { n: s.requests })}</span> : null}
                    </td>
                    <td className={td}>{phone ? <a href={phone.tel}>{phone.display}</a> : s.phone}</td>
                    <td className={td + " hidden truncate md:table-cell"}>{s.email}</td>
                    <td className={td + " hidden truncate lg:table-cell"}>{s.source}</td>
                    <td className={td}>
                      <StatusPill tone={STATUS_TONE[s.status] ?? "neutral"} size="row">
                        {t(STATUS_LABEL[s.status] ?? s.status)}
                      </StatusPill>
                    </td>
                    <td className={td + " hidden whitespace-nowrap text-app-ink-muted sm:table-cell"}>{dateText(s.last_seen_at, true)}</td>
                    <td className={td + " text-right"}>
                      {/* The conversation lives on the person's page; the name links there too, but nobody guesses that. */}
                      <Link className={btnRow} href={`/subscribers/${s.id}`}>
                        <MessageCircle size={14} aria-hidden />
                        {s.channel === "instagram" ? t("Open DM chat") : t("Open chat")}
                      </Link>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Shell>
  );
}
