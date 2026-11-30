import { useMemo, useState } from "react";
import {
  ColumnDef, flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, SortingState, useReactTable,
} from "@tanstack/react-table";
import { Row, fmtNum, fmtPct, fmtTime, fmtX } from "./api";

export interface Filters {
  q: string;
  price: boolean;
  change: boolean;
  spike: 0 | 2 | 3 | 5;
  exitOnly?: boolean;
  buysOnly?: boolean;
  confluenceOnly?: boolean;
}

export function applyFilters(rows: Row[], f: Filters): Row[] {
  const q = f.q.trim().toLowerCase();
  return rows.filter((r) =>
    (!q || r.symbol.toLowerCase().includes(q) || r.name.toLowerCase().includes(q)) &&
    (!f.price || r.price_ok) && (!f.change || r.change_ok) &&
    (!f.spike || (r.spike_ratio != null && r.spike_ratio >= f.spike)) &&
    (!f.exitOnly || r.should_exit) &&
    (!f.buysOnly || r.all_passed || r.action_color === "buy" || r.action_color === "ride") &&
    (!f.confluenceOnly || r.is_confluence)
  );
}

export function csvUrl(f: Filters) {
  const p = new URLSearchParams();
  if (f.q) p.set("q", f.q);
  if (f.price) p.set("price_gt", "true");
  if (f.change) p.set("change_gte", "true");
  if (f.spike) p.set("spike_gte", String(f.spike));
  return `/api/export.csv?${p}`;
}

const chgColor = (v: number | null) => (v == null ? "" : v >= 0 ? "text-up" : "text-down");
const nullsLast = (a: number | null | undefined, b: number | null | undefined) => (a ?? -Infinity) - (b ?? -Infinity);

export default function StocksTable({ rows, mode, onSelect, filters, setFilters, loading }: {
  rows: Row[]; mode: string; onSelect: (s: string) => void; filters: Filters;
  setFilters: (f: Filters) => void; loading: boolean;
}) {
  const [sorting, setSorting] = useState<SortingState>([{ id: "spike_ratio", desc: true }]);
  const data = useMemo(() => applyFilters(rows, filters), [rows, filters]);

  const cols = useMemo<ColumnDef<Row>[]>(() => [
    { id: "idx", header: "#", enableSorting: false, cell: (c) => <span className="text-muted">{c.row.index + 1 + c.table.getState().pagination.pageIndex * c.table.getState().pagination.pageSize}</span> },
    {
      accessorKey: "symbol",
      header: "NSE Symbol",
      cell: (c) => {
        const isConf = c.row.original.is_confluence;
        return (
          <div className="flex items-center gap-1.5">
            <b className="text-slate-100 font-bold">{c.getValue<string>()}</b>
            {isConf && (
              <span className="text-[9px] px-1.5 py-0.2 rounded font-black bg-amber-500/20 text-amber-300 border border-amber-500/50 animate-pulse">
                🔥 CONFLUENCE
              </span>
            )}
          </div>
        );
      },
    },
    { accessorKey: "name", header: "Company", enableSorting: false, cell: (c) => <span className="truncate block max-w-[170px]" title={c.getValue<string>()}>{c.getValue<string>()}</span> },
    { accessorKey: "ltp", header: "LTP (₹)", sortingFn: (a, b) => nullsLast(a.original.ltp, b.original.ltp), cell: (c) => <div className="num font-semibold text-slate-100">₹{fmtNum(c.getValue<number | null>(), 2)}</div> },
    { accessorKey: "change_pct", header: "Chg %", sortingFn: (a, b) => nullsLast(a.original.change_pct, b.original.change_pct), cell: (c) => <div className={`num font-medium ${chgColor(c.getValue<number | null>())}`}>{fmtPct(c.getValue<number | null>())}</div> },
    
    // 90-Second Interval Comparison Column
    {
      id: "ninety_sec",
      header: "90s Vol (Compare)",
      sortingFn: (a, b) => nullsLast(a.original.spike_90s ?? a.original.vol_90s, b.original.spike_90s ?? b.original.vol_90s),
      cell: (c) => {
        const r = c.row.original;
        const vol = r.vol_90s;
        const spike = r.spike_90s;
        const trend = r.vol_trend;
        if (vol == null && spike == null && !trend) return <span className="text-muted text-[11px]">—</span>;
        
        let trendCls = "bg-slate-800 text-slate-400";
        if (trend?.includes("EXPANDING")) trendCls = "bg-emerald-950/80 text-emerald-300 border border-emerald-500/40";
        else if (trend?.includes("DRYING") || trend?.includes("SLOWING")) trendCls = "bg-amber-950/80 text-amber-300 border border-amber-500/40";
        else if (trend?.includes("STABLE")) trendCls = "bg-blue-950/70 text-blue-300 border border-blue-500/30";

        return (
          <div className="flex flex-col gap-0.5">
            <div className="flex items-center gap-1.5 num text-[11px]">
              <span className="font-semibold text-slate-200">{vol != null ? `+${fmtNum(vol)}` : "—"}</span>
              {spike != null && <span className="text-accent font-bold">({fmtX(spike)})</span>}
            </div>
            {trend && trend !== "-" && (
              <span className={`text-[10px] px-1.5 py-0.2 rounded font-semibold w-max ${trendCls}`}>
                {trend}
              </span>
            )}
          </div>
        );
      },
    },

    { accessorKey: "spike_ratio", header: "Cum Spike", sortingFn: (a, b) => nullsLast(a.original.spike_ratio, b.original.spike_ratio), cell: (c) => <div className="num font-bold text-accent">{fmtX(c.getValue<number | null>())}</div> },

    // Profit Targets Column (T1, T2, T3)
    {
      id: "targets",
      header: "Targets (T1 / T2 / T3)",
      sortingFn: (a, b) => nullsLast(a.original.target_1, b.original.target_1),
      cell: (c) => {
        const r = c.row.original;
        if (!r.target_1) return <span className="text-muted text-[11px]">—</span>;
        return (
          <div className="flex flex-col gap-0.5 text-[11px]">
            <div className="flex items-center gap-1">
              <span className="text-slate-400">T1:</span> <b className="text-emerald-400">₹{fmtNum(r.target_1, 2)}</b>
              <span className="text-slate-500">|</span>
              <span className="text-slate-400">T2:</span> <b className="text-emerald-300">₹{fmtNum(r.target_2, 2)}</b>
            </div>
            {r.target_status && (
              <span className="text-[10px] text-muted font-mono">{r.target_status}</span>
            )}
          </div>
        );
      },
    },

    // Stop Loss Column
    {
      id: "stop_loss",
      header: "Stop Loss (SL)",
      sortingFn: (a, b) => nullsLast(a.original.stop_loss, b.original.stop_loss),
      cell: (c) => {
        const r = c.row.original;
        if (!r.stop_loss) return <span className="text-muted text-[11px]">—</span>;
        const isTrailing = r.sl_type?.includes("TRAIL");
        return (
          <div className="flex flex-col gap-0.5 text-[11px]">
            <div className="num font-semibold text-rose-400">₹{fmtNum(r.stop_loss, 2)}</div>
            {r.sl_type && (
              <span className={`text-[10px] px-1 py-0.2 rounded font-mono ${isTrailing ? "bg-cyan-950/70 text-cyan-300 border border-cyan-500/30" : "text-muted"}`}>
                {r.sl_type}
              </span>
            )}
          </div>
        );
      },
    },

    // Action / Exit Signal ("Nikal Jao") Column
    {
      id: "action_advice",
      header: "Action / Exit Advice (Nikal Jao)",
      cell: (c) => {
        const r = c.row.original;
        const sig = r.action_signal;
        const col = r.action_color;
        const shouldExit = r.should_exit;

        if (!sig || sig === "-") return <span className="text-muted text-[11px]">—</span>;

        if (shouldExit || col === "danger") {
          return (
            <div className="px-2 py-1 rounded bg-rose-950/90 border border-rose-500/80 text-rose-200 font-bold text-[11px] flex items-center gap-1 shadow-sm shadow-rose-900/50 animate-pulse">
              <span>{sig}</span>
            </div>
          );
        }

        if (col === "warning") {
          return (
            <div className="px-2 py-1 rounded bg-amber-950/90 border border-amber-500/70 text-amber-200 font-bold text-[11px] flex items-center gap-1">
              <span>{sig}</span>
            </div>
          );
        }

        if (col === "profit") {
          return (
            <div className="px-2 py-1 rounded bg-emerald-950/90 border border-emerald-500/70 text-emerald-200 font-bold text-[11px] flex items-center gap-1">
              <span>{sig}</span>
            </div>
          );
        }

        if (col === "ride") {
          return (
            <div className="px-2 py-1 rounded bg-cyan-950/80 border border-cyan-500/60 text-cyan-200 font-semibold text-[11px] flex items-center gap-1">
              <span>{sig}</span>
            </div>
          );
        }

        if (r.is_confluence) {
          return (
            <div className="px-2 py-1 rounded bg-amber-950/90 border border-amber-500/80 text-amber-200 font-bold text-[11px] flex items-center gap-1 shadow-sm shadow-amber-900/50 animate-pulse">
              <span>{r.confluence_signal || "🔥 CONFLUENCE (5X + EMA)"}</span>
            </div>
          );
        }

        if (col === "buy" || r.all_passed) {
          return (
            <div className="px-2 py-1 rounded bg-emerald-950/80 border border-emerald-500/60 text-emerald-300 font-semibold text-[11px] flex items-center gap-1">
              <span>{sig}</span>
            </div>
          );
        }

        return <span className="text-muted text-[11px]">{sig}</span>;
      },
    },

    { id: "market", header: "Status", enableSorting: false, cell: (c) => <span className={c.row.original.stale ? "text-warn" : "text-muted"}>{c.row.original.stale ? "STALE" : mode === "DEMO" ? "DEMO" : "LIVE"}</span> },
    { accessorKey: "quote_time", header: "Updated", enableSorting: false, cell: (c) => <span className="text-muted font-mono text-[11px]">{fmtTime(c.getValue<string | null>())}</span> },
    { id: "view", header: "", enableSorting: false, cell: (c) => <button className="text-accent hover:underline text-xs font-semibold px-2 py-1 rounded hover:bg-accent/10" onClick={(e) => { e.stopPropagation(); onSelect(c.row.original.symbol); }}>Details ›</button> },
  ], [mode, onSelect]);

  const table = useReactTable({
    data, columns: cols, state: { sorting }, onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: 50 } }, sortDescFirst: true,
  });

  const chip = (label: string, on: boolean, click: () => void, extraCls: string = "") => (
    <button key={label} onClick={click} className={`px-2.5 py-1 text-xs rounded border transition-all ${on ? "border-accent bg-accent/20 text-accent font-semibold" : "border-line text-muted hover:bg-line"} ${extraCls}`}>{label}</button>
  );

  const exitCount = useMemo(() => rows.filter(r => r.should_exit).length, [rows]);
  const passedCount = useMemo(() => rows.filter(r => r.all_passed).length, [rows]);
  const confluenceCount = useMemo(() => rows.filter(r => r.is_confluence).length, [rows]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 px-4 py-2.5 bg-panel/40 border-b border-line">
        <input value={filters.q} onChange={(e) => setFilters({ ...filters, q: e.target.value })}
          placeholder="Search symbol or company…" className="bg-panel border border-line rounded px-3 py-1.5 w-60 outline-none focus:border-accent text-xs" />
        
        {/* Quick Strategy Filters */}
        {chip(`🔥 Confluence (${confluenceCount})`, !!filters.confluenceOnly, () => setFilters({ ...filters, confluenceOnly: !filters.confluenceOnly }), filters.confluenceOnly ? "!border-amber-500 !bg-amber-950/70 !text-amber-300 font-bold" : "hover:!border-amber-500/50 hover:!text-amber-300")}
        {chip(`🚨 Nikal Jao / Exit (${exitCount})`, !!filters.exitOnly, () => setFilters({ ...filters, exitOnly: !filters.exitOnly }), filters.exitOnly ? "!border-rose-500 !bg-rose-950/60 !text-rose-300 font-bold" : "hover:!border-rose-500/50 hover:!text-rose-300")}
        {chip(`🚀 5X Buy Signals (${passedCount})`, !!filters.buysOnly, () => setFilters({ ...filters, buysOnly: !filters.buysOnly }), filters.buysOnly ? "!border-emerald-500 !bg-emerald-950/60 !text-emerald-300 font-bold" : "hover:!border-emerald-500/50 hover:!text-emerald-300")}
        
        {chip("Price > ₹100", filters.price, () => setFilters({ ...filters, price: !filters.price }))}
        {chip("Change ≥ +1%", filters.change, () => setFilters({ ...filters, change: !filters.change }))}
        {([2, 3, 5] as const).map((n) => chip(`Spike ≥ ${n}X`, filters.spike === n, () => setFilters({ ...filters, spike: filters.spike === n ? 0 : n })))}
        
        <span className="text-muted ml-2 text-xs">{data.length.toLocaleString("en-IN")} of {rows.length.toLocaleString("en-IN")} stocks</span>
        <a href={csvUrl(filters)} className="ml-auto border border-line rounded px-2.5 py-1 text-xs hover:bg-line text-muted hover:text-slate-200">Export CSV</a>
      </div>
      <div className="overflow-auto max-h-[64vh] border-y border-line">
        <table className="w-full text-[12px]">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="bg-panel/80">
                {hg.headers.map((h) => (
                  <th key={h.id} onClick={h.column.getToggleSortingHandler()}
                    className={`px-2.5 py-2 text-left text-muted font-medium whitespace-nowrap border-b border-line ${h.column.getCanSort() ? "cursor-pointer select-none hover:text-slate-200" : ""}`}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                    {{ asc: " ▲", desc: " ▼" }[h.column.getIsSorted() as string] ?? ""}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {loading && <tr><td colSpan={cols.length} className="p-8 text-center text-muted">Scanning NSE market data…</td></tr>}
            {!loading && data.length === 0 && (
              <tr>
                <td colSpan={cols.length} className="p-10 text-center text-muted">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <span className="text-2xl">🔍</span>
                    <span className="font-semibold text-slate-300">No stocks match the active filters</span>
                    <p className="text-xs text-slate-500 max-w-md">
                      {filters.buysOnly && passedCount === 0
                        ? "The '🚀 5X Buy Signals' filter is currently active, but there are 0 stocks with 5X volume spikes right now."
                        : filters.exitOnly && exitCount === 0
                        ? "The '🚨 Nikal Jao / Exit' filter is active, but there are 0 stocks with exit signals right now."
                        : "Try adjusting your search query, price, change, or volume spike filters."}
                    </p>
                    <button
                      onClick={() => setFilters({ q: "", price: false, change: false, spike: 0, buysOnly: false, exitOnly: false })}
                      className="mt-1 px-3 py-1.5 text-xs rounded bg-accent/20 border border-accent/40 text-accent font-semibold hover:bg-accent/30 transition-colors"
                    >
                      Clear Filters ({rows.length.toLocaleString("en-IN")} stocks available)
                    </button>
                  </div>
                </td>
              </tr>
            )}
            {table.getRowModel().rows.map((r) => (
              <tr key={r.id} onClick={() => onSelect(r.original.symbol)}
                className={`cursor-pointer border-b border-line/60 hover:bg-line/60 transition-colors ${
                  r.original.should_exit ? "bg-rose-950/20 hover:bg-rose-950/30" : r.original.all_passed ? "bg-accent/10 hover:bg-accent/15" : ""
                } ${r.original.stale ? "opacity-60" : ""}`}>
                {r.getVisibleCells().map((c) => <td key={c.id} className="px-2.5 py-2 whitespace-nowrap">{flexRender(c.column.columnDef.cell, c.getContext())}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2 px-4 py-2 text-muted text-xs">
        <button className="border border-line rounded px-2 py-1 disabled:opacity-40" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>‹ Prev</button>
        <span>Page {table.getState().pagination.pageIndex + 1} / {Math.max(table.getPageCount(), 1)}</span>
        <button className="border border-line rounded px-2 py-1 disabled:opacity-40" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>Next ›</button>
        <select className="bg-panel border border-line rounded px-1.5 py-1 ml-auto text-xs" value={table.getState().pagination.pageSize} onChange={(e) => table.setPageSize(Number(e.target.value))}>
          {[25, 50, 100, 250].map((n) => <option key={n} value={n}>{n} / page</option>)}
        </select>
      </div>
    </div>
  );
}
