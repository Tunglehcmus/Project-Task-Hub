import type { Department, Label, Person, Project } from "@/types/task";

export type CreateTokenKind = "project" | "assignee" | "label" | "department";

type SymbolToken = "#" | "+" | "@" | "^";

export interface CreateTokenSuggestion {
  key: string;
  kind: CreateTokenKind;
  symbol: SymbolToken;
  name: string;
  token: string;
  typeLabel: string;
  action: "use" | "create";
  secondary?: string;
}

export interface CreateTokenSuggest {
  kind: CreateTokenKind;
  symbol: SymbolToken;
  query: string;
  range: [number, number];
  items: CreateTokenSuggestion[];
}

interface MasterCaches {
  projects?: Project[];
  people?: Person[];
  departments?: Department[];
  labels?: Label[];
}

interface MasterCandidate {
  id: number;
  name: string;
  secondary?: string;
}

const META: Record<
  SymbolToken,
  { kind: CreateTokenKind; typeLabel: string; createLabel: string }
> = {
  "#": { kind: "project", typeLabel: "Dự án", createLabel: "Tạo dự án" },
  "+": { kind: "assignee", typeLabel: "PIC", createLabel: "Tạo người" },
  "@": { kind: "label", typeLabel: "Nhãn", createLabel: "Tạo nhãn" },
  "^": { kind: "department", typeLabel: "Bộ phận", createLabel: "Tạo bộ phận" },
};

const stripAccent = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();

const tokenFor = (symbol: SymbolToken, name: string) =>
  `${symbol}[${name.replace(/\]/g, ")").trim()}]`;

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, "vi");

function detectActiveToken(input: string, cursor: number) {
  const head = input.slice(0, cursor);
  const bracket = /(^|\s)([#@+^])\[([^\]\n]*)$/u.exec(head);
  if (bracket) {
    const raw = `${bracket[2]}[${bracket[3]}`;
    return {
      symbol: bracket[2] as SymbolToken,
      query: bracket[3],
      range: [head.length - raw.length, cursor] as [number, number],
    };
  }

  const plain = /(^|\s)([#@+^])([^\s#@+^\[]*)$/u.exec(head);
  if (!plain) return null;
  const raw = `${plain[2]}${plain[3]}`;
  return {
    symbol: plain[2] as SymbolToken,
    query: plain[3],
    range: [head.length - raw.length, cursor] as [number, number],
  };
}

export function computeQuickCreateSuggest(
  input: string,
  cursor: number,
  data: MasterCaches,
): CreateTokenSuggest | null {
  const active = detectActiveToken(input, cursor);
  if (!active) return null;

  const meta = META[active.symbol];
  const query = active.query.trim();
  const q = stripAccent(query);
  const source: MasterCandidate[] =
    active.symbol === "#"
      ? (data.projects ?? []).map((p) => ({
          id: p.id,
          name: p.name,
          secondary: p.humanId ?? undefined,
        }))
      : active.symbol === "+"
        ? (data.people ?? [])
            .filter((p) => p.isActive !== false)
            .map((p) => ({ id: p.id, name: p.name }))
        : active.symbol === "^"
          ? (data.departments ?? []).map((d) => ({ id: d.id, name: d.name }))
          : (data.labels ?? []).map((l) => ({ id: l.id, name: l.name }));

  const ranked = source
    .map((item) => {
      const n = stripAccent(item.name);
      const rank = !q ? 2 : n === q ? 0 : n.startsWith(q) ? 1 : n.includes(q) ? 2 : 99;
      return { ...item, rank };
    })
    .filter((item) => item.rank < 99)
    .sort((a, b) => a.rank - b.rank || byName(a, b))
    .slice(0, 7)
    .map<CreateTokenSuggestion>((item) => ({
      key: `${meta.kind}:${item.id}`,
      kind: meta.kind,
      symbol: active.symbol,
      name: item.name,
      token: tokenFor(active.symbol, item.name),
      typeLabel: meta.typeLabel,
      action: "use",
      secondary: item.secondary,
    }));

  const hasExact = source.some((item) => stripAccent(item.name) === q);
  if (query && !hasExact) {
    ranked.push({
      key: `${meta.kind}:create:${query}`,
      kind: meta.kind,
      symbol: active.symbol,
      name: query,
      token: tokenFor(active.symbol, query),
      typeLabel: meta.createLabel,
      action: "create",
    });
  }

  return {
    kind: meta.kind,
    symbol: active.symbol,
    query,
    range: active.range,
    items: ranked,
  };
}
