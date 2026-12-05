import type { StatusTone } from "@/apiway-kit/design-system";

/** How a subscriber's status is shown (English keys, translated with t()). */
export const STATUS_TONE: Record<string, StatusTone> = { active: "ok", unsubscribed: "neutral", blocked: "danger" };
export const STATUS_LABEL: Record<string, string> = { active: "Active", unsubscribed: "Unsubscribed", blocked: "Blocked the bot" };
