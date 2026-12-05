import { StatusPill, card, cardGrid, pageTitle, panelTitle } from "@/apiway-kit/design-system";
import { apiway } from "@/apiway-kit/sdk";
import { scenario } from "@/bot/scenario";
import { Shell } from "@/components/Shell";
import { CopyButton } from "@/components/bot-core/controls";
import { menuRows } from "@/lib/bot-core/engine";
import { ownerCode } from "@/lib/bot-core/runtime";
import { ownerChat } from "@/lib/bot-core/store";
import { t } from "@/lib/bot-core/t";
import { botInfo, commandsFor, onTestBot } from "@/lib/bot-core/telegram";
import { isPreview } from "@/lib/slot";

const muted = "mt-2 text-pretty text-[12px] leading-relaxed text-app-ink-muted";

async function Connection() {
  if (scenario.channel === "instagram") {
    const ig = await apiway.instagram.status().catch(() => ({ connected: false, username: null }));
    return (
      <section className={card}>
        <div className="flex items-center justify-between gap-3">
          <h2 className={panelTitle}>{t("Instagram")}</h2>
          <StatusPill tone={ig.connected ? "ok" : "warn"} size="row">
            {ig.connected ? t("Connected") : t("Not connected")}
          </StatusPill>
        </div>
        <p className={muted}>
          {ig.connected
            ? t("Direct messages to @{name} come to the bot. It answers within 24 hours of each message, as Instagram requires.", { name: ig.username ?? "" })
            : t("Connect your Instagram to this app in Apiway: App Factory → the app → “Connect Instagram”. No Meta app or verification needed — it goes through Apiway.")}
        </p>
        {!ig.connected && process.env.APIWAY_APP_SETTINGS_URL ? (
          <a className="mt-3 inline-flex rounded-full bg-app-foreground px-4 py-2 text-[13px] font-medium text-app-background" href={process.env.APIWAY_APP_SETTINGS_URL} target="_blank" rel="noreferrer">
            {t("Connect Instagram")}
          </a>
        ) : null}
      </section>
    );
  }
  const bot = await botInfo();
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={panelTitle}>{t("Telegram")}</h2>
        <StatusPill tone={bot ? "ok" : "warn"} size="row">
          {bot ? (onTestBot() ? t("Test bot") : t("Connected")) : t("Not connected")}
        </StatusPill>
      </div>
      <p className={muted}>
        {bot ? (
          <>
            {t("Your bot is")}{" "}
            <a className="text-app-foreground underline" href={`https://t.me/${bot.username}`} target="_blank" rel="noreferrer">
              @{bot.username}
            </a>
            . {t("Write to it — replies and messages show up here.")}
          </>
        ) : (
          t("Create a bot with @BotFather in Telegram and connect it in Apiway — the token is typed there, never in a chat.")
        )}
      </p>
      {(!bot || onTestBot()) && process.env.APIWAY_APP_SETTINGS_URL ? (
        <a className="mt-3 inline-flex rounded-full bg-app-foreground px-4 py-2 text-[13px] font-medium text-app-background" href={`${process.env.APIWAY_APP_SETTINGS_URL}/connect-bot`} target="_blank" rel="noreferrer">
          {t("Connect bot")}
        </a>
      ) : null}
      {isPreview() ? (
        <p className="mt-2 text-pretty text-[12px] leading-relaxed text-app-ink-soft">
          {onTestBot()
            ? t("This preview runs on the Apiway test bot. Press “Test in Telegram” in Apiway to write to it. For clients, connect your own bot.")
            : t("The bot answers only in the published app. Press “Publish” in Apiway to switch it on.")}
        </p>
      ) : null}
    </section>
  );
}

async function OwnerCard() {
  if (scenario.channel !== "telegram") {
    return (
      <section className={card}>
        <h2 className={panelTitle}>{t("Notifications")}</h2>
        <p className={muted}>{t("New requests and drafts of the assistant come to you in Telegram from Apiway, with a link to this page.")}</p>
      </section>
    );
  }
  const [owner, bot] = await Promise.all([ownerChat(), botInfo()]);
  const code = ownerCode();
  const link = bot && code && !onTestBot() ? `https://t.me/${bot.username}?start=owner_${code}` : "";
  return (
    <section className={card}>
      <div className="flex items-center justify-between gap-3">
        <h2 className={panelTitle}>{t("Notifications in the bot")}</h2>
        <StatusPill tone={owner ? "ok" : "neutral"} size="row">
          {owner ? t("On") : t("Off")}
        </StatusPill>
      </div>
      <p className={muted}>
        {owner
          ? t("Requests and the assistant's drafts come to {name} in the bot, with buttons. Reply to a notification — the client gets your answer.", { name: owner.name || t("you") })
          : t("Get every request in the bot itself, with status buttons — and answer the client by replying to the notification.")}
      </p>
      {link ? (
        <a className="mt-3 inline-flex rounded-full bg-app-foreground px-4 py-2 text-[13px] font-medium text-app-background" href={link} target="_blank" rel="noreferrer">
          {owner ? t("Move notifications to another Telegram") : t("Get notifications here")}
        </a>
      ) : onTestBot() ? (
        <p className="mt-2 text-[12px] text-app-ink-soft">{t("On the Apiway test bot the notifications come to the chat you test from.")}</p>
      ) : null}
      {code && !link && !onTestBot() ? (
        <div className="mt-3 flex items-center gap-2 text-[12px]">
          <code className="rounded bg-app-plane px-2 py-1">/owner {code}</code>
          <CopyButton text={`/owner ${code}`} />
        </div>
      ) : null}
    </section>
  );
}

function MenuCard() {
  const rows = menuRows(scenario);
  return (
    <section className={card}>
      <h2 className={panelTitle}>{t("The menu")}</h2>
      <p className={muted}>{scenario.greeting}</p>
      <div className="mt-3 space-y-1.5">
        {rows.map((r, i) => (
          <div key={i} className="flex gap-1.5">
            {r.map((label) => (
              <span key={label} className="flex-1 whitespace-nowrap rounded-[10px] bg-app-plane px-3 py-2 text-center text-[12px]">
                {label}
              </span>
            ))}
          </div>
        ))}
      </div>
      {scenario.channel === "telegram" ? (
        <p className="mt-3 text-[12px] text-app-ink-muted">
          {t("Commands in the menu:")} {commandsFor("en").map((c) => `/${c.command}`).join(" ")}
        </p>
      ) : null}
      <p className="mt-2 text-pretty text-[12px] text-app-ink-soft">{t("This is the scenario you approved in Apiway. To change a button or a step, ask the agent.")}</p>
    </section>
  );
}

/** Instagram: comments under posts are answered by Apiway's Comment → DM, the DM then reaches this bot. */
function CommentsCard() {
  return (
    <section className={card}>
      <h2 className={panelTitle}>{t("Comments → Direct")}</h2>
      <p className={muted}>
        {t("People often ask in the comments. Turn on “Comment → DM” in Apiway (Instagram → Automations): a comment with a keyword gets a Direct message, and the conversation continues here with the bot.")}
      </p>
    </section>
  );
}

export default async function BotPage() {
  return (
    <Shell active="bot">
      <h1 className={pageTitle}>{t("Bot")}</h1>
      <div className={cardGrid}>
        <Connection />
        <OwnerCard />
        <MenuCard />
        {scenario.channel === "instagram" ? <CommentsCard /> : null}
      </div>
    </Shell>
  );
}
