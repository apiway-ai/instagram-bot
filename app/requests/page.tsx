import Link from "next/link";

import { pageTitle, panelTitle, tabItem, tabOff, tabOn, tabTrack, tableWrap, td, th, tr } from "@/apiway-kit/design-system";
import { Shell } from "@/components/Shell";
import { RequestStatus } from "@/components/bot-core/controls";
import { parsePhone } from "@/lib/bot-core/fields";
import { listRequests } from "@/lib/bot-core/store";
import { t } from "@/lib/bot-core/t";
import { scenario } from "@/bot/scenario";
import { dateText } from "@/lib/i18n";

const FILTERS = [
  { key: "", label: "All" },
  { key: "new", label: "New" },
  { key: "in_progress", label: "In progress" },
  { key: "done", label: "Done" },
];

export default async function RequestsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status = "" } = await searchParams;
  const list = await listRequests({ status: FILTERS.some((f) => f.key === status) ? status || undefined : undefined });
  return (
    <Shell active="requests">
      <h1 className={pageTitle}>{t("Requests")}</h1>
      <nav className={tabTrack + " mb-4 max-w-xl"}>
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key ? `/requests?status=${f.key}` : "/requests"} className={tabItem + "text-center " + (f.key === status ? tabOn : tabOff)}>
            {t(f.label)}
          </Link>
        ))}
      </nav>
      <div className={tableWrap}>
        <h2 className={panelTitle + " px-5 pb-2 pt-[18px]"}>{t("Requests from the bot")}</h2>
        {list.length === 0 ? (
          <p className="px-5 pb-8 text-[13px] text-app-ink-muted">{t("Requests the bot collects will appear here.")}</p>
        ) : (
          <table className="w-full table-fixed">
            <thead>
              <tr>
                <th className={th + " w-[64px]"}>№</th>
                <th className={th + " w-[20%]"}>{t("Client")}</th>
                <th className={th + " hidden w-[18%] sm:table-cell"}>{t("Phone")}</th>
                <th className={th + " hidden md:table-cell"}>{t("Request")}</th>
                <th className={th + " w-[150px]"}>{t("Status")}</th>
                <th className={th + " hidden w-[16%] sm:table-cell"}>{t("When")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const phone = r.phone ? parsePhone(r.phone, scenario.country) : null;
                const fields = Object.values(r.fields ?? {}).filter((f) => f.type !== "phone");
                const photoHref = (v: string) => (/^https:\/\//.test(v) ? v : `/requests/photo?file=${encodeURIComponent(v)}`);
                return (
                  <tr key={r.id} className={tr}>
                    <td className={td + " text-app-ink-muted"}>{r.id}</td>
                    <td className={td}>
                      {r.subscriber_id ? (
                        <Link className="underline-offset-2 hover:underline" href={`/subscribers/${r.subscriber_id}`}>
                          {r.name || t("Someone")}
                        </Link>
                      ) : (
                        r.name || t("Someone")
                      )}
                      {r.is_example ? <span className="ml-2 text-[11px] text-app-ink-soft">{t("Example")}</span> : null}
                      <span className="block text-[11px] text-app-ink-muted">{r.title}</span>
                      {/* On a phone the phone column is hidden — a number does not fit 18% of 390px and lay over the next cell. */}
                      {phone ? (
                        <a className="block whitespace-nowrap text-[13px] underline-offset-2 hover:underline sm:hidden" href={phone.tel}>
                          {phone.display}
                        </a>
                      ) : null}
                    </td>
                    <td className={td + " hidden sm:table-cell"}>
                      {phone ? (
                        <a className="whitespace-nowrap underline-offset-2 hover:underline" href={phone.tel}>
                          {phone.display}
                        </a>
                      ) : (
                        r.phone
                      )}
                      {r.email ? <span className="block truncate text-[11px] text-app-ink-muted">{r.email}</span> : null}
                    </td>
                    <td className={td + " hidden text-pretty md:table-cell"}>
                      {fields.length
                        ? fields.map((f, i) => (
                            <span key={i}>
                              {i ? " · " : ""}
                              {f.name}:{" "}
                              {f.type === "photo" ? (
                                <a className="underline" href={photoHref(f.value)} target="_blank" rel="noreferrer">
                                  📷 {t("photo")}
                                </a>
                              ) : (
                                f.display
                              )}
                            </span>
                          ))
                        : r.text}
                    </td>
                    <td className={td}>
                      <RequestStatus id={r.id} status={r.status} />
                    </td>
                    <td className={td + " hidden whitespace-nowrap text-app-ink-muted sm:table-cell"}>{dateText(r.created_at, true)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </Shell>
  );
}
