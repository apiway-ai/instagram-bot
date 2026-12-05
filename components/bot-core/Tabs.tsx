import Link from "next/link";

import { tabItem, tabOff, tabOn, tabTrack } from "@/apiway-kit/design-system";
import { scenario } from "@/bot/scenario";
import { t } from "@/lib/bot-core/t";

/** Subscribers · Links for ads · Broadcasts (Telegram only — Instagram forbids them). */
export function SubscriberTabs({ active }: { active: "list" | "links" | "broadcasts" }) {
  const tabs = [
    { key: "list", href: "/subscribers", label: t("Subscribers") },
    ...(scenario.channel === "telegram" ? [{ key: "links", href: "/subscribers/links", label: t("Links for ads") }] : []),
    ...(scenario.channel === "telegram" && scenario.broadcasts ? [{ key: "broadcasts", href: "/subscribers/broadcasts", label: t("Broadcasts") }] : []),
  ];
  if (tabs.length < 2) return null;
  return (
    <nav className={tabTrack + " mb-4 max-w-xl"}>
      {tabs.map((x) => (
        <Link key={x.key} href={x.href} className={tabItem + "text-center " + (x.key === active ? tabOn : tabOff)}>
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
