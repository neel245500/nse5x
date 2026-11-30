import { useEffect, useRef } from "react";
import { ColorType, createChart, IChartApi, LineStyle, UTCTimestamp } from "lightweight-charts";

export interface Line { name: string; color: string; data: { t: string; v: number | null }[]; dashed?: boolean }

// lightweight-charts renders UTC; shift by +5:30 so the axis reads in IST.
const ist = (iso: string) => (Math.floor(new Date(iso).getTime() / 1000) + 19800) as UTCTimestamp;

export default function LineChart({ lines, height = 180, threshold, title }: {
  lines: Line[]; height?: number; threshold?: { value: number; label: string }; title: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const chart = useRef<IChartApi | null>(null);

  useEffect(() => {
    if (!ref.current) return;
    const c = createChart(ref.current, {
      height, autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: "#8b98a9" },
      grid: { vertLines: { color: "#1f2937" }, horzLines: { color: "#1f2937" } },
      timeScale: { timeVisible: true, secondsVisible: false, borderColor: "#1f2937" },
      rightPriceScale: { borderColor: "#1f2937" },
    });
    chart.current = c;
    for (const l of lines) {
      const s = c.addLineSeries({ color: l.color, lineWidth: 2, title: l.name, lineStyle: l.dashed ? LineStyle.Dashed : LineStyle.Solid, priceLineVisible: false });
      s.setData(l.data.filter((p) => p.v != null).map((p) => ({ time: ist(p.t), value: p.v as number })));
      if (threshold && l === lines[0]) s.createPriceLine({ price: threshold.value, color: "#f5a524", lineWidth: 1, lineStyle: LineStyle.Dashed, title: threshold.label });
    }
    c.timeScale().fitContent();
    return () => { c.remove(); chart.current = null; };
  }, [lines, height, threshold]);

  return (
    <div className="mb-3">
      <div className="text-muted text-[11px] mb-1">{title}</div>
      <div ref={ref} style={{ height }} />
    </div>
  );
}
