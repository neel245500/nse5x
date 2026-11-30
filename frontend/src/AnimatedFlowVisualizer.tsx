import React, { useEffect, useRef, useState, useMemo } from "react";
import { fmtNum, fmtPct, MoneyFlowStockItem, SectorFlowItem } from "./api";

interface AnimatedFlowProps {
  sectors: SectorFlowItem[];
  allStocks: MoneyFlowStockItem[];
  blastStocks: MoneyFlowStockItem[];
  onSelectStock: (stock: MoneyFlowStockItem) => void;
  onExecuteTrade: (stock: MoneyFlowStockItem) => void;
}

type VisualizerMode = "stream" | "radar" | "bubbles";

interface Particle {
  x: number;
  y: number;
  progress: number;
  speed: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  cp1X: number;
  cp1Y: number;
  cp2X: number;
  cp2Y: number;
  color: string;
  size: number;
  streamIndex: number;
}

export default function AnimatedFlowVisualizer({
  sectors,
  allStocks,
  blastStocks,
  onSelectStock,
  onExecuteTrade,
}: AnimatedFlowProps) {
  const [mode, setMode] = useState<VisualizerMode>("stream");
  const [isPlaying, setIsPlaying] = useState<boolean>(true);
  const [speedMultiplier, setSpeedMultiplier] = useState<number>(1.0);
  const [hoveredNode, setHoveredNode] = useState<{
    id: string;
    label: string;
    sublabel: string;
    type: "inflow" | "outflow" | "hub" | "blast";
    flowCr: number;
    stock?: MoneyFlowStockItem;
    x: number;
    y: number;
  } | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const animationFrameId = useRef<number | null>(null);

  // Top Inflow and Outflow sectors & stocks for the animated graph
  const topInflowSectors = useMemo(
    () => sectors.filter((s) => s.net_flow_cr > 0).slice(0, 5),
    [sectors]
  );
  const topOutflowSectors = useMemo(
    () => sectors.filter((s) => s.net_flow_cr < 0).slice(0, 5),
    [sectors]
  );

  const topInflowStocks = useMemo(
    () =>
      [...allStocks]
        .filter((s) => s.net_flow_cr > 0)
        .sort((a, b) => b.net_flow_cr - a.net_flow_cr)
        .slice(0, 8),
    [allStocks]
  );

  const topOutflowStocks = useMemo(
    () =>
      [...allStocks]
        .filter((s) => s.net_flow_cr < 0)
        .sort((a, b) => a.net_flow_cr - b.net_flow_cr)
        .slice(0, 8),
    [allStocks]
  );

  // Radar angle tracker
  const radarAngleRef = useRef<number>(0);

  // =========================================================================
  // Canvas Rendering Loop (Runs at 60 FPS)
  // =========================================================================
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let width = (canvas.width = canvas.parentElement?.clientWidth || 900);
    let height = (canvas.height = 480);

    const handleResize = () => {
      if (canvas && canvas.parentElement) {
        width = canvas.width = canvas.parentElement.clientWidth;
        height = canvas.height = 480;
      }
    };
    window.addEventListener("resize", handleResize);

    // Particle cache
    const particles: Particle[] = [];
    const maxParticles = 65;

    // Helper to spawn a particle along a cubic bezier
    const spawnParticle = (
      fromX: number,
      fromY: number,
      toX: number,
      toY: number,
      color: string,
      streamIndex: number,
      speed = 0.007
    ): Particle => {
      const midX = (fromX + toX) / 2;
      return {
        x: fromX,
        y: fromY,
        progress: Math.random(),
        speed: (speed + Math.random() * 0.005) * speedMultiplier,
        fromX,
        fromY,
        toX,
        toY,
        cp1X: midX,
        cp1Y: fromY,
        cp2X: midX,
        cp2Y: toY,
        color,
        size: 2.0 + Math.random() * 2.2,
        streamIndex,
      };
    };

    let tick = 0;

    const render = () => {
      if (!ctx || !canvas) return;

      // Background with deep space gradient
      const bgGrad = ctx.createLinearGradient(0, 0, width, height);
      bgGrad.addColorStop(0, "#080b12");
      bgGrad.addColorStop(0.5, "#0b111e");
      bgGrad.addColorStop(1, "#080b12");
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, width, height);

      // Draw subtle grid
      ctx.strokeStyle = "rgba(255, 255, 255, 0.03)";
      ctx.lineWidth = 1;
      const gridSize = 40;
      for (let x = 0; x < width; x += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += gridSize) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      if (isPlaying) {
        tick++;
        radarAngleRef.current = (radarAngleRef.current + 0.02 * speedMultiplier) % (Math.PI * 2);
      }

      // =====================================================================
      // MODE 1: STREAM VISUALIZER (CAPITAL MIGRATION)
      // =====================================================================
      if (mode === "stream") {
        const hubX = width / 2;
        const hubY = height / 2;
        const hubRadius = 38;

        // Outflow Nodes (Left Side - Red)
        const outflowNodes = topOutflowSectors.slice(0, 5).map((sec, idx, arr) => {
          const spacing = height / (arr.length + 1);
          return {
            id: `outflow_${sec.sector}`,
            label: sec.sector,
            sublabel: `-₹${Math.abs(sec.net_flow_cr).toFixed(1)} Cr`,
            flowCr: sec.net_flow_cr,
            x: width * 0.14,
            y: spacing * (idx + 1),
            radius: Math.min(26, Math.max(16, 14 + Math.abs(sec.net_flow_cr) / 4)),
            color: "#f43f5e",
            type: "outflow" as const,
          };
        });

        // Inflow Nodes (Right Side - Green)
        const inflowNodes = topInflowSectors.slice(0, 5).map((sec, idx, arr) => {
          const spacing = height / (arr.length + 1);
          return {
            id: `inflow_${sec.sector}`,
            label: sec.sector,
            sublabel: `+₹${sec.net_flow_cr.toFixed(1)} Cr`,
            flowCr: sec.net_flow_cr,
            x: width * 0.86,
            y: spacing * (idx + 1),
            radius: Math.min(26, Math.max(16, 14 + sec.net_flow_cr / 4)),
            color: "#10b981",
            type: "inflow" as const,
          };
        });

        // Draw Stream Curves from Outflow to Hub
        outflowNodes.forEach((node, i) => {
          ctx.beginPath();
          ctx.moveTo(node.x, node.y);
          const cp1x = (node.x + hubX) / 2;
          const cp1y = node.y;
          const cp2x = (node.x + hubX) / 2;
          const cp2y = hubY;
          ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, hubX, hubY);
          ctx.strokeStyle = "rgba(244, 63, 94, 0.18)";
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // Ensure particles exist for this stream
          const streamCount = particles.filter((p) => p.streamIndex === i).length;
          if (streamCount < 6) {
            particles.push(spawnParticle(node.x, node.y, hubX, hubY, "#f87171", i));
          }
        });

        // Draw Stream Curves from Hub to Inflow
        inflowNodes.forEach((node, i) => {
          const streamIdx = 100 + i;
          ctx.beginPath();
          ctx.moveTo(hubX, hubY);
          const cp1x = (hubX + node.x) / 2;
          const cp1y = hubY;
          const cp2x = (hubX + node.x) / 2;
          const cp2y = node.y;
          ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, node.x, node.y);
          ctx.strokeStyle = "rgba(16, 185, 129, 0.22)";
          ctx.lineWidth = 2.5;
          ctx.stroke();

          // Ensure particles exist for this stream
          const streamCount = particles.filter((p) => p.streamIndex === streamIdx).length;
          if (streamCount < 6) {
            particles.push(spawnParticle(hubX, hubY, node.x, node.y, "#34d399", streamIdx));
          }
        });

        // Update and Render Moving Particles
        for (let i = particles.length - 1; i >= 0; i--) {
          const p = particles[i];
          if (isPlaying) {
            p.progress += p.speed;
          }
          if (p.progress >= 1.0) {
            p.progress = 0;
          }

          // Cubic Bezier interpolation: B(t) = (1-t)^3*P0 + 3(1-t)^2*t*P1 + 3(1-t)*t^2*P2 + t^3*P3
          const t = p.progress;
          const invT = 1 - t;
          const curX =
            invT * invT * invT * p.fromX +
            3 * invT * invT * t * p.cp1X +
            3 * invT * t * t * p.cp2X +
            t * t * t * p.toX;
          const curY =
            invT * invT * invT * p.fromY +
            3 * invT * invT * t * p.cp1Y +
            3 * invT * t * t * p.cp2Y +
            t * t * t * p.toY;

          // Glowing particle dot
          ctx.beginPath();
          ctx.arc(curX, curY, p.size, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.shadowColor = p.color;
          ctx.shadowBlur = 8;
          ctx.fill();
          ctx.shadowBlur = 0; // reset
        }

        // Central Liquidity Core (Hub)
        const pulse = 1.0 + Math.sin(tick * 0.05) * 0.07;
        const currentHubRadius = hubRadius * pulse;

        // Hub Outer Glow
        const hubGrad = ctx.createRadialGradient(hubX, hubY, 5, hubX, hubY, currentHubRadius + 20);
        hubGrad.addColorStop(0, "rgba(59, 130, 246, 0.4)");
        hubGrad.addColorStop(0.6, "rgba(99, 102, 241, 0.15)");
        hubGrad.addColorStop(1, "rgba(99, 102, 241, 0)");
        ctx.fillStyle = hubGrad;
        ctx.beginPath();
        ctx.arc(hubX, hubY, currentHubRadius + 20, 0, Math.PI * 2);
        ctx.fill();

        // Hub Core Circle
        ctx.beginPath();
        ctx.arc(hubX, hubY, currentHubRadius, 0, Math.PI * 2);
        ctx.fillStyle = "#0f172a";
        ctx.strokeStyle = "#38bdf8";
        ctx.lineWidth = 2.5;
        ctx.shadowColor = "#38bdf8";
        ctx.shadowBlur = 12;
        ctx.fill();
        ctx.stroke();
        ctx.shadowBlur = 0;

        // Hub Label
        ctx.fillStyle = "#f8fafc";
        ctx.font = "bold 11px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("LIQUIDITY", hubX, hubY - 5);
        ctx.font = "bold 9px monospace";
        ctx.fillStyle = "#38bdf8";
        ctx.fillText("CORE HUB", hubX, hubY + 9);

        // Render Outflow Nodes
        outflowNodes.forEach((node) => {
          // Node halo
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 6, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(244, 63, 94, 0.12)";
          ctx.fill();

          // Node body
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
          ctx.fillStyle = "#1e131d";
          ctx.strokeStyle = "#f43f5e";
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();

          // Text label
          ctx.fillStyle = "#fda4af";
          ctx.font = "bold 11px Inter, sans-serif";
          ctx.textAlign = "center";
          const shortLabel = node.label.length > 14 ? node.label.slice(0, 12) + ".." : node.label;
          ctx.fillText(shortLabel, node.x, node.y - 4);
          ctx.font = "10px monospace";
          ctx.fillStyle = "#f43f5e";
          ctx.fillText(node.sublabel, node.x, node.y + 9);
        });

        // Render Inflow Nodes
        inflowNodes.forEach((node) => {
          // Node halo
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius + 6, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(16, 185, 129, 0.12)";
          ctx.fill();

          // Node body
          ctx.beginPath();
          ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
          ctx.fillStyle = "#0c1f19";
          ctx.strokeStyle = "#10b981";
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();

          // Text label
          ctx.fillStyle = "#a7f3d0";
          ctx.font = "bold 11px Inter, sans-serif";
          ctx.textAlign = "center";
          const shortLabel = node.label.length > 14 ? node.label.slice(0, 12) + ".." : node.label;
          ctx.fillText(shortLabel, node.x, node.y - 4);
          ctx.font = "10px monospace";
          ctx.fillStyle = "#10b981";
          ctx.fillText(node.sublabel, node.x, node.y + 9);
        });
      }

      // =====================================================================
      // MODE 2: BLAST RADAR (FATNE KE LIYE READY)
      // =====================================================================
      else if (mode === "radar") {
        const centerX = width / 2;
        const centerY = height / 2;
        const maxRadius = Math.min(width, height) * 0.42;

        // Concentric radar range rings
        const rings = [0.25, 0.5, 0.75, 1.0];
        rings.forEach((pct, idx) => {
          ctx.beginPath();
          ctx.arc(centerX, centerY, maxRadius * pct, 0, Math.PI * 2);
          ctx.strokeStyle = idx === 3 ? "rgba(245, 158, 11, 0.4)" : "rgba(255, 255, 255, 0.08)";
          ctx.lineWidth = idx === 3 ? 2 : 1;
          ctx.stroke();

          // Labels
          ctx.fillStyle = "rgba(255, 255, 255, 0.35)";
          ctx.font = "9px monospace";
          ctx.textAlign = "left";
          const scoreLabel = `${100 - idx * 25}+ Score`;
          ctx.fillText(scoreLabel, centerX + 6, centerY - maxRadius * pct + 12);
        });

        // Crosshairs
        ctx.beginPath();
        ctx.moveTo(centerX - maxRadius, centerY);
        ctx.lineTo(centerX + maxRadius, centerY);
        ctx.moveTo(centerX, centerY - maxRadius);
        ctx.lineTo(centerX, centerY + maxRadius);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.08)";
        ctx.stroke();

        // Rotating radar beam
        const angle = radarAngleRef.current;
        const beamGrad = ctx.createRadialGradient(centerX, centerY, 0, centerX, centerY, maxRadius);
        beamGrad.addColorStop(0, "rgba(245, 158, 11, 0.28)");
        beamGrad.addColorStop(1, "rgba(245, 158, 11, 0)");

        ctx.save();
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.arc(centerX, centerY, maxRadius, angle - 0.4, angle);
        ctx.closePath();
        ctx.fillStyle = beamGrad;
        ctx.fill();

        // Leading line
        ctx.beginPath();
        ctx.moveTo(centerX, centerY);
        ctx.lineTo(centerX + Math.cos(angle) * maxRadius, centerY + Math.sin(angle) * maxRadius);
        ctx.strokeStyle = "rgba(251, 191, 36, 0.85)";
        ctx.lineWidth = 1.8;
        ctx.shadowColor = "#f59e0b";
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;
        ctx.restore();

        // Plot Blast Stocks on Radar
        // Distance from center = (100 - blast_score) / 100 * maxRadius
        const candidateStocks = (blastStocks.length > 0 ? blastStocks : allStocks).slice(0, 15);
        candidateStocks.forEach((st, idx) => {
          const score = st.blast_score || 50;
          const dist = ((100 - score) / 100) * (maxRadius * 0.95);
          const itemAngle = (idx * ((Math.PI * 2) / candidateStocks.length)) + 0.3;
          const dotX = centerX + Math.cos(itemAngle) * dist;
          const dotY = centerY + Math.sin(itemAngle) * dist;

          const isHot = score >= 70;
          const dotColor = isHot ? "#fbbf24" : score >= 50 ? "#38bdf8" : "#94a3b8";

          // Pulsing wave for hot stocks
          if (isHot) {
            const waveRadius = 10 + Math.sin(tick * 0.1 + idx) * 4;
            ctx.beginPath();
            ctx.arc(dotX, dotY, waveRadius, 0, Math.PI * 2);
            ctx.fillStyle = "rgba(251, 191, 36, 0.2)";
            ctx.fill();
          }

          // Stock Dot
          ctx.beginPath();
          ctx.arc(dotX, dotY, isHot ? 6 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = dotColor;
          ctx.shadowColor = dotColor;
          ctx.shadowBlur = isHot ? 10 : 4;
          ctx.fill();
          ctx.shadowBlur = 0;

          // Label
          ctx.fillStyle = isHot ? "#fef08a" : "#cbd5e1";
          ctx.font = isHot ? "bold 11px Inter, sans-serif" : "10px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(st.symbol, dotX, dotY - 9);

          ctx.font = "9px monospace";
          ctx.fillStyle = isHot ? "#f59e0b" : "#94a3b8";
          ctx.fillText(`${score} pts`, dotX, dotY + 14);
        });
      }

      // =====================================================================
      // MODE 3: BUY VS SELL BUBBLE FLOW MATRIX
      // =====================================================================
      else if (mode === "bubbles") {
        const topStocksList = [...topInflowStocks, ...topOutflowStocks];
        const halfWidth = width / 2;

        // Dividing separator line
        ctx.beginPath();
        ctx.moveTo(halfWidth, 20);
        ctx.lineTo(halfWidth, height - 20);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]); // reset

        // Left Header: Selling Flow (Outflow)
        ctx.fillStyle = "#f43f5e";
        ctx.font = "bold 13px Inter, sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("🔴 SELLING FLOW (Outflow / Distribution)", halfWidth / 2, 30);

        // Right Header: Buying Flow (Inflow)
        ctx.fillStyle = "#10b981";
        ctx.fillText("🟢 BUYING FLOW (Inflow / Accumulation)", halfWidth + halfWidth / 2, 30);

        // Render Floating Bubbles
        topStocksList.forEach((st, idx) => {
          const isBuy = st.net_flow_cr >= 0;
          const colXBase = isBuy ? halfWidth + 50 : 50;
          const colWidth = halfWidth - 100;

          // Deterministic slot for stable floating
          const rowIdx = idx % 4;
          const colIdx = Math.floor(idx / 4) % 2;

          const baseX = colXBase + (colIdx + 0.5) * (colWidth / 2);
          const baseY = 80 + (rowIdx + 0.5) * ((height - 110) / 4);

          // Gentle floating wave motion
          const floatOffset = Math.sin(tick * 0.04 + idx * 1.3) * 6;
          const bubbleX = baseX;
          const bubbleY = baseY + floatOffset;

          const radius = Math.min(34, Math.max(22, 18 + Math.abs(st.net_flow_cr) / 2));
          const bubbleColor = isBuy ? "#10b981" : "#f43f5e";

          // Pulsing halo
          ctx.beginPath();
          ctx.arc(bubbleX, bubbleY, radius + 4, 0, Math.PI * 2);
          ctx.fillStyle = isBuy ? "rgba(16, 185, 129, 0.12)" : "rgba(244, 63, 94, 0.12)";
          ctx.fill();

          // Bubble Body
          ctx.beginPath();
          ctx.arc(bubbleX, bubbleY, radius, 0, Math.PI * 2);
          ctx.fillStyle = isBuy ? "#082f23" : "#2f0a14";
          ctx.strokeStyle = bubbleColor;
          ctx.lineWidth = 2;
          ctx.fill();
          ctx.stroke();

          // Text Symbol
          ctx.fillStyle = "#ffffff";
          ctx.font = "bold 11px Inter, sans-serif";
          ctx.textAlign = "center";
          ctx.fillText(st.symbol, bubbleX, bubbleY - 4);

          // Flow Sublabel
          ctx.font = "bold 9px monospace";
          ctx.fillStyle = bubbleColor;
          const sign = isBuy ? "+" : "";
          ctx.fillText(`${sign}₹${st.net_flow_cr.toFixed(1)}Cr`, bubbleX, bubbleY + 9);
        });
      }

      animationFrameId.current = requestAnimationFrame(render);
    };

    render();

    return () => {
      window.removeEventListener("resize", handleResize);
      if (animationFrameId.current) {
        cancelAnimationFrame(animationFrameId.current);
      }
    };
  }, [mode, isPlaying, speedMultiplier, topInflowSectors, topOutflowSectors, topInflowStocks, topOutflowStocks, blastStocks, allStocks]);

  return (
    <div className="bg-slate-900 border border-slate-800 rounded-xl overflow-hidden shadow-2xl">
      {/* Visualizer Control Header */}
      <div className="p-3 sm:p-4 bg-slate-950/80 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="text-xl">✨</span>
          <div>
            <h2 className="text-sm sm:text-base font-bold text-slate-100 flex items-center gap-2">
              <span>Smart Money Flow Live Animation Engine</span>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse">
                60 FPS LIVE
              </span>
            </h2>
            <p className="text-[11px] text-slate-400">
              Interactive Capital Flow Migration, Blast Radar &amp; Buy/Sell Liquidity Orbit
            </p>
          </div>
        </div>

        {/* View Switcher Chips */}
        <div className="flex flex-wrap items-center gap-1.5 bg-slate-900 p-1 rounded-lg border border-slate-800 text-xs">
          <button
            onClick={() => setMode("stream")}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
              mode === "stream"
                ? "bg-blue-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>🌊 Capital Stream (Outflow ➔ Inflow)</span>
          </button>

          <button
            onClick={() => setMode("radar")}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
              mode === "radar"
                ? "bg-amber-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>🎯 Fatne Ke Ready (Radar)</span>
          </button>

          <button
            onClick={() => setMode("bubbles")}
            className={`px-3 py-1.5 rounded-md font-semibold transition-all flex items-center gap-1.5 ${
              mode === "bubbles"
                ? "bg-emerald-600 text-white shadow"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <span>🫧 Buy vs Sell Orbit</span>
          </button>
        </div>

        {/* Play/Speed Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsPlaying((p) => !p)}
            className="p-1.5 px-3 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-xs font-semibold flex items-center gap-1"
          >
            <span>{isPlaying ? "⏸️ Pause" : "▶️ Play"}</span>
          </button>

          <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 rounded-md p-0.5 text-xs">
            <button
              onClick={() => setSpeedMultiplier(0.5)}
              className={`px-2 py-1 rounded text-[10px] font-bold ${
                speedMultiplier === 0.5 ? "bg-slate-700 text-white" : "text-slate-400"
              }`}
            >
              0.5x
            </button>
            <button
              onClick={() => setSpeedMultiplier(1.0)}
              className={`px-2 py-1 rounded text-[10px] font-bold ${
                speedMultiplier === 1.0 ? "bg-slate-700 text-white" : "text-slate-400"
              }`}
            >
              1.0x
            </button>
            <button
              onClick={() => setSpeedMultiplier(1.8)}
              className={`px-2 py-1 rounded text-[10px] font-bold ${
                speedMultiplier === 1.8 ? "bg-slate-700 text-white" : "text-slate-400"
              }`}
            >
              1.8x
            </button>
          </div>
        </div>
      </div>

      {/* Live Flow Marquee Ticker */}
      <div className="bg-slate-950 border-b border-slate-800/80 px-3 py-1.5 overflow-hidden flex items-center gap-3 text-xs">
        <div className="text-[10px] uppercase font-bold text-amber-400 whitespace-nowrap flex items-center gap-1 shrink-0">
          <span className="inline-block w-2 h-2 rounded-full bg-amber-400 animate-ping" />
          <span>Live Flow Pulse:</span>
        </div>
        <div className="flex items-center gap-6 text-[11px] overflow-x-auto no-scrollbar font-mono">
          {topInflowStocks.slice(0, 4).map((s) => (
            <span key={s.symbol} className="text-emerald-400 whitespace-nowrap">
              🟢 +₹{s.net_flow_cr.toFixed(1)} Cr {s.symbol} ({fmtPct(s.change_pct)})
            </span>
          ))}
          {topOutflowStocks.slice(0, 4).map((s) => (
            <span key={s.symbol} className="text-rose-400 whitespace-nowrap">
              🔴 -₹{Math.abs(s.net_flow_cr).toFixed(1)} Cr {s.symbol} ({fmtPct(s.change_pct)})
            </span>
          ))}
          {blastStocks.slice(0, 2).map((s) => (
            <span key={s.symbol} className="text-amber-300 font-bold whitespace-nowrap">
              🚀 FATNE KE READY: {s.symbol} (Score: {s.blast_score})
            </span>
          ))}
        </div>
      </div>

      {/* Main Interactive Canvas Element */}
      <div className="relative w-full h-[480px] bg-slate-950 flex items-center justify-center">
        <canvas ref={canvasRef} className="w-full h-full block cursor-crosshair" />

        {/* Legend Overlay at Bottom */}
        <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between text-[11px] bg-slate-950/90 backdrop-blur border border-slate-800/80 px-3.5 py-2 rounded-lg pointer-events-none">
          <div className="flex items-center gap-4 text-slate-300">
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shadow-sm shadow-rose-500/50" />
              <span>Outflow / Selling (Capital Exiting)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-blue-500 shadow-sm shadow-blue-500/50" />
              <span>Central Liquidity Core</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shadow-sm shadow-emerald-500/50" />
              <span>Inflow / Buying (Smart Money Accumulation)</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-sm shadow-amber-400/50" />
              <span>Fatne Ke Ready (Demand OB + Squeeze)</span>
            </span>
          </div>

          <div className="text-slate-400 text-[10px]">
            Hover node for details · Click card below to execute 5X Paper Trade
          </div>
        </div>
      </div>

      {/* Quick Trade Carousel Bar under the Canvas */}
      <div className="p-3.5 bg-slate-950 border-t border-slate-800">
        <div className="flex items-center justify-between mb-2">
          <div className="text-xs font-bold text-slate-200 flex items-center gap-1.5">
            <span>🚀 Top Blast-Ready Stocks in Orbit:</span>
            <span className="text-[11px] text-amber-400">Click to view Trade Plan</span>
          </div>
          <span className="text-[10px] text-slate-400">1-Click Paper Execution</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {(blastStocks.length > 0 ? blastStocks.slice(0, 4) : topInflowStocks.slice(0, 4)).map((st) => (
            <div
              key={st.symbol}
              className="bg-slate-900 border border-slate-800 hover:border-amber-500/50 rounded-lg p-2.5 transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-100 text-xs">{st.symbol}</span>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.2 rounded ${
                      st.blast_score >= 70
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                    }`}
                  >
                    Score {st.blast_score}
                  </span>
                </div>
                <div className="flex items-baseline justify-between mt-1 text-[11px]">
                  <span className="font-mono text-slate-200 font-bold">₹{fmtNum(st.ltp, 2)}</span>
                  <span className={`font-semibold ${st.change_pct >= 0 ? "text-emerald-400" : "text-rose-400"}`}>
                    {fmtPct(st.change_pct)}
                  </span>
                </div>
                <div className="text-[10px] text-slate-400 mt-1 truncate">
                  {st.ob_status === "RETESTING_DEMAND"
                    ? `Demand Zone: ₹${st.ob_bottom.toFixed(1)}-₹${st.ob_top.toFixed(1)}`
                    : `Net Flow: +₹${st.net_flow_cr.toFixed(1)} Cr`}
                </div>
              </div>

              <div className="mt-2.5 flex items-center gap-1.5">
                <button
                  onClick={() => onSelectStock(st)}
                  className="flex-1 py-1 px-2 text-[10px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 rounded border border-slate-700 text-center"
                >
                  View Plan
                </button>
                <button
                  onClick={() => onExecuteTrade(st)}
                  className="py-1 px-2.5 text-[10px] font-bold bg-amber-500 hover:bg-amber-400 text-slate-950 rounded shadow flex items-center gap-1"
                >
                  <span>⚡ 5X</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
