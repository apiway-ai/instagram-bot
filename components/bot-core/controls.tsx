"use client";

/** Small interactive pieces of the bot pages: status select, note, "Write", "Delete data", copy, links. */
import { Copy } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { btnCard, btnGhost, btnRow, ConfirmDialog, input, Select, textarea, useToast } from "@/apiway-kit/design-system";
import { addLink, changeRequestStatus, deleteLink, deleteSubscriberData, saveSubscriberNote, stopBroadcast, writeToSubscriber } from "@/lib/bot-core/actions";
import { t } from "@/lib/bot-core/t";

export function RequestStatus({ id, status }: { id: number; status: string }) {
  const [value, setValue] = useState(status);
  const [, start] = useTransition();
  const toast = useToast();
  return (
    <Select
      variant="pill"
      ariaLabel={t("Status")}
      value={value}
      options={[
        { value: "new", label: t("New") },
        { value: "in_progress", label: t("In progress") },
        { value: "done", label: t("Done") },
      ]}
      onChange={(v) => {
        setValue(v);
        start(async () => {
          try {
            await changeRequestStatus(id, v);
          } catch {
            setValue(status);
            toast(t("Could not save"), "error");
          }
        });
      }}
    />
  );
}

export function CopyButton({ text }: { text: string }) {
  const toast = useToast();
  return (
    <button
      type="button"
      className={btnRow}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          toast(t("Copied"));
        } catch {
          toast(t("Could not copy — select the text and copy it."), "error");
        }
      }}
    >
      <Copy size={14} aria-hidden="true" />
      {t("Copy")}
    </button>
  );
}

export function NoteForm({ id, note }: { id: number; note: string }) {
  const [value, setValue] = useState(note);
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <div className="mt-3">
      <textarea className={textarea} aria-label={t("Note")} placeholder={t("A note only you see")} value={value} onChange={(e) => setValue(e.target.value)} />
      <button
        type="button"
        className={btnCard + " mt-2"}
        disabled={pending || value === note}
        onClick={() => start(async () => (await saveSubscriberNote(id, value), toast(t("Saved"))))}
      >
        {t("Save")}
      </button>
    </div>
  );
}

export function WriteBox({ id, disabled }: { id: number; disabled?: string }) {
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  const router = useRouter();
  return (
    <form
      className="mt-3 flex items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await writeToSubscriber(id, text);
          if (r.error) return toast(r.error, "error");
          setText("");
          toast(t("Sent"));
          router.refresh();
        });
      }}
    >
      <textarea className={textarea + " min-h-[42px]"} rows={1} aria-label={t("Message")} placeholder={disabled || t("Write to the client — it goes through the bot")} value={text} onChange={(e) => setText(e.target.value)} disabled={!!disabled} />
      <button type="submit" className={btnCard} disabled={pending || !text.trim() || !!disabled}>
        {t("Send")}
      </button>
    </form>
  );
}

export function DeleteData({ id }: { id: number }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <button type="button" className={btnGhost} onClick={() => setOpen(true)}>
        {t("Delete data")}
      </button>
      <ConfirmDialog
        open={open}
        danger
        title={t("Delete this client's data?")}
        description={t("The card, the conversation and the requests are deleted for good. If they write again, they start as a new client.")}
        confirmLabel={t("Delete")}
        cancelLabel={t("Cancel")}
        onClose={() => setOpen(false)}
        onConfirm={async () => {
          await deleteSubscriberData(id);
          router.push("/subscribers");
        }}
      />
    </>
  );
}

export function LinkForm() {
  const [label, setLabel] = useState("");
  const [pending, start] = useTransition();
  const toast = useToast();
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await addLink(label);
          if (r.error) return toast(r.error, "error");
          setLabel("");
        });
      }}
    >
      <input className={input} placeholder={t("e.g. instagram_ads")} aria-label={t("Link name")} value={label} onChange={(e) => setLabel(e.target.value)} />
      <button type="submit" className={btnCard} disabled={pending || !label.trim()}>
        {t("Create link")}
      </button>
    </form>
  );
}

export function DeleteLink({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className={btnRow} disabled={pending} onClick={() => start(() => deleteLink(id))}>
      {t("Delete")}
    </button>
  );
}

export function StopBroadcast({ id }: { id: number }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" className={btnRow + " mt-1"} disabled={pending} onClick={() => start(() => stopBroadcast(id))}>
      {t("Stop")}
    </button>
  );
}
