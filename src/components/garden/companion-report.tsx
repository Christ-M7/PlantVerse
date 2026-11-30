"use client";

/**
 * PlantVerse — companion compatibility report («آزمون سازگاری هم‌جواری»). 
 *
 * Modal overlay in the same mold as GrowthReport: fetches
 * /api/garden/compatibility on open and renders a harmony score ring plus
 * one card per conflicting plant pair, each with bilingual reason chips and
 * an actionable suggestion. Purely read-only — no mutations.
 */

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";
import { useDialogFocus } from "@/hooks/use-dialog-focus";
import {
  Handshake,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sun,
  Droplets,
  CloudRain,
  ThermometerSun,
  Sprout,
  TriangleAlert,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLang } from "@/lib/i18n/use-lang";
import { ProgressRing } from "@/components/fx/progress-ring";
import type { CompanionReport, ConflictKind } from "@/lib/companion";
const KIND_ICON: Record<ConflictKind, LucideIcon> = {
  light: Sun,
  water: Droplets,
  humidity: CloudRain,
  temperature: ThermometerSun,
};

interface PairShape {
  aNickname: string;
  bNickname: string;
  aNameFa: string;
  aNameEn: string;
  bNameFa: string;
  bNameEn: string;
  aImage: string;
  bImage: string;
  severity: "hard" | "soft";
  reasons: { kind: ConflictKind; severity: "hard" | "soft"; fa: string; en: string; adviceFa: string; adviceEn: string }[];
}

function scoreTone(score: number) {
  if (score >= 90) return { color: "oklch(0.62 0.15 155)", fa: "سازگار", en: "Harmonious", cls: "text-emerald-600 dark:text-emerald-400" };
  if (score >= 70) return { color: "oklch(0.75 0.13 75)", fa: "نیازمند توجه", en: "Needs attention", cls: "text-amber-600 dark:text-amber-400" };
  return { color: "oklch(0.6 0.19 25)", fa: "تعارض جدی", en: "Serious conflicts", cls: "text-red-600 dark:text-red-400" };
}

export function CompanionReport({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { tx, num, isFa } = useLang();
  const dialogRef = useRef<HTMLElement>(null);
  useDialogFocus(open, dialogRef);
  const [data, setData] = useState<CompanionReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setLoading(true);
      setError(false);
      fetch("/api/garden/compatibility", { cache: "no-store" })
        .then((r) => r.json())
        .then((d: ({ success?: boolean; score?: number; checked?: number; pairs?: PairShape[] } & Partial<CompanionReport>) | null) => {
          if (!alive) return;
          if (d?.success && typeof d.score === "number" && Array.isArray(d.pairs)) {
            setData({ score: d.score, checked: d.checked ?? 0, pairs: d.pairs });
            setError(false);
          } else {
            setError(true);
          }
          setLoading(false);
        })
        .catch(() => {
          if (alive) {
            setError(true);
            setLoading(false);
          }
        });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, reloadKey]);

  const tone = scoreTone(data?.score ?? 100);

  /* Escape closes the dialog */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  return (
    /* portal to <body>: <main> is a stacking context (relative z-10) that
       would trap this z-[75] dialog below the bottom nav (z-40) — same
       pattern as the Radix portals used by shadcn Dialog.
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
            aria-label={tx("آزمون سازگاری هم‌جواری", "Companion compatibility check")}
            ref={dialogRef}
            tabIndex={-1}
            className="fixed inset-x-3 top-[4vh] z-[75] mx-auto flex max-h-[88vh] max-w-xl flex-col overflow-hidden rounded-3xl border border-border/60 bg-card shadow-2xl shadow-forest/20 sm:inset-x-6"
          >
            {/* header */}
            <header className="flex items-center gap-3 border-b border-border/50 px-5 py-4">
              <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-forest-deep shadow-md shadow-forest/25 dark:bg-primary">
                <Handshake className="size-5 text-primary-foreground" />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg font-black leading-tight">{tx("آزمون سازگاری هم‌جواری", "Companion compatibility")}</h2>
                <p className="text-[11px] text-muted-foreground">{tx("نور، آب، رطوبت و دمای گیاهان باغچه", "Light, water, humidity & temperature of your garden")}</p>
              </div>
              <button onClick={onClose} aria-label={tx("بستن", "Close")} data-autofocus className="grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted">
                <X className="size-5" />
              </button>
            </header>

            <div className="pv-scroll flex-1 overflow-y-auto p-5">
              {loading && (
                <div className="flex items-center justify-center gap-2 py-14 text-sm text-muted-foreground" aria-busy="true">
                  <Loader2 className="size-5 animate-spin" aria-hidden />
                  {tx("در حال بررسی سازگاری…", "Analyzing compatibility…")}
                </div>
              )}

              {!loading && error && (
                <div className="flex flex-col items-center gap-3 py-10 text-center">
                  <span className="grid size-12 place-items-center rounded-full bg-terracotta/15">
                    <TriangleAlert className="size-5 text-terracotta" aria-hidden />
                  </span>
                  <p className="text-sm font-bold">{tx("بررسی سازگاری ناموفق بود", "Couldn't run the compatibility check")}</p>
                  <button
                    onClick={() => setReloadKey((k) => k + 1)}
                    className="flex items-center gap-1.5 rounded-full border border-border/60 px-4 py-2 text-xs font-bold transition-colors hover:bg-muted"
                  >
                    <RotateCcw className="size-3.5" aria-hidden />
                    {tx("تلاش دوباره", "Try again")}
                  </button>
                </div>
              )}

              {!loading && !error && data && (
                <>
                  {/* score ring + summary */}
                  <div className="flex items-center gap-4 rounded-2xl border border-border/50 bg-background/60 p-4">
                    <ProgressRing value={data.score} size={76} stroke={8} color={tone.color} delay={0.1}>
                      <span className={`text-base font-black ${tone.cls}`}>{num(data.score)}</span>
                    </ProgressRing>
                    <div className="min-w-0 flex-1">
                      <p className={`text-sm font-black ${tone.cls}`}>{tx(tone.fa, tone.en)}</p>
                      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                        {data.pairs.length === 0
                          ? tx(
                              `${num(data.checked)} گیاه بررسی شد — همه هم‌جواری سازگاری دارند 🎉`,
                              `${data.checked} plants checked — all roommates get along 🎉`
                            )
                          : tx(
                              `${num(data.checked)} گیاه بررسی شد · ${num(data.pairs.length)} جفت نیازمند توجه`,
                              `${data.checked} plants checked · ${data.pairs.length} pairing${data.pairs.length === 1 ? "" : "s"} need attention`
                            )}
                      </p>
                    </div>
                  </div>

                  {/* conflict pair cards */}
                  {data.pairs.length > 0 && (
                    <ul role="list" className="mt-4 space-y-3">
                      {data.pairs.map((pair, idx) => {
                        /* same display-name rule as the garden card list:
                           fa → user nickname first, en → catalog English name first.
                           The pre-rendered reason strings embed the RAW nickname,
                           so swap occurrences for the localized display name
                           (longer nickname first — avoids partial-overlap clobbering). */
                        const dispA = isFa ? pair.aNickname || pair.aNameFa : pair.aNameEn || pair.aNickname;
                        const dispB = isFa ? pair.bNickname || pair.bNameFa : pair.bNameEn || pair.bNickname;
                        const localize = (s: string) =>
                          [
                            [pair.aNickname, dispA],
                            [pair.bNickname, dispB],
                          ]
                            .sort((x, y) => y[0].length - x[0].length)
                            .reduce((acc, [raw, disp]) => (raw ? acc.split(raw).join(disp) : acc), s);
                        return (
                        <motion.li
                          key={`${pair.aId}-${pair.bId}`}
                          initial={{ opacity: 0, y: 14 }}
                          animate={{ opacity: 1, y: 0 }}
                          transition={{ delay: 0.08 * idx, duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
                          className="rounded-2xl border border-border/50 bg-background/60 p-3.5"
                        >
                          {/* pair identity */}
                          <div className="flex items-center gap-2.5">
                            <span className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-border/50">
                              {pair.aImage ? <Image src={pair.aImage} alt={dispA} fill sizes="40px" className="object-cover" /> : <span className="block size-full bg-sage-soft dark:bg-secondary/40" />}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-xs font-extrabold">
                              {dispA} <span className="text-muted-foreground">↔</span> {dispB}
                            </span>
                            <span className="relative size-10 shrink-0 overflow-hidden rounded-xl border border-border/50">
                              {pair.bImage ? <Image src={pair.bImage} alt={dispB} fill sizes="40px" className="object-cover" /> : <span className="block size-full bg-sage-soft dark:bg-secondary/40" />}
                            </span>
                          </div>
                          {/* reason chips */}
                          <div className="mt-2.5 grid gap-1.5">
                            {pair.reasons.map((r) => {
                              const Icon = KIND_ICON[r.kind];
                              return (
                                <p
                                  key={r.kind}
                                  className={`flex items-start gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-semibold leading-relaxed ${
                                    r.severity === "hard"
                                      ? "bg-terracotta/10 text-terracotta dark:text-terracotta"
                                      : "bg-gold/10 text-foreground/80"
                                  }`}
                                >
                                  <Icon className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                                  {tx(localize(r.fa), localize(r.en))}
                                </p>
                              );
                            })}
                          </div>
                          {/* advice */}
                          <p className="mt-2 flex items-start gap-1.5 text-[11px] leading-relaxed text-muted-foreground">
                            <Lightbulb className="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden />
                            {tx(pair.reasons[0].adviceFa, pair.reasons[0].adviceEn)}
                          </p>
                        </motion.li>
                        );
                      })}
                    </ul>
                  )}

                  {/* all-compatible celebration */}
                  {data.pairs.length === 0 && (
                    <div className="mt-4 flex flex-col items-center gap-2.5 rounded-2xl border border-dashed border-emerald-500/40 bg-emerald-500/5 px-6 py-8 text-center">
                      <span className="grid size-12 place-items-center rounded-full bg-emerald-500/15">
                        <Sprout className="size-5 text-emerald-600 dark:text-emerald-400" aria-hidden />
                      </span>
                      <p className="text-sm font-bold">{tx("ترکیب باغچه‌ات هماهنگ است", "Your garden mix is in harmony")}</p>
                      <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
                        {tx(
                          "نیازهای نور، آب، رطوبت و دمای همهٔ گیاهان هم‌پوشانی خوبی دارد — به همین روال ادامه بده!",
                          "Your plants' light, water, humidity and temperature needs overlap nicely — keep it up!"
                        )}
                      </p>
                    </div>
                  )}
                </>
              )}
            </div>
          </motion.section>
          </>
        )}
      </AnimatePresence>,
      document.body
    )
  );
}
