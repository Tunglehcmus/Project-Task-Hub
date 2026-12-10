import {
  Children,
  forwardRef,
  isValidElement,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ReactNode,
  type SelectHTMLAttributes,
} from "react";
import type { VariantProps } from "class-variance-authority";
import { cn } from "@/lib/cn";
import { Combobox, type ComboboxOption } from "../combobox";
import { selectVariants } from "./theme";

export interface SelectProps
  extends SelectHTMLAttributes<HTMLSelectElement>,
    VariantProps<typeof selectVariants> {
  "data-autofocus"?: string;
}

function optionText(node: ReactNode): string {
  if (node == null || typeof node === "boolean") return "";
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(optionText).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) {
    return optionText(node.props.children);
  }
  return "";
}

function readOptions(children: ReactNode): ComboboxOption[] {
  return Children.toArray(children).flatMap((child) => {
    if (!isValidElement<{
      children?: ReactNode;
      disabled?: boolean;
      value?: string | number;
    }>(child)) {
      return [];
    }
    if (child.props.disabled) return [];
    const label = optionText(child.props.children).trim();
    const value = child.props.value ?? label;
    return [{ value: String(value), label }];
  });
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  (
    {
      className,
      children,
      value,
      defaultValue,
      onChange,
      disabled,
      autoFocus,
      "aria-label": ariaLabel,
      "data-autofocus": dataAutofocus,
      title,
      ...props
    },
    ref,
  ) => {
    const hiddenRef = useRef<HTMLSelectElement>(null);
    useImperativeHandle(ref, () => hiddenRef.current as HTMLSelectElement);

    const options = useMemo(() => readOptions(children), [children]);
    const [internal, setInternal] = useState(
      String(value ?? defaultValue ?? options[0]?.value ?? ""),
    );
    const current = String(value ?? internal);
    const selected = options.find((o) => String(o.value) === current);
    const label = selected?.label ?? options[0]?.label ?? "Chọn";

    const setValue = (next: string | number | null) => {
      const nextValue = String(next ?? "");
      setInternal(nextValue);
      if (hiddenRef.current) {
        hiddenRef.current.value = nextValue;
        onChange?.({
          target: hiddenRef.current,
          currentTarget: hiddenRef.current,
        } as ChangeEvent<HTMLSelectElement>);
      }
    };

    return (
      <>
        <select
          ref={hiddenRef}
          className="sr-only"
          value={current}
          disabled={disabled}
          onChange={onChange}
          tabIndex={-1}
          aria-hidden="true"
          {...props}
        >
          {children}
        </select>
        <Combobox
          options={options}
          value={current}
          onChange={setValue}
          placeholder="Gõ để tìm…"
          emptyText="Không có kết quả"
          disabled={disabled}
          autoFocus={autoFocus}
          dataAutofocus={dataAutofocus}
          title={ariaLabel ?? title}
          triggerClassName={cn(
            selectVariants(),
            "inline-flex items-center justify-between gap-2",
            className,
          )}
        >
          <span className="min-w-0 flex-1 truncate">{label}</span>
          <span className="shrink-0 text-muted-foreground">⌄</span>
        </Combobox>
      </>
    );
  },
);
Select.displayName = "Select";
