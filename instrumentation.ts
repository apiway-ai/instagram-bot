/** Runs once when the server starts: the database and what the bot knows. DMs arrive at /webhooks/instagram. */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { migrate } = await import("./lib/migrate");
  await migrate();
  const { seedKnowledge } = await import("./lib/ai-responder/store");
  const { seedExamples } = await import("./lib/bot-core/examples");
  await seedKnowledge().catch((e) => console.error("[bot] knowledge seed:", e));
  await seedExamples().catch((e) => console.error("[bot] examples:", e));
  // Reminders about drafts whose 24-hour Instagram window is closing — once, in the published app.
  const { runsBackgroundWork } = await import("./lib/slot");
  if (runsBackgroundWork()) (await import("./lib/ai-responder/reminders")).startDraftReminders();
}

/** Every server error goes to Apiway (this file replaces the base one, so it carries this too). */
export async function onRequestError(error: unknown, request: { path: string }) {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { apiway } = await import("./apiway-kit/sdk");
  await apiway.reportError(error, { path: request.path });
}
