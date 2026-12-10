import mermaid from "mermaid";
import { useEffect, useId, useState } from "react";
import { useThemeStore } from "@/stores/theme.store";

/** Render a Mermaid diagram from a definition string (static content — no user input). */
export function Mermaid({ chart }: { chart: string }) {
  const dark = useThemeStore((s) => s.theme === "dark");
  const id = "mmd-" + useId().replace(/:/g, "");
  const [svg, setSvg] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    mermaid.initialize({
      startOnLoad: false,
      // content is fully static/authored here (no user input) → loose lets <br/> render
      securityLevel: "loose",
      theme: dark ? "dark" : "default",
      fontFamily: "ui-sans-serif, system-ui, sans-serif",
    });
    mermaid
      .render(id, chart)
      .then(({ svg }) => {
        if (!cancelled) {
          setSvg(svg);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(String(e?.message ?? e));
      });
    return () => {
      cancelled = true;
    };
  }, [chart, dark, id]);

  if (error)
    return (
      <pre className="overflow-x-auto rounded-md border border-destructive/30 bg-destructive/5 p-2 text-xs text-destructive">
        {error}
      </pre>
    );
  return (
    <div
      className="my-3 flex justify-center overflow-x-auto rounded-lg border border-border bg-muted/20 p-3 [&_svg]:max-w-full"
      // eslint-disable-next-line react/no-danger
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
