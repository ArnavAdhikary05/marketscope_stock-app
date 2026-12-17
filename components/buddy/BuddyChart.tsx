"use client";

import { useState } from "react";
import type { BuddyChartSpec } from "@/database/models/chat.model";

export default function BuddyChart({ chart }: { chart: BuddyChartSpec }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const points = chart.points ?? [];
  if (points.length === 0) return null;

  const width = 580;
  const height = 220;
  const padLeft = 52;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 28;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values, chart.type === "bar" ? 0 : Infinity);
  const rawMax = Math.max(...values);
  const padding = (rawMax - rawMin) * 0.1 || Math.abs(rawMax) * 0.1 || 1;
  const minVal = chart.type === "bar" && rawMin >= 0 ? 0 : rawMin - padding;
  const maxVal = rawMax + padding;

  const xFor = (idx: number) =>
    points.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (points.length - 1)) * plotW;

  const yFor = (val: number) => {
    const ratio = (val - minVal) / Math.max(1e-6, maxVal - minVal);
    return padTop + plotH - ratio * plotH;
  };

  const formatVal = (val: number) =>
    `${chart.valuePrefix || ""}${val.toFixed(2)}${chart.valueSuffix || ""}`;

  const histPoints = points
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => !p.isForecast);
  const forecastPoints = points
    .map((p, idx) => ({ p, idx }))
    .filter(({ p }) => p.isForecast);

  const histPath = histPoints
    .map(
      ({ p, idx }, i) =>
        `${i === 0 ? "M" : "L"} ${xFor(idx).toFixed(1)} ${yFor(p.value).toFixed(1)}`
    )
    .join(" ");

  const forecastBridge =
    histPoints.length > 0 && forecastPoints.length > 0
      ? [histPoints[histPoints.length - 1], ...forecastPoints]
      : forecastPoints;

  const forecastPath = forecastBridge
    .map(
      ({ p, idx }, i) =>
        `${i === 0 ? "M" : "L"} ${xFor(idx).toFixed(1)} ${yFor(p.value).toFixed(1)}`
    )
    .join(" ");

  const hovered = hoveredIdx !== null ? points[hoveredIdx] : null;
  const xStep = Math.max(1, Math.floor(points.length / 6));

  return (
    <div className="my-3 rounded-lg border border-gray-600 bg-[#141414] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <div className="text-xs sm:text-sm font-semibold text-gray-100">
            {chart.title}
          </div>
          {chart.subtitle && (
            <div className="text-[11px] text-gray-400">{chart.subtitle}</div>
          )}
        </div>
        {hovered && (
          <div className="text-xs px-2 py-0.5 rounded bg-gray-800 border border-gray-600 text-gray-200">
            {hovered.label}:{" "}
            <strong className={hovered.isForecast ? "text-yellow-400" : "text-emerald-400"}>
              {formatVal(hovered.value)}
            </strong>
          </div>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto select-none"
        onMouseLeave={() => setHoveredIdx(null)}
      >
        {[0, 0.5, 1].map((t, i) => {
          const val = minVal + (maxVal - minVal) * t;
          const y = yFor(val);
          return (
            <g key={i}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#2A2E39"
                strokeDasharray="3 3"
              />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill="#9095A1"
                fontSize="10"
              >
                {chart.valuePrefix || ""}
                {val.toFixed(0)}
                {chart.valueSuffix || ""}
              </text>
            </g>
          );
        })}

        {chart.type === "line" && (
          <>
            {histPath && (
              <path d={histPath} fill="none" stroke="#0FEDBE" strokeWidth="2" />
            )}
            {forecastPath && (
              <path
                d={forecastPath}
                fill="none"
                stroke="#E8BA40"
                strokeWidth="2"
                strokeDasharray="5 3"
              />
            )}
          </>
        )}

        {chart.type === "bar" &&
          points.map((p, idx) => {
            const barW = Math.min(36, (plotW / Math.max(1, points.length)) * 0.55);
            const cx = padLeft + ((idx + 0.5) / points.length) * plotW;
            const yZero = yFor(0);
            const yVal = yFor(p.value);
            const top = Math.min(yZero, yVal);
            const h = Math.max(2, Math.abs(yZero - yVal));
            return (
              <rect
                key={idx}
                x={cx - barW / 2}
                y={top}
                width={barW}
                height={h}
                rx="3"
                fill={p.value >= 0 ? "#0FEDBE" : "#EF4444"}
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            );
          })}

        {points.map((p, idx) => {
          if (chart.type === "line" && idx % xStep !== 0 && idx !== points.length - 1) {
            return null;
          }
          const x =
            chart.type === "bar"
              ? padLeft + ((idx + 0.5) / points.length) * plotW
              : xFor(idx);
          return (
            <text
              key={idx}
              x={x}
              y={height - 8}
              textAnchor="middle"
              fill={p.isForecast ? "#E8BA40" : "#9095A1"}
              fontSize="9.5"
            >
              {p.label}
            </text>
          );
        })}

        {chart.type === "line" &&
          points.map((p, idx) => {
            const colW = plotW / Math.max(1, points.length);
            return (
              <rect
                key={`hit-${idx}`}
                x={xFor(idx) - colW / 2}
                y={padTop}
                width={Math.max(4, colW)}
                height={plotH}
                fill="transparent"
                onMouseEnter={() => setHoveredIdx(idx)}
              />
            );
          })}

        {chart.type === "line" && hoveredIdx !== null && points[hoveredIdx] && (
          <circle
            cx={xFor(hoveredIdx)}
            cy={yFor(points[hoveredIdx].value)}
            r="4"
            fill={points[hoveredIdx].isForecast ? "#E8BA40" : "#0FEDBE"}
            stroke="#141414"
            strokeWidth="1.5"
          />
        )}
      </svg>
    </div>
  );
}
