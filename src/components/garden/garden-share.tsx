"use client";

/**
 * PlantVerse — Garden sharing («اشتراک‌گذاری باغچه»). 
 *
 * Generalizes the proven reading-list share dialog to the garden snapshot:
 *
 *  - SHARE OUT: POST /api/garden/share snapshots the CURRENT garden's catalog
 *    plant slugs under an 8-char code; the dialog shows a copyable
 *    `?shared=CODE&kind=garden` link (+ native share sheet if available).
 *    Snapshot semantics — later garden edits do NOT rewrite the shared list.
 *  - IMPORT IN: paste a code (or open the app with `?shared=CODE&kind=garden`,
 *    routed by the shared URL probe) → preview the shared plants with a
 *    «در باغ شما» badge for the ones already owned → confirm adds the
 *    missing ones one-by-one via POST /api/garden with a chunked queue.
 *
 * The dialog is self-sufficient: it fetches /api/garden itself for the
 * ownership badges, so it works both inside the garden view and from the
 * global URL probe (which has no garden state).
 */

import Image from "next/image";
import { useEffect, useState } from "react";
import {
  Check,
  ClipboardCopy,
  Download,
  Flower2,
  Loader2,
  SearchX,
  Share2,
  TriangleAlert,
} from "lucide-react";
import { useAppStore } from "@/lib/store/app-store";
import { useLang } from "@/lib/i18n/use-lang";
import { buildShareUrl, normalizeShareCode } from "@/lib/share-code";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

/** Chunk size for the import POST queue — keeps SQLite contention sane. */
const IMPORT_CHUNK = 5;

/** Clipboard with a legacy fallback — private-mode safe (same as reading-list share). */
const copyText = async (text: string): Promise<boolean> => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
};

interface SharedPlantPreview {
  slug: string;
  nameFa: string;
  nameEn: string;
  image: string;
  category: string;
  difficulty: string;
}

/** Difficulty label — mirrors the catalog's difficulty chips. */
const DIFFICULTY: Record<string, { fa: string; en: string }> = {
  easy: { fa: "آسان", en: "Easy" },
  medium: { fa: "متوسط", en: "Medium" },
  hard: { fa: "سخت", en: "Hard" },
};

/* ─────────────────────────── Import dialog ─────────────────────────── */

/**
 * Two-phase dialog; self-sufficient ownership check. `onImported` lets the
 * garden view refetch after plants were added (the URL probe omits it).
 */
export function GardenImportDialog({
  open,
  onOpenChange,
  initialCode,
  onImported,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  initialCode?: string | null;
  onImported?: (added: number) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const { tx, num, isFa } = useLang();

  const [input, setInput] = useState("");
  const [code, setCode] = useState<string | null>(null);
  const [phase, setPhase] = useState<"enter" | "loading" | "ready" | "notfound" | "invalid" | "error">("enter");
  const [preview, setPreview] = useState<SharedPlantPreview[]>([]);
  const [ownedSlugs, setOwnedSlugs] = useState<Set<string>>(new Set());
  const [importing, setImporting] = useState(false);

  /* (Re)seed the dialog every time it opens. */
  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setInput("");
      setPreview([]);
      setImporting(false);
      if (initialCode) {
        setCode(initialCode);
        setPhase("loading");
      } else {
        setCode(null);
        setPhase("enter");
      }
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, initialCode]);

  /* Fetch the snapshot + current ownership whenever the dialog enters loading. */
  useEffect(() => {
    if (!open || phase !== "loading" || !code) return;
    let alive = true;
    void (async () => {
      try {
        const [shareRes, gardenRes] = await Promise.all([
          fetch(`/api/garden/share?code=${encodeURIComponent(code)}`, { cache: "no-store" }),
          fetch("/api/garden", { cache: "no-store" }).catch(() => null),
        ]);
        const d = (await shareRes.json().catch(() => null)) as
          | { success?: boolean; error?: string; plants?: SharedPlantPreview[] }
          | null;
        if (!alive) return;
        if (d?.success && Array.isArray(d.plants)) {
          setPreview(d.plants);
          /* ownership badges — best-effort; on failure the import itself still
             detects duplicates server-side (409 already_in_garden) */
          const g = gardenRes ? ((await gardenRes.json().catch(() => null)) as { plants?: { plantSlug: string }[] } | null) : null;
          setOwnedSlugs(new Set((g?.plants ?? []).map((p) => p.plantSlug)));
          setPhase("ready");
          return;
        }
        setPhase(shareRes.status === 404 ? "notfound" : shareRes.status === 400 ? "invalid" : "error");
      } catch {
        if (alive) setPhase("error");
      }
    })();
    return () => {
      alive = false;
    };
  }, [open, phase, code]);

  const submitCode = () => {
    const normalized = normalizeShareCode(input);
    if (!normalized) {
      setPhase("invalid");
      setCode(null);
      return;
    }
    setCode(normalized);
    setPhase("loading");
  };

  const fresh = preview.filter((p) => !ownedSlugs.has(p.slug));
  const freshCount = fresh.length;

  const confirmImport = async () => {
    if (importing) return;
    const current = new Set(ownedSlugs);
    const missing = preview.map((p) => p.slug).filter((s) => !current.has(s));
    if (missing.length === 0) {
      showToast(tx("همه گیاه‌ها قبلاً در باغ شما هستند ✅", "Everything is already in your garden ✅"));
      onOpenChange(false);
      return;
    }
    setImporting(true);
    let added = 0;
    /* chunked queue — IMPORT_CHUNK concurrent POSTs per batch */
    for (let i = 0; i < missing.length; i += IMPORT_CHUNK) {
      const batch = missing.slice(i, i + IMPORT_CHUNK);
      const results: number[] = await Promise.all(
        batch.map(async (slug): Promise<number> => {
          try {
            const res = await fetch("/api/garden", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ slug }),
            });
            return res.ok ? 1 : 0;
          } catch {
            return 0;
          }
        })
      );
      added += results.reduce((s, r) => s + r, 0);
    }
    setImporting(false);
    if (added > 0) {
      showToast(tx(`${num(added)} گیاه به باغچه اضافه شد 🌿`, `${added} plant${added === 1 ? "" : "s"} added to your garden 🌿`));
      onImported?.(added);
      onOpenChange(false);
    } else {
      showToast(tx("افزودن گیاه‌ها ناموفق بود — دوباره تلاش کنید", "Couldn't add the plants — please try again"));
      setPhase("error");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-4 rounded-3xl p-5 sm:p-6">
        <DialogHeader className="text-start">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <Download className="size-4.5 text-primary" aria-hidden />
            {tx("افزودن باغ اشتراکی", "Import a shared garden")}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {phase === "enter"
              ? tx(
                  "کد ۸ نویسه‌ای باغچه دوستت را وارد کن تا گیاه‌هایش به باغ تو اضافه شود.",
                  "Enter your friend's 8-character garden code to add their plants to yours."
                )
              : tx("پیش‌نمایش باغ اشتراکی", "Preview of the shared garden")}
          </DialogDescription>
        </DialogHeader>

        {phase === "enter" && (
          <div className="grid gap-3">
            <Input
              dir="ltr"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && phase === "enter" && submitCode()}
              placeholder="A1B2C3D4"
              aria-label={tx("کد اشتراک", "Share code")}
              className="h-11 rounded-2xl text-center font-mono text-lg uppercase tracking-[0.3em]"
              maxLength={12}
              autoComplete="off"
              spellCheck={false}
            />
            {input.trim().length > 0 && (
              <p className="text-[11px] text-muted-foreground" aria-live="polite">
                {normalizeShareCode(input)
                  ? tx("کد معتبر به نظر می‌رسد — برای دیدن پیش‌نمایش بزنید", "Code looks valid — continue to preview")
                  : tx("کد باید ۸ نویسه باشد", "The code must be 8 characters")}
              </p>
            )}
            <Button onClick={submitCode} className="rounded-full font-bold">
              <SearchX className="size-4" aria-hidden />
              {tx("دیدن پیش‌نمایش", "Show preview")}
            </Button>
          </div>
        )}

        {phase === "loading" && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-muted/30 py-10 text-sm text-muted-foreground" aria-busy="true">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            {tx("در حال دریافت باغ…", "Fetching the shared garden…")}
          </div>
        )}

        {phase === "ready" && (
          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-sage-soft px-3.5 py-2.5 dark:bg-secondary/40">
              <span className="text-xs font-extrabold">
                {tx(
                  `${num(preview.length)} گیاه در این باغچه`,
                  `${preview.length} plant${preview.length === 1 ? "" : "s"} in this garden`
                )}
              </span>
              <span className="font-mono text-[11px] font-bold tracking-widest text-primary" dir="ltr">
                {code}
              </span>
            </div>
            <ul role="list" className="pv-scroll max-h-64 space-y-2 overflow-y-auto pe-1">
              {preview.map((p) => {
                const already = ownedSlugs.has(p.slug);
                const diff = DIFFICULTY[p.difficulty];
                return (
                  <li key={p.slug} className="flex items-center gap-3 rounded-2xl border border-border/60 bg-background p-2.5">
                    <span className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-border/50">
                      {p.image ? (
                        <Image src={p.image} alt="" fill sizes="48px" className="object-cover" />
                      ) : (
                        <span className="grid size-full place-items-center bg-sage-soft dark:bg-secondary/40">
                          <Flower2 className="size-5 text-primary" aria-hidden />
                        </span>
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-bold">{isFa ? p.nameFa : p.nameEn || p.nameFa}</span>
                      <span className="mt-1 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                        {diff && (
                          <span className="rounded-full bg-sage-soft px-2 py-0.5 font-bold text-primary dark:bg-secondary/40">
                            {tx(diff.fa, diff.en)}
                          </span>
                        )}
                      </span>
                    </span>
                    {already && (
                      <span className="flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-1 text-[10px] font-bold text-emerald-600 dark:text-emerald-400">
                        <Check className="size-3" aria-hidden />
                        {tx("در باغ شما", "In your garden")}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
            <DialogFooter className="gap-2 sm:gap-2">
              <Button variant="ghost" disabled={importing} onClick={() => onOpenChange(false)} className="rounded-full font-bold">
                {tx("انصراف", "Cancel")}
              </Button>
              <Button disabled={importing || freshCount === 0} onClick={() => void confirmImport()} className="gap-1.5 rounded-full font-bold shadow-md shadow-forest/20">
                {importing ? <Loader2 className="size-4 animate-spin" /> : <Flower2 className="size-4" aria-hidden />}
                {freshCount === 0
                  ? tx("همه در باغ شما هستند", "All already in your garden")
                  : tx(`افزودن ${num(freshCount)} گیاه`, `Add ${freshCount} plant${freshCount === 1 ? "" : "s"}`)}
              </Button>
            </DialogFooter>
          </div>
        )}

        {phase === "notfound" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-muted/30 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-sage-soft dark:bg-secondary/40">
              <SearchX className="size-5 text-primary" aria-hidden />
            </span>
            <p className="text-sm font-bold">{tx("باغچه‌ای با این کد پیدا نشد", "No garden matches this code")}</p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              {tx("کد را دوباره بررسی کن یا از فرستنده بخواه باغچه‌اش را دوباره به اشتراک بگذارد.", "Double-check the code or ask the sender to share their garden again.")}
            </p>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => setPhase("enter")}>
              {tx("کد دیگر", "Try another code")}
            </Button>
          </div>
        )}

        {phase === "invalid" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-terracotta/50 bg-terracotta/5 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-terracotta/15">
              <TriangleAlert className="size-5 text-terracotta" aria-hidden />
            </span>
            <p className="text-sm font-bold">{tx("این کد معتبر نیست", "This code isn't valid")}</p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              {tx("کد اشتراک ۸ نویسه‌ای است و شامل حروفی مثل I و O نمی‌شود.", "A share code has 8 characters and never contains letters like I or O.")}
            </p>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => setPhase("enter")}>
              {tx("تصحیح کد", "Fix the code")}
            </Button>
          </div>
        )}

        {phase === "error" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-muted/30 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-sage-soft dark:bg-secondary/40">
              <TriangleAlert className="size-5 text-terracotta" aria-hidden />
            </span>
            <p className="text-sm font-bold">{tx("دریافت باغچه ناموفق بود", "Couldn't fetch the shared garden")}</p>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => code && setPhase("loading")}>
              {tx("تلاش دوباره", "Try again")}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ─────────────────────────── Share-out dialog ─────────────────────────── */

/**
 * Controlled by the garden view's menu («اشتراک‌گذاری باغچه»). Creates the
 * snapshot on open — no body needed since the garden lives server-side.
 */
export function GardenShareDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
}) {
  const showToast = useAppStore((s) => s.showToast);
  const { tx, num } = useLang();

  const [phase, setPhase] = useState<"creating" | "ready" | "empty" | "error">("creating");
  const [result, setResult] = useState<{ code: string; count: number; dropped: number } | null>(null);
  const canNativeShare = typeof navigator !== "undefined" && "share" in navigator;

  useEffect(() => {
    if (!open) return;
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setPhase("creating");
      setResult(null);
      void (async () => {
        try {
          const res = await fetch("/api/garden/share", { method: "POST" });
          const d = (await res.json().catch(() => null)) as
            | { success?: boolean; error?: string; code?: string; count?: number; dropped?: number }
            | null;
          if (!alive) return;
          if (res.ok && d?.success && d.code) {
            setResult({ code: d.code, count: d.count ?? 0, dropped: d.dropped ?? 0 });
            setPhase("ready");
            return;
          }
          setPhase(res.status === 400 ? "empty" : "error");
        } catch {
          if (alive) setPhase("error");
        }
      })();
    }, 0);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open]);

  const copyLink = async () => {
    if (!result) return;
    const ok = await copyText(buildShareUrl(result.code, "garden"));
    showToast(
      ok
        ? tx("لینک کپی شد — برای دوستانت بفرست 🔗", "Link copied — send it to your friends 🔗")
        : tx("کپی نشد — لینک را دستی انتخاب کن", "Copy failed — select the link manually")
    );
  };

  const nativeShare = async () => {
    if (!result) return;
    try {
      await navigator.share({
        title: tx("باغچه من در جهان‌گیاه 🌱", "My PlantVerse garden 🌱"),
        url: buildShareUrl(result.code, "garden"),
      });
    } catch {
      /* dismissed by the user — nothing to do */
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-4 rounded-3xl p-5 sm:p-6">
        <DialogHeader className="text-start">
          <DialogTitle className="flex items-center gap-2 text-base font-extrabold">
            <Share2 className="size-4.5 text-primary" aria-hidden />
            {tx("اشتراک‌گذاری باغچه", "Share your garden")}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {tx(
              "با این لینک، دوستت همان گیاه‌های باغچه‌ات را در باغ خودش می‌بیند و می‌تواند اضافه کند.",
              "This link lets a friend preview exactly the plants you grow and add them to their own garden."
            )}
          </DialogDescription>
        </DialogHeader>

        {phase === "creating" && (
          <div className="flex items-center justify-center gap-2 rounded-2xl border border-border/60 bg-muted/30 py-10 text-sm text-muted-foreground" aria-busy="true">
            <Loader2 className="size-5 animate-spin" aria-hidden />
            {tx("در حال ساختن لینک…", "Creating your link…")}
          </div>
        )}

        {phase === "empty" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-muted/30 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-sage-soft dark:bg-secondary/40">
              <Flower2 className="size-5 text-primary" aria-hidden />
            </span>
            <p className="text-sm font-bold">{tx("باغچه‌ات خالی است 🌱", "Your garden is empty 🌱")}</p>
            <p className="max-w-xs text-xs leading-relaxed text-muted-foreground">
              {tx(
                "اول چند گیاه اضافه کن تا بتوانی باغچه‌ات را به اشتراک بگذاری.",
                "Add a few plants first, then share your garden with a single link."
              )}
            </p>
          </div>
        )}

        {phase === "error" && (
          <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border/70 bg-muted/30 px-6 py-8 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-sage-soft dark:bg-secondary/40">
              <TriangleAlert className="size-5 text-terracotta" aria-hidden />
            </span>
            <p className="text-sm font-bold">{tx("ساختن لینک ناموفق بود", "Couldn't create the link")}</p>
            <Button variant="outline" className="rounded-full font-bold" onClick={() => onOpenChange(false)}>
              {tx("بستن", "Close")}
            </Button>
          </div>
        )}

        {phase === "ready" && result && (
          <div className="grid gap-3">
            <div className="flex items-center justify-between gap-2 rounded-2xl bg-sage-soft px-3.5 py-2.5 dark:bg-secondary/40">
              <span className="text-xs font-extrabold">
                {tx(`${num(result.count)} گیاه در لینک`, `${result.count} plant${result.count === 1 ? "" : "s"} in the link`)}
              </span>
              <span className="font-mono text-[11px] font-bold tracking-widest text-primary" dir="ltr">
                {result.code}
              </span>
            </div>
            {result.dropped > 0 && (
              <p className="rounded-2xl bg-gold/10 px-3 py-2 text-[11px] font-semibold text-foreground/80">
                {tx(
                  `${num(result.dropped)} مورد نامعتبر از لینک کنار گذاشته شد.`,
                  `${result.dropped} unavailable entries were left out of the link.`
                )}
              </p>
            )}
            <div className="flex items-center gap-2">
              <Input
                readOnly
                dir="ltr"
                value={buildShareUrl(result.code, "garden")}
                onFocus={(e) => e.currentTarget.select()}
                aria-label={tx("لینک اشتراک", "Share link")}
                className="h-11 flex-1 rounded-2xl font-mono text-xs"
              />
              <Button onClick={() => void copyLink()} className="shrink-0 gap-1.5 rounded-full font-bold">
                <ClipboardCopy className="size-4" aria-hidden />
                {tx("کپی", "Copy")}
              </Button>
            </div>
            {canNativeShare && (
              <Button variant="outline" onClick={() => void nativeShare()} className="rounded-full font-bold">
                <Share2 className="size-4" aria-hidden />
                {tx("اشتراک‌گذاری با…", "Share via…")}
              </Button>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
