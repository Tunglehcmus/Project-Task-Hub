import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import { Check, Search } from "lucide-react";
import { cn } from "@/lib/cn";

export interface ComboboxOption {
  value: string | number;
  label: string;
  hint?: string; // secondary text (e.g. human id, department)
  keywords?: string[]; // searchable but not rendered
  icon?: ReactNode; // leading dot/icon
  tag?: ReactNode; // compact classification chip shown after the label
}

interface ComboboxProps {
  options: ComboboxOption[];
  value: string | number | null;
  onChange: (value: string | number | null) => void;
  /** trigger content — the cell's current display (clickable to open). */
  children: ReactNode;
  placeholder?: string;
  emptyText?: string;
  allowClear?: boolean;
  clearLabel?: string;
  triggerClassName?: string;
  title?: string;
  disabled?: boolean;
  autoFocus?: boolean;
  dataAutofocus?: string;
}

const CLEAR = "__clear__";

/** Searchable popover picker — portal-rendered (escapes overflow clipping),
 *  keyboard-navigable (↑↓ Enter Esc), closes on outside-click/scroll. */
export function Combobox({
  options,
  value,
  onChange,
  children,
  placeholder = "Tìm…",
  emptyText = "Không có kết quả",
  allowClear,
  clearLabel = "— Bỏ chọn —",
  triggerClassName,
  title,
  disabled,
  autoFocus,
  dataAutofocus,
}: ComboboxProps) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number; width: number } | null>(
    null,
  );

  const items = useMemo<ComboboxOption[]>(() => {
    const s = q.trim().toLowerCase();
    const filtered = s
      ? options.filter(
          (o) =>
            o.label.toLowerCase().includes(s) ||
            String(o.hint ?? "").toLowerCase().includes(s) ||
            (o.keywords ?? []).some((k) => k.toLowerCase().includes(s)),
        )
      : options;
    return allowClear && !s
      ? [{ value: CLEAR, label: clearLabel }, ...filtered]
      : filtered;
  }, [q, options, allowClear, clearLabel]);

  const place = () => {
    const r = triggerRef.current?.getBoundingClientRect();
    if (!r) return;
    const width = Math.min(320, Math.max(r.width, 224));
    const below = window.innerHeight - r.bottom;
    const top = below > 300 ? r.bottom + 4 : Math.max(8, r.top - 4 - 300);
    let left = r.left;
    if (left + width > window.innerWidth - 8) left = window.innerWidth - 8 - width;
    setPos({ top, left: Math.max(8, left), width });
  };

  useLayoutEffect(() => {
    if (open) place();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    setHi(0);
    const onDoc = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onScroll = (e: Event) => {
      const target = e.target;
      if (target instanceof Node && popRef.current?.contains(target)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pick = (o: ComboboxOption) => {
    onChange(o.value === CLEAR ? null : o.value);
    setOpen(false);
    setQ("");
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHi((h) => Math.min(h + 1, items.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHi((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const o = items[hi];
      if (o) pick(o);
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={disabled}
        autoFocus={autoFocus}
        data-autofocus={dataAutofocus}
        onClick={(e) => {
          e.stopPropagation();
          if (disabled) return;
          setQ("");
          setOpen((o) => !o);
        }}
        className={cn(
          "min-w-0 max-w-full cursor-pointer text-left",
          disabled && "cursor-not-allowed opacity-60",
          triggerClassName,
        )}
      >
        {children}
      </button>

      {open &&
        pos &&
        createPortal(
          <div
            ref={popRef}
            style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
            className="z-50 overflow-hidden rounded-lg border border-border bg-card shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-border px-2.5">
              <Search size={14} className="shrink-0 text-muted-foreground" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHi(0);
                }}
                onKeyDown={onKey}
                placeholder={placeholder}
                className="h-9 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
            <ul className="max-h-64 overflow-y-auto py-1" role="listbox">
              {items.length === 0 ? (
                <li className="px-3 py-2 text-sm text-muted-foreground">
                  {emptyText}
                </li>
              ) : (
                items.map((o, i) => (
                  <li key={String(o.value)}>
                    <button
                      type="button"
                      onMouseEnter={() => setHi(i)}
                      onClick={() => pick(o)}
                      className={cn(
                        "flex w-full items-center gap-2 px-3 py-1.5 text-left text-sm",
                        i === hi ? "bg-primary/10" : "hover:bg-muted",
                      )}
                    >
                      {o.icon}
                      <span className="flex-1 truncate">{o.label}</span>
                      {o.tag}
                      {o.hint && (
                        <span className="shrink-0 text-xs text-muted-foreground">
                          {o.hint}
                        </span>
                      )}
                      {o.value === value && (
                        <Check size={14} className="shrink-0 text-primary" />
                      )}
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>,
          document.body,
        )}
    </>
  );
}
