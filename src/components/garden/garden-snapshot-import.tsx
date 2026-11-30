"use client";

/**
 * PlantVerse — garden restore from JSON snapshot («بازیابی از پشتیبان JSON»). 
 *
 * Round-trip partner of the JSON snapshot download: pick the file produced by
 * «دانلود پشتیبان JSON" → server-side validation & diff → preview (plant /
 * health-point counts, ownership awareness, unknown-slug honesty) → choose
 * merge (add missing) or replace (wipe + full restore, guarded by an
 * explicit confirmation) → commit. Nothing is written until the user
 * confirms — and replace never runs without the typed-in checkbox.
 */

import { useRef, useState } from "react";
import {
  ArchiveRestore,
  Check,
  DatabaseZap,
  FileJson,
  FileUp,
  Loader2,
  TriangleAlert,
} from "lucide-react";
import { useAppStore } from "@/lib/store/app-store";
import { useLang } from "@/lib/i18n/use-lang";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";

interface PreviewToAdd {
  slug: string;
  nickname: string;
  health: number;
  nextTaskType: string;
  nextTaskDays: number;
  healthLogs: number;
}
interface Preview {
  exportedAt: string;
  plantCount: number;
  healthLogCount: number;
  addable: number;
  toAdd: PreviewToAdd[];
  skipped: { slug: string; nickname: string }[];
  unknown: { slug: string; nickname: string }[];
  warnings: string[];
}

type Phase = "pick" | "parsing" | "ready" | "committing" | "error";

const ERROR_COPY: Record<string, { fa: string; en: string }> = {
  bad_shape: {
    fa: "ساختار فایل پشتیبان شناخته نشد.",
    en: "This doesn't look like a garden snapshot file.",
  },
  bad_version: {
    fa: "نسخه فایل پشتیبان با این برنامه سازگار نیست.",
    en: "The snapshot version isn't compatible with this app.",
  },
  no_plants: { fa: "هیچ گیاهی در فایل پشتیبان نیست.", en: "No plants found in the snapshot." },
  too_many_plants: {
    fa: "پشتیبان بیش از حد بزرگ است (حداکثر ۱۵۰ گیاه).",
    en: "Snapshot is too large (max 150 plants).",
  },
  snapshot_too_large: { fa: "حجم فایل بیش از حد مجاز است.", en: "The file exceeds the size limit." },
  invalid_body: { fa: "محتوای فایل قابل پردازش نبود.", en: "The file content couldn't be processed." },
  network: { fa: "ارتباط برقرار نشد", en: "Connection failed" },
};

const TASK_FA: Record<string, string> = {
  water: "آبیاری",
  fertilize: "کوددهی",
  prune: "هرس",
  spray: "سمپاشی",
};

export function GardenSnapshotImportDialog({
  open,
  onOpenChange,
  onRestored,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onRestored?: (added: number) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const { tx, num, isFa } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("pick");
  const [fileName, setFileName] = useState("");
  const [errorKey, setErrorKey] = useState<string>("network");
  const [preview, setPreview] = useState<Preview | null>(null);
  const [mode, setMode] = useState<"merge" | "replace">("merge");
  const [replaceAck, setReplaceAck] = useState(false);
  const [rawSnapshot, setRawSnapshot] = useState<unknown>(null);

  /* re-seed on every open */
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setPhase("pick");
      setFileName("");
      setPreview(null);
      setMode("merge");
      setReplaceAck(false);
      setRawSnapshot(null);
    }
  }

  const call = async (commit: boolean, snapshot: unknown, m: "merge" | "replace") => {
    const res = await fetch("/api/garden/snapshot", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ snapshot, mode: m, commit }),
    });
    return { res, data: (await res.json().catch(() => ({}))) as Record<string, unknown> };
  };

  const onPickFile = async (file: File | undefined) => {
    if (!file) return;
    setFileName(file.name);
    setPhase("parsing");
    setErrorKey("network");
    try {
      const text = await file.text();
      if (text.length > 2_000_000) {
        setErrorKey("snapshot_too_large");
        setPhase("error");
        return;
      }
      const parsed: unknown = JSON.parse(text);
      setRawSnapshot(parsed);
      const { res, data } = await call(false, parsed, mode);
      if (res.ok && data.success) {
        setPreview(data.preview as Preview);
        setPhase("ready");
      } else {
        setErrorKey(String(data.error ?? "network"));
        setPhase("error");
      }
    } catch {
      setErrorKey("invalid_body");
      setPhase("error");
    }
  };

  const committingRef = useRef(false);
  const commit = async () => {
    if (committingRef.current || !rawSnapshot) return;
    if (mode === "replace" && !replaceAck) return;
    committingRef.current = true;
    setPhase("committing");
    try {
      const { res, data } = await call(true, rawSnapshot, mode);
      if (res.ok && data.success) {
        const added = Number(data.added ?? 0);
        const logs = Number(data.healthLogsRestored ?? 0);
        /* replace hands back the auto-snapshot of the garden it wiped —
           surface the one-click undo right on the toast */
        const undoSnapshotId = typeof data.undoSnapshotId === "string" ? data.undoSnapshotId : null;
        showToast(
          mode === "replace"
            ? tx(
                `باغچه با ${num(added)} گیاه بازسازی شد 🌿${logs ? ` · ${num(logs)} نقطه سلامت` : ""}`,
                `Garden rebuilt with ${added} plants 🌿${logs ? ` · ${logs} health points` : ""}`,
              )
            : tx(
                `${num(added)} گیاه از پشتیبان اضافه شد 🌿${logs ? ` · ${num(logs)} نقطه سلامت` : ""}`,
                `${added} plants restored from backup 🌿${logs ? ` · ${logs} health points` : ""}`,
              ),
          mode === "replace" && undoSnapshotId
            ? {
                labelFa: "واگرد باغ قبلی",
                labelEn: "Undo restore",
                run: async () => {
                  try {
                    const r = await fetch("/api/garden/undo", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({ snapshotId: undoSnapshotId }),
                    });
                    const d = (await r.json().catch(() => ({}))) as { success?: boolean; restoredPlants?: number };
                    if (r.ok && d.success) {
                      showToast(
                        tx(`باغ قبلی برگشت — ${num(Number(d.restoredPlants ?? 0))} گیاه 🔙`, `Previous garden is back — ${d.restoredPlants ?? 0} plants 🔙`),
                      );
                      onRestored?.(Number(d.restoredPlants ?? 0));
                    } else {
                      showToast(tx("واگرد ناموفق بود", "Undo failed"));
                    }
                  } catch {
                    showToast(tx("ارتباط برقرار نشد", "Connection failed"));
                  }
                },
              }
            : undefined,
        );
        onRestored?.(added);
        onOpenChange(false);
      } else {
        setErrorKey(String(data.error ?? "network"));
        setPhase("error");
      }
    } catch {
      setErrorKey("network");
      setPhase("error");
    } finally {
      committingRef.current = false;
    }
  };

  const stats = (p: Preview) => [
    { label: tx("گیاه در فایل", "plants in file"), value: p.plantCount },
    { label: tx("نقطه سلامت", "health points"), value: p.healthLogCount },
    { label: tx("آماده افزودن", "ready to add"), value: p.addable },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-md" data-testid="snapshot-import-dialog">
        <div className="max-h-[92dvh] overflow-y-auto pv-scroll p-6">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <FileJson className="size-5 text-primary" aria-hidden />
            {tx("بازیابی باغچه از پشتیبان JSON", "Restore garden from JSON snapshot")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs leading-5 text-muted-foreground">
            {tx(
              "فایل پشتیبان کامل را انتخاب کنید؛ سلامت، یادداشت‌ها و وضعیت مراقبت گیاهان بازمی‌گردد.",
              "Pick your full backup file; health, notes and care state come back with the plants.",
            )}
          </DialogDescription>

          {/* ── pick / parsing ── */}
          {(phase === "pick" || phase === "parsing") && (
            <label
              className={cn(
                "mt-5 flex cursor-pointer flex-col items-center gap-2.5 rounded-2xl border-2 border-dashed border-border bg-card/60 px-6 py-10 text-center transition-colors hover:border-primary/50 hover:bg-primary/5",
                phase === "parsing" && "pointer-events-none opacity-70",
              )}
            >
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                className="sr-only"
                data-testid="snapshot-input"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = ""; // allow re-picking the same file
                  void onPickFile(f);
                }}
              />
              {phase === "parsing" ? (
                <Loader2 className="size-8 animate-spin text-primary" aria-hidden />
              ) : (
                <FileUp className="size-8 text-primary" aria-hidden />
              )}
              <span className="text-sm font-bold">
                {phase === "parsing" ? tx("در حال بررسی پشتیبان…", "Reading the backup…") : tx("انتخاب فایل پشتیبان", "Choose a snapshot file")}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {tx("فرمت پشتیبانی‌شده: خروجی رسمی «دانلود پشتیبان JSON»", "Supported: the official JSON snapshot download")}
              </span>
            </label>
          )}

          {/* ── error ── */}
          {phase === "error" && (
            <div className="mt-5" role="alert" data-testid="snapshot-error">
              <div className="flex items-start gap-3 rounded-2xl border border-terracotta/30 bg-terracotta/5 px-4 py-3.5">
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-terracotta" aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{tx("بازیابی ناموفق بود", "Restore failed")}</p>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    {/* unknown server codes fell through to an empty red box —
                        always fall back to the generic network copy */}
                    {isFa ? (ERROR_COPY[errorKey] ?? ERROR_COPY.network).fa : (ERROR_COPY[errorKey] ?? ERROR_COPY.network).en}
                  </p>
                  {fileName && <p className="mt-1.5 truncate text-[11px] text-muted-foreground/70">{fileName}</p>}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPhase("pick")}
                className="mt-4 h-10 w-full rounded-xl border border-border bg-card text-sm font-medium hover:bg-muted transition-colors"
              >
                {tx("انتخاب فایل دیگر", "Choose another file")}
              </button>
            </div>
          )}

          {/* ── ready / committing (preview stays visible while restoring) ── */}
          {(phase === "ready" || phase === "committing") && preview && (
            <div className="mt-5" data-testid="snapshot-preview">
              {/* stat row */}
              <div className="grid grid-cols-3 gap-2">
                {stats(preview).map((s) => (
                  <div key={s.label} className="rounded-2xl border border-border/70 bg-sage-soft/40 dark:bg-secondary/40 px-3 py-2.5 text-center">
                    <p className="text-lg font-black leading-none">{num(s.value)}</p>
                    <p className="mt-1 text-[10px] font-medium text-muted-foreground">{s.label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 truncate text-[11px] text-muted-foreground">
                {tx(`پشتیبان ${fileName}`, `Backup: ${fileName}`)}
              </p>

              {/* plant list — the rows a commit would bring in */}
              <div className="mt-3 flex max-h-52 flex-col gap-2 overflow-y-auto pv-scroll pe-1">
                {preview.toAdd.map((p) => (
                  <div key={p.slug} className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-2.5" data-testid={`snapshot-row-${p.slug}`}>
                    <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-sage-soft/50 dark:bg-secondary/50">
                      <ArchiveRestore className="size-4 text-primary" aria-hidden />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{p.nickname}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {tx(
                          `سلامت ${num(p.health)}٪ · ${TASK_FA[p.nextTaskType] ?? "مراقبت"} تا ${num(p.nextTaskDays)} روز · ${num(p.healthLogs)} نقطه سلامت`,
                          `Health ${p.health}% · ${p.nextTaskType} in ${p.nextTaskDays}d · ${p.healthLogs} health points`,
                        )}
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              {/* honest leftovers */}
              {(preview.skipped.length > 0 || preview.unknown.length > 0 || preview.warnings.length > 0) && (
                <div className="mt-3 space-y-1.5 rounded-2xl bg-muted/50 px-3.5 py-2.5 text-[11px] leading-5 text-muted-foreground">
                  {preview.skipped.length > 0 && (
                    <p>
                      {tx("از قبل در باغ (دوباره اضافه نمی‌شوند): ", "Already in your garden (won't be re-added): ")}
                      {preview.skipped.map((s) => s.nickname).join(" · ")}
                    </p>
                  )}
                  {preview.unknown.length > 0 && (
                    <p>
                      {tx("خارج از کاتالوگ (بازیابی نمی‌شوند): ", "Not in the catalog (won't be restored): ")}
                      {preview.unknown.map((u) => u.slug).join(" · ")}
                    </p>
                  )}
                  {preview.warnings.length > 0 && <p>{tx("هشدارها: ", "Warnings: ")}{preview.warnings.slice(0, 3).join(" · ")}</p>}
                </div>
              )}

              {/* mode selector */}
              <div className="mt-4 grid grid-cols-2 gap-2" role="radiogroup" aria-label={tx("حالت بازیابی", "Restore mode")}>
                {(
                  [
                    { key: "merge", label: tx("افزودن به باغ موجود", "Add to current garden"), hint: tx("گیاهان تکراری رد می‌شوند", "duplicates skipped"), icon: ArchiveRestore },
                    { key: "replace", label: tx("جایگزینی کامل باغ", "Replace entire garden"), hint: tx("باغ فعلی پاک می‌شود", "current garden is wiped"), icon: DatabaseZap },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    role="radio"
                    aria-checked={mode === m.key}
                    data-testid={`snapshot-mode-${m.key}`}
                    onClick={() => {
                      setMode(m.key);
                      if (m.key === "merge") setReplaceAck(false);
                    }}
                    className={cn(
                      "rounded-2xl border p-3 text-start transition-colors",
                      mode === m.key
                        ? m.key === "replace"
                          ? "border-terracotta/50 bg-terracotta/5"
                          : "border-primary/50 bg-primary/5"
                        : "border-border/70 bg-card hover:bg-muted/60",
                    )}
                  >
                    <m.icon className={cn("size-4", m.key === "replace" ? "text-terracotta" : "text-primary")} aria-hidden />
                    <span className="mt-1.5 block text-xs font-bold">{m.label}</span>
                    <span className="mt-0.5 block text-[10px] text-muted-foreground">{m.hint}</span>
                  </button>
                ))}
              </div>

              {/* replace guard — explicit acknowledgement, never a surprise wipe */}
              {mode === "replace" && (
                <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-terracotta/30 bg-terracotta/5 px-3.5 py-2.5" data-testid="snapshot-replace-ack">
                  <input
                    type="checkbox"
                    checked={replaceAck}
                    onChange={(e) => setReplaceAck(e.target.checked)}
                    className="mt-0.5 size-4 accent-[var(--terracotta)]"
                  />
                  <span className="text-[11px] font-medium leading-5 text-foreground/90">
                    {tx(
                      "می‌دانم باغ فعلی کاملاً پاک و از روی فایل بازسازی می‌شود.",
                      "I understand the current garden will be wiped and rebuilt from the file.",
                    )}
                  </span>
                </label>
              )}

              <button
                type="button"
                onClick={commit}
                disabled={phase === "committing" || (mode === "replace" && !replaceAck) || (mode === "merge" && preview.addable === 0)}
                data-testid="snapshot-commit"
                className={cn(
                  "mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold transition-opacity",
                  phase === "committing" || (mode === "replace" && !replaceAck) || (mode === "merge" && preview.addable === 0)
                    ? "cursor-not-allowed bg-muted text-muted-foreground"
                    : mode === "replace"
                      ? "bg-terracotta text-white hover:opacity-90"
                      : "bg-primary text-primary-foreground hover:opacity-90",
                )}
              >
                {phase === "committing" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-4" aria-hidden />
                )}
                {mode === "replace"
                  ? tx("بازسازی کامل باغچه", "Rebuild the entire garden")
                  : preview.addable > 0
                    ? tx(`بازیابی ${num(preview.addable)} گیاه از پشتیبان`, `Restore ${preview.addable} plants from backup`)
                    : tx("همه گیاهان از قبل در باغچه هستند", "All plants are already in your garden")}
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
