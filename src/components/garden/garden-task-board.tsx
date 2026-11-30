"use client";

/**
 * PlantVerse — GardenTaskBoard («تخته کارهای باغ»). 
 *
 * The garden dashboard's actionable checklist: every plant whose next
 * care task is overdue (nextTaskDays ≤ 0) or due tomorrow (= 1) shows
 * as one checkbox row — tap the check and the task completes through
 * the SAME PATCH /api/garden {id, completeTask:true} channel the plant
 * cards use, so health (+4), the task rotation and the health log all
 * advance through one write path.
 *
 * Data policy: derives ONLY from live API rows — the fixture fallback
 * (dbId === null) never renders here, because fixtures cannot be
 * completed and a fake checklist would be fiction.
 *
 * Bilingual + RTL-safe; row tap opens the plant, check tap completes.
 */

import Image from "next/image";
import { motion } from "framer-motion";
import { CalendarCheck2, Check, Clock3, Loader2, PartyPopper } from "lucide-react";
import { useLang } from "@/lib/i18n/use-lang";
import { TASK_META, type CareTaskType } from "@/data/fixtures";

/** Structural subset of the garden feed row the board needs. */
export interface TaskBoardRow {
  dbId: string | null;
  plantSlug: string;
  nickname: string;
  nextTaskType: string;
  nextTaskDays: number;
  image: string;
}

interface GardenTaskBoardProps {
  rows: TaskBoardRow[];
  /** id currently mid-PATCH (spinner on that row's check) */
  actingId: string | null;
  onComplete: (row: TaskBoardRow) => void;
  /** deep-link flash — notification cards land here; ring highlight
      while the garden view's scroll settles (cleared by the parent) */
  highlight?: boolean;
}

export function GardenTaskBoard({ rows, actingId, onComplete, highlight = false }: GardenTaskBoardProps) {
  const { tx, num } = useLang();

  /* live rows only — fixtures can't be completed, so they never board */
  const live = rows.filter((r) => r.dbId);
  if (live.length === 0) return null;

  const overdue = live.filter((r) => r.nextTaskDays <= 0);
  const tomorrow = live.filter((r) => r.nextTaskDays === 1);
  const actionable = [...overdue, ...tomorrow];

  /* empty garden / nothing due → the board stays out of the way;
     a planted garden with zero due work earns the caught-up strip */
  if (actionable.length === 0) {
    return (
      <motion.section
        initial={{ opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, delay: 0.05 }}
        aria-label={tx("تخته کارهای باغ", "Garden task board")}
        data-testid="garden-task-board"
        className={`flex items-center gap-3 rounded-3xl border border-primary/10 bg-sage-soft/40 p-4 transition-shadow dark:border-primary/15 dark:bg-secondary/40 sm:p-5 ${
          highlight ? "ring-2 ring-terracotta/60 ring-offset-2 ring-offset-background" : ""
        }`}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-primary/12">
          <PartyPopper className="size-5 text-primary" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-extrabold">{tx("همه کارها انجام شده", "All caught up")}</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {tx(
              "هیچ وظیفه‌ای عقب نیفتاده — باغچه‌ات مرتب است 🌿",
              "Nothing is behind — your garden is in order 🌿"
            )}
          </p>
        </div>
      </motion.section>
    );
  }

  return (
    <motion.section
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, delay: 0.05 }}
      aria-label={tx("تخته کارهای باغ", "Garden task board")}
      data-testid="garden-task-board"
      className={`rounded-3xl border border-border/60 bg-card p-4 shadow-sm transition-shadow sm:p-5 ${
        highlight ? "ring-2 ring-terracotta/60 ring-offset-2 ring-offset-background" : ""
      }`}
    >
      <div className="mb-3 flex items-center gap-2.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-terracotta/12">
          <CalendarCheck2 className="size-4.5 text-terracotta" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <h2 className="text-sm font-extrabold sm:text-base">{tx("تخته کارهای باغ", "Garden task board")}</h2>
          <p className="text-[11px] text-muted-foreground">
            {tx("کارهای منتظرمانده را انجام بده", "Work waiting to be done")}
          </p>
        </div>
        <span className="shrink-0 rounded-full bg-terracotta/10 px-2.5 py-1 text-[10px] font-black text-terracotta">
          {num(actionable.length)} {tx("وظیفه", actionablesLabel(actionable.length))}
        </span>
      </div>

      <ul className="pv-scroll max-h-80 space-y-2 overflow-y-auto pe-0.5" role="list">
        {overdue.map((r) => (
          <TaskRow key={r.dbId} row={r} mode="overdue" actingId={actingId} onComplete={onComplete} />
        ))}
        {tomorrow.map((r) => (
          <TaskRow key={r.dbId} row={r} mode="tomorrow" actingId={actingId} onComplete={onComplete} />
        ))}
      </ul>
    </motion.section>
  );
}

/** fa is always «وظیفه»; en pluralizes. */
function actionablesLabel(n: number): string {
  return n === 1 ? "task" : "tasks";
}

function TaskRow({
  row,
  mode,
  actingId,
  onComplete,
}: {
  row: TaskBoardRow;
  mode: "overdue" | "tomorrow";
  actingId: string | null;
  onComplete: (row: TaskBoardRow) => void;
}) {
  const { tx, num } = useLang();
  const meta = TASK_META[(row.nextTaskType as CareTaskType) in TASK_META ? (row.nextTaskType as CareTaskType) : "water"];
  const busy = actingId === row.dbId;
  /* task label counts DOWN to the deadline: 0 → «امروز" / "today",
     negative → «N روز عقب‌افتاده" / "N days overdue"; the tomorrow band
     always shows «فردا" / "tomorrow" */
  const dueFa =
    mode === "tomorrow" ? "فردا" : row.nextTaskDays === 0 ? "امروز" : `${num(Math.abs(row.nextTaskDays))} روز عقب‌افتاده`;
  const overdueDays = Math.abs(row.nextTaskDays);
  const dueEn =
    mode === "tomorrow" ? "Tomorrow" : row.nextTaskDays === 0 ? "Today" : overdueDays === 1 ? "1 day overdue" : `${overdueDays} days overdue`;

  return (
    <li>
      <div
        role="listitem"
        className={`group flex items-center gap-3 rounded-2xl border p-2.5 transition-colors ${
          mode === "overdue"
            ? "border-terracotta/25 bg-terracotta/5 hover:bg-terracotta/10"
            : "border-gold/25 bg-gold/5 hover:bg-gold/10"
        }`}
      >
        <button
          type="button"
          onClick={() => onComplete(row)}
          disabled={busy}
          aria-label={tx(`انجام ${meta.fa} برای ${row.nickname}`, `Complete ${meta.en} for ${row.nickname}`)}
          title={tx("انجام شد", "Mark done")}
          data-testid={`task-complete-${row.plantSlug}`}
          className="grid size-9 shrink-0 place-items-center rounded-full border border-border bg-background text-muted-foreground transition-colors hover:border-emerald-500 hover:bg-emerald-500 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
        >
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Check className="size-4" strokeWidth={2.6} aria-hidden />}
        </button>
        <div className="relative size-10 shrink-0 overflow-hidden rounded-xl">
          <Image src={row.image} alt="" fill sizes="40px" className="object-cover" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-bold">{row.nickname}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className={`size-1.5 shrink-0 rounded-full ${meta.color}`} aria-hidden />
            {tx(meta.fa, meta.en)}
            <span aria-hidden>·</span>
            <span className={`inline-flex items-center gap-1 font-bold ${mode === "overdue" ? "text-terracotta" : "text-gold"}`}>
              <Clock3 className="size-3" aria-hidden />
              {tx(dueFa, dueEn)}
            </span>
          </p>
        </div>
      </div>
    </li>
  );
}
