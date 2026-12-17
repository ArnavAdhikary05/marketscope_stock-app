"use client";

import { useMemo, useState } from "react";
import {
  Activity,
  AreaChart as AreaIcon,
  BarChart3,
  CandlestickChart,
  TrendingUp,
} from "lucide-react";
import type {
  PredictionChartPoint,
  StockPredictionResult,
} from "@/lib/actions/prediction.actions";
import { formatChangePercent, formatPrice, getChangeColorClass } from "@/lib/utils";

type ChartType = "line" | "candlestick" | "bar" | "area";
type HistoryRange = "1M" | "3M" | "6M" | "ALL";

const CHART_TYPES: Array<{ id: ChartType; label: string; icon: React.ReactNode }> = [
  { id: "line", label: "Line", icon: <TrendingUp className="h-4 w-4" /> },
  { id: "candlestick", label: "Candlestick", icon: <CandlestickChart className="h-4 w-4" /> },
  { id: "bar", label: "Bar", icon: <BarChart3 className="h-4 w-4" /> },
  { id: "area", label: "Area", icon: <AreaIcon className="h-4 w-4" /> },
];

const RANGE_OPTIONS: Array<{ id: HistoryRange; label: string; days: number }> = [
  { id: "1M", label: "1M", days: 22 },
  { id: "3M", label: "3M", days: 66 },
  { id: "6M", label: "6M", days: 132 },
  { id: "ALL", label: "All", days: 9999 },
];

const StockPrediction = ({
  prediction,
}: {
  prediction: StockPredictionResult | null;
}) => {
  const [chartType, setChartType] = useState<ChartType>("line");
  const [historyRange, setHistoryRange] = useState<HistoryRange>("3M");
  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null);

  const combinedData = useMemo<PredictionChartPoint[]>(() => {
    if (!prediction) return [];
    const rangeDays =
      RANGE_OPTIONS.find((r) => r.id === historyRange)?.days ?? 66;
    const histSlice = prediction.historical.slice(-rangeDays);
    return [...histSlice, ...prediction.forecast];
  }, [prediction, historyRange]);

  const { minPrice, maxPrice } = useMemo(() => {
    if (combinedData.length === 0) return { minPrice: 0, maxPrice: 100 };
    let min = Infinity;
    let max = -Infinity;
    for (const pt of combinedData) {
      if (pt.low < min) min = pt.low;
      if (pt.high > max) max = pt.high;
      if (pt.close < min) min = pt.close;
      if (pt.close > max) max = pt.close;
    }
    const padding = (max - min) * 0.08 || max * 0.05 || 1;
    return { minPrice: Math.max(0, min - padding), maxPrice: max + padding };
  }, [combinedData]);

  if (!prediction) {
    return (
      <section className="bg-gray-800 border border-gray-600 rounded-lg p-6 text-center text-gray-400">
        <h2 className="text-xl font-bold text-gray-100 mb-2">
          30-Day ARIMA Price Prediction
        </h2>
        <p className="text-sm text-gray-500">
          Historical data is unavailable for this symbol to compute an ARIMA
          forecast.
        </p>
      </section>
    );
  }

  const width = 960;
  const height = 420;
  const padLeft = 68;
  const padRight = 24;
  const padTop = 24;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const xFor = (idx: number) =>
    combinedData.length <= 1
      ? padLeft + plotW / 2
      : padLeft + (idx / (combinedData.length - 1)) * plotW;

  const yFor = (price: number) => {
    const ratio = (price - minPrice) / Math.max(1e-6, maxPrice - minPrice);
    return padTop + plotH - ratio * plotH;
  };

  const forecastStartIdx = combinedData.findIndex((p) => p.isForecast);
  const forecastBoundaryX =
    forecastStartIdx >= 0 ? xFor(forecastStartIdx) : width - padRight;

  // Build paths for Line / Area
  const histPoints = combinedData.filter((p) => !p.isForecast);
  const forecastPoints = combinedData.filter((p) => p.isForecast);

  const histLinePath = histPoints
    .map((pt, i) => `${i === 0 ? "M" : "L"} ${xFor(i).toFixed(2)} ${yFor(pt.close).toFixed(2)}`)
    .join(" ");

  const forecastBridge =
    histPoints.length > 0 && forecastPoints.length > 0
      ? [
          {
            pt: histPoints[histPoints.length - 1],
            idx: histPoints.length - 1,
          },
          ...forecastPoints.map((pt, i) => ({
            pt,
            idx: histPoints.length + i,
          })),
        ]
      : forecastPoints.map((pt, i) => ({ pt, idx: i }));

  const forecastLinePath = forecastBridge
    .map(
      ({ pt, idx }, i) =>
        `${i === 0 ? "M" : "L"} ${xFor(idx).toFixed(2)} ${yFor(pt.close).toFixed(2)}`
    )
    .join(" ");

  const histAreaPath =
    histPoints.length > 1
      ? `${histLinePath} L ${xFor(histPoints.length - 1).toFixed(2)} ${(
          padTop + plotH
        ).toFixed(2)} L ${xFor(0).toFixed(2)} ${(padTop + plotH).toFixed(2)} Z`
      : "";

  const forecastAreaPath =
    forecastBridge.length > 1
      ? `${forecastLinePath} L ${xFor(
          forecastBridge[forecastBridge.length - 1].idx
        ).toFixed(2)} ${(padTop + plotH).toFixed(2)} L ${xFor(
          forecastBridge[0].idx
        ).toFixed(2)} ${(padTop + plotH).toFixed(2)} Z`
      : "";

  const yTicks = Array.from({ length: 5 }, (_, i) => {
    const val = minPrice + ((maxPrice - minPrice) * i) / 4;
    return { val, y: yFor(val) };
  });

  const xLabelStep = Math.max(1, Math.floor(combinedData.length / 6));
  const hoveredPoint =
    hoveredIndex !== null ? combinedData[hoveredIndex] ?? null : null;

  const barWidth = Math.max(
    2,
    Math.min(10, (plotW / Math.max(1, combinedData.length)) * 0.65)
  );

  return (
    <section className="space-y-6">
      {/* Header + Summary Metrics */}
      <div className="bg-gray-800 border border-gray-600 rounded-lg p-5 md:p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Activity className="h-5 w-5 text-yellow-500" />
              <h2 className="text-xl md:text-2xl font-bold text-gray-100">
                30-Day ARIMA Price Prediction
              </h2>
            </div>
            <p className="text-sm text-gray-400 mt-1">
              Historical close prices and 30-day ARIMA forecast for{" "}
              <span className="text-gray-200 font-semibold">
                {prediction.symbol}
              </span>{" "}
              (7-day rolling mean, ADF differencing &amp; standard scaling)
            </p>
          </div>

          {/* Chart Type Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {CHART_TYPES.map((ct) => (
              <button
                key={ct.id}
                type="button"
                onClick={() => setChartType(ct.id)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded text-sm font-medium transition-colors cursor-pointer border ${
                  chartType === ct.id
                    ? "bg-yellow-500 text-gray-900 border-yellow-500"
                    : "bg-gray-700 text-gray-300 border-gray-600 hover:bg-gray-600"
                }`}
              >
                {ct.icon}
                <span>{ct.label}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Metrics Strip */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="bg-gray-700/60 border border-gray-600 rounded-lg p-3.5">
            <div className="text-xs text-gray-400">Last Historical Close</div>
            <div className="text-lg font-bold text-gray-100 mt-1">
              {formatPrice(prediction.lastClose)}
            </div>
          </div>

          <div className="bg-gray-700/60 border border-gray-600 rounded-lg p-3.5">
            <div className="text-xs text-gray-400">30-Day Forecast Target</div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-lg font-bold text-yellow-400">
                {formatPrice(prediction.predictedEndPrice)}
              </span>
              <span
                className={`text-xs font-semibold ${getChangeColorClass(
                  prediction.predictedChangePercent
                )}`}
              >
                {formatChangePercent(prediction.predictedChangePercent)}
              </span>
            </div>
          </div>

          <div className="bg-gray-700/60 border border-gray-600 rounded-lg p-3.5">
            <div className="text-xs text-gray-400">Model Error (RMSE / MAE)</div>
            <div className="text-lg font-bold text-gray-100 mt-1">
              ${prediction.priceRmse.toFixed(2)}{" "}
              <span className="text-xs font-normal text-gray-400">
                / ${prediction.mae.toFixed(2)} ({prediction.mape}% MAPE)
              </span>
            </div>
          </div>

          <div className="bg-gray-700/60 border border-gray-600 rounded-lg p-3.5">
            <div className="text-xs text-gray-400">
              ADF Order &amp; Dir. Accuracy
            </div>
            <div className="text-lg font-bold text-gray-100 mt-1">
              d = {prediction.differencingOrder}{" "}
              <span className="text-xs font-normal text-gray-400">
                (p={prediction.adfPValue}) • {prediction.directionalAccuracy}% dir
              </span>
            </div>
          </div>
        </div>

        {/* Legend + History Range Selector */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex items-center gap-5 text-xs text-gray-300">
            <span className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-sm bg-[#0FEDBE]" />
              Historical Data
            </span>
            <span className="flex items-center gap-2">
              <span className="inline-block w-3 h-3 rounded-sm bg-[#E8BA40]" />
              30-Day ARIMA Forecast
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {RANGE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setHistoryRange(opt.id)}
                className={`px-2.5 py-1 rounded text-xs font-medium cursor-pointer transition-colors ${
                  historyRange === opt.id
                    ? "bg-gray-600 text-white"
                    : "bg-gray-700/50 text-gray-400 hover:text-gray-200"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Interactive Chart */}
        <div className="relative w-full bg-[#141414] border border-gray-600 rounded-lg p-2 sm:p-4">
          {hoveredPoint && (
            <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs bg-gray-800/95 border border-gray-600 rounded px-3 py-2">
              <span className="font-semibold text-gray-100">
                {hoveredPoint.date}
              </span>
              <span
                className={`px-2 py-0.5 rounded font-medium ${
                  hoveredPoint.isForecast
                    ? "bg-yellow-500/20 text-yellow-400"
                    : "bg-emerald-500/20 text-emerald-400"
                }`}
              >
                {hoveredPoint.isForecast ? "ARIMA Forecast" : "Historical"}
              </span>
              <span className="text-gray-300">
                O: <strong>{formatPrice(hoveredPoint.open)}</strong>
              </span>
              <span className="text-gray-300">
                H: <strong>{formatPrice(hoveredPoint.high)}</strong>
              </span>
              <span className="text-gray-300">
                L: <strong>{formatPrice(hoveredPoint.low)}</strong>
              </span>
              <span className="text-gray-100">
                C: <strong>{formatPrice(hoveredPoint.close)}</strong>
              </span>
            </div>
          )}

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className="w-full h-auto select-none"
            onMouseLeave={() => setHoveredIndex(null)}
          >
            <defs>
              <linearGradient id="histAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0FEDBE" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#0FEDBE" stopOpacity="0.02" />
              </linearGradient>
              <linearGradient id="forecastAreaGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#E8BA40" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#E8BA40" stopOpacity="0.03" />
              </linearGradient>
            </defs>

            {/* Forecast shaded background */}
            {forecastStartIdx >= 0 && (
              <rect
                x={forecastBoundaryX}
                y={padTop}
                width={Math.max(0, width - padRight - forecastBoundaryX)}
                height={plotH}
                fill="rgba(232, 186, 64, 0.06)"
              />
            )}

            {/* Horizontal grid lines & Y-axis labels */}
            {yTicks.map((tick, i) => (
              <g key={i}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={width - padRight}
                  y2={tick.y}
                  stroke="#2A2E39"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  fill="#9095A1"
                  fontSize="11"
                >
                  ${tick.val.toFixed(0)}
                </text>
              </g>
            ))}

            {/* Forecast boundary divider */}
            {forecastStartIdx >= 0 && (
              <g>
                <line
                  x1={forecastBoundaryX}
                  y1={padTop}
                  x2={forecastBoundaryX}
                  y2={padTop + plotH}
                  stroke="#E8BA40"
                  strokeWidth="1.5"
                  strokeDasharray="5 4"
                />
                <text
                  x={forecastBoundaryX + 6}
                  y={padTop + 14}
                  fill="#E8BA40"
                  fontSize="11"
                  fontWeight="600"
                >
                  Forecast Start
                </text>
              </g>
            )}

            {/* Chart Visualizations */}
            {chartType === "area" && (
              <>
                {histAreaPath && (
                  <path d={histAreaPath} fill="url(#histAreaGrad)" />
                )}
                {forecastAreaPath && (
                  <path d={forecastAreaPath} fill="url(#forecastAreaGrad)" />
                )}
                {histLinePath && (
                  <path
                    d={histLinePath}
                    fill="none"
                    stroke="#0FEDBE"
                    strokeWidth="2.2"
                  />
                )}
                {forecastLinePath && (
                  <path
                    d={forecastLinePath}
                    fill="none"
                    stroke="#E8BA40"
                    strokeWidth="2.2"
                    strokeDasharray="6 4"
                  />
                )}
              </>
            )}

            {chartType === "line" && (
              <>
                {histLinePath && (
                  <path
                    d={histLinePath}
                    fill="none"
                    stroke="#0FEDBE"
                    strokeWidth="2.2"
                  />
                )}
                {forecastLinePath && (
                  <path
                    d={forecastLinePath}
                    fill="none"
                    stroke="#E8BA40"
                    strokeWidth="2.4"
                    strokeDasharray="6 4"
                  />
                )}
              </>
            )}

            {chartType === "bar" &&
              combinedData.map((pt, idx) => {
                const cx = xFor(idx);
                const yTop = yFor(pt.close);
                const barH = Math.max(2, padTop + plotH - yTop);
                const fill = pt.isForecast
                  ? "#E8BA40"
                  : pt.close >= pt.open
                    ? "#0FEDBE"
                    : "#EF4444";
                return (
                  <rect
                    key={pt.date + idx}
                    x={cx - barWidth / 2}
                    y={yTop}
                    width={barWidth}
                    height={barH}
                    fill={fill}
                    opacity={pt.isForecast ? 0.9 : 0.8}
                    rx="1"
                  />
                );
              })}

            {chartType === "candlestick" &&
              combinedData.map((pt, idx) => {
                const cx = xFor(idx);
                const yHigh = yFor(pt.high);
                const yLow = yFor(pt.low);
                const yOpen = yFor(pt.open);
                const yClose = yFor(pt.close);
                const bodyTop = Math.min(yOpen, yClose);
                const bodyH = Math.max(2, Math.abs(yClose - yOpen));
                const isUp = pt.close >= pt.open;
                const color = pt.isForecast
                  ? isUp
                    ? "#E8BA40"
                    : "#F59E0B"
                  : isUp
                    ? "#10B981"
                    : "#EF4444";

                return (
                  <g key={pt.date + idx}>
                    <line
                      x1={cx}
                      y1={yHigh}
                      x2={cx}
                      y2={yLow}
                      stroke={color}
                      strokeWidth="1.2"
                    />
                    <rect
                      x={cx - barWidth / 2}
                      y={bodyTop}
                      width={barWidth}
                      height={bodyH}
                      fill={pt.isForecast ? "transparent" : color}
                      stroke={color}
                      strokeWidth="1.3"
                    />
                  </g>
                );
              })}

            {/* X-axis labels */}
            {combinedData.map((pt, idx) => {
              if (idx % xLabelStep !== 0 && idx !== combinedData.length - 1)
                return null;
              return (
                <text
                  key={pt.date + "-lbl-" + idx}
                  x={xFor(idx)}
                  y={height - 12}
                  textAnchor="middle"
                  fill={pt.isForecast ? "#E8BA40" : "#9095A1"}
                  fontSize="10.5"
                >
                  {pt.date.slice(5)}
                </text>
              );
            })}

            {/* Hover Crosshair */}
            {hoveredIndex !== null && combinedData[hoveredIndex] && (
              <g>
                <line
                  x1={xFor(hoveredIndex)}
                  y1={padTop}
                  x2={xFor(hoveredIndex)}
                  y2={padTop + plotH}
                  stroke="#9095A1"
                  strokeDasharray="3 3"
                />
                <circle
                  cx={xFor(hoveredIndex)}
                  cy={yFor(combinedData[hoveredIndex].close)}
                  r="4.5"
                  fill={
                    combinedData[hoveredIndex].isForecast ? "#E8BA40" : "#0FEDBE"
                  }
                  stroke="#141414"
                  strokeWidth="1.5"
                />
              </g>
            )}

            {/* Invisible hover columns */}
            {combinedData.map((pt, idx) => {
              const colW = plotW / Math.max(1, combinedData.length);
              return (
                <rect
                  key={pt.date + "-hit-" + idx}
                  x={xFor(idx) - colW / 2}
                  y={padTop}
                  width={Math.max(4, colW)}
                  height={plotH}
                  fill="transparent"
                  onMouseEnter={() => setHoveredIndex(idx)}
                />
              );
            })}
          </svg>
        </div>
      </div>

      {/* 30-Day Forecast Data Table */}
      <div className="space-y-3">
        <h3 className="text-lg font-semibold text-gray-100">
          Forecast Data (Next 30 Days)
        </h3>
        <div className="watchlist-table max-h-[340px] overflow-y-auto">
          <table className="w-full text-left border-collapse">
            <thead className="sticky top-0 z-10">
              <tr className="table-header-row">
                <th className="py-3 px-4 table-header">Day</th>
                <th className="py-3 px-4 table-header">Forecast Date</th>
                <th className="py-3 px-4 table-header">Predicted Close</th>
                <th className="py-3 px-4 table-header">95% Low</th>
                <th className="py-3 px-4 table-header">95% High</th>
                <th className="py-3 px-4 table-header text-right">
                  Daily Change
                </th>
              </tr>
            </thead>
            <tbody>
              {prediction.forecast.map((row, idx) => {
                const prev =
                  idx === 0
                    ? prediction.lastClose
                    : prediction.forecast[idx - 1].close;
                const pct = ((row.close - prev) / prev) * 100;
                return (
                  <tr key={row.date} className="table-row cursor-default">
                    <td className="py-3 px-4 table-cell text-gray-400">
                      Day {idx + 1}
                    </td>
                    <td className="py-3 px-4 table-cell font-mono text-gray-200">
                      {row.date}
                    </td>
                    <td className="py-3 px-4 table-cell text-yellow-400 font-semibold">
                      {formatPrice(row.close)}
                    </td>
                    <td className="py-3 px-4 table-cell text-gray-400 text-sm">
                      {row.lower95 !== undefined ? formatPrice(row.lower95) : "—"}
                    </td>
                    <td className="py-3 px-4 table-cell text-gray-400 text-sm">
                      {row.upper95 !== undefined ? formatPrice(row.upper95) : "—"}
                    </td>
                    <td
                      className={`py-3 px-4 table-cell text-right ${getChangeColorClass(
                        pct
                      )}`}
                    >
                      {formatChangePercent(pct)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

export default StockPrediction;
