"use client";

import React, { useMemo, useRef, useState } from "react";
import { BarChart3, TrendingUp } from "lucide-react";

export interface TrendPoint {
  date: string;
  value: number;
}

function formatAxisDate(iso: string): string {
  const parts = iso.split("-");
  if (parts.length !== 3) return iso;
  const dt = new Date(Date.UTC(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])));
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function buildSmoothPath(pts: { x: number; y: number }[]): string {
  if (pts.length === 0) return "";
  if (pts.length === 1) return `M ${pts[0].x} ${pts[0].y}`;
  let d = `M ${pts[0].x.toFixed(1)} ${pts[0].y.toFixed(1)}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function Sparkline({
  values,
  color = "var(--accent)",
}: {
  values: number[];
  color?: string;
}) {
  const clean = values.length > 1 ? values : [0, ...values, 0];
  const w = 78;
  const h = 28;
  const pad = 3;
  const max = Math.max(1, ...clean);
  const min = Math.min(0, ...clean);
  const range = Math.max(1e-6, max - min);

  const pts = clean.map((v, idx) => ({
    x: pad + (idx / Math.max(1, clean.length - 1)) * (w - pad * 2),
    y: h - pad - ((v - min) / range) * (h - pad * 2),
  }));

  const line = buildSmoothPath(pts);
  const area = `${line} L ${pts[pts.length - 1].x.toFixed(1)} ${h} L ${pts[0].x.toFixed(1)} ${h} Z`;
  const uid = useMemo(() => `sp-${Math.random().toString(36).slice(2, 8)}`, []);

  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="overflow-visible shrink-0" aria-hidden="true">
      <defs>
        <linearGradient id={uid} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill={`url(#${uid})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle
        cx={pts[pts.length - 1].x}
        cy={pts[pts.length - 1].y}
        r="2.4"
        fill={color}
      />
    </svg>
  );
}

export function InteractiveTrendChart({
  points,
  formatValue,
  unitLabel,
  loading = false,
}: {
  points: TrendPoint[];
  formatValue: (v: number) => string;
  unitLabel: string;
  loading?: boolean;
}) {
  const [chartMode, setChartMode] = useState<"area" | "bar">("area");
  const [activeIdx, setActiveIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const width = 820;
  const height = 220;
  const padTop = 18;
  const padBottom = 14;
  const padX = 14;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const { maxVal, avgVal, totalVal, coords, smoothLine, areaPath } = useMemo(() => {
    const vals = points.map((p) => p.value);
    const total = vals.reduce((a, b) => a + b, 0);
    const avg = vals.length ? total / vals.length : 0;
    const rawMax = Math.max(0, ...vals);
    const ceiling = rawMax > 0 ? rawMax * 1.15 : 1;

    const c = points.map((p, idx) => {
      const x =
        points.length > 1
          ? padX + (idx / (points.length - 1)) * innerW
          : padX + innerW / 2;
      const clampedY = padTop + innerH - Math.min(1, Math.max(0, p.value / ceiling)) * innerH;
      return { x, y: clampedY, ...p };
    });

    const line = buildSmoothPath(c);
    const area =
      c.length > 0
        ? `${line} L ${c[c.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${c[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
        : "";

    return {
      maxVal: ceiling,
      avgVal: avg,
      totalVal: total,
      coords: c,
      smoothLine: line,
      areaPath: area,
    };
  }, [points, innerW, innerH]);

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!svgRef.current || coords.length === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    let nearest = 0;
    let bestDist = Infinity;
    for (let i = 0; i < coords.length; i++) {
      const d = Math.abs(coords[i].x - relX);
      if (d < bestDist) {
        bestDist = d;
        nearest = i;
      }
    }
    setActiveIdx(nearest);
  };

  const activePt = activeIdx !== null ? coords[activeIdx] : null;
  const avgDeltaPct =
    activePt && avgVal > 0 ? Math.round(((activePt.value - avgVal) / avgVal) * 100) : null;

  if (loading && points.length === 0) {
    return (
      <div className="space-y-3">
        <div className="skeleton h-6 w-44" />
        <div className="skeleton h-52 w-full rounded-xl" />
      </div>
    );
  }

  return (
    <div>
      {/* Period summary + Area/Bar mode toggle */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div className="flex items-baseline gap-3">
          <span className="font-display text-2xl font-bold tracking-tight tabular-nums">
            {activePt ? formatValue(activePt.value) : formatValue(totalVal)}
          </span>
          <span className="text-xs font-medium" style={{ color: "var(--ink-secondary)" }}>
            {activePt ? formatAxisDate(activePt.date) : `Total · ${unitLabel}`}
          </span>
          {activePt && avgDeltaPct !== null ? (
            <span
              className="text-[11px] font-semibold px-2 py-0.5 rounded-full tabular-nums"
              style={{
                backgroundColor: avgDeltaPct >= 0 ? "var(--accent-soft)" : "var(--surface-subtle)",
                color: avgDeltaPct >= 0 ? "var(--accent)" : "var(--ink-secondary)",
              }}
            >
              {avgDeltaPct >= 0 ? `+${avgDeltaPct}%` : `${avgDeltaPct}%`} vs avg
            </span>
          ) : (
            <span className="text-xs tabular-nums" style={{ color: "var(--ink-tertiary)" }}>
              Avg {formatValue(Number(avgVal.toFixed(1)))} / day
            </span>
          )}
        </div>

        <div
          className="inline-flex rounded-lg p-0.5 border text-xs"
          style={{ backgroundColor: "var(--surface-subtle)", borderColor: "var(--border)" }}
        >
          <button
            type="button"
            onClick={() => setChartMode("area")}
            aria-label="Area chart view"
            className="btn-press px-2.5 py-1 rounded-md flex items-center gap-1 font-medium cursor-pointer"
            style={{
              backgroundColor: chartMode === "area" ? "var(--surface-elevated)" : "transparent",
              color: chartMode === "area" ? "var(--ink)" : "var(--ink-tertiary)",
            }}
          >
            <TrendingUp className="w-3.5 h-3.5" />
            <span>Area</span>
          </button>
          <button
            type="button"
            onClick={() => setChartMode("bar")}
            aria-label="Bar chart view"
            className="btn-press px-2.5 py-1 rounded-md flex items-center gap-1 font-medium cursor-pointer"
            style={{
              backgroundColor: chartMode === "bar" ? "var(--surface-elevated)" : "transparent",
              color: chartMode === "bar" ? "var(--ink)" : "var(--ink-tertiary)",
            }}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            <span>Bars</span>
          </button>
        </div>
      </div>

      {/* Interactive SVG Canvas */}
      <div className="relative select-none">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-56 overflow-visible cursor-crosshair touch-none"
          onPointerMove={handlePointerMove}
          onPointerDown={handlePointerMove}
          onPointerLeave={() => setActiveIdx(null)}
        >
          <defs>
            <linearGradient id="veko-chart-fill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.28" />
              <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Subtle horizontal gridlines */}
          {[0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + innerH * (1 - frac);
            return (
              <line
                key={frac}
                x1={padX}
                x2={width - padX}
                y1={y}
                y2={y}
                stroke="var(--border)"
                strokeDasharray="3 5"
                strokeWidth="1"
              />
            );
          })}

          {/* Baseline */}
          <line
            x1={padX}
            x2={width - padX}
            y1={padTop + innerH}
            y2={padTop + innerH}
            stroke="var(--border-strong)"
            strokeWidth="1"
          />

          {chartMode === "area" ? (
            <>
              {areaPath ? <path d={areaPath} fill="url(#veko-chart-fill)" /> : null}
              {smoothLine ? (
                <path
                  d={smoothLine}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : null}
            </>
          ) : (
            coords.map((pt, idx) => {
              const barW = Math.max(6, Math.min(28, (innerW / Math.max(1, coords.length)) * 0.62));
              const barH = Math.max(pt.value > 0 ? 5 : 2, padTop + innerH - pt.y);
              const isHover = activeIdx === idx;
              const dimmed = activeIdx !== null && !isHover;
              return (
                <rect
                  key={pt.date}
                  x={pt.x - barW / 2}
                  y={padTop + innerH - barH}
                  width={barW}
                  height={barH}
                  rx={Math.min(6, barW / 2)}
                  fill={pt.value > 0 ? "var(--accent)" : "var(--surface-subtle)"}
                  opacity={dimmed ? 0.35 : pt.value > 0 ? 0.92 : 0.7}
                  style={{ transition: "opacity 120ms ease" }}
                />
              );
            })
          )}

          {/* Crosshair & Active Node */}
          {activePt ? (
            <g>
              <line
                x1={activePt.x}
                x2={activePt.x}
                y1={padTop - 4}
                y2={padTop + innerH}
                stroke="var(--accent)"
                strokeOpacity="0.45"
                strokeDasharray="3 4"
                strokeWidth="1.2"
              />
              <circle cx={activePt.x} cy={activePt.y} r="8" fill="var(--accent)" fillOpacity="0.2" />
              <circle
                cx={activePt.x}
                cy={activePt.y}
                r="4.2"
                fill="var(--surface)"
                stroke="var(--accent)"
                strokeWidth="2.4"
              />
            </g>
          ) : null}
        </svg>

        {/* Floating Tooltip Pill */}
        {activePt ? (
          <div
            className="pointer-events-none absolute top-2 z-10 px-3 py-1.5 rounded-xl border text-xs"
            style={{
              left: `${Math.min(82, Math.max(14, (activePt.x / width) * 100))}%`,
              transform: "translateX(-50%)",
              backgroundColor: "var(--surface-elevated)",
              borderColor: "var(--border-strong)",
              boxShadow: "var(--shadow-popover)",
            }}
          >
            <div className="font-semibold tabular-nums" style={{ color: "var(--ink)" }}>
              {formatValue(activePt.value)}
            </div>
            <div className="text-[11px] tabular-nums" style={{ color: "var(--ink-tertiary)" }}>
              {formatAxisDate(activePt.date)}
            </div>
          </div>
        ) : null}
      </div>

      {/* X-Axis Labels */}
      {points.length > 0 ? (
        <div
          className="flex justify-between text-[11px] mt-2 px-1 tabular-nums"
          style={{ color: "var(--ink-tertiary)" }}
        >
          <span>{formatAxisDate(points[0].date)}</span>
          {points.length > 4 ? (
            <span>{formatAxisDate(points[Math.floor(points.length / 2)].date)}</span>
          ) : null}
          <span>{formatAxisDate(points[points.length - 1].date)}</span>
        </div>
      ) : null}
    </div>
  );
}
