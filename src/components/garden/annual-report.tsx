"use client";

/**
 * PlantVerse — Annual activity report («فعالیت سالانه»). 
 *
 * A self-contained analytics section inside the garden growth report. It
 * fetches the whole jalali year of care events from the same endpoint the
 * reminders annual heatmap uses (`/api/reminders?year=jy`) and renders:
 *
 *  1. KPI row — total / done / pending / completion rate.
 *  2. Monthly stacked bars — 12 jalali months (done = solid, pending = soft);
 *     the current month is highlighted when viewing the live year.
 *  3. Task-type distribution — TASK_META colour-coded share bars.
 *  4. Highlights — busiest + quietest month chips.
 *  5. Most-cared plants — aggregated from the events' plant-name lists.
 *
 * Reliability mirrors the reminders annual view:
 *  - `yearKey` + alive flag guard against stale responses when the user
 *    flips years quickly (no dirty merges, no flicker from old data).
 *  - On network failure the current month's PV_EVENTS fixtures are pinned
 *    onto the viewed year (same offline policy as the reminders calendar),
 *    so the report stays explorable instead of bricking.
 */

import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import {
  BarChart3,
  CalendarCheck,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Feather,
  History,
  ListChecks,
  Loader2,
  RotateCcw,
  Sprout,
} from "lucide-react";
import { useLang } from "@/lib/i18n/use-lang";
import { JALALI_MONTHS, JALALI_MONTHS_EN, jalaliToDate, toJalali } from "@/lib/jalali";
import { PV_EVENTS, TASK_META, type CareTaskType } from "@/data/fixtures";
import { cn } from "@/lib/utils";

interface YearEvent {
  id?: string;
  type: string;
  titleFa: string;
  titleEn: string;
  plantNamesFa: string;
  plantNamesEn: string;
  date: string; // ISO yyyy-mm-dd
  done: boolean;
}

interface MonthBucket {
  total: number;
  done: number;
  pending: number;
}

const EMPTY_MONTHS: MonthBucket[] = Array.from({ length: 12 }, () => ({ total: 0, done: 0, pending: 0 }));

/** «آبان» → "Aba" style 3-letter labels for the EN bar axis. */
const MONTH_ABBR_EN = JALALI_MONTHS_EN.map((m) => m.slice(0, 3));

export function AnnualReportSection() {
  const { tx, num, isFa } = useLang();
  const todayJ = useMemo(() => toJalali(new Date()), []);
  const [jy, setJy] = useState(todayJ.jy);
  const [rows, setRows] = useState<YearEvent[] | null>(null);
  const [yearKey, setYearKey] = useState<number | null>(null);

  /* ── year fetch with stale-response guard (same shape as reminders view) ── */
  useEffect(() => {
    let alive = true;
    const ac = new AbortController();
    (async () => {
      try {
        const res = await fetch(`/api/reminders?year=${jy}`, { signal: ac.signal });
        if (!res.ok) throw new Error("bad_status");
        const data = (await res.json()) as { success?: boolean; jy?: number; events?: YearEvent[] };
        if (!alive) return;
        if (!data?.success || !Array.isArray(data.events)) throw new Error("bad_payload");
        setRows(data.events);
        setYearKey(data.jy ?? jy);
      } catch {
        if (!alive || ac.signal.aborted) return;
        /* offline fallback — pin the current month's fixtures onto the viewed
           year so the report stays navigable (same policy as reminders). */
        const pad = (n: number) => String(n).padStart(2, "0");
        setRows(
          PV_EVENTS.map((fx) => {
            const d = jalaliToDate(jy, todayJ.jm, fx.dayOffset);
            return {
              type: fx.type,
              titleFa: fx.titleFa,
              titleEn: fx.titleEn,
              plantNamesFa: fx.plantNamesFa,
              plantNamesEn: fx.plantNamesEn,
              date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`,
              done: false,
            };
          })
        );
        setYearKey(jy);
      }
    })();
    return () => {
      alive = false;
      ac.abort();
    };
  }, [jy, todayJ.jm]);

  /* ── aggregations (only valid when the loaded year matches the viewed one) ── */
  const ready = rows !== null && yearKey === jy;

  const months = useMemo<MonthBucket[]>(() => {
    if (!ready) return EMPTY_MONTHS;
    const out: MonthBucket[] = Array.from({ length: 12 }, () => ({ total: 0, done: 0, pending: 0 }));
    for (const r of rows!) {
      const [gy, gm, gd] = r.date.split("-").map(Number);
      if (!gy || !gm || !gd) continue;
      const j = toJalali(new Date(gy, gm - 1, gd));
      if (j.jy !== jy) continue;
      const b = out[j.jm - 1];
      b.total += 1;
      if (r.done) b.done += 1;
      else b.pending += 1;
    }
    return out;
  }, [ready, rows, jy]);

  const yearTotal = useMemo(() => months.reduce((s, m) => s + m.total, 0), [months]);
  const doneTotal = useMemo(() => months.reduce((s, m) => s + m.done, 0), [months]);
  const pendingTotal = yearTotal - doneTotal;
  const completionPct = yearTotal ? Math.round((doneTotal / yearTotal) * 100) : 0;

  const typeCounts = useMemo(() => {
    const counts = new Map<CareTaskType, number>();
    if (ready) {
      for (const r of rows!) {
        const t = r.type as CareTaskType;
        if (TASK_META[t]) counts.set(t, (counts.get(t) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [ready, rows]);

  const busiest = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < 12; i++) if (months[i].total > 0 && (idx === -1 || months[i].total > months[idx].total)) idx = i;
    return idx;
  }, [months]);

  const quietest = useMemo(() => {
    let idx = -1;
    for (let i = 0; i < 12; i++) {
      if (months[i].total === 0) continue;
      if (idx === -1 || months[i].total < months[idx].total) idx = i;
    }
    return idx;
  }, [months]);

  const topPlants = useMemo(() => {
    if (!ready) return [];
    /** The reminders API stores «گیاهان من"/"My plants" when a reminder is
     * created without explicit plant names — it's a section label, not a
     * plant, so it must not rank in "most-cared plants". */
    const PLACEHOLDERS = new Set(["گیاهان من", "my plants"]);
    const counts = new Map<string, number>();
    for (const r of rows!) {
      const raw = isFa ? r.plantNamesFa : r.plantNamesEn;
      for (const n of raw.split(/[،,]/).map((s) => s.trim())) {
        if (n && !PLACEHOLDERS.has(n.toLowerCase())) counts.set(n, (counts.get(n) ?? 0) + 1);
      }
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  }, [ready, rows, isFa]);

  const maxMonth = Math.max(1, ...months.map((m) => m.total));
  const loading = !ready;
  const isLiveYear = jy === todayJ.jy;

  const monthLabel = (i: number) => (isFa ? JALALI_MONTHS[i] : JALALI_MONTHS_EN[i]);
  const monthShort = (i: number) => (isFa ? num(i + 1) : MONTH_ABBR_EN[i]);
  /** Arabic percent sign for fa, ASCII percent for en. */
  const pct = isFa ? "٪" : "%";

  return (
    <section aria-label={tx("فعالیت سالانه", "Annual activity")} className="mt-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-xs font-extrabold text-muted-foreground">
          <BarChart3 className="size-3.5" aria-hidden />
          {tx("فعالیت سالانه", "Annual activity")}
        </h3>
        {/* year navigation — same arrow semantics as the reminders calendar */}
        <div className="flex items-center gap-1" role="group" aria-label={tx("انتخاب سال", "Year selection")}>
          <button
            type="button"
            onClick={() => setJy((v) => v - 1)}
            aria-label={tx("سال قبل", "Previous year")}
            className="grid size-7 place-items-center rounded-full border border-border/50 bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <ChevronRight className="size-3.5 ltr:rotate-180" aria-hidden />
          </button>
          <span aria-live="polite" className="min-w-[64px] text-center text-[11px] font-extrabold">
            {isFa ? `سال ${num(jy)}` : `Year ${jy}`}
          </span>
          <button
            type="button"
            onClick={() => setJy((v) => v + 1)}
            aria-label={tx("سال بعد", "Next year")}
            className="grid size-7 place-items-center rounded-full border border-border/50 bg-background text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
          >
            <ChevronLeft className="size-3.5 ltr:rotate-180" aria-hidden />
          </button>
          {!isLiveYear && (
            <button
              type="button"
              onClick={() => setJy(todayJ.jy)}
              aria-label={tx("بازگشت به سال جاری", "Back to current year")}
              title={tx("سال جاری", "Current year")}
              className="grid size-7 place-items-center rounded-full border border-primary/30 bg-primary/10 text-primary transition-colors hover:bg-primary/15"
            >
              <RotateCcw className="size-3.5" aria-hidden />
            </button>
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-border/50 bg-background/60 p-4" aria-busy={loading}>
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {tx("در حال محاسبه…", "Calculating…")}
          </div>
        ) : yearTotal === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <span className="grid size-11 place-items-center rounded-full bg-sage-soft dark:bg-secondary/40">
              <CalendarDays className="size-5 text-primary" aria-hidden />
            </span>
            <p className="text-xs font-bold">{tx(`رویدادی برای سال ${num(jy)} ثبت نشده`, `No care events recorded in ${jy}`)}</p>
            <p className="max-w-xs text-[11px] leading-relaxed text-muted-foreground">
              {tx(
                "با ساخت یادآوری در بخش یادآوری‌ها، فعالیت باغچه‌ات اینجا نمودار می‌شود.",
                "Create reminders in the Reminders section and your garden activity will chart here."
              )}
            </p>
          </div>
        ) : (
          <div className="grid gap-5">
            {/* ── KPI row ── */}
            <div className="grid grid-cols-4 gap-2">
              {[
                {
                  icon: CalendarDays,
                  label: tx("کل رویدادها", "Total events"),
                  value: num(yearTotal),
                  tone: "bg-primary/10 text-primary",
                },
                {
                  icon: CalendarCheck,
                  label: tx("انجام‌شده", "Done"),
                  value: num(doneTotal),
                  tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                },
                {
                  icon: History,
                  label: tx("در انتظار", "Pending"),
                  value: num(pendingTotal),
                  tone: "bg-gold/15 text-gold",
                },
                {
                  icon: ListChecks,
                  label: tx("نرخ تکمیل", "Completion"),
                  value: `${num(completionPct)}${pct}`,
                  tone: "bg-forest/10 text-forest dark:text-primary",
                },
              ].map((k) => (
                <div key={k.label} className="rounded-xl border border-border/40 bg-card/60 p-2.5 text-center">
                  <span className={cn("mx-auto mb-1.5 grid size-7 place-items-center rounded-lg", k.tone)}>
                    <k.icon className="size-3.5" aria-hidden />
                  </span>
                  <p className="text-sm font-black leading-none">{k.value}</p>
                  <p className="mt-1 text-[9px] font-bold leading-tight text-muted-foreground">{k.label}</p>
                </div>
              ))}
            </div>

            {/* ── monthly stacked bars (order follows document direction, like the heatmap) ── */}
            <div>
              <p className="mb-2 text-[10px] font-extrabold text-muted-foreground">
                {tx("رویدادهای هر ماه", "Events per month")}
                <span className="ms-2 inline-flex items-center gap-1 font-bold">
                  <span className="inline-block size-2 rounded-sm bg-primary" aria-hidden />
                  {tx("انجام‌شده", "Done")}
                  <span className="ms-1 inline-block size-2 rounded-sm bg-primary/30" aria-hidden />
                  {tx("در انتظار", "Pending")}
                </span>
              </p>
              <ul role="list" className="flex h-28 items-stretch justify-between gap-1 sm:gap-1.5">
                {months.map((m, i) => {
                  const isCurrent = isLiveYear && todayJ.jm === i + 1;
                  const hDone = m.total ? Math.max(5, (m.done / maxMonth) * 88) : 0;
                  const hPend = m.total ? Math.max(5, (m.pending / maxMonth) * 88) : 0;
                  return (
                    <li key={i} className="flex min-w-0 flex-1 flex-col items-center justify-end gap-1" title={monthLabel(i)}>
                      <span className={cn("text-[9px] font-black", m.total ? "text-foreground" : "text-muted-foreground/50")}>
                        {m.total > 0 ? num(m.total) : "·"}
                      </span>
                      {m.total === 0 ? (
                        <span aria-hidden className="w-full max-w-7 rounded-t-md bg-muted" style={{ height: 6 }} />
                      ) : (
                        <motion.span
                          initial={{ height: 0 }}
                          animate={{ height: hPend }}
                          transition={{ duration: 0.6, ease: "easeOut", delay: 0.05 + i * 0.03 }}
                          aria-hidden
                          className="w-full max-w-7 rounded-t-md bg-primary/30"
                        >
                          <motion.span
                            initial={{ height: 0 }}
                            animate={{ height: hDone }}
                            transition={{ duration: 0.6, ease: "easeOut", delay: 0.05 + i * 0.03 }}
                            className="block w-full rounded-t-md bg-primary"
                          />
                        </motion.span>
                      )}
                      <span
                        className={cn(
                          "text-[9px] font-bold leading-none",
                          isCurrent ? "text-primary" : "text-muted-foreground"
                        )}
                      >
                        {monthShort(i)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </div>

            {/* ── task-type distribution ── */}
            {typeCounts.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-extrabold text-muted-foreground">{tx("ترکیب نوع مراقبت", "Care type mix")}</p>
                <ul role="list" className="space-y-2">
                  {typeCounts.map(([t, c]) => {
                    const share = Math.round((c / yearTotal) * 100);
                    return (
                      <li key={t} className="flex items-center gap-3">
                        <span className="flex w-20 shrink-0 items-center gap-1.5 text-[11px] font-bold sm:w-24">
                          <span className={cn("size-2 shrink-0 rounded-full", TASK_META[t].color)} aria-hidden />
                          <span className="truncate">{tx(TASK_META[t].fa, TASK_META[t].en)}</span>
                        </span>
                        <div
                          className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={share}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`${tx(TASK_META[t].fa, TASK_META[t].en)}: ${num(share)}${pct}`}
                        >
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${Math.max(share, 4)}%` }}
                            transition={{ duration: 0.8, ease: "easeOut" }}
                            className={cn("h-full rounded-full", TASK_META[t].color)}
                          />
                        </div>
                        <span className="w-14 shrink-0 text-end text-[10px] font-black text-muted-foreground">
                          {num(c)} · {num(share)}{pct}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}

            {/* ── highlights ── */}
            <div className="flex flex-wrap gap-2" role="status">
              {busiest !== -1 && (
                <span className="flex items-center gap-1.5 rounded-full border border-border/50 bg-card px-3 py-1.5 text-[11px] font-bold">
                  <BarChart3 className="size-3.5 text-primary" aria-hidden />
                  {tx("پرمشغول‌ترین ماه", "Busiest month")}: {monthLabel(busiest)} · {num(months[busiest].total)}
                </span>
              )}
              {quietest !== -1 && (
                <span className="flex items-center gap-1.5 rounded-full border border-border/50 bg-card px-3 py-1.5 text-[11px] font-bold">
                  <Feather className="size-3.5 text-muted-foreground" aria-hidden />
                  {tx("آرام‌ترین ماه", "Quietest month")}: {monthLabel(quietest)} · {num(months[quietest].total)}
                </span>
              )}
            </div>

            {/* ── most-cared plants ── */}
            {topPlants.length > 0 && (
              <div>
                <p className="mb-2 text-[10px] font-extrabold text-muted-foreground">{tx("بیشترین مراقبت‌شده‌ها", "Most-cared plants")}</p>
                <ul role="list" className="flex flex-wrap gap-1.5">
                  {topPlants.map(([name, c]) => (
                    <li
                      key={name}
                      className="flex items-center gap-1.5 rounded-full bg-sage-soft px-2.5 py-1 text-[11px] font-bold text-foreground dark:bg-secondary/40"
                    >
                      <Sprout className="size-3 text-primary" aria-hidden />
                      {name}
                      <span className="rounded-full bg-background/70 px-1.5 text-[10px] font-black text-muted-foreground dark:bg-background/20">
                        ×{num(c)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
