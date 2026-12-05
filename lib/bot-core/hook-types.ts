/** The shape of `bot/hooks.ts` — the OWN layer: the person's wishes that the scenario does not cover. */

export type Channel = "telegram" | "instagram";

export type RequestField = { name: string; type: string; value: string; display: string };

export type SavedRequest = {
  id: number;
  channel: Channel;
  chat: string;
  kind: string;
  title: string;
  name: string;
  phone: string;
  email: string;
  source: string;
  fields: Record<string, RequestField>;
};

export type IncomingMessage = { channel: Channel; chat: string; text: string; name: string; username: string };

export type ExtraFact = { topic: string; question?: string; answer: string };

export type BotHooks = {
  /** After a request is saved and the owner notified: copy it to a CRM, a sheet, another app. */
  onRequest?: (req: SavedRequest) => Promise<void> | void;
  /**
   * Before the scenario, for a message outside a request. Return a text to answer it yourself, or
   * nothing to let the scenario answer.
   */
  onMessage?: (msg: IncomingMessage) => Promise<string | null | undefined | void> | string | null | undefined | void;
  /** Handlers of the scenario's buttons of kind "custom", by button id. Return the answer text. */
  customButtons?: Record<string, (msg: IncomingMessage) => Promise<string> | string>;
  /** Facts computed at answer time (today's schedule, stock left) — the assistant cites them like the rest. */
  extraFacts?: (msg: IncomingMessage) => Promise<ExtraFact[]> | ExtraFact[];
};
