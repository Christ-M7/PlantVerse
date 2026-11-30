"use client";
/**
 * PlantVerse — health trend («روند سلامت») section of the garden growth
 * report. Per-plant recharts area chart backed by /api/garden/health-history
 * (real mutation log + deterministic seeded backfill, see
 * src/lib/health-history.ts). Recharts assumes LTR, so the plot area is
 * wrapped dir="ltr" while the section chrome stays fully RTL-aware.
 */

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { motion } from "framer-motion";
import { Area, AreaChart, CartesianGrid, ReferenceDot, XAxis, YAxis } from "recharts";
import { Activity, Loader2, Minus, RotateCcw, TrendingDown, TrendingUp } from "lucide-react";
import { useLang } from "@/lib/i18n/use-lang";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import { Button } from "@/components/ui/button";
import {
  HEALTH_WINDOW_DAYS,
  type GardenHealthHistory,
  type HealthWindowDays,
  type PlantHealthHistory,
} from "@/lib/health-history";
import { formatJalali } from "@/lib/jalali";

/** Card shape mirrors GrowthReport's GrowthCard (structural, no import cycle). */
interface TrendCard {
  dbId: string | null;
  nickname: string;
  image: string;
}

function healthTextColor(h: number) {
  if (h >= 85) return "text-emerald-600 dark:text-emerald-400";
  if (h >= 70) return "text-lime-600 dark:text-lime-400";
  if (h >= 50) return "text-amber-600 dark:text-amber-400";
  return "text-red-600 dark:text-red-400";
}

function healthStroke(h: number) {
  if (h >= 85) return "oklch(0.62 0.15 155)";
  if (h >= 70) return "oklch(0.7 0.16 120)";
  if (h >= 50) return "oklch(0.75 0.13 75)";
  return "oklch(0.6 0.19 25)";
}

export function HealthTrendSection({ cards }: { cards: TrendCard[] }) {
  const { tx, num, isFa } = useLang();
  const [days, setDays] = useState<HealthWindowDays>(30);
  const [data, setData] = useState<GardenHealthHistory | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  /* fetch on mount + window change + explicit retry; stale-guarded.
     (setState deferred via setTimeout(0) per react-hooks/set-state-in-effect) */
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setLoading(true);
      setError(false);
      fetch(`/api/garden/health-history?days=${days}`, { cache: "no-store" })
        .then((r) => r.json())
        .then((d: { success?: boolean; plants?: GardenHealthHistory["plants"]; careCounts?: GardenHealthHistory["careCounts"] } | null) => {
          if (!alive) return;
          if (d?.success && Array.isArray(d.plants)) {
            setData({
              days,
              today: "",
              careCounts: d.careCounts ?? [],
              plants: d.plants,
            });
            /* keep the user's plant selection across window toggles when possible */
            setSelectedId((cur) => (cur && d.plants?.some((p) => p.id === cur) ? cur : (d.plants?.[0]?.id ?? null)));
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
  }, [days, reloadKey]);

  const plant: PlantHealthHistory | null = useMemo(
    () => data?.plants.find((p) => p.id === selectedId) ?? data?.plants[0] ?? null,
    [data, selectedId]
  );

  /* chart data — truncated to the plant's life, unique date labels */
  const chart = useMemo(() => {
    if (!plant) return { rows: [], careByLabel: new Map<string, number>() };
    const label = (iso: string) => formatJalali(new Date(iso + "T00:00:00"), { fa: isFa, withYear: false });
    const rows = plant.points
      .filter((p) => p.date >= plant.createdIso)
      .map((p) => ({ date: p.date, label: label(p.date), health: p.health }));
    const careByLabel = new Map<string, number>();
    for (const c of data?.careCounts ?? []) {
      const l = label(c.date);
      careByLabel.set(l, (careByLabel.get(l) ?? 0) + c.count);
    }
    return { rows, careByLabel };
  }, [plant, data, isFa]);

  const deltaTone = !plant || plant.delta === 0 ? "flat" : plant.delta > 0 ? "up" : "down";

  if (cards.length === 0) {
    return (
      <section aria-label={tx("روند سلامت", "Health trend")} className="mt-5">
        <h3 className="mb-2.5 text-xs font-extrabold text-muted-foreground">{tx("روند سلامت", "Health trend")}</h3>
        <p className="rounded-2xl border border-dashed border-border/70 bg-muted/30 py-6 text-center text-xs text-muted-foreground">
          {tx("باغچه خالی است — اولین گیاه را اضافه کنید!", "Your garden is empty — add your first plant!")}
        </p>
      </section>
    );
  }

  return (
    <section aria-label={tx("روند سلامت", "Health trend")} className="mt-5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xs font-extrabold text-muted-foreground">{tx("روند سلامت", "Health trend")}</h3>
        {/* window toggle */}
        <div className="flex items-center gap-1 rounded-full border border-border/50 bg-background/60 p-0.5" role="tablist" aria-label={tx("بازه زمانی", "Time window")}>
          {HEALTH_WINDOW_DAYS.map((d) => (
            <button
              key={d}
              role="tab"
              aria-selected={days === d}
              onClick={() => setDays(d)}
              className={`rounded-full px-2.5 py-1 text-[10px] font-extrabold transition-colors ${
                days === d ? "bg-forest-deep text-primary-foreground shadow-sm dark:bg-primary" : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {tx(`${num(d)} روز`, `${d}d`)}
            </button>
          ))}
        </div>
      </div>

      {/* plant selector chips */}
      <div className="pv-scroll mb-3 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={tx("انتخاب گیاه", "Pick a plant")}>
        {(data?.plants ?? cards.map((c) => ({ id: c.dbId ?? "", nickname: c.nickname, nameFa: "", nameEn: "", image: c.image, current: 0 }))).map((p) => {
          const active = plant?.id === p.id;
          /* same display-name rule as the garden card list:
             fa → user nickname first, en → catalog English name first */
          const label = isFa ? p.nickname || p.nameFa : p.nameEn || p.nickname;
          return (
            <button
              key={p.id || p.nickname}
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedId(p.id)}
              className={`flex shrink-0 items-center gap-2 rounded-full border px-2 py-1 text-[11px] font-bold transition-all ${
                active
                  ? "border-primary/60 bg-sage-soft shadow-sm dark:bg-secondary/40"
                  : "border-border/50 bg-background/60 text-muted-foreground hover:border-border hover:text-foreground"
              }`}
            >
              <span className="relative size-6 shrink-0 overflow-hidden rounded-full border border-border/50">
                {p.image ? <Image src={p.image} alt="" fill sizes="24px" className="object-cover" /> : <span className="block size-full bg-sage-soft dark:bg-secondary/40" />}
              </span>
              <span className="max-w-24 truncate">{label}</span>
            </button>
          );
        })}
      </div>

      <motion.div
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
        className="rounded-2xl border border-border/50 bg-background/60 p-4"
      >
        {loading && (
          <div className="flex items-center justify-center gap-2 py-10 text-xs text-muted-foreground" aria-busy="true">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            {tx("در حال دریافت روند سلامت…", "Loading the health trend…")}
          </div>
        )}

        {!loading && error && (
          <div className="flex flex-col items-center gap-2.5 py-8 text-center">
            <p className="text-xs font-bold">{tx("دریافت روند سلامت ناموفق بود", "Couldn't load the health trend")}</p>
            <Button variant="outline" size="sm" className="rounded-full font-bold" onClick={() => setReloadKey((k) => k + 1)}>
              <RotateCcw className="size-3.5" aria-hidden />
              {tx("تلاش دوباره", "Try again")}
            </Button>
          </div>
        )}

        {!loading && !error && plant && (
          <>
            {/* KPI chips */}
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <span className={`rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-black ${healthTextColor(plant.current)}`}>
                {tx("الان", "Now")} · {num(plant.current)}{isFa ? "٪" : "%"}
              </span>
              <span
                className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-black ${
                  deltaTone === "up"
                    ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                    : deltaTone === "down"
                      ? "bg-red-500/10 text-red-600 dark:text-red-400"
                      : "bg-muted/60 text-muted-foreground"
                }`}
              >
                {deltaTone === "up" ? <TrendingUp className="size-3.5" aria-hidden /> : deltaTone === "down" ? <TrendingDown className="size-3.5" aria-hidden /> : <Minus className="size-3.5" aria-hidden />}
                {plant.delta > 0 ? "+" : ""}{num(plant.delta)}
              </span>
              <span className="rounded-full bg-muted/60 px-2.5 py-1 text-[11px] font-bold text-muted-foreground">
                {tx("کمترین", "Min")} {num(plant.min)} · {tx("بیشترین", "Max")} {num(plant.max)}
              </span>
            </div>

            <div dir="ltr" className="w-full">
              <ChartContainer
                config={{ health: { label: tx("سلامت", "Health"), color: healthStroke(plant.current) } }}
                className="aspect-auto h-48 w-full sm:h-56"
              >
                <AreaChart data={chart.rows} margin={{ top: 8, right: 6, left: 6, bottom: 0 }}>
                  <defs>
                    <linearGradient id="pv-health-fill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={healthStroke(plant.current)} stopOpacity={0.26} />
                      <stop offset="100%" stopColor={healthStroke(plant.current)} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid vertical={false} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    tickLine={false}
                    axisLine={false}
                    minTickGap={30}
                    tickFormatter={(v: string) => v}
                  />
                  <YAxis
                    domain={[0, 100]}
                    tickLine={false}
                    axisLine={false}
                    width={34}
                    tickFormatter={(v: number) => num(String(v))}
                  />
                  <ChartTooltip
                    cursor={{ stroke: healthStroke(plant.current), strokeDasharray: "3 3" }}
                    content={({ active, payload }) => {
                      if (!active || !payload?.length) return null;
                      const row = payload[0].payload as { date: string; label: string; health: number };
                      const care = chart.careByLabel.get(row.label);
                      return (
                        <div className="rounded-xl border border-border/60 bg-card/95 px-3 py-2 text-xs shadow-lg">
                          <p className="font-extrabold">
                            {num(row.health)}{isFa ? "٪" : "%"}{" "}
                            <span className="font-medium text-muted-foreground">{tx("سلامت", "Health")}</span>
                          </p>
                          <p className="text-[10px] text-muted-foreground" dir={isFa ? "rtl" : "ltr"}>
                            {/* same calendar as the axis labels — Jalali in both languages (app-wide convention) */}
                            {formatJalali(new Date(row.date + "T00:00:00"), { fa: isFa, withYear: false })}
                          </p>
                          {!!care && (
                            <p className="mt-0.5 flex items-center gap-1 text-[10px] font-bold text-primary">
                              <Activity className="size-3" aria-hidden />
                              {tx(`${num(care)} مراقبت در این روز`, `${care} care task${care === 1 ? "" : "s"} this day`)}
                            </p>
                          )}
                        </div>
                      );
                    }}
                  />
                  {/* care dots along the floor */}
                  {[...chart.careByLabel.entries()].slice(0, 40).map(([l, count]) => (
                    <ReferenceDot key={l} x={l} y={3} r={Math.min(5, 2 + count)} fill="currentColor" className="text-primary" isFront />
                  ))}
                  <Area
                    key={plant.id + days}
                    type="monotone"
                    dataKey="health"
                    stroke={healthStroke(plant.current)}
                    strokeWidth={2}
                    fill="url(#pv-health-fill)"
                    isAnimationActive={false}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 0 }}
                  />
                </AreaChart>
              </ChartContainer>
            </div>

            {/* legend */}
            <div className="mt-3 flex flex-wrap items-center gap-4 border-t border-border/50 pt-3 text-[11px] text-muted-foreground">
              <span className="flex items-center gap-1.5">
                <span className="size-2.5 rounded-full" style={{ background: healthStroke(plant.current) }} aria-hidden />
                {tx("سلامت گیاه", "Plant health")}
              </span>
              <span className="flex items-center gap-1.5">
                <span className="grid size-3 place-items-center" aria-hidden>
                  <span className="size-1.5 rounded-full bg-primary" />
                </span>
                {tx("روزهای مراقبت انجام‌شده", "Completed care days")}
              </span>
            </div>
          </>
        )}
      </motion.div>
    </section>
  );
}
