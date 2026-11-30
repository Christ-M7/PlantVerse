"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import Image from "next/image";
import { X, TrendingUp, HeartPulse, ListChecks, Sprout, CalendarDays, Loader2, Lightbulb } from "lucide-react";
import { useLang } from "@/lib/i18n/use-lang";
import { PV_PLANTS, CATEGORY_META } from "@/data/fixtures";
import { AnnualReportSection } from "@/components/garden/annual-report";
import { HealthTrendSection } from "@/components/garden/health-trend";
import { useDialogFocus } from "@/hooks/use-dialog-focus";

/** Card shape mirrors GardenView's GardenCard (structural, not imported to avoid cycles). */
export interface GrowthCard {
  dbId: string | null;
  plantSlug: string;
  nickname: string;
  health: number;
  healthLabelFa: string;
  healthLabelEn: string;
  image: string;
}

interface ReminderEvent {
  id: string;
  date: string; // ISO yyyy-mm-dd
  done: boolean;
  titleFa: string;
  titleEn: string;
}

const WEEK = 7;

function healthColor(h: number) {
  if (h >= 85) return "bg-emerald-500";
  if (h >= 70) return "bg-lime-500";
  if (h >= 50) return "bg-amber-500";
  return "bg-red-500";
}

function healthTextColor(h: number) {
  if (h >= 85) return "text-emerald-600 dark:text-emerald-400";
  if (h >= 70) return "text-lime-600 dark:text-lime-400";
  if (h >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

/** ═══ Growth report — real analytics overlay for the garden ═══ */
export function GrowthReport({ open, onClose, cards }: { open: boolean; onClose: () => void; cards: GrowthCard[] }) {
  const { tx, num, isFa } = useLang();
  /** Arabic percent sign for fa, ASCII percent for en. */
  const pct = isFa ? "٪" : "%";
  const [events, setEvents] = useState<ReminderEvent[] | null>(null);
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(open, dialogRef);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    fetch("/api/reminders")
      .then((r) => r.json())
      .then((d: { success?: boolean; events?: ReminderEvent[] }) => {
        if (alive && d?.success && Array.isArray(d.events)) setEvents(d.events);
      })
      .catch(() => {});
    return () => { alive = false; };
  }, [open]);

  const avg = cards.length ? Math.round(cards.reduce((s, c) => s + c.health, 0) / cards.length) : 0;
  const done = events?.filter((e) => e.done).length ?? 0;
  const pending = events?.filter((e) => !e.done).length ?? 0;

  /* next-7-day load (per-day care event count, incl. overdue pending) */
  const week = useMemo(() => {
    const today = new Date();
    const days: { label: string; iso: string; count: number; isToday: boolean }[] = [];
    const fmt = new Intl.DateTimeFormat(isFa ? "fa-IR" : "en-US", { weekday: "short" });
    for (let i = 0; i < WEEK; i++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      const iso = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const count = events?.filter((e) => e.date === iso && !e.done).length ?? 0;
      days.push({ label: fmt.format(d), iso, count, isToday: i === 0 });
    }
    return days;
  }, [events, isFa]);

  const maxLoad = Math.max(1, ...week.map((w) => w.count));

  /* category mix via slug → fixture category */
  const mix = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cards) {
      const cat = PV_PLANTS.find((p) => p.slug === c.plantSlug)?.category ?? "apartment";
      counts.set(cat, (counts.get(cat) ?? 0) + 1);
    }
    return [...counts.entries()]
      .map(([cat, count]) => ({ cat, count, share: cards.length ? Math.round((count / cards.length) * 100) : 0 }))
      .sort((a, b) => b.count - a.count);
  }, [cards]);

  /* weakest plant → care suggestion */
  const weakest = useMemo(() => [...cards].sort((a, b) => a.health - b.health)[0] ?? null, [cards]);

  /* Escape closes the report dialog */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    /* portal to <body>: views live inside <main> (relative z-10), whose
       stacking context would trap this z-[75] dialog below the bottom
       nav (z-40) and the chat FAB (z-60) — same as Radix portals.
       AnimatePresence stays INSIDE the portal (a portal element cannot be
       a direct AnimatePresence child — isValidElement rejects it). */
    createPortal(
      <AnimatePresence>
        {open && (
          <>
          <motion.div
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-[2px]"
            aria-hidden
          />
          <motion.section
            initial={{ opacity: 0, y: 60, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 40, scale: 0.98 }}
            transition={{ type: "spring", stiffness: 260, damping: 28 }}
            role="dialog"
            aria-modal="true"
            aria-label={tx("گزارش رشد باغ", "Garden growth report")}
            ref={dialogRef}
            tabIndex={-1}
            className="fixed inset-x-3 top-[4vh] z-[75] mx-auto flex max-h-[88vh] max-w-2xl flex-col overflow-hidden rounded-3xl border border-border/60 bg-card shadow-2xl shadow-forest/20 sm:inset-x-6"
          >
            {/* header */}
            <header className="flex items-center gap-3 border-b border-border/50 px-5 py-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-forest-deep shadow-md shadow-forest/25 dark:bg-primary">
                <TrendingUp className="size-5 text-primary-foreground" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-black leading-tight">{tx("گزارش رشد باغ", "Garden growth report")}</h2>
                <p className="text-[11px] text-muted-foreground">{tx("تحلیل زنده از داده‌های واقعی باغچه", "Live analysis of your real garden data")}</p>
              </div>
              <button onClick={onClose} aria-label={tx("بستن", "Close")} data-autofocus className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
                <X className="size-5" />
              </button>
            </header>

            <div className="pv-scroll flex-1 overflow-y-auto p-5">
              {/* ── KPI row ── */}
              <div className="grid grid-cols-3 gap-3">
                {[
                  {
                    icon: HeartPulse, label: tx("میانگین سلامت", "Average health"),
                    value: `${num(avg)}${pct}`, tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
                  },
                  {
                    icon: ListChecks, label: tx("مراقبت انجام‌شده", "Care completed"),
                    value: num(done), tone: "bg-primary/10 text-primary",
                  },
                  {
                    icon: Sprout, label: tx("گیاهان باغ", "Garden plants"),
                    value: num(cards.length), tone: "bg-gold/15 text-gold",
                  },
                ].map((k) => (
                  <div key={k.label} className="rounded-2xl border border-border/50 bg-background/60 p-3.5 text-center">
                    <span className={`mx-auto mb-2 grid size-9 place-items-center rounded-xl ${k.tone}`}>
                      <k.icon className="size-4.5" />
                    </span>
                    <p className="text-lg font-black leading-none">{k.value}</p>
                    <p className="mt-1.5 text-[10px] font-bold leading-tight text-muted-foreground">{k.label}</p>
                  </div>
                ))}
              </div>

              {/* ── per-plant health bars ── */}
              <section aria-label={tx("سلامت هر گیاه", "Per-plant health")} className="mt-5">
                <h3 className="mb-2.5 text-xs font-extrabold text-muted-foreground">{tx("سلامت هر گیاه", "Per-plant health")}</h3>
                <ul className="space-y-3">
                  {cards.map((c) => (
                    <li key={c.dbId ?? c.plantSlug} className="flex items-center gap-3">
                      <span className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-border/50">
                        <Image src={c.image} alt={c.nickname} fill sizes="40px" className="object-cover" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="truncate text-xs font-bold">{c.nickname}</p>
                          <p className={`shrink-0 text-[11px] font-black ${healthTextColor(c.health)}`}>
                            {num(c.health)}{pct} · {tx(c.healthLabelFa, c.healthLabelEn)}
                          </p>
                        </div>
                        <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuenow={c.health} aria-valuemin={0} aria-valuemax={100}>
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${c.health}%` }}
                            transition={{ duration: 0.9, ease: "easeOut" }}
                            className={`h-full rounded-full ${healthColor(c.health)}`}
                          />
                        </div>
                      </div>
                    </li>
                  ))}
                  {cards.length === 0 && (
                    <li className="py-6 text-center text-xs text-muted-foreground">{tx("باغچه خالی است — اولین گیاه را اضافه کنید!", "Your garden is empty — add your first plant!")}</li>
                  )}
                </ul>
              </section>

              {/* ── health trend chart (24: per-plant health time-series) ── */}
              <HealthTrendSection cards={cards.map(({ dbId, nickname, image }) => ({ dbId, nickname, image }))} />

              {/* ── weekly load chart ── */}
              <section aria-label={tx("بار کاری ۷ روز آینده", "Next 7 days load")} className="mt-5">
                <h3 className="mb-2.5 text-xs font-extrabold text-muted-foreground">{tx("بار مراقبت ۷ روز آینده", "Care load · next 7 days")}</h3>
                <div className="rounded-2xl border border-border/50 bg-background/60 p-4">
                  {events === null ? (
                    <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      {tx("در حال محاسبه…", "Calculating…")}
                    </div>
                  ) : (
                    <div className="flex h-28 items-end justify-between gap-2" dir="ltr">
                      {week.map((d) => (
                        <div key={d.iso} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
                          <span className={`text-[10px] font-black ${d.count > 0 ? "text-foreground" : "text-muted-foreground/50"}`}>{d.count > 0 ? num(d.count) : "·"}</span>
                          <motion.span
                            initial={{ height: 0 }}
                            animate={{ height: `${Math.max(6, (d.count / maxLoad) * 76)}px` }}
                            transition={{ duration: 0.7, ease: "easeOut", delay: 0.1 }}
                            className={`w-full max-w-8 rounded-t-lg ${d.count === 0 ? "bg-muted" : d.isToday ? "bg-primary shadow-md shadow-primary/30" : "bg-primary/45"}`}
                          />
                          <span className={`truncate text-[9px] font-bold ${d.isToday ? "text-primary" : "text-muted-foreground"}`}>{d.label}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <p className="mt-2.5 text-center text-[10px] text-muted-foreground">
                    {num(pending)} {tx("کار در انتظار در این ماه", "tasks pending this month")}
                  </p>
                </div>
              </section>

              {/* ── category mix ── */}
              {mix.length > 0 && (
                <section aria-label={tx("ترکیب باغ", "Garden mix")} className="mt-5">
                  <h3 className="mb-2.5 text-xs font-extrabold text-muted-foreground">{tx("ترکیب باغچه", "Garden mix")}</h3>
                  <ul className="space-y-2">
                    {mix.map((m) => {
                      const meta = CATEGORY_META[m.cat as keyof typeof CATEGORY_META];
                      return (
                        <li key={m.cat} className="flex items-center gap-3">
                          <span className="w-24 shrink-0 truncate text-[11px] font-bold sm:w-28">{tx(meta.fa, meta.en)}</span>
                          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-muted">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${m.share}%` }}
                              transition={{ duration: 0.8, ease: "easeOut" }}
                              className="h-full rounded-full bg-forest/70 dark:bg-primary/70"
                            />
                          </div>
                          <span className="w-12 shrink-0 text-end text-[11px] font-black text-muted-foreground">{num(m.share)}{pct}</span>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              )}

              {/* ── annual activity report (year of care events) ── */}
              <AnnualReportSection />

              {/* ── smart suggestion ── */}
              {weakest && (
                <section className="mt-5 rounded-2xl border border-gold/30 bg-gold/10 p-4" aria-label={tx("پیشنهاد هوشمند", "Smart suggestion")}>
                  <p className="flex items-start gap-2 text-xs leading-5">
                    <Lightbulb className="mt-0.5 size-4 shrink-0 text-gold" />
                    <span>
                      <b className="font-extrabold">{tx("پیشنهاد هوشمند: ", "Smart tip: ")}</b>
                      {tx(
                        `«${weakest.nickname}» کم‌انرژی‌ترین گیاه باغچه است (${num(weakest.health)}٪). اول از همه وظیفه‌اش را انجام بده تا سلامتش بالا برود.`,
                        `“${weakest.nickname}” needs attention first (${weakest.health}%). Complete its next task to lift its health.`
                      )}
                    </span>
                  </p>
                </section>
              )}

              <p className="mt-4 flex items-center justify-center gap-1.5 text-center text-[10px] text-muted-foreground">
                <CalendarDays className="size-3.5" />
                {tx("به‌روزرسانی زنده از /api/garden و /api/reminders", "Live from /api/garden and /api/reminders")}
              </p>
            </div>
          </motion.section>
          </>
        )}
      </AnimatePresence>,
      document.body
    )
  );
}
