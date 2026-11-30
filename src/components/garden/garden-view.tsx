"use client";

/**
 * PlantVerse — GardenView («باغچه من" / My Garden)
 * Recreation of mockup 05: dashboard sidebar + greeting, care streak,
 * plant-health cards, AI weather banner, mini care calendar & quick actions.
 */

import { AnimatePresence, motion, useInView, useMotionValue, useSpring } from "framer-motion";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GrowthReport } from "@/components/garden/growth-report";
import { GardenShareDialog, GardenImportDialog } from "@/components/garden/garden-share";
import { GardenCsvImportDialog } from "@/components/garden/garden-csv-import";
import { GardenSnapshotImportDialog } from "@/components/garden/garden-snapshot-import";
import { GardenUndoDialog } from "@/components/garden/garden-undo-list";
import { CompanionReport } from "@/components/garden/companion-report";
import {
  ArchiveRestore,
  Bell,
  CalendarDays,
  Check,
  ChevronLeft,
  CloudSun,
  Droplet,
  Droplets,
  FileDown,
  FileJson,
  FileUp,
  Flame,
  Flower2,
  Handshake,
  History,
  Home,
  Mic,
  Leaf,
  Loader2,
  MessageCircle,
  Moon,
  Printer,
  RotateCcw,
  ScanLine,
  Search,
  Settings,
  Share2,
  Download,
  Sprout,
  Sun,
  Thermometer,
  TrendingUp,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { useAppStore } from "@/lib/store/app-store";
import { useLang } from "@/lib/i18n/use-lang";
import { buildGardenReportHtml, type GardenReport } from "@/lib/garden-report";
import { VoiceSearch } from "@/components/encyclopedia/voice-search";
import { GardenTaskBoard } from "@/components/garden/garden-task-board";
import type { AdviceIcon, AdviceSeverity, CareAdvice } from "@/lib/care-advice";
import {
  JALALI_MONTHS,
  JALALI_MONTHS_EN,
  JALALI_WEEKDAYS_EN,
  JALALI_WEEKDAYS_SHORT,
  jalaliMonthGrid,
  toJalali,
} from "@/lib/jalali";
import { PV_EVENTS, PV_GARDEN, PV_PLANTS, type CareTaskType } from "@/data/fixtures";
import { ProgressRing, StaggerGroup, staggerItem } from "@/components/fx/progress-ring";

/* ────────────────────────────── helpers & meta ────────────────────────────── */

type MenuAction = "top" | "plants" | "reminders" | "chat" | "profile" | "growth" | "compatibility" | "share" | "export-csv" | "report-pdf" | "import-garden" | "import-csv" | "export-snapshot" | "import-snapshot" | "undo-list";

const MENU: { key: string; fa: string; en: string; icon: LucideIcon; action: MenuAction }[] = [
  { key: "dashboard", fa: "داشبورد", en: "Dashboard", icon: Home, action: "top" },
  { key: "plants", fa: "گیاهان من", en: "My plants", icon: Flower2, action: "plants" },
  { key: "calendar", fa: "تقویم مراقبت", en: "Care calendar", icon: CalendarDays, action: "reminders" },
  { key: "alerts", fa: "یادآوری‌ها", en: "Reminders", icon: Bell, action: "reminders" },
  { key: "growth", fa: "گزارش رشد", en: "Growth report", icon: TrendingUp, action: "growth" },
  { key: "compatibility", fa: "آزمون سازگاری", en: "Compatibility check", icon: Handshake, action: "compatibility" },
  { key: "share", fa: "اشتراک‌گذاری باغچه", en: "Share garden", icon: Share2, action: "share" },
  { key: "export-csv", fa: "خروجی CSV باغچه", en: "Export garden CSV", icon: FileDown, action: "export-csv" },
  { key: "report-pdf", fa: "گزارش PDF باغ", en: "Garden PDF report", icon: Printer, action: "report-pdf" },
  { key: "import-garden", fa: "افزودن باغ اشتراکی", en: "Import shared garden", icon: Download, action: "import-garden" },
  { key: "import-csv", fa: "ورود از فایل CSV", en: "Import from CSV file", icon: FileUp, action: "import-csv" },
  { key: "export-snapshot", fa: "دانلود پشتیبان JSON", en: "Download JSON snapshot", icon: FileJson, action: "export-snapshot" },
  { key: "import-snapshot", fa: "بازیابی از پشتیبان JSON", en: "Restore from JSON snapshot", icon: ArchiveRestore, action: "import-snapshot" },
  { key: "undo-list", fa: "پشتیبان‌های خودکار", en: "Automatic snapshots", icon: History, action: "undo-list" },
  { key: "chat", fa: "چت هوشمند", en: "AI chat", icon: MessageCircle, action: "chat" },
  { key: "settings", fa: "پروفایل و تنظیمات", en: "Profile & Settings", icon: Settings, action: "profile" },
];

const QUICK_ACTIONS: {
  key: string;
  fa: string;
  en: string;
  subFa: string;
  subEn: string;
  icon: LucideIcon;
  tile: string;
  view: "encyclopedia" | "scanner" | null;
}[] = [
  {
    key: "add",
    fa: "افزودن گیاه جدید",
    en: "Add a new plant",
    subFa: "گیاه جدیدی انتخاب کن و مراقبتش رو شروع کن",
    subEn: "Pick a new plant and start caring for it",
    icon: Flower2,
    tile: "bg-primary/10 text-primary",
    view: null, // opens the add-plant dialog instead
  },
  {
    key: "scan",
    fa: "اسکن گیاه",
    en: "Scan a plant",
    subFa: "گیاهت رو اسکن کن تا اطلاعات و بیماری‌ها رو شناسایی کنیم",
    subEn: "Scan your plant to identify its info and diseases",
    icon: ScanLine,
    tile: "bg-terracotta/10 text-terracotta",
    view: "scanner",
  },
  {
    key: "ai",
    fa: "چت با هوش مصنوعی",
    en: "Chat with AI",
    subFa: "سوالات مراقبت از گیاه — پاسخ‌های شخصی‌سازی‌شده بگیر",
    subEn: "Plant-care questions — get personalized answers",
    icon: MessageCircle,
    tile: "bg-gold/25 text-amber-600 dark:text-gold",
    view: null,
  },
];

/** Mini-calendar dot colors (per spec: prune orange, fertilize amber, water sky, spray purple) */
const DOT_COLOR: Record<CareTaskType, string> = {
  water: "bg-sky-500",
  fertilize: "bg-amber-400",
  prune: "bg-orange-500",
  spray: "bg-purple-500",
};

/* Health visual bands — MUST match healthMeta (85/70/50, four bands) so the
   ring/dot color never contradicts the persisted status text: a plant with
   health 86 is «عالی" and must not wear the amber attention color, and 64 is
   «نیاز به توجه", not the red critical color. Same bands as growth-report. */
const healthColor = (h: number) =>
  h >= 85 ? "#10b981" : h >= 70 ? "#84cc16" : h >= 50 ? "#f59e0b" : "#ef4444";
const healthDot = (h: number) =>
  h >= 85 ? "bg-emerald-500" : h >= 70 ? "bg-lime-500" : h >= 50 ? "bg-amber-500" : "bg-red-500";

/* ── live API contract (/api/garden) ── */

interface GardenRow {
  id: string;
  nickname: string;
  plantSlug: string;
  health: number;
  statusFa: string;
  statusEn: string;
  healthLabelFa: string;
  healthLabelEn: string;
  nextTaskType: CareTaskType;
  nextTaskFa: string;
  nextTaskEn: string;
  nextTaskDays: number;
  image: string;
  plantNameFa: string;
  plantNameEn: string;
}

interface GardenStats {
  total: number;
  avgHealth: number;
  streakDays: number;
  tasksToday: number;
}

/** Render shape for a plant-health card — live DB row or fixture fallback. */
interface GardenCard {
  key: string;
  dbId: string | null;
  plantSlug: string;
  nickname: string;
  health: number;
  healthLabelFa: string;
  healthLabelEn: string;
  nextTaskType: CareTaskType;
  nextTaskFa: string;
  nextTaskEn: string;
  nextTaskDays: number;
  image: string;
}

/** Mirrors the server's task rotation so optimistic updates match, then refetch reconciles. */
const TASK_ROTATION: CareTaskType[] = ["water", "fertilize", "prune", "spray"];
const TASK_TEXT: Record<CareTaskType, { fa: string; en: string }> = {
  water: { fa: "تا آبیاری بعدی", en: "Next watering in" },
  fertilize: { fa: "تا کوددهی", en: "Next feeding in" },
  prune: { fa: "تا هرس", en: "Next pruning in" },
  spray: { fa: "تا سمپاشی", en: "Next spraying in" },
};

/* ── care advisor («مشاور مراقبت هوشمند») ─────────────────────────────── */
/* icon per advice kind; severity drives the chip tone */
const ADVICE_ICON: Record<AdviceIcon, LucideIcon> = {
  temp: Thermometer,
  hum: Droplets,
  soil: Sprout,
  task: CalendarDays,
  water: Droplet,
  light: Sun,
  leaf: Leaf,
};
const ADVICE_TONE: Record<AdviceSeverity, string> = {
  urgent: "bg-terracotta/12 text-terracotta dark:text-terracotta",
  warning: "bg-gold/12 text-foreground/80",
  tip: "bg-primary/10 text-primary",
  info: "bg-muted/70 text-muted-foreground",
};

/** Localized spring-animated counter (Persian digits when lang=fa) */
function AnimatedCount({ value, className = "" }: { value: number; className?: string }) {
  const lang = useAppStore((s) => s.lang);
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true });
  const mv = useMotionValue(0);
  const spring = useSpring(mv, { stiffness: 60, damping: 18 });

  useEffect(() => {
    if (inView) mv.set(value);
  }, [inView, value, mv]);

  const apply = useCallback(() => {
    if (!ref.current) return;
    const n = Math.round(spring.get()).toString();
    ref.current.textContent = lang === "fa" ? n.replace(/[0-9]/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[Number(d)]) : n;
  }, [lang, spring]);

  useEffect(() => {
    return spring.on("change", apply);
  }, [spring, apply]);

  /* Re-apply the settled spring value when the locale flips (fa↔en), so React's
     declarative children don't leave a stale "۰/0" on screen after the switch. */
  useEffect(apply, [apply]);

  return (
    <span ref={ref} className={className}>
      {lang === "fa" ? "۰" : "0"}
    </span>
  );
}

/* ────────────────────────────── component ────────────────────────────── */

interface WeatherPayload {
  temp?: number;
  temperature?: number;
  tips?: unknown;
}

export function GardenView() {
  const navigate = useAppStore((s) => s.navigate);
  const showToast = useAppStore((s) => s.showToast);
  const setChatOpen = useAppStore((s) => s.setChatOpen);
  const lang = useAppStore((s) => s.lang);
  const { tx, num, isFa } = useLang();
  const { resolvedTheme, setTheme } = useTheme();
  const [growthOpen, setGrowthOpen] = useState(false);
  const [compatOpen, setCompatOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [importGardenOpen, setImportGardenOpen] = useState(false);
  const [csvImportOpen, setCsvImportOpen] = useState(false);
  const [snapImportOpen, setSnapImportOpen] = useState(false);
  const [undoListOpen, setUndoListOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  /** deep-link flash — a garden-task notification lands on the board:
      scroll-to + ring highlight, then cleared (community-post channel twin) */
  const [boardFlash, setBoardFlash] = useState(false);

  useEffect(() => setMounted(true), []);

  /* calendar data — events are keyed by day-of-current-jalali-month */
  const today = useMemo(() => toJalali(new Date()), []);
  const cells = useMemo(() => jalaliMonthGrid(today.jy, today.jm), [today]);
  const eventsByDay = useMemo(() => {
    const map = new Map<number, typeof PV_EVENTS>();
    for (const e of PV_EVENTS) {
      const arr = map.get(e.dayOffset) ?? [];
      arr.push(e);
      map.set(e.dayOffset, arr);
    }
    return map;
  }, []);
  const upcoming = useMemo(() => PV_EVENTS.filter((e) => e.dayOffset >= today.jd).slice(0, 10), [today.jd]);

  /* ── live garden data (GET /api/garden) — fixtures stay as offline fallback ── */
  const [apiPlants, setApiPlants] = useState<GardenRow[] | null>(null);
  const [apiStats, setApiStats] = useState<GardenStats | null>(null);
  const aliveRef = useRef(true);

  const fetchGarden = useCallback(async (signal?: AbortSignal) => {
    try {
      const res = await fetch("/api/garden", { signal });
      if (!res.ok) return;
      const data = (await res.json()) as { success?: boolean; plants?: GardenRow[]; stats?: GardenStats };
      if (!data?.success || !Array.isArray(data.plants) || !aliveRef.current) return;
      const rows = data.plants;
      // empty DB → keep fixture fallback until live rows exist; live-but-emptied → real empty grid
      setApiPlants((prev) => (rows.length ? rows : prev === null ? null : []));
      setApiStats(data.stats ?? null);
    } catch {
      /* silent — never break the view */
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    const ctrl = new AbortController();
    void fetchGarden(ctrl.signal);
    return () => {
      aliveRef.current = false;
      ctrl.abort();
    };
  }, [fetchGarden]);

  /* garden cards — prefer live API rows, merge with PV_PLANTS images on fallback */
  const gardenCards = useMemo<GardenCard[]>(() => {
    if (apiPlants) {
      return apiPlants.map((r) => ({
        key: r.id,
        dbId: r.id,
        plantSlug: r.plantSlug,
        nickname: isFa ? r.nickname || r.plantNameFa : r.plantNameEn || r.nickname,
        health: r.health,
        healthLabelFa: r.healthLabelFa,
        healthLabelEn: r.healthLabelEn,
        nextTaskType: r.nextTaskType,
        nextTaskFa: r.nextTaskFa,
        nextTaskEn: r.nextTaskEn,
        nextTaskDays: r.nextTaskDays,
        image: r.image || PV_PLANTS.find((p) => p.slug === r.plantSlug)?.image || "/images/hero.jpg",
      }));
    }
    return PV_GARDEN.map((g) => {
      const plant = PV_PLANTS.find((p) => p.slug === g.plantSlug);
      return {
        key: g.plantSlug,
        dbId: null,
        plantSlug: g.plantSlug,
        nickname: g.nickname,
        health: g.health,
        healthLabelFa: g.healthLabelFa,
        healthLabelEn: g.healthLabelEn,
        nextTaskType: "water" as CareTaskType,
        nextTaskFa: g.nextTaskFa,
        nextTaskEn: g.nextTaskEn,
        nextTaskDays: g.nextTaskDays,
        image: plant?.image ?? "/images/hero.jpg",
      };
    });
  }, [apiPlants, isFa]);

  /* stats are only «live" when the plant rows are live too — the old code
     applied empty-DB stats (total: 0, streak: 0) while 3 fixture cards
     rendered above, so the badge read «0 plants" over visible cards */
  const liveStats = apiPlants ? apiStats : null;

  const plantCount = apiPlants ? apiPlants.length : PV_GARDEN.length;

  /* ── card actions: complete task (PATCH) / remove plant (DELETE) ── */
  const [actingId, setActingId] = useState<string | null>(null);

  const completeTask = async (card: GardenCard) => {
    if (!card.dbId || actingId) return;
    const id = card.dbId;
    setActingId(id);
    // optimistic: health +4, advance task rotation (refetch reconciles with server truth)
    setApiPlants(
      (prev) =>
        prev?.map((r) => {
          if (r.id !== id) return r;
          const next = TASK_ROTATION[(TASK_ROTATION.indexOf(r.nextTaskType) + 1) % TASK_ROTATION.length] ?? "water";
          return { ...r, health: Math.min(100, r.health + 4), nextTaskType: next, nextTaskFa: TASK_TEXT[next].fa, nextTaskEn: TASK_TEXT[next].en };
        }) ?? prev
    );
    try {
      const res = await fetch("/api/garden", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, completeTask: true }),
      });
      if (!res.ok) throw new Error("complete_failed");
      showToast(tx("وظیفه انجام شد ✅", "Task done ✅"));
    } catch {
      showToast(tx("ثبت تغییرات ناموفق بود — دوباره تلاش کن 🥀", "Couldn't save the change — try again 🥀"));
    } finally {
      if (aliveRef.current) {
        setActingId(null);
        void fetchGarden();
      }
    }
  };

  const removePlant = async (card: GardenCard) => {
    if (!card.dbId || actingId) return;
    const id = card.dbId;
    setActingId(id);
    setApiPlants((prev) => (prev ? prev.filter((r) => r.id !== id) : prev));
    try {
      const res = await fetch(`/api/garden?id=${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete_failed");
      showToast(tx("گیاه از باغ حذف شد", "Plant removed from garden"));
    } catch {
      showToast(tx("حذف ناموفق بود — دوباره تلاش کن 🥀", "Couldn't remove the plant — try again 🥀"));
    } finally {
      if (aliveRef.current) {
        setActingId(null);
        void fetchGarden();
      }
    }
  };

  /* ── deep-link consumption — garden-task notifications carry a section
     handle ("task-board" → ring-flash the board, "plants" → the health
     grid). navSeq re-arms the effect for repeat taps of the SAME card. */
  const navSeq = useAppStore((s) => s.navSeq);
  const navSlug = useAppStore((s) => s.slug);
  const navSeqRef = useRef(0);

  useEffect(() => {
    if (navSeq === navSeqRef.current) return;
    navSeqRef.current = navSeq;
    if (navSlug === "task-board") setBoardFlash(true);
    else if (navSlug === "plants") {
      const t = window.setTimeout(
        () => document.getElementById("garden-plants")?.scrollIntoView({ behavior: "smooth", block: "start" }),
        450
      );
      return () => window.clearTimeout(t);
    }
  }, [navSeq, navSlug]);

  /* board flash lifetime — smooth scroll once the board exists (it may
     still be fetching), snap until the layout settles, honest miss toast
     when there is no board at all (empty / fixture-only garden) */
  const flashTriesRef = useRef(0);
  useEffect(() => {
    if (!boardFlash) return;
    if (flashTriesRef.current > 6) {
      setBoardFlash(false);
      flashTriesRef.current = 0;
      showToast(tx("هنوز تخته کاری نیست — اول گیاهی به باغ اضافه کن", "No task board yet — add a plant to your garden first"));
      return;
    }
    const t = window.setTimeout(() => {
      const el = document.querySelector('[data-testid="garden-task-board"]');
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        flashTriesRef.current = 0;
        window.setTimeout(() => setBoardFlash(false), 2600);
      } else {
        flashTriesRef.current += 1;
      }
    }, 450);
    return () => window.clearTimeout(t);
  }, [boardFlash, gardenCards.length, showToast, tx]);

  /* ── add-plant dialog (POST /api/garden) ── */
  const [addOpen, setAddOpen] = useState(false);
  const [addQuery, setAddQuery] = useState("");
  const [addVoiceOpen, setAddVoiceOpen] = useState(false);
  const [addSubmitting, setAddSubmitting] = useState(false);
  const [addBusySlug, setAddBusySlug] = useState<string | null>(null);

  const openAddDialog = () => {
    setAddQuery("");
    setAddOpen(true);
  };

  const addPlant = async (slug: string) => {
    if (addSubmitting) return;
    setAddSubmitting(true);
    setAddBusySlug(slug);
    try {
      const res = await fetch("/api/garden", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ slug }),
      });
      if (res.status === 409) {
        showToast(tx("این گیاه از قبل در باغ است 🪴", "Already in your garden 🪴"));
        return;
      }
      const data = (res.ok ? await res.json().catch(() => null) : null) as { success?: boolean; plant?: GardenRow } | null;
      if (!res.ok || !data?.success || !data.plant) throw new Error("add_failed");
      if (!aliveRef.current) return;
      const row = data.plant;
      setApiPlants((prev) => (prev ? [row, ...prev] : prev));
      setAddOpen(false);
      showToast(tx("گیاه به باغ اضافه شد 🌿", "Plant added to garden 🌿"));
      void fetchGarden();
    } catch {
      showToast(tx("افزودن گیاه ناموفق بود — دوباره تلاش کن 🥀", "Couldn't add the plant — try again 🥀"));
    } finally {
      if (aliveRef.current) {
        setAddSubmitting(false);
        setAddBusySlug(null);
      }
    }
  };

  const filteredAddPlants = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    if (!q) return PV_PLANTS;
    return PV_PLANTS.filter((p) => [p.nameFa, p.nameEn, p.scientificName].some((t) => t.toLowerCase().includes(q)));
  }, [addQuery]);

  /* mini-calendar range toggle: month grid ⇄ all-events agenda */
  const [range, setRange] = useState<"month" | "all">("month");

  /* weather tips (fetched on demand, static fallback) */
  const [tips, setTips] = useState<{ list: string[]; live: boolean } | null>(null);
  const [tipsOpen, setTipsOpen] = useState(false);
  const [tipsLoading, setTipsLoading] = useState(false);

  const fallbackTips = isFa
    ? [
        "در ساعات خنک روز (صبح زود یا غروب) آبیاری کن تا آب تبخیر نشه.",
        "برگ گیاهان حساس رو با اسپری مرطوب نگه دار.",
        "گلدان‌ها رو از نور مستقیم ظهر دور نگه دار.",
      ]
    : [
        "Water in the cool hours (early morning or evening) to avoid evaporation.",
        "Mist sensitive leaves to keep humidity up.",
        "Keep pots away from harsh midday sun.",
      ];

  const loadTips = async () => {
    if (tips) {
      setTipsOpen((v) => !v);
      return;
    }
    setTipsLoading(true);
    try {
      const res = await fetch("/api/weather");
      const data = (res.ok ? await res.json() : null) as WeatherPayload | null;
      const live = Array.isArray(data?.tips)
        ? (data.tips as unknown[]).filter((t): t is string => typeof t === "string")
        : [];
      setTips({ list: live.length ? live : fallbackTips, live: live.length > 0 });
    } catch {
      setTips({ list: fallbackTips, live: false });
    } finally {
      setTipsLoading(false);
      setTipsOpen(true);
    }
  };

  /* care advisor — greenhouse sensors × garden plants × due tasks.
     Fetched on mount (the banner body shows the top item live);
     errors degrade gracefully to the static banner copy. */
  const [advice, setAdvice] = useState<CareAdvice | null>(null);
  const [adviceOpen, setAdviceOpen] = useState(false);
  const [adviceLoading, setAdviceLoading] = useState(true);
  const [adviceError, setAdviceError] = useState(false);
  const [adviceKey, setAdviceKey] = useState(0);

  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setAdviceLoading(true);
      setAdviceError(false);
      fetch("/api/garden/care-advice", { cache: "no-store" })
        .then((r) => r.json())
        .then(
          (
            d:
              | { success?: boolean; items?: CareAdvice["items"]; env?: CareAdvice["env"]; checkedPlants?: number }
              | null
          ) => {
            if (!alive) return;
            if (d?.success && Array.isArray(d.items) && d.items.length > 0 && d.env) {
              setAdvice({ items: d.items, env: d.env, checkedPlants: d.checkedPlants ?? 0 });
              setAdviceError(false);
            } else {
              setAdviceError(true);
            }
            setAdviceLoading(false);
          }
        )
        .catch(() => {
          if (alive) {
            setAdviceError(true);
            setAdviceLoading(false);
          }
        });
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [adviceKey]);

  /* ── CSV export (GET /api/garden/export) → Blob download ── */
  const [csvBusy, setCsvBusy] = useState(false);

  const downloadGardenCsv = async () => {
    if (csvBusy) return;
    if (!apiPlants || apiPlants.length === 0) {
      showToast(tx("باغچه‌ای برای خروجی وجود ندارد", "Nothing to export yet"));
      return;
    }
    setCsvBusy(true);
    try {
      const res = await fetch(`/api/garden/export?lang=${isFa ? "fa" : "en"}`, { cache: "no-store" });
      if (!res.ok) throw new Error("csv_failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantverse-garden-${isFa ? "fa" : "en"}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4_000);
      showToast(tx("فایل CSV باغچه دانلود شد 🌿", "Garden CSV downloaded 🌿"));
    } catch {
      showToast(tx("دریافت فایل CSV ناموفق بود", "Couldn't download the CSV"));
    } finally {
      setCsvBusy(false);
    }
  };

  /* ── JSON snapshot export (GET /api/garden/snapshot) → Blob download ──
     full-fidelity backup: health, notes, task state, health series */
  const [snapBusy, setSnapBusy] = useState(false);

  const downloadGardenSnapshot = async () => {
    if (snapBusy) return;
    if (!apiPlants || apiPlants.length === 0) {
      showToast(tx("باغچه‌ای برای پشتیبان‌گیری وجود ندارد", "Nothing to back up yet"));
      return;
    }
    setSnapBusy(true);
    try {
      const res = await fetch("/api/garden/snapshot", { cache: "no-store" });
      if (!res.ok) throw new Error("snapshot_failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `plantverse-garden-snapshot-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4_000);
      showToast(tx("پشتیبان کامل باغچه دانلود شد 🌿", "Garden snapshot downloaded 🌿"));
    } catch {
      showToast(tx("دریافت پشتیبان ناموفق بود", "Couldn't download the snapshot"));
    } finally {
      setSnapBusy(false);
    }
  };

  /* ── printable PDF report (GET /api/garden/report → hidden-iframe print)
     Same channel as the shop's order report: the server aggregates, the
     pure builder renders a standalone print-styled document, the browser's
     "Save as PDF" does the rest (no dependency). ── */
  const [reportBusy, setReportBusy] = useState(false);

  const printGardenReport = async () => {
    if (reportBusy) return;
    if (!apiPlants || apiPlants.length === 0) {
      showToast(tx("باغچه‌ای برای گزارش وجود ندارد", "No garden to report"));
      return;
    }
    setReportBusy(true);
    try {
      const res = await fetch("/api/garden/report", { cache: "no-store" });
      const d = (await res.json()) as { success?: boolean; report?: GardenReport };
      if (!d?.success || !d.report) throw new Error("report_failed");

      const html = buildGardenReportHtml(d.report, isFa ? "fa" : "en");

      /* one report frame at a time (kept 30 s so it stays inspectable,
         and the print dialog can re-trigger without recreating it) */
      document.querySelector('iframe[data-pv-report="garden"]')?.remove();
      const frame = document.createElement("iframe");
      frame.setAttribute("aria-hidden", "true");
      frame.setAttribute("data-pv-report", "garden");
      frame.title = tx("گزارش باغ", "Garden report");
      frame.style.position = "fixed";
      frame.style.inset = "0";
      frame.style.width = "0";
      frame.style.height = "0";
      frame.style.border = "0";
      frame.style.visibility = "hidden";
      document.body.appendChild(frame);

      const doc = frame.contentWindow?.document;
      if (!doc) throw new Error("iframe_unavailable");
      doc.open();
      doc.write(html);
      doc.close();
      frame.dataset.pvState = "ready";

      frame.contentWindow?.focus();
      setTimeout(() => {
        try {
          frame.contentWindow?.print();
        } finally {
          setTimeout(() => frame.remove(), 30_000);
        }
      }, 150);

      showToast(tx("گزارش باغ آماده چاپ/PDF شد 🌿", "Garden report ready to print/PDF 🌿"));
    } catch {
      showToast(tx("تهیه گزارش باغ ناموفق بود", "Couldn't build the garden report"));
    } finally {
      setReportBusy(false);
    }
  };

  const runMenu = (action: MenuAction) => {
    switch (action) {
      case "top":
        window.scrollTo({ top: 0, behavior: "smooth" });
        break;
      case "plants":
        document.getElementById("garden-plants")?.scrollIntoView({ behavior: "smooth", block: "start" });
        break;
      case "reminders":
        navigate("reminders");
        break;
      case "chat":
        setChatOpen(true);
        break;
      case "profile":
        navigate("profile");
        break;
      case "growth":
        setGrowthOpen(true);
        break;
      case "compatibility":
        setCompatOpen(true);
        break;
      case "share":
        setShareOpen(true);
        break;
      case "export-csv":
        void downloadGardenCsv();
        break;
      case "report-pdf":
        void printGardenReport();
        break;
      case "import-garden":
        setImportGardenOpen(true);
        break;
      case "import-csv":
        setCsvImportOpen(true);
        break;
      case "export-snapshot":
        void downloadGardenSnapshot();
        break;
      case "import-snapshot":
        setSnapImportOpen(true);
        break;
      case "undo-list":
        setUndoListOpen(true);
        break;
    }
  };

  const monthLabel = isFa
    ? `${JALALI_MONTHS[today.jm - 1]} ${num(today.jy)}`
    : `${JALALI_MONTHS_EN[today.jm - 1]} ${today.jy}`;
  const weekdays = isFa ? JALALI_WEEKDAYS_SHORT : JALALI_WEEKDAYS_EN;

  return (
    <div className="flex-1 pb-28 lg:pb-10">
      <div className="mx-auto flex w-full max-w-7xl flex-col items-start gap-5 px-3 py-4 sm:px-6 lg:flex-row lg:gap-8 lg:py-7">
        {/* ═══════════ Sidebar ═══════════ */}
        <aside className="w-full lg:sticky lg:top-6 lg:w-[260px] lg:shrink-0">
          {/* brand */}
          <div className="flex items-center gap-3 px-1">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-forest-deep shadow-md shadow-forest/30 dark:bg-primary">
              <Leaf className="size-6 text-primary-foreground" />
            </span>
            <div className="min-w-0">
              <p className="text-lg font-black leading-tight">{tx("باغچه من", "My Garden")}</p>
              <p className="text-[11px] text-muted-foreground">{tx("همراه گیاهان، همیشه", "With your plants, always")}</p>
            </div>
          </div>

          {/* menu — horizontal scroll on mobile, vertical rail on desktop */}
          <nav
            aria-label={tx("منوی باغچه", "Garden menu")}
            className="pv-scroll mt-4 flex gap-1.5 overflow-x-auto pb-2 lg:flex-col lg:overflow-visible lg:pb-0"
          >
            {MENU.map((m) => {
              const active = m.key === "dashboard";
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => runMenu(m.action)}
                  className={`relative flex shrink-0 items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-sm transition-colors lg:w-full ${
                    active ? "font-bold text-foreground" : "font-semibold text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="garden-menu"
                      className="absolute inset-0 rounded-2xl bg-sage-soft dark:bg-secondary"
                      transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    />
                  )}
                  <m.icon className="relative z-10 size-4.5 shrink-0" />
                  <span className="relative z-10 whitespace-nowrap">{tx(m.fa, m.en)}</span>
                </button>
              );
            })}
            {/* compact theme chip (mobile only) */}
            <button
              type="button"
              onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
              aria-label={tx("حالت شبانه", "Toggle theme")}
              className="lg:hidden grid size-10 shrink-0 place-items-center self-center rounded-2xl border border-border/60 bg-card text-muted-foreground transition-colors hover:text-foreground"
            >
              <Sun className="size-4.5 dark:hidden" />
              <Moon className="hidden size-4.5 dark:block" />
            </button>
          </nav>

          {/* quote card */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35, duration: 0.5 }}
            className="mt-5 hidden rounded-3xl bg-sage-soft p-5 dark:bg-secondary lg:block"
          >
            <motion.span
              whileHover={{ rotate: -10, scale: 1.08 }}
              className="grid size-11 place-items-center rounded-full bg-primary/15 text-primary"
            >
              <Sprout className="size-5.5" />
            </motion.span>
            <p className="mt-3 text-sm font-extrabold leading-relaxed">
              {tx("«مراقبت امروز، آرامش فردا.»", "“Today's care, tomorrow's calm.”")}
            </p>
            <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
              {tx("گیاهان حال خوب را به خانه‌ها هدیه می‌کنند.", "Plants gift good vibes to every home.")}
            </p>
          </motion.div>

          {/* theme toggle (desktop) */}
          <div className="mt-5 hidden items-center gap-3 rounded-2xl border border-border/60 bg-card px-4 py-3 shadow-sm lg:flex">
            <span className="grid size-9 place-items-center rounded-xl bg-sage-soft dark:bg-secondary">
              <Sun className="size-4.5 text-gold dark:hidden" />
              <Moon className="hidden size-4.5 text-gold dark:block" />
            </span>
            <span className="flex-1 text-sm font-bold">
              {mounted && resolvedTheme === "dark" ? tx("حالت روز", "Light mode") : tx("حالت شب", "Dark mode")}
            </span>
            <Switch
              checked={mounted && resolvedTheme === "dark"}
              onCheckedChange={(v) => setTheme(v ? "dark" : "light")}
              aria-label={tx("حالت شبانه", "Toggle theme")}
            />
          </div>
        </aside>

        {/* ═══════════ Main ═══════════ (div — the app-shell owns the single <main> landmark) */}
        <div className="w-full min-w-0 flex-1 space-y-5 lg:space-y-6">
          {/* greeting */}
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5 }}
            className="flex items-center gap-3.5"
          >
            <span className="relative shrink-0">
              <Image
                src="/images/avatar-w1.jpg"
                alt={tx("آواتار سارا", "Sara's avatar")}
                width={48}
                height={48}
                className="size-12 rounded-full object-cover ring-2 ring-primary/40"
              />
              <span className="absolute bottom-0 end-0 size-3 rounded-full bg-emerald-500 ring-2 ring-background" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-black sm:text-2xl">{tx("سلام، سارا 🌿", "Hello, Sara 🌿")}</h1>
              <p className="mt-0.5 text-xs text-muted-foreground sm:text-sm">
                {tx("خوشحالم که همیشه مراقب گیاهانت هستی.", "So glad you always care for your plants.")}
              </p>
            </div>
          </motion.div>

          {/* streak card */}
          <motion.div
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.08 }}
            className="flex items-center gap-4 rounded-3xl border border-primary/10 bg-gradient-to-l from-primary/15 to-sage-soft/50 p-5 sm:gap-5 sm:p-6 dark:border-primary/15 dark:from-primary/20 dark:to-secondary/60"
          >
            <motion.span
              animate={{ scale: [1, 1.1, 1] }}
              transition={{ repeat: Infinity, duration: 2.4, ease: "easeInOut" }}
              className="grid size-14 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-gold/50 to-orange-300/40 shadow-sm dark:from-gold/30 dark:to-orange-500/20 sm:size-16"
            >
              <Flame className="size-7 text-orange-500 sm:size-8" fill="currentColor" fillOpacity={0.3} />
            </motion.span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-muted-foreground sm:text-sm">
                {tx("روز مراقبت پیوسته", "Day care streak")}
              </p>
              <p className="text-4xl font-black leading-tight text-foreground sm:text-5xl">
                <AnimatedCount value={liveStats?.streakDays ?? 7} />
                <span className="ms-1 text-lg font-bold text-muted-foreground sm:text-xl">
                  {tx("روز", "days")}
                </span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground sm:text-sm">
                {tx("عالی! این مسیر، رشد می‌آورد. 🌿", "Great! This path grows on you. 🌿")}
              </p>
            </div>
          </motion.div>

          {/* actionable task board — overdue & due-tomorrow checklist;
             completing writes through the same PATCH the plant cards use */}
          <GardenTaskBoard
            rows={gardenCards}
            actingId={actingId}
            highlight={boardFlash}
            onComplete={(row) => {
              const card = gardenCards.find((g) => g.dbId === row.dbId);
              if (card) void completeTask(card);
            }}
          />

          {/* plant health cards */}
          <section id="garden-plants" aria-label={tx("سلامت گیاهان", "Plant health")} className="scroll-mt-20">
            <div className="mb-3 flex items-center justify-between gap-2 px-1">
              <h2 className="text-base font-extrabold">{tx("گیاهان من", "My plants")}</h2>
              <div className="flex items-center gap-1.5">
                {liveStats && liveStats.tasksToday > 0 && (
                  <span className="rounded-full bg-primary/10 px-2.5 py-1 text-[10px] font-bold text-primary">
                    {num(liveStats.tasksToday)}{" "}
                    {tx("وظیفه امروز", liveStats.tasksToday === 1 ? "task today" : "tasks today")}
                  </span>
                )}
                <span className="rounded-full bg-muted px-2.5 py-1 text-[10px] font-bold text-muted-foreground">
                  {num(plantCount)} {tx("گیاه", plantCount === 1 ? "plant" : "plants")}
                </span>
              </div>
            </div>
            <StaggerGroup className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
              {gardenCards.length === 0 ? (
                <div className="col-span-full flex flex-col items-center gap-2 rounded-3xl border border-dashed border-border/60 p-8 text-center">
                  <Sprout className="size-8 text-primary/60" />
                  <p className="text-sm font-bold">{tx("باغچه‌ات خالی است 🌱", "Your garden is empty 🌱")}</p>
                  <p className="text-xs text-muted-foreground">
                    {tx("با «افزودن گیاه جدید" اولین گیاهت را اضافه کن.", "Use “Add a new plant” to add your first one.")}
                  </p>
                </div>
              ) : (
                gardenCards.map((g, i) => (
                  <motion.div
                    key={g.key}
                    variants={staggerItem}
                    whileHover={{ y: -6 }}
                    onClick={() => navigate("plant", { slug: g.plantSlug })}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        navigate("plant", { slug: g.plantSlug });
                      }
                    }}
                    className="group relative cursor-pointer rounded-3xl border border-border/60 bg-card p-3 text-start shadow-sm transition-shadow hover:shadow-xl hover:shadow-forest/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {/* hover actions — live rows only (hidden on touch, revealed on hover/focus) */}
                    {g.dbId && (
                      <div className="absolute end-2 top-2 z-10 flex gap-1.5 opacity-100 transition-opacity md:invisible md:opacity-0 md:group-focus-within:visible md:group-focus-within:opacity-100 md:group-hover:visible md:group-hover:opacity-100">
                        <button
                          type="button"
                          disabled={actingId === g.dbId}
                          onClick={(e) => {
                            e.stopPropagation();
                            void completeTask(g);
                          }}
                          aria-label={tx("انجام وظیفه", "Complete task")}
                          title={tx("وظیفه انجام شد", "Mark task done")}
                          className="grid size-7 place-items-center rounded-full bg-background/85 text-emerald-600 shadow-sm backdrop-blur transition-colors hover:bg-emerald-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 dark:bg-secondary/90"
                        >
                          {actingId === g.dbId ? <Loader2 className="size-3.5 animate-spin" /> : <Check className="size-4" strokeWidth={2.6} />}
                        </button>
                        <button
                          type="button"
                          disabled={actingId === g.dbId}
                          onClick={(e) => {
                            e.stopPropagation();
                            void removePlant(g);
                          }}
                          aria-label={tx("حذف از باغ", "Remove from garden")}
                          title={tx("حذف از باغ", "Remove from garden")}
                          className="grid size-7 place-items-center rounded-full bg-background/85 text-red-500 shadow-sm backdrop-blur transition-colors hover:bg-red-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-60 dark:bg-secondary/90"
                        >
                          {actingId === g.dbId ? <Loader2 className="size-3.5 animate-spin" /> : <X className="size-4" strokeWidth={2.6} />}
                        </button>
                      </div>
                    )}
                    <div className="relative mb-3 aspect-[4/3] overflow-hidden rounded-2xl">
                      <Image
                        src={g.image}
                        alt={g.nickname}
                        fill
                        sizes="(max-width: 1280px) 50vw, 25vw"
                        className="object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                    </div>
                    <div className="flex items-center justify-between gap-2 px-0.5">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-bold">{g.nickname}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
                          <span className={`size-1.5 shrink-0 rounded-full ${healthDot(g.health)}`} />
                          <span className="truncate">{tx(g.healthLabelFa, g.healthLabelEn)}</span>
                        </p>
                        <p className="mt-1.5 text-[10px] text-muted-foreground">
                          {tx(g.nextTaskFa, g.nextTaskEn)} {num(g.nextTaskDays)} {tx("روز", "days")}
                        </p>
                      </div>
                      <ProgressRing value={g.health} size={52} stroke={5} color={healthColor(g.health)} delay={i * 0.12}>
                        <span className="text-[11px] font-extrabold">
                          {num(g.health)}
                          {isFa ? "٪" : "%"}
                        </span>
                      </ProgressRing>
                    </div>
                  </motion.div>
                ))
              )}
            </StaggerGroup>
          </section>

          {/* AI weather banner + expandable tips */}
          <div>
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.55, delay: 0.15 }}
              className="flex items-center gap-3.5 rounded-3xl border border-border/60 bg-card p-4 shadow-sm sm:gap-4 sm:p-5"
            >
              <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-sage-soft dark:bg-secondary">
                <CloudSun className="size-6 text-primary" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-extrabold sm:text-base">{tx("هوشمندانه‌تر مراقبت کن", "Care smarter")}</p>
                <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground sm:text-[13px]">
                  {/* live: top item of the greenhouse-sensor advisor; static copy on error */}
                  {advice?.items[0]
                    ? tx(advice.items[0].fa, advice.items[0].en)
                    : tx(
                        "امروز هوا گرم و خشک است. گیاهان رطوبت بیشتری از دست می‌دهند؛ از آبیاری عمیق اطمینان حاصل کن.",
                        "Hot and dry today — plants lose extra moisture. Make sure to water deeply."
                      )}
                </p>
              </div>
              <div className="flex shrink-0 flex-col gap-1.5">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setAdviceOpen((v) => !v)}
                  aria-expanded={adviceOpen}
                  aria-controls="care-advisor-panel"
                  className="shrink-0 gap-1.5 rounded-full border-primary/30 bg-primary/5 font-bold"
                >
                  {adviceLoading ? <Loader2 className="size-3.5 animate-spin" /> : <Leaf className="size-3.5" />}
                  {tx("مشاور باغچه", "Garden advisor")}
                  {advice && (
                    <span className="rounded-full bg-primary/15 px-1.5 text-[10px] font-black text-primary">
                      {num(advice.items.length)}
                    </span>
                  )}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={loadTips}
                  disabled={tipsLoading}
                  className="shrink-0 gap-1.5 rounded-full border-border/60 font-bold"
                >
                  {tipsLoading ? <Loader2 className="size-3.5 animate-spin" /> : <CloudSun className="size-3.5" />}
                  {tx("نکات آب‌وهوایی", "Weather tips")}
                </Button>
              </div>
            </motion.div>
            <AnimatePresence initial={false}>
              {tipsOpen && tips && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <ul className="mt-3 space-y-2 rounded-2xl border border-primary/10 bg-sage-soft/60 p-4 dark:border-primary/15 dark:bg-secondary/60">
                    <li className="mb-1 flex items-center gap-1.5 text-[11px] font-bold text-primary">
                      {tips.live
                        ? tx("نکات زنده از سرویس هوا 🌦️", "Live tips from the weather service 🌦️")
                        : tx("نکات پیشنهادی جهان‌گیاه 🌿", "PlantVerse suggested tips 🌿")}
                    </li>
                    {tips.list.map((t, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs leading-relaxed text-foreground/90">
                        <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-primary/60" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </motion.div>
              )}
            </AnimatePresence>
            <AnimatePresence initial={false}>
              {adviceOpen && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3, ease: "easeInOut" }}
                  className="overflow-hidden"
                >
                  <div
                    id="care-advisor-panel"
                    role="region"
                    aria-label={tx("مشاور مراقبت هوشمند", "Smart care advisor")}
                    className="mt-3 rounded-2xl border border-primary/10 bg-sage-soft/60 p-4 dark:border-primary/15 dark:bg-secondary/60"
                  >
                    {/* live sensor chips */}
                    {advice && (
                      <div className="mb-3 flex flex-wrap items-center gap-1.5 text-[10px] font-bold text-muted-foreground">
                        <span className="flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5">
                          <Thermometer className="size-3 text-terracotta" aria-hidden />
                          {num(Math.round(advice.env.temp))}°
                        </span>
                        <span className="flex items-center gap-1 rounded-full bg-background/80 px-2 py-0.5">
                          <Droplets className="size-3 text-primary" aria-hidden />
                          {num(Math.round(advice.env.hum))}{isFa ? "٪" : "%"}
                        </span>
                        <span className="ms-auto">{tx("بر اساس حسگرهای زندهٔ گلخانه", "Based on live greenhouse sensors")}</span>
                      </div>
                    )}

                    {adviceLoading && (
                      <div className="flex items-center justify-center gap-2 py-6 text-xs text-muted-foreground" aria-busy="true">
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        {tx("در حال تحلیل محیط باغچه…", "Analyzing your garden's environment…")}
                      </div>
                    )}

                    {!adviceLoading && adviceError && (
                      <div className="flex flex-col items-center gap-2 py-5 text-center">
                        <p className="text-xs font-bold">{tx("تحلیل محیط ناموفق بود", "Couldn't analyze the environment")}</p>
                        <Button variant="outline" size="sm" className="rounded-full font-bold" onClick={() => setAdviceKey((k) => k + 1)}>
                          <RotateCcw className="size-3.5" aria-hidden />
                          {tx("تلاش دوباره", "Try again")}
                        </Button>
                      </div>
                    )}

                    {!adviceLoading && !adviceError && advice && (
                      <ul role="list" className="grid gap-2">
                        {advice.items.map((it, i) => {
                          const Icon = ADVICE_ICON[it.icon] ?? Leaf;
                          return (
                            <motion.li
                              key={it.id}
                              initial={{ opacity: 0, y: 8 }}
                              animate={{ opacity: 1, y: 0 }}
                              transition={{ delay: i * 0.05, duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
                              className={`flex items-start gap-2.5 rounded-xl px-3 py-2.5 ${ADVICE_TONE[it.severity]}`}
                            >
                              <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
                              <span className="min-w-0 flex-1 text-xs font-semibold leading-relaxed">{tx(it.fa, it.en)}</span>
                              {it.plantIds.length > 0 && (
                                <span className="shrink-0 rounded-full bg-background/70 px-1.5 py-0.5 text-[10px] font-black text-muted-foreground">
                                  {tx(
                                    `${num(it.plantIds.length)} گیاه`,
                                    `${it.plantIds.length} plant${it.plantIds.length === 1 ? "" : "s"}`
                                  )}
                                </span>
                              )}
                            </motion.li>
                          );
                        })}
                      </ul>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* bottom grid — mini calendar + quick actions */}
          <div className="grid gap-5 lg:grid-cols-2">
            {/* ── care calendar mini-card ── */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.55 }}
              className="rounded-3xl border border-border/60 bg-card p-4 shadow-sm sm:p-5"
            >
              <div className="flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
                  <CalendarDays className="size-4.5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-extrabold">{tx("تقویم مراقبت", "Care calendar")}</p>
                  <p className="text-[10px] text-muted-foreground">{monthLabel}</p>
                </div>
                <div className="flex shrink-0 rounded-full bg-muted p-0.5">
                  {(["month", "all"] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => setRange(r)}
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold transition-colors ${
                        range === r ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {r === "month" ? tx("این ماه", "This month") : tx("همه", "All")}
                    </button>
                  ))}
                </div>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {range === "month" ? (
                  <motion.div
                    key="mini-grid"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22 }}
                  >
                    {/* weekday header */}
                    <div className="mt-3 mb-1.5 grid grid-cols-7 gap-1">
                      {weekdays.map((w) => (
                        <span key={w} className="text-center text-[10px] font-bold text-muted-foreground">
                          {w}
                        </span>
                      ))}
                    </div>
                    {/* day cells */}
                    <div className="grid grid-cols-7 gap-1">
                      {cells.map((c, i) =>
                        c === null ? (
                          <div key={`pad-${i}`} aria-hidden className="aspect-square rounded-xl bg-muted/20" />
                        ) : (
                          <button
                            key={c.jd}
                            type="button"
                            onClick={() => navigate("reminders")}
                            title={`${num(c.jd)} ${monthLabel}`}
                            className="relative flex aspect-square flex-col items-center justify-center gap-0.5 rounded-xl transition-colors hover:bg-muted/60"
                          >
                            <span
                              className={
                                c.isToday
                                  ? "grid size-6 place-items-center rounded-full bg-primary text-[11px] font-bold text-primary-foreground shadow-sm"
                                  : "text-[11px] font-semibold text-foreground/90"
                              }
                            >
                              {num(c.jd)}
                            </span>
                            <span className="flex h-1.5 items-center gap-0.5">
                              {(eventsByDay.get(c.jd) ?? []).slice(0, 3).map((e, idx) => (
                                <motion.span
                                  key={idx}
                                  initial={{ scale: 0 }}
                                  animate={{ scale: 1 }}
                                  transition={{ delay: 0.3 + idx * 0.05, type: "spring", stiffness: 400, damping: 18 }}
                                  className={`size-1.5 rounded-full ${DOT_COLOR[e.type]}`}
                                />
                              ))}
                            </span>
                          </button>
                        )
                      )}
                    </div>
                  </motion.div>
                ) : (
                  <motion.div
                    key="mini-agenda"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.22 }}
                    className="pv-scroll mt-3 max-h-56 space-y-2 overflow-y-auto pe-1"
                  >
                    {upcoming.map((e, i) => (
                      <div
                        key={i}
                        className="flex items-center gap-2.5 rounded-2xl bg-muted/40 px-3 py-2 dark:bg-secondary/50"
                      >
                        <span className={`size-2.5 shrink-0 rounded-full ${DOT_COLOR[e.type]}`} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-xs font-bold">{tx(e.titleFa, e.titleEn)}</p>
                          <p className="truncate text-[10px] text-muted-foreground">
                            {tx(e.plantNamesFa, e.plantNamesEn)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-background px-2 py-0.5 text-[10px] font-bold text-muted-foreground dark:bg-secondary">
                          {e.dayOffset === today.jd
                            ? tx("امروز", "Today")
                            : `${num(e.dayOffset)} ${tx("روز ماه", "of month")}`}
                        </span>
                      </div>
                    ))}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* legend */}
              <div className="mt-3 flex flex-wrap items-center gap-x-3.5 gap-y-1.5 border-t border-border/50 pt-3">
                {(
                  [
                    { fa: "آبیاری", en: "Watering", dot: DOT_COLOR.water },
                    { fa: "کوددهی", en: "Fertilizing", dot: DOT_COLOR.fertilize },
                    { fa: "هرس", en: "Pruning", dot: DOT_COLOR.prune },
                    { fa: "سمپاشی", en: "Spraying", dot: DOT_COLOR.spray },
                    { fa: "سایر یادآوری‌ها", en: "Other reminders", dot: "bg-gray-400" },
                  ] as const
                ).map((l) => (
                  <span key={l.fa} className="flex items-center gap-1.5 text-[10px] font-medium text-muted-foreground">
                    <span className={`size-2 rounded-full ${l.dot}`} />
                    {tx(l.fa, l.en)}
                  </span>
                ))}
              </div>
            </motion.div>

            {/* ── quick actions ── */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-40px" }}
              transition={{ duration: 0.55, delay: 0.08 }}
              className="flex h-full flex-col rounded-3xl border border-border/60 bg-card p-4 shadow-sm sm:p-5"
            >
              <div className="mb-3 flex items-center gap-2.5">
                <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-sage-soft text-primary dark:bg-secondary">
                  <Sprout className="size-4.5" />
                </span>
                <div>
                  <p className="text-sm font-extrabold">{tx("اقدامات سریع", "Quick actions")}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {tx("اینجا کلیک کن، سریع پیش برو.", "Tap here and get things done fast.")}
                  </p>
                </div>
              </div>
              <StaggerGroup className="flex flex-1 flex-col justify-center gap-2.5">
                {QUICK_ACTIONS.map((a) => (
                  <motion.button
                    key={a.key}
                    type="button"
                    variants={staggerItem}
                    whileHover={{ y: -4 }}
                    onClick={() => {
                      if (a.key === "add") {
                        openAddDialog();
                        return;
                      }
                      if (a.view) navigate(a.view);
                      else if (a.key === "ai") setChatOpen(true);
                    }}
                    className="flex w-full items-center gap-3.5 rounded-2xl border border-border/60 bg-card p-3.5 text-start shadow-sm transition-shadow hover:shadow-lg hover:shadow-forest/10"
                  >
                    <span className={`grid size-11 shrink-0 place-items-center rounded-xl ${a.tile}`}>
                      <a.icon className="size-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-bold">{tx(a.fa, a.en)}</span>
                      <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                        {tx(a.subFa, a.subEn)}
                      </span>
                    </span>
                    <ChevronLeft className="size-4 shrink-0 text-muted-foreground ltr:rotate-180" />
                  </motion.button>
                ))}
              </StaggerGroup>
            </motion.div>
          </div>
        </div>
      </div>

      {/* ── add-plant dialog (POST /api/garden) ── */}
      <Dialog open={addOpen} onOpenChange={setAddOpen}>
        <DialogContent className="max-w-md gap-4 rounded-3xl p-5 sm:p-6">
          <DialogHeader className="text-start">
            <DialogTitle className="text-base font-extrabold">{tx("افزودن گیاه جدید", "Add a new plant")}</DialogTitle>
            <DialogDescription className="text-xs">
              {tx("گیاهی را از دانشنامه انتخاب کن تا به باغچه‌ات اضافه شود.", "Pick a plant from the encyclopedia to add to your garden.")}
            </DialogDescription>
          </DialogHeader>

          {/* search */}
          <div className="relative">
            <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input
              value={addQuery}
              onChange={(e) => setAddQuery(e.target.value)}
              placeholder={tx("جستجوی گیاه…", "Search plants…")}
              aria-label={tx("جستجوی گیاه", "Search plants")}
              className="h-10 rounded-full bg-muted/50 ps-9 text-sm"
            />
            <button
              type="button"
              onClick={() => setAddVoiceOpen(true)}
              aria-label={tx("جستجوی صوتی گیاه", "Voice-search plants")}
              data-testid="garden-voice-open"
              className="absolute end-1.5 top-1/2 grid size-7 -translate-y-1/2 place-items-center rounded-full bg-sage-soft text-forest transition-colors hover:bg-sage-soft/70 dark:bg-secondary dark:text-primary"
            >
              <Mic className="size-3.5" aria-hidden />
            </button>
          </div>

          {/* plant picker */}
          <div className="pv-scroll -mx-1 max-h-72 space-y-1 overflow-y-auto px-1" role="listbox" aria-label={tx("گیاهان دانشنامه", "Encyclopedia plants")}>
            {filteredAddPlants.length === 0 ? (
              <p className="py-8 text-center text-xs text-muted-foreground">{tx("گیاهی پیدا نشد 🍂", "No plants found 🍂")}</p>
            ) : (
              filteredAddPlants.map((p) => (
                <button
                  key={p.slug}
                  type="button"
                  role="option"
                  aria-selected={false}
                  disabled={addSubmitting}
                  onClick={() => void addPlant(p.slug)}
                  className="flex w-full items-center gap-3 rounded-2xl border border-transparent p-2 text-start transition-colors hover:border-border/60 hover:bg-muted/50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <span className="relative size-10 shrink-0 overflow-hidden rounded-xl">
                    <Image src={p.image} alt={isFa ? p.nameFa : p.nameEn} fill sizes="40px" className="object-cover" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-bold">{isFa ? p.nameFa : p.nameEn}</span>
                    <span className="block truncate text-[11px] italic text-muted-foreground">{p.scientificName}</span>
                  </span>
                  {addBusySlug === p.slug && <Loader2 className="size-4 shrink-0 animate-spin text-primary" aria-hidden />}
                </button>
              ))
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setAddOpen(false);
                navigate("encyclopedia");
              }}
              className="rounded-full font-bold text-primary"
            >
              {tx("مشاهده دانشنامه", "View encyclopedia")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <GrowthReport
        open={growthOpen}
        onClose={() => setGrowthOpen(false)}
        cards={gardenCards.map(({ dbId, plantSlug, nickname, health, healthLabelFa, healthLabelEn, image }) => ({ dbId, plantSlug, nickname, health, healthLabelFa, healthLabelEn, image }))}
      />

      {/* companion compatibility check (25) */}
      <CompanionReport open={compatOpen} onClose={() => setCompatOpen(false)} />

      {/* garden sharing — share-out snapshot + import shared garden */}
      <GardenShareDialog open={shareOpen} onOpenChange={setShareOpen} />
      <GardenImportDialog
        open={importGardenOpen}
        onOpenChange={setImportGardenOpen}
        onImported={() => void fetchGarden()}
      />

      {/* garden import from CSV file — round-trip with the CSV export */}
      <GardenCsvImportDialog
        open={csvImportOpen}
        onOpenChange={setCsvImportOpen}
        onImported={() => void fetchGarden()}
      />

      {/* garden restore from JSON snapshot — round-trip with the snapshot download */}
      <GardenSnapshotImportDialog
        open={snapImportOpen}
        onOpenChange={setSnapImportOpen}
        onRestored={() => void fetchGarden()}
      />

      {/* automatic safety-net snapshots — one-click rewind */}
      <GardenUndoDialog
        open={undoListOpen}
        onOpenChange={setUndoListOpen}
        onRestored={() => void fetchGarden()}
      />

      {/* voice search (ASR) inside the add-plant dialog — same engine as the encyclopedia */}
      <VoiceSearch
        open={addVoiceOpen}
        onOpenChange={setAddVoiceOpen}
        onApply={(text) => {
          setAddQuery(text);
          setAddVoiceOpen(false);
        }}
      />
    </div>
  );
}
