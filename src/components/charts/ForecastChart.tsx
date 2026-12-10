"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import type { ItemAnalysis } from "@/lib/engine/item";
import { addDays, formatDate, round } from "@/lib/engine/util";

interface Props {
  item: ItemAnalysis;
  history: number[];
  historyStart: string;
  asOfDate: string;
  title: string;
  unit: string;
}

const HISTORY_SHOWN = 42;
const H = 280;
const PAD = { l: 48, r: 16, t: 16, b: 36 };

/**
 * Consumption history + forecast with 95 % prediction band and the predicted
 * stockout marker. SVG is drawn at the container's real pixel width so labels stay
 * legible on phones; a data table alternative sits below it.
 */
export default function ForecastChart({ item, history, historyStart, asOfDate, title, unit }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(720);
  const titleId = useId();
  const descId = useId();

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => e && setWidth(Math.max(280, Math.floor(e.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hist = history.slice(-HISTORY_SHOWN);
  const histStart = addDays(historyStart, history.length - hist.length);
  const fc = item.forecast;
  const n = hist.length + fc.daily.length;
  const yMax = useMemo(() => Math.max(1, ...hist, ...fc.upper) * 1.1, [hist, fc.upper]);
  const x = (i: number) => PAD.l + (i / Math.max(1, n - 1)) * (width - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - v / yMax) * (H - PAD.t - PAD.b);
  const histPath = hist.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("");
  const off = hist.length;
  const fcPath = fc.daily
    .map((v, i) => `${i ? "L" : "M"}${x(off + i).toFixed(1)},${y(v).toFixed(1)}`)
    .join("");
  const band =
    fc.upper.map((v, i) => `${i ? "L" : "M"}${x(off + i).toFixed(1)},${y(v).toFixed(1)}`).join("") +
    [...fc.lower]
      .reverse()
      .map((v, i) => `L${x(off + fc.lower.length - 1 - i).toFixed(1)},${y(v).toFixed(1)}`)
      .join("") +
    "Z";
  const ticks = [0, yMax / 2, yMax].map((v) => round(v, v < 10 ? 1 : 0));
  const so = item.stockoutDay;
  const summary = `${title}. Last ${hist.length} days averaged ${round(hist.reduce((a, b) => a + b, 0) / Math.max(1, hist.length), 1)} ${unit}s a day; forecast averages ${round(fc.meanDaily, 1)} a day (95% range ${round(fc.lower[0] ?? 0, 1)} to ${round(fc.upper[0] ?? 0, 1)} tomorrow). ${so === null ? "No stockout predicted in the horizon." : `Predicted stockout on ${formatDate(addDays(asOfDate, so))}.`}`;

  const weekly = useMemo(() => {
    const rows: Array<{ label: string; kind: string; value: number; lo?: number; hi?: number }> = [];
    for (let i = 0; i < hist.length; i += 7) {
      const s = hist.slice(i, i + 7);
      rows.push({
        label: `Week of ${formatDate(addDays(histStart, i))}`,
        kind: "Actual",
        value: round(s.reduce((a, b) => a + b, 0) / s.length, 1),
      });
    }
    for (let i = 0; i < fc.daily.length; i += 7) {
      const s = fc.daily.slice(i, i + 7);
      const lo = fc.lower.slice(i, i + 7);
      const hi = fc.upper.slice(i, i + 7);
      const avg = (a: number[]) => round(a.reduce((p, q) => p + q, 0) / a.length, 1);
      rows.push({
        label: `Week of ${formatDate(addDays(asOfDate, i))}`,
        kind: "Forecast",
        value: avg(s),
        lo: avg(lo),
        hi: avg(hi),
      });
    }
    return rows;
  }, [hist, histStart, fc, asOfDate]);

  return (
    <figure className="card flex flex-col gap-4 self-start p-4">
      <div ref={wrap} className="w-full">
        <svg width={width} height={H} role="img" aria-labelledby={`${titleId} ${descId}`}>
          <title id={titleId}>{title}</title>
          <desc id={descId}>{summary}</desc>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} stroke="#DCDEDF" />
              <text
                x={PAD.l - 6}
                y={y(t) + 5}
                textAnchor="end"
                fontSize="14"
                fill="#4A4D4F"
                fontFamily="var(--font-dm-mono)"
              >
                {t}
              </text>
            </g>
          ))}
          <path d={band} fill="#0443B5" opacity="0.12" />
          <path d={histPath} fill="none" stroke="#111212" strokeWidth="2" />
          <path d={fcPath} fill="none" stroke="#0443B5" strokeWidth="2.5" strokeDasharray="6 4" />
          <line x1={x(off)} x2={x(off)} y1={PAD.t} y2={H - PAD.b} stroke="#111212" strokeDasharray="2 3" />
          <text x={x(off) + 4} y={H - 12} fontSize="14" fill="#111212">
            Today
          </text>
          <text x={PAD.l} y={H - 12} fontSize="14" fill="#4A4D4F">
            {formatDate(histStart)}
          </text>
          {so !== null ? (
            <g>
              <line
                x1={x(off + so)}
                x2={x(off + so)}
                y1={PAD.t}
                y2={H - PAD.b}
                stroke="#BD0000"
                strokeWidth="2.5"
              />
              <text
                x={Math.min(x(off + so) + 4, width - 120)}
                y={PAD.t + 14}
                fontSize="14"
                fontWeight="600"
                fill="#BD0000"
              >
                ✕ Stockout {formatDate(addDays(asOfDate, so))}
              </text>
            </g>
          ) : null}
        </svg>
      </div>
      <figcaption className="flex flex-wrap gap-4 text-base">
        <span className="inline-flex items-center gap-2">
          <svg width="24" height="8" aria-hidden="true">
            <line x1="0" x2="24" y1="4" y2="4" stroke="#111212" strokeWidth="2" />
          </svg>
          Actual use
        </span>
        <span className="inline-flex items-center gap-2">
          <svg width="24" height="8" aria-hidden="true">
            <line x1="0" x2="24" y1="4" y2="4" stroke="#0443B5" strokeWidth="2.5" strokeDasharray="6 4" />
          </svg>
          Forecast (Holt + weekday)
        </span>
        <span className="inline-flex items-center gap-2">
          <span className="inline-block h-3 w-6 bg-blue opacity-20" aria-hidden="true" />
          95% range
        </span>
        <span className="inline-flex items-center gap-2 text-red">
          <svg width="8" height="16" aria-hidden="true">
            <line x1="4" x2="4" y1="0" y2="16" stroke="#BD0000" strokeWidth="2.5" />
          </svg>
          Predicted stockout
        </span>
      </figcaption>
      <details className="text-base">
        <summary className="t-label cursor-pointer">Show chart data as a table</summary>
        <div className="table-wrap mt-2" tabIndex={0} role="region" aria-label="Weekly averages">
          <table className="table">
            <caption className="sr-only">Weekly average daily use for {title}</caption>
            <thead>
              <tr>
                <th scope="col">Period</th>
                <th scope="col">Type</th>
                <th scope="col">Avg per day</th>
                <th scope="col">95% range</th>
              </tr>
            </thead>
            <tbody>
              {weekly.map((r) => (
                <tr key={r.label + r.kind}>
                  <th scope="row" className="font-normal">
                    {r.label}
                  </th>
                  <td>{r.kind}</td>
                  <td className="t-code">{r.value}</td>
                  <td className="t-code">{r.lo !== undefined ? `${r.lo}–${r.hi}` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
