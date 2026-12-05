/**
 * The broadcast queue's decisions, apart from the database and Telegram so they are testable: send a
 * claimed batch at ~25 messages a second, and for each answer decide what happens to that recipient.
 * Telegram's own limit is ~30/s per bot; 429 carries `retry_after` — then everything waits that long.
 */
export const PER_SECOND = 25;
export const MAX_ATTEMPTS = 3;

export type SendAnswer = { ok: true } | { ok: false; status: number; retryAfter?: number; description?: string };

export type Outcome =
  | { status: "delivered" }
  | { status: "blocked" }
  | { status: "failed"; error: string }
  | { status: "pending"; retryInMs: number; error: string };

/** What one Telegram answer means for its recipient. Pure. */
export function outcomeOf(answer: SendAnswer, attempts: number): Outcome {
  if (answer.ok) return { status: "delivered" };
  const d = answer.description ?? "";
  // 403: the person blocked the bot or deleted their account — never write to them again.
  if (answer.status === 403) return { status: "blocked" };
  if (answer.status === 429) return { status: "pending", retryInMs: Math.max(1, answer.retryAfter ?? 5) * 1000, error: "429" };
  // 400 "chat not found" and friends will not get better with retries.
  if (answer.status === 400) return /chat not found|user is deactivated|bot was blocked/i.test(d) ? { status: "blocked" } : { status: "failed", error: d.slice(0, 200) };
  if (attempts >= MAX_ATTEMPTS) return { status: "failed", error: d.slice(0, 200) || String(answer.status) };
  return { status: "pending", retryInMs: 30_000 * attempts, error: d.slice(0, 200) || String(answer.status) };
}

export type Recipient = { id: number; chat: string; attempts: number };

/**
 * Sends a claimed batch in order at PER_SECOND. On a 429 it stops: that recipient and the rest of the
 * batch go back to the queue, and the caller waits `pauseMs` before the next batch.
 */
export async function sendBatch<R extends Recipient>(
  batch: R[],
  send: (r: R) => Promise<SendAnswer>,
  record: (r: R, o: Outcome) => Promise<void>,
  sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<{ pauseMs: number }> {
  const gap = Math.ceil(1000 / PER_SECOND);
  for (let i = 0; i < batch.length; i++) {
    const r = batch[i];
    let answer: SendAnswer;
    try {
      answer = await send(r);
    } catch (e) {
      answer = { ok: false, status: 0, description: e instanceof Error ? e.message : "network" };
    }
    const o = outcomeOf(answer, r.attempts);
    await record(r, o);
    if (o.status === "pending" && o.error === "429") {
      for (const rest of batch.slice(i + 1)) await record({ ...rest, attempts: rest.attempts - 1 }, { status: "pending", retryInMs: o.retryInMs, error: "" });
      return { pauseMs: o.retryInMs };
    }
    if (i < batch.length - 1) await sleep(gap);
  }
  return { pauseMs: 0 };
}
