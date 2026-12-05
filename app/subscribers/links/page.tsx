import QRCode from "qrcode";

import { card, cardGrid, pageTitle, panelTitle } from "@/apiway-kit/design-system";
import { Shell } from "@/components/Shell";
import { SubscriberTabs } from "@/components/bot-core/Tabs";
import { CopyButton, DeleteLink, LinkForm } from "@/components/bot-core/controls";
import { rows } from "@/lib/bot-core/rows";
import { t } from "@/lib/bot-core/t";
import { botInfo, onTestBot } from "@/lib/bot-core/telegram";

type LinkRow = { id: number; label: string; is_example: boolean; subscribers: number; requests: number };

/** "Link for ads": a label → t.me/<bot>?start=<label>, its QR, and who came through it. */
export default async function LinksPage() {
  const [bot, links] = await Promise.all([
    botInfo(),
    rows<LinkRow>(
      `select l.id, l.label, l.is_example,
         (select count(*)::int from bot_subscribers s where s.source = l.label) as subscribers,
         (select count(*)::int from bot_requests r where r.source = l.label) as requests
       from bot_links l order by l.id desc`,
    ),
  ]);
  const username = bot && !onTestBot() ? bot.username : "";
  const withQr = await Promise.all(
    links.map(async (l) => {
      const url = username ? `https://t.me/${username}?start=${l.label}` : "";
      return { ...l, url, qr: url ? await QRCode.toString(url, { type: "svg", margin: 1, width: 132 }) : "" };
    }),
  );
  return (
    <Shell active="subscribers">
      <h1 className={pageTitle}>{t("Links for ads")}</h1>
      <SubscriberTabs active="links" />
      <div className={cardGrid}>
        <section className={card}>
          <h2 className={panelTitle}>{t("New link")}</h2>
          <p className="mt-2 text-pretty text-[12px] leading-relaxed text-app-ink-muted">
            {t("One link per ad or place (Instagram, a flyer, a partner). Everyone who opens the bot through it is marked with its name — you see which ad brings people and requests.")}
          </p>
          <LinkForm />
          {!username ? <p className="mt-2 text-[12px] text-app-ink-soft">{t("Connect your own bot — links point to it.")}</p> : null}
        </section>
        {withQr.map((l) => (
          <section key={l.id} className={card}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className={panelTitle}>{l.label}</h2>
                <p className="mt-1 text-[12px] text-app-ink-muted">
                  {t("{a} people · {b} requests", { a: l.subscribers, b: l.requests })}
                  {l.is_example ? ` · ${t("Example")}` : ""}
                </p>
              </div>
              <DeleteLink id={l.id} />
            </div>
            {l.url ? (
              <>
                <div className="mt-3 flex items-center gap-2">
                  <code className="min-w-0 flex-1 truncate rounded bg-app-plane px-2 py-1.5 text-[11px]">{l.url}</code>
                  <CopyButton text={l.url} />
                </div>
                <div className="mt-3 w-[132px]" aria-label={t("QR code")} dangerouslySetInnerHTML={{ __html: l.qr }} />
              </>
            ) : null}
          </section>
        ))}
      </div>
    </Shell>
  );
}
