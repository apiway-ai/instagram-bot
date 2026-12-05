import { tgRaw } from "@/lib/bot-core/telegram";

/**
 * A photo from a request, by its Telegram file id (the app's pages are behind Apiway's sign-in, so only
 * the owner's people open it). The bot's token never reaches the browser: the file is streamed here.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("file") ?? "";
  if (!/^[\w-]{10,200}$/.test(id)) return new Response("bad request", { status: 400 });
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim();
  if (!token) return new Response("The photo is in Telegram — open the chat there (the Apiway test bot keeps files to itself).", { status: 404 });
  const f = await tgRaw<{ file_path?: string }>("getFile", { file_id: id });
  if (!f.ok || !f.result.file_path) return new Response("not found", { status: 404 });
  const res = await fetch(`https://api.telegram.org/file/bot${token}/${f.result.file_path}`);
  if (!res.ok || !res.body) return new Response("not found", { status: 404 });
  return new Response(res.body, { headers: { "content-type": res.headers.get("content-type") ?? "image/jpeg", "cache-control": "private, max-age=3600" } });
}
