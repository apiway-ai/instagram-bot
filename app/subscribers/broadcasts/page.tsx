import { StatusPill, pageTitle, panelTitle, tableWrap, td, th, tr } from "@/apiway-kit/design-system";
import { scenario } from "@/bot/scenario";
import { Shell } from "@/components/Shell";
import { BroadcastForm } from "@/components/bot-core/BroadcastForm";
import { SubscriberTabs } from "@/components/bot-core/Tabs";
import { StopBroadcast } from "@/components/bot-core/controls";
import { listBroadcasts } from "@/lib/bot-core/broadcasts";
import { sourcesInUse } from "@/lib/bot-core/store";
import { t } from "@/lib/bot-core/t";
import { dateText } from "@/lib/i18n";
import { isPreview } from "@/lib/slot";

export default async function BroadcastsPage() {
  if (scenario.channel !== "telegram") {
    return (
      <Shell active="subscribers">
        <p className="text-[13px] text-app-ink-muted">{t("Instagram does not allow broadcasts — the bot answers only people who wrote in the last 24 hours.")}</p>
      </Shell>
    );
  }
  const [list, sources] = await Promise.all([listBroadcasts(), sourcesInUse()]);
  const why = isPreview()
    ? t("Broadcasts go out only from the published app. Press “Publish” in Apiway, then send from there.")
    : !process.env.TELEGRAM_BOT_TOKEN
      ? t("Connect your own bot first — the Apiway test bot does not send broadcasts.")
      : "";
  return (
    <Shell active="subscribers">
      <h1 className={pageTitle}>{t("Broadcasts")}</h1>
      <SubscriberTabs active="broadcasts" />
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,560px)_minmax(0,1fr)]">
        <BroadcastForm sources={sources} first={list.filter((b) => !b.is_example).length === 0} canSend={!why} why={why} />
        <div className={tableWrap + " self-start"}>
          <h2 className={panelTitle + " px-5 pb-2 pt-[18px]"}>{t("Sent")}</h2>
          {list.length === 0 ? (
            <p className="px-5 pb-8 text-[13px] text-app-ink-muted">{t("Your broadcasts and how they went will appear here.")}</p>
          ) : (
            <table className="w-full table-fixed">
              <thead>
                <tr>
                  <th className={th}>{t("Text")}</th>
                  <th className={th + " w-[120px]"}>{t("Status")}</th>
                  <th className={th + " w-[36%]"}>{t("Result")}</th>
                </tr>
              </thead>
              <tbody>
                {list.map((b) => (
                  <tr key={b.id} className={tr}>
                    <td className={td}>
                      <p className="line-clamp-2 text-pretty">{b.has_photo ? "📷 " : ""}{b.text}</p>
                      <span className="text-[11px] text-app-ink-muted">
                        {dateText(b.created_at, true)}
                        {b.is_example ? ` · ${t("Example")}` : ""}
                      </span>
                    </td>
                    <td className={td}>
                      <StatusPill tone={b.status === "done" ? "ok" : b.status === "sending" ? "info" : "neutral"} size="row">
                        {b.status === "done" ? t("Done") : b.status === "sending" ? t("Sending") : t("Stopped")}
                      </StatusPill>
                      {b.status === "sending" && !b.is_example ? <StopBroadcast id={b.id} /> : null}
                    </td>
                    <td className={td + " text-[11px] leading-5"}>
                      {t("Sent {a} of {b}", { a: b.delivered + b.blocked + b.failed, b: b.total })}
                      <br />
                      {t("Delivered {a} · blocked {b} · unsubscribed {c}", { a: b.delivered, b: b.blocked, c: b.unsubscribed })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Shell>
  );
}
