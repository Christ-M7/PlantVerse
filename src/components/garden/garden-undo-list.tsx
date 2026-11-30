"use client";

/**
 * PlantVerse — automatic garden snapshots («پشتیبان‌های خودکار»). 
 *
 * The safety-net picker: lists the server-side snapshots captured before
 * destructive moments (replace-restore, previous undo). One click rewinds
 * the garden to that moment — and the rewind itself banks the present
 * first, so nothing is ever truly lost.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { ArchiveRestore, Clock, DatabaseZap, History, Loader2, TriangleAlert } from "lucide-react";
import { useAppStore } from "@/lib/store/app-store";
import { useLang } from "@/lib/i18n/use-lang";
import { relativeTimeFa, relativeTimeEn } from "@/lib/relative-time";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

interface UndoRow {
  id: string;
  reason: string;
  label: string;
  plantCount: number;
  createdAt: string;
}

const REASON_FA: Record<string, string> = {
  replace_restore: "پیش از جایگزینی کامل",
  pre_undo: "پیش از واگرد قبلی",
  manual: "پشتیبان دستی",
};

export function GardenUndoDialog({
  open,
  onOpenChange,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onRestored?: (plants: number) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const { tx, num, isFa } = useLang();
  const [rows, setRows] = useState<UndoRow[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [target, setTarget] = useState<UndoRow | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const restoreRef = useRef(false);

  const fetchList = useCallback(async (silent = false) => {
    if (!silent) {
      setLoading(true);
      setError(false);
    }
    try {
      const res = await fetch("/api/garden/undo", { cache: "no-store" });
      const d = (await res.json()) as { success?: boolean; snapshots?: UndoRow[] };
      if (res.ok && d.success && Array.isArray(d.snapshots)) {
        setRows(d.snapshots);
        setError(false);
      } else {
        setError(true);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  /* re-seed on open + ticking clock for relative labels */
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setRows(null);
      setTarget(null);
      void fetchList();
    }
  }
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(t);
  }, []);

  const restore = async (row: UndoRow) => {
    if (restoreRef.current) return;
    restoreRef.current = true;
    setRestoring(true);
    try {
      const res = await fetch("/api/garden/undo", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ snapshotId: row.id }),
      });
      const d = (await res.json().catch(() => ({}))) as { success?: boolean; restoredPlants?: number; error?: string };
      if (res.ok && d.success) {
        const plants = Number(d.restoredPlants ?? 0);
        showToast(
          tx(`باغ به پشتیبان «${row.label || REASON_FA[row.reason] || row.reason}» برگشت — ${num(plants)} گیاه 🔙`, `Garden restored to “${row.label || row.reason}” — ${plants} plants 🔙`),
        );
        onRestored?.(plants);
        onOpenChange(false);
      } else {
        showToast(
          d.error === "not_found"
            ? tx("این پشتیبان دیگر موجود نیست", "This snapshot is no longer available")
            : tx("بازگردانی ناموفق بود", "Restore failed"),
        );
      }
    } catch {
      showToast(tx("ارتباط برقرار نشد", "Connection failed"));
    } finally {
      restoreRef.current = false;
      setRestoring(false);
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-md" data-testid="garden-undo-dialog">
          <div className="max-h-[92dvh] overflow-y-auto pv-scroll p-6">
            <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
              <History className="size-5 text-primary" aria-hidden />
              {tx("پشتیبان‌های خودکار باغچه", "Automatic garden snapshots")}
            </DialogTitle>
            <DialogDescription className="mt-1 text-xs leading-5 text-muted-foreground">
              {tx(
                "پیش از هر تغییر بزرگ، یک نسخهٔ کامل از باغچه ذخیره می‌شود. با یک کلیک به همان لحظه برگردید — وضعیت فعلی هم قبل از بازگردانی ذخیره می‌شود.",
                "Before every major change a full copy of your garden is saved. One click rewinds — and the current state is banked first.",
              )}
            </DialogDescription>

            {loading && (
              <div className="mt-6 flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground" aria-live="polite">
                <Loader2 className="size-4 animate-spin" />
                {tx("در حال آوردن فهرست…", "Fetching the list…")}
              </div>
            )}

            {!loading && error && (
              <div className="mt-6 flex flex-col items-center gap-3 py-8 text-center" role="alert" data-testid="garden-undo-error">
                <TriangleAlert className="size-7 text-terracotta" aria-hidden />
                <p className="text-xs font-bold">{tx("دریافت فهرست ناموفق بود", "Couldn't load the list")}</p>
                <button
                  type="button"
                  onClick={() => void fetchList()}
                  className="rounded-full border border-border bg-background/70 px-4 py-1.5 text-xs font-bold hover:bg-sage-soft/60 dark:hover:bg-secondary transition-colors"
                >
                  {tx("تلاش دوباره", "Try again")}
                </button>
              </div>
            )}

            {!loading && !error && rows && rows.length === 0 && (
              <div className="mt-6 flex flex-col items-center gap-2 py-8 text-center" data-testid="garden-undo-empty">
                <Clock className="size-8 text-muted-foreground/40" aria-hidden />
                <p className="text-xs leading-5 text-muted-foreground">
                  {tx(
                    "هنوز پشتیبان خودکاری ثبت نشده — اولین جایگزینی کامل باغچه اولین نسخه را می‌سازد.",
                    "No automatic snapshots yet — the first full garden replace creates the first one.",
                  )}
                </p>
              </div>
            )}

            {!loading && !error && rows && rows.length > 0 && (
              <ul className="mt-4 flex flex-col gap-2" aria-label={tx("فهرست پشتیبان‌ها", "Snapshot list")}>
                {rows.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-3"
                    data-testid={`garden-undo-row-${r.id}`}
                  >
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft/50 dark:bg-secondary/50">
                      <ArchiveRestore className="size-4 text-primary" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">
                        {r.label || tx(REASON_FA[r.reason] ?? r.reason, r.reason)}
                      </span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {tx(`${num(r.plantCount)} گیاه`, `${r.plantCount} plants`)} · {isFa ? relativeTimeFa(r.createdAt, now) : relativeTimeEn(r.createdAt, now)}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setTarget(r)}
                      data-testid={`garden-undo-restore-${r.id}`}
                      className="flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
                    >
                      <History className="size-3.5" aria-hidden />
                      {tx("واگرد", "Restore")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* replace guard — rewinding wipes the current garden (which is banked first) */}
      <AlertDialog open={Boolean(target)} onOpenChange={(o) => !o && setTarget(null)}>
        <AlertDialogContent className="rounded-3xl" data-testid="garden-undo-confirm">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2 text-base font-extrabold">
              <DatabaseZap className="size-4.5 text-terracotta" aria-hidden />
              {tx("بازگردانی این پشتیبان؟", "Restore this snapshot?")}
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm leading-6">
              {tx(
                "باغ فعلی پاک و با محتوای این پشتیبان جایگزین می‌شود. نگران نباشید: از باغ فعلی هم قبل از بازگردانی نسخهٔ خودکار گرفته می‌شود.",
                "The current garden will be wiped and replaced with this snapshot. Don't worry: the current garden is auto-saved first.",
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2">
            <AlertDialogCancel className="rounded-xl">{tx("انصراف", "Cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => target && void restore(target)}
              disabled={restoring}
              data-testid="garden-undo-confirm-btn"
              className="rounded-xl bg-terracotta text-white hover:bg-terracotta/90"
            >
              {restoring && <Loader2 className="size-4 animate-spin" aria-hidden />}
              {tx("بازگردانی", "Restore")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
