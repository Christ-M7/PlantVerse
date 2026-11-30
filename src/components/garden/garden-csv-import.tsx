"use client";

/**
 * PlantVerse — garden import from CSV file («ورود از فایل CSV»). 
 *
 * Round-trip partner of the CSV export: pick the file produced by
 * «خروجی CSV باغچه» (or any headerless `slug,nickname` file) → server-side
 * parse & catalog validation → preview with «در باغ شما» ownership badges →
 * confirm adds the missing plants. Two phases of POST /api/garden/import;
 * nothing is written until the user confirms.
 */

import Image from "next/image";
import { useRef, useState } from "react";
import {
  Check,
  FileSpreadsheet,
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

interface MatchedPlant {
  slug: string;
  nickname: string;
  nameFa: string;
  nameEn: string;
  image: string;
  alreadyInGarden: boolean;
}

type Phase = "pick" | "parsing" | "ready" | "committing" | "error";

const ERROR_COPY: Record<string, { fa: string; en: string }> = {
  unrecognized_format: {
    fa: "ساختار فایل شناخته نشد. ستون «شناسه گیاه» یا فرمت slug,nickname لازم است.",
    en: "Unrecognized file. A «Plant slug» column or slug,nickname format is required.",
  },
  no_plant_rows: { fa: "هیچ ردیف گیاهی در فایل پیدا نشد.", en: "No plant rows found in the file." },
  too_many_rows: { fa: "فایل بیش از حد بزرگ است (حداکثر ۱۵۰ ردیف).", en: "File is too large (max 150 rows)." },
  csv_too_large: { fa: "حجم فایل بیش از حد مجاز است.", en: "The file exceeds the size limit." },
  invalid_body: { fa: "محتوای فایل قابل پردازش نبود.", en: "The file content couldn't be processed." },
  network: { fa: "ارتباط برقرار نشد", en: "Connection failed" },
};

export function GardenCsvImportDialog({
  open,
  onOpenChange,
  onImported,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onImported?: (added: number) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const { tx, num, isFa } = useLang();
  const fileRef = useRef<HTMLInputElement>(null);

  const [phase, setPhase] = useState<Phase>("pick");
  const [fileName, setFileName] = useState("");
  const [errorKey, setErrorKey] = useState<string>("network");
  const [matched, setMatched] = useState<MatchedPlant[]>([]);
  const [unknown, setUnknown] = useState<{ slug: string; nickname: string }[]>([]);
  const [rawCsv, setRawCsv] = useState("");

  /* re-seed on every open */
  const [lastOpen, setLastOpen] = useState(open);
  if (open !== lastOpen) {
    setLastOpen(open);
    if (open) {
      setPhase("pick");
      setFileName("");
      setMatched([]);
      setUnknown([]);
      setRawCsv("");
    }
  }

  const call = async (commit: boolean, csvText: string) => {
    const res = await fetch("/api/garden/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ csv: csvText, commit }),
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
      if (text.length > 400_000) {
        setErrorKey("csv_too_large");
        setPhase("error");
        return;
      }
      setRawCsv(text);
      const { res, data } = await call(false, text);
      if (res.ok && data.success) {
        setMatched((data.matched as MatchedPlant[]) ?? []);
        setUnknown((data.unknown as { slug: string; nickname: string }[]) ?? []);
        setPhase("ready");
      } else {
        setErrorKey(String(data.error ?? "network"));
        setPhase("error");
      }
    } catch {
      setErrorKey("network");
      setPhase("error");
    }
  };

  const committingRef = useRef(false);
  const commit = async () => {
    if (committingRef.current) return;
    committingRef.current = true;
    setPhase("committing");
    try {
      const { res, data } = await call(true, rawCsv);
      if (res.ok && data.success) {
        const added = Number(data.added ?? 0);
        const skipped = Number(data.skipped ?? 0);
        showToast(
          tx(
            `${num(added)} گیاه به باغچه اضافه شد 🌿${skipped ? ` · ${num(skipped)} تکراری رد شد` : ""}`,
            `${added} plants added to your garden 🌿${skipped ? ` · ${skipped} duplicates skipped` : ""}`,
          ),
        );
        onImported?.(added);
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

  const addable = matched.filter((m) => !m.alreadyInGarden).length;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] gap-0 overflow-hidden rounded-3xl p-0 sm:max-w-md" data-testid="csv-import-dialog">
        <div className="max-h-[92dvh] overflow-y-auto pv-scroll p-6">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <FileSpreadsheet className="size-5 text-primary" aria-hidden />
            {tx("ورود باغچه از فایل CSV", "Import garden from CSV")}
          </DialogTitle>
          <DialogDescription className="mt-1 text-xs leading-5 text-muted-foreground">
            {tx(
              "فایل خروجی CSV باغچه را انتخاب کنید؛ گیاهان شناسایی و به باغچه اضافه می‌شوند.",
              "Pick the CSV file you exported earlier; plants are matched and added to your garden.",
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
                accept=".csv,text/csv,text/plain"
                className="sr-only"
                data-testid="csv-input"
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
                {phase === "parsing" ? tx("در حال بررسی فایل…", "Reading the file…") : tx("انتخاب فایل CSV", "Choose a CSV file")}
              </span>
              <span className="text-[11px] text-muted-foreground">
                {tx("فرمت‌های پشتیبانی‌شده: خروجی رسمی باغچه یا slug,nickname", "Supported: the official garden export or slug,nickname")}
              </span>
            </label>
          )}

          {/* ── error ── */}
          {phase === "error" && (
            <div className="mt-5" role="alert" data-testid="csv-error">
              <div className="flex items-start gap-3 rounded-2xl border border-terracotta/30 bg-terracotta/5 px-4 py-3.5">
                <TriangleAlert className="mt-0.5 size-5 shrink-0 text-terracotta" aria-hidden />
                <div className="min-w-0">
                  <p className="text-sm font-bold">{tx("ورود ناموفق بود", "Import failed")}</p>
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

          {/* ── ready / committing (preview stays visible while adding) ── */}
          {(phase === "ready" || phase === "committing") && (
            <div className="mt-5" data-testid="csv-preview">
              <p className="text-xs text-muted-foreground">
                {tx(
                  `${num(matched.length)} گیاه شناخته شد${unknown.length ? ` · ${num(unknown.length)} ردیف ناشناس` : ""}${fileName ? ` · ${fileName}` : ""}`,
                  `${matched.length} plants matched${unknown.length ? ` · ${unknown.length} unknown rows` : ""}${fileName ? ` · ${fileName}` : ""}`,
                )}
              </p>

              <div className="mt-3 flex max-h-64 flex-col gap-2 overflow-y-auto pv-scroll pe-1">
                {matched.map((m) => (
                  <div
                    key={m.slug}
                    className="flex items-center gap-3 rounded-2xl border border-border/70 bg-card p-2.5"
                    data-testid={`csv-row-${m.slug}`}
                  >
                    <span className="relative size-10 shrink-0 overflow-hidden rounded-xl bg-sage-soft/40">
                      {m.image ? (
                        <Image src={m.image} alt={isFa ? m.nameFa : m.nameEn} fill sizes="40px" className="object-cover" />
                      ) : (
                        <span className="grid h-full place-items-center"><FileSpreadsheet className="size-4 text-muted-foreground" aria-hidden /></span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-bold">{isFa ? m.nameFa : m.nameEn}</span>
                      <span className="block truncate text-[11px] text-muted-foreground">
                        {m.nickname || (isFa ? m.nameFa : m.nameEn)}
                      </span>
                    </span>
                    {m.alreadyInGarden && (
                      <span className="shrink-0 rounded-full bg-sage-soft dark:bg-secondary px-2 py-0.5 text-[10px] font-bold text-forest dark:text-primary">
                        {tx("در باغ شما", "Already yours")}
                      </span>
                    )}
                  </div>
                ))}

                {unknown.length > 0 && (
                  <p className="rounded-2xl bg-muted/50 px-3.5 py-2.5 text-[11px] leading-5 text-muted-foreground">
                    {tx("ردیف‌های ناشناخته (در کاتالوگ نیستند و اضافه نمی‌شوند): ", "Unknown rows (not in the catalog, won't be added): ")}
                    {unknown.map((u) => u.slug).join(" · ")}
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={commit}
                disabled={addable === 0 || phase === "committing"}
                data-testid="csv-commit"
                className={cn(
                  "mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold transition-opacity",
                  addable > 0
                    ? "bg-primary text-primary-foreground hover:opacity-90"
                    : "cursor-not-allowed bg-muted text-muted-foreground",
                )}
              >
                {phase === "committing" ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <Check className="size-4" aria-hidden />
                )}
                {addable > 0
                  ? tx(`افزودن ${num(addable)} گیاه به باغچه`, `Add ${addable} plants to garden`)
                  : tx("همه گیاهان از قبل در باغچه هستند", "All plants are already in your garden")}
              </button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
