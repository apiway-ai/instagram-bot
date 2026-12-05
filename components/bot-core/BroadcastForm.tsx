"use client";

/** A new broadcast: text, one photo, one link button, who gets it — "Send to myself" first, then send with the count confirmed. */
import { ImagePlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition, type DragEvent } from "react";

import { btn, btnGhost, card, ConfirmDialog, input, label, panelTitle, Select, Switch, textarea, useToast } from "@/apiway-kit/design-system";
import { broadcastToSelf, countAudience, startBroadcast } from "@/lib/bot-core/actions";
import { t } from "@/lib/bot-core/t";

export function BroadcastForm({ sources, first, canSend, why }: { sources: string[]; first: boolean; canSend: boolean; why: string }) {
  const [text, setText] = useState("");
  const [buttonText, setButtonText] = useState("");
  const [buttonUrl, setButtonUrl] = useState("");
  const [source, setSource] = useState("");
  const [withPhone, setWithPhone] = useState(false);
  const [withRequest, setWithRequest] = useState(false);
  const [activeDays, setActiveDays] = useState("0");
  const [photo, setPhoto] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [count, setCount] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement | null>(null);
  const toast = useToast();
  const router = useRouter();

  const form = () => {
    const f = new FormData();
    f.set("text", text);
    f.set("buttonText", buttonText);
    f.set("buttonUrl", buttonUrl);
    f.set("source", source);
    f.set("withPhone", withPhone ? "1" : "");
    f.set("withRequest", withRequest ? "1" : "");
    f.set("activeDays", activeDays);
    if (photo) f.set("photo", photo);
    return f;
  };

  useEffect(() => {
    let live = true;
    const f = new FormData();
    f.set("source", source);
    f.set("withPhone", withPhone ? "1" : "");
    f.set("withRequest", withRequest ? "1" : "");
    f.set("activeDays", activeDays);
    countAudience(f).then((n) => live && setCount(n), () => undefined);
    return () => {
      live = false;
    };
  }, [source, withPhone, withRequest, activeDays]);

  const pick = (f: File | undefined | null) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast(t("Only a photo can go with a broadcast."), "error");
    if (f.size > 900 * 1024) return toast(t("The photo is over 900 KB — make it smaller."), "error");
    setPhoto(f);
  };

  return (
    <section className={card}>
      <h2 className={panelTitle}>{t("New broadcast")}</h2>
      {first ? (
        <p className="mt-2 text-pretty text-[12px] leading-relaxed text-app-ink-muted">
          {t("Send only to people who expect news from you, and not more than once or twice a week — otherwise they block the bot and Telegram may limit it.")}
        </p>
      ) : null}
      <label className="mt-4 block">
        <span className={label}>{t("Text")}</span>
        <textarea className={textarea + " min-h-32"} value={text} maxLength={photo ? 1024 : 4096} onChange={(e) => setText(e.target.value)} />
      </label>
      <div
        className={"mt-3 flex items-center gap-3 rounded-[16px] border border-dashed px-4 py-3 text-[12px] " + (drag ? "border-app-foreground bg-app-hover" : "border-app-rule")}
        onDragOver={(e: DragEvent) => (e.preventDefault(), setDrag(true))}
        onDragLeave={() => setDrag(false)}
        onDrop={(e: DragEvent) => {
          e.preventDefault();
          setDrag(false);
          pick(e.dataTransfer.files[0]);
        }}
      >
        <ImagePlus size={16} aria-hidden="true" />
        <span className="flex-1 truncate text-app-ink-muted">{photo ? photo.name : t("Drop a photo here or choose one (optional)")}</span>
        {photo ? (
          <button type="button" className="text-app-foreground underline" onClick={() => setPhoto(null)}>
            {t("Remove")}
          </button>
        ) : (
          <button type="button" className="text-app-foreground underline" onClick={() => fileRef.current?.click()}>
            {t("Choose")}
          </button>
        )}
        <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />
      </div>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={label}>{t("Button text (optional)")}</span>
          <input className={input} value={buttonText} maxLength={40} onChange={(e) => setButtonText(e.target.value)} />
        </label>
        <label className="block">
          <span className={label}>{t("Button link")}</span>
          <input className={input} value={buttonUrl} placeholder="https://" onChange={(e) => setButtonUrl(e.target.value)} />
        </label>
      </div>

      <h3 className="mt-5 text-[14px] font-medium">{t("Who gets it")}</h3>
      <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Select
          ariaLabel={t("Came from")}
          value={source}
          onChange={setSource}
          options={[{ value: "", label: t("Any source") }, ...sources.map((s) => ({ value: s, label: t("Came from “{label}”", { label: s }) }))]}
        />
        <Select
          ariaLabel={t("Active")}
          value={activeDays}
          onChange={setActiveDays}
          options={[
            { value: "0", label: t("Wrote any time") },
            { value: "7", label: t("Wrote in the last 7 days") },
            { value: "30", label: t("Wrote in the last 30 days") },
            { value: "90", label: t("Wrote in the last 90 days") },
          ]}
        />
      </div>
      <div className="mt-3 flex flex-wrap gap-5 text-[12px]">
        <span className="flex items-center gap-2">
          <Switch on={withPhone} onToggle={setWithPhone} ariaLabel={t("Left a phone")} />
          {t("Left a phone")}
        </span>
        <span className="flex items-center gap-2">
          <Switch on={withRequest} onToggle={setWithRequest} ariaLabel={t("Sent a request")} />
          {t("Sent a request")}
        </span>
      </div>
      <p className="mt-3 text-[12px] text-app-ink-muted">
        {count === null ? t("Counting…") : t("{n} subscribers get it (those who unsubscribed or blocked the bot never do).", { n: count })}
      </p>

      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className={btnGhost}
          disabled={pending || !text.trim()}
          onClick={() =>
            start(async () => {
              const r = await broadcastToSelf(form());
              toast(r.error ?? t("Sent to you — check how it looks"), r.error ? "error" : "success");
            })
          }
        >
          {t("Send to myself")}
        </button>
        <button type="button" className={btn} disabled={pending || !text.trim() || !count || !canSend} title={canSend ? undefined : why} onClick={() => setConfirm(true)}>
          {t("Send")}
        </button>
      </div>
      {!canSend ? <p className="mt-2 text-pretty text-[12px] text-app-ink-soft">{why}</p> : null}
      <ConfirmDialog
        open={confirm}
        title={t("Send to {n} subscribers?", { n: count ?? 0 })}
        description={t("It goes out at once and cannot be called back. Each message has an “Unsubscribe” button.")}
        confirmLabel={t("Send")}
        cancelLabel={t("Cancel")}
        onClose={() => setConfirm(false)}
        onConfirm={() =>
          start(async () => {
            setConfirm(false);
            const r = await startBroadcast(form());
            if (r.error) return toast(r.error, "error");
            toast(r.duplicate ? t("This broadcast is already going out") : t("Sending to {n}", { n: r.total ?? 0 }));
            setText("");
            setPhoto(null);
            router.refresh();
          })
        }
      />
    </section>
  );
}
