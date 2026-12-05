/**
 * Typed request fields: phone, email, text, photo, choice. Every request step goes through these —
 * never a hand-written regex in the bot. Pure apart from the MX lookup, which is injectable for tests.
 */
import { resolveMx } from "node:dns/promises";

import { getExampleNumber, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import examples from "libphonenumber-js/mobile/examples";

export type PhoneValue = { e164: string; display: string; tel: string };

/**
 * A phone in any form people type it — `8 916 123-45-67`, `916 123 45 67`, `+7 (916) 123-45-67` — to
 * E.164 with the default country for numbers without a code. Null when it is not a real number.
 */
export function parsePhone(input: string, country: string): PhoneValue | null {
  const raw = input.trim();
  if (!/\d/.test(raw) || raw.replace(/\D/g, "").length < 6) return null;
  // "007…" / "00 44…" is the international prefix typed with zeros.
  const text = raw.replace(/^00(?=[1-9])/, "+");
  const n = parsePhoneNumberFromString(text, country.toUpperCase() as CountryCode);
  if (!n || !n.isValid()) return null;
  return { e164: n.number, display: n.formatInternational(), tel: n.getURI() };
}

/** An example number for the country, as people write it: "+7 912 345-67-89". */
export function phoneExample(country: string): string {
  try {
    return getExampleNumber(country.toUpperCase() as CountryCode, examples)?.formatInternational() ?? "+1 201 555 0123";
  } catch {
    return "+1 201 555 0123";
  }
}

// Email ------------------------------------------------------------------------------------------------------

const EMAIL = /^[^\s@<>()[\]\\,;:"]+@([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;

/** The domains people mistype most, per market. */
const POPULAR = [
  "gmail.com",
  "yandex.ru",
  "ya.ru",
  "mail.ru",
  "bk.ru",
  "list.ru",
  "inbox.ru",
  "rambler.ru",
  "icloud.com",
  "outlook.com",
  "hotmail.com",
  "yahoo.com",
  "live.com",
  "me.com",
  "proton.me",
  "protonmail.com",
  "aol.com",
  "gmx.de",
  "web.de",
  "ukr.net",
];

const TLD_FIX: Record<string, string> = { con: "com", cm: "com", cmo: "com", ocm: "com", comm: "com", co: "com", ry: "ru", ri: "ru", rj: "ru", rui: "ru", nte: "net", ner: "net", orh: "org" };

function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

/** The address with a likely domain typo fixed (`gmial.com` → `gmail.com`), or null when it looks right. Pure. */
export function emailTypoFix(email: string): string | null {
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const local = email.slice(0, at);
  const domain = email.slice(at + 1).toLowerCase();
  if (POPULAR.includes(domain)) return null;
  // Gmail lives only at gmail.com: "gmail.ru" is always a slip.
  if (/^gmail\.[a-z]+$/.test(domain)) return `${local}@gmail.com`;
  let best: string | null = null;
  let bestD = 3;
  for (const p of POPULAR) {
    const dd = distance(domain, p);
    if (dd < bestD && dd <= (p.length > 7 ? 2 : 1)) {
      best = p;
      bestD = dd;
    }
  }
  if (best) return `${local}@${best}`;
  const parts = domain.split(".");
  const tld = parts.at(-1) ?? "";
  if (TLD_FIX[tld] && parts.length >= 2 && tld !== "co") return `${local}@${[...parts.slice(0, -1), TLD_FIX[tld]].join(".")}`;
  return null;
}

export type MxLookup = (domain: string) => Promise<{ exchange: string }[]>;

export type EmailCheck = { ok: true; email: string } | { ok: false; reason: "format" | "no_mail" } | { ok: "suggest"; email: string; suggestion: string };

/**
 * Format → typo suggestion → the domain accepts mail (MX). A lookup that fails for network reasons
 * lets the address through: better one bad address than a client who cannot send the request.
 */
export async function checkEmail(input: string, opts: { lookup?: MxLookup; skipTypo?: boolean } = {}): Promise<EmailCheck> {
  const email = input.trim().replace(/^mailto:/i, "").replace(/\s+/g, "");
  if (!EMAIL.test(email) || email.length > 254) return { ok: false, reason: "format" };
  if (!opts.skipTypo) {
    const fix = emailTypoFix(email);
    if (fix) return { ok: "suggest", email, suggestion: fix };
  }
  const domain = email.slice(email.lastIndexOf("@") + 1).toLowerCase();
  try {
    const mx = await (opts.lookup ?? resolveMx)(domain);
    if (!mx.length) return { ok: false, reason: "no_mail" };
  } catch (e) {
    const code = (e as { code?: string }).code;
    if (code === "ENOTFOUND" || code === "ENODATA" || code === "NXDOMAIN") return { ok: false, reason: "no_mail" };
  }
  return { ok: true, email };
}

// Text, choice -------------------------------------------------------------------------------------------------

export function parseText(input: string, max = 1000): string | null {
  const s = input.trim();
  return s ? s.slice(0, max) : null;
}

/** The option the person picked: its number ("2"), its text in any case, or a button index. */
export function parseChoice(input: string, options: string[]): string | null {
  const s = input.trim().toLowerCase();
  if (/^\d{1,2}$/.test(s)) return options[Number(s) - 1] ?? null;
  return options.find((o) => o.toLowerCase() === s) ?? null;
}
