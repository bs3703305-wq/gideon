import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { BatteryCharging, Zap } from 'lucide-react';
import { PairedDevice } from '../types';

interface DeviceBatteryWidgetProps {
  devices: PairedDevice[];
  currentDeviceId: string;
}

interface TooltipState {
  visible: boolean;
  x: number;
  y: number;
  title: string;
  detail: string;
}

export const DeviceBatteryWidget: React.FC<DeviceBatteryWidgetProps> = ({
  devices,
  currentDeviceId,
}) => {
  const gaugeSvgRef = useRef<SVGSVGElement | null>(null);
  const barsSvgRef = useRef<SVGSVGElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [tooltip, setTooltip] = useState<TooltipState>({
    visible: false,
    x: 0,
    y: 0,
    title: '',
    detail: '',
  });

  const stats = useMemo(() => {
    const reporting = devices.filter((d) => d.batteryLevel !== null);
    const chargingCount = reporting.filter((d) => d.charging === true).length;
    const avgPct =
      reporting.length > 0
        ? Math.round(
            (reporting.reduce((acc, d) => acc + (d.batteryLevel ?? 0), 0) /
              reporting.length) *
              100
          )
        : null;
    const lowest =
      reporting.length > 0
        ? reporting.reduce((min, d) =>
            (d.batteryLevel ?? 1) < (min.batteryLevel ?? 1) ? d : min
          )
        : null;

    return {
      total: devices.length,
      reportingCount: reporting.length,
      chargingCount,
      avgPct,
      lowestName: lowest?.deviceName ?? '—',
      lowestPct:
        lowest && lowest.batteryLevel !== null
          ? Math.round(lowest.batteryLevel * 100)
          : null,
    };
  }, [devices]);

  // Chart 1: D3 Radial Fleet Battery Gauge
  useEffect(() => {
    const svgEl = gaugeSvgRef.current;
    if (!svgEl) return;

    const width = 200;
    const height = 180;
    const radius = 68;
    const thickness = 14;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const g = svg
      .attr('viewBox', `0 0 ${width} ${height}`)
      .append('g')
      .attr('transform', `translate(${width / 2}, ${height / 2 + 8})`);

    const startAngle = -Math.PI * 0.78;
    const endAngle = Math.PI * 0.78;
    const totalSpan = endAngle - startAngle;

    const bgArc = d3
      .arc<unknown>()
      .innerRadius(radius - thickness)
      .outerRadius(radius)
      .startAngle(startAngle)
      .endAngle(endAngle)
      .cornerRadius(6);

    g.append('path')
      .attr('d', bgArc({}) || '')
      .attr('fill', '#1E293B');

    const pct = stats.avgPct ?? 0;
    const fillColor =
      stats.avgPct === null
        ? '#475569'
        : pct >= 50
        ? '#10B981'
        : pct >= 20
        ? '#F59E0B'
        : '#EF4444';

    const valueAngle = startAngle + totalSpan * (Math.max(0, Math.min(100, pct)) / 100);
    const valArc = d3
      .arc<unknown>()
      .innerRadius(radius - thickness)
      .outerRadius(radius)
      .startAngle(startAngle)
      .endAngle(valueAngle)
      .cornerRadius(6);

    if (stats.avgPct !== null) {
      g.append('path')
        .attr('d', valArc({}) || '')
        .attr('fill', fillColor);
    }

    // Tick marks around gauge
    const ticks = [0, 25, 50, 75, 100];
    ticks.forEach((t) => {
      const ang = startAngle + totalSpan * (t / 100) - Math.PI / 2;
      const r1 = radius + 4;
      const r2 = radius + 9;
      g.append('line')
        .attr('x1', Math.cos(ang) * r1)
        .attr('y1', Math.sin(ang) * r1)
        .attr('x2', Math.cos(ang) * r2)
        .attr('y2', Math.sin(ang) * r2)
        .attr('stroke', '#475569')
        .attr('stroke-width', 1.5);
    });

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '-0.1em')
      .attr('fill', '#F8FAFC')
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '26px')
      .style('font-weight', '700')
      .text(stats.avgPct !== null ? `${stats.avgPct}%` : 'AC');

    g.append('text')
      .attr('text-anchor', 'middle')
      .attr('dy', '1.6em')
      .attr('fill', '#94A3B8')
      .style('font-family', 'Plus Jakarta Sans, sans-serif')
      .style('font-size', '11px')
      .text(
        stats.avgPct !== null
          ? `${stats.reportingCount} sensor${stats.reportingCount === 1 ? '' : 's'}`
          : 'No battery sensor'
      );
  }, [stats]);

  // Chart 2: D3 Horizontal Precision Bar Chart per Connected Device
  useEffect(() => {
    const svgEl = barsSvgRef.current;
    if (!svgEl) return;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();

    const width = 560;
    const rowHeight = 42;
    const margin = { top: 14, right: 92, bottom: 24, left: 138 };
    const innerHeight = Math.max(120, devices.length * rowHeight);
    const height = innerHeight + margin.top + margin.bottom;

    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const g = svg
      .append('g')
      .attr('transform', `translate(${margin.left}, ${margin.top})`);

    const innerWidth = width - margin.left - margin.right;

    const xScale = d3.scaleLinear().domain([0, 100]).range([0, innerWidth]);

    const yScale = d3
      .scaleBand<string>()
      .domain(devices.map((d) => d.deviceId))
      .range([0, innerHeight])
      .padding(0.32);

    // Gridlines at 0, 25, 50, 75, 100
    [0, 25, 50, 75, 100].forEach((tick) => {
      g.append('line')
        .attr('x1', xScale(tick))
        .attr('x2', xScale(tick))
        .attr('y1', 0)
        .attr('y2', innerHeight)
        .attr('stroke', '#1E293B')
        .attr('stroke-dasharray', tick === 0 ? 'none' : '3,3');

      g.append('text')
        .attr('x', xScale(tick))
        .attr('y', innerHeight + 16)
        .attr('text-anchor', 'middle')
        .attr('fill', '#64748B')
        .style('font-family', 'JetBrains Mono, monospace')
        .style('font-size', '10px')
        .text(`${tick}%`);
    });

    const rows = g
      .selectAll('.device-row')
      .data(devices, (d: unknown) => (d as PairedDevice).deviceId)
      .enter()
      .append('g')
      .attr('class', 'device-row')
      .attr('transform', (d) => `translate(0, ${yScale(d.deviceId) ?? 0})`);

    // Device Label (left)
    rows
      .append('text')
      .attr('x', -10)
      .attr('y', yScale.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('text-anchor', 'end')
      .attr('fill', '#E2E8F0')
      .style('font-family', 'Plus Jakarta Sans, sans-serif')
      .style('font-size', '12px')
      .style('font-weight', '500')
      .text((d) => {
        const tag = d.deviceId === currentDeviceId ? ' (You)' : '';
        const label = `${d.deviceName}${tag}`;
        return label.length > 18 ? `${label.slice(0, 17)}…` : label;
      });

    // Track background
    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', innerWidth)
      .attr('height', yScale.bandwidth())
      .attr('rx', 5)
      .attr('fill', '#0F172A')
      .attr('stroke', '#1E293B')
      .attr('stroke-width', 1);

    // Value Bar
    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('height', yScale.bandwidth())
      .attr('rx', 5)
      .attr('width', (d) =>
        d.batteryLevel !== null ? Math.max(6, xScale(d.batteryLevel * 100)) : innerWidth
      )
      .attr('fill', (d) => {
        if (d.batteryLevel === null) return '#1E293B';
        const pct = d.batteryLevel * 100;
        if (d.charging) return '#06B6D4';
        if (pct >= 50) return '#10B981';
        if (pct >= 20) return '#F59E0B';
        return '#EF4444';
      })
      .attr('opacity', (d) => (d.batteryLevel === null ? 0.55 : 0.92));

    // Right status label
    rows
      .append('text')
      .attr('x', innerWidth + 10)
      .attr('y', yScale.bandwidth() / 2)
      .attr('dy', '0.35em')
      .attr('fill', (d) => {
        if (d.batteryLevel === null) return '#64748B';
        if (d.charging) return '#22D3EE';
        return '#CBD5E1';
      })
      .style('font-family', 'JetBrains Mono, monospace')
      .style('font-size', '11px')
      .text((d) => {
        if (d.batteryLevel === null) return 'AC / N/A';
        const pct = Math.round(d.batteryLevel * 100);
        return d.charging ? `⚡ ${pct}%` : `${pct}%`;
      });

    // Hover Hitbox for Interactive Tooltip
    rows
      .append('rect')
      .attr('x', -margin.left)
      .attr('y', -4)
      .attr('width', width)
      .attr('height', yScale.bandwidth() + 8)
      .attr('fill', 'transparent')
      .style('cursor', 'pointer')
      .on('mouseenter', function (event, d) {
        const containerRect = containerRef.current?.getBoundingClientRect();
        const x = containerRect ? event.clientX - containerRect.left : 0;
        const y = containerRect ? event.clientY - containerRect.top : 0;
        const pctText =
          d.batteryLevel !== null
            ? `${Math.round(d.batteryLevel * 100)}% (${
                d.charging ? 'Charging' : 'On Battery'
              })`
            : 'Battery telemetry unavailable (AC / Browser restricted)';
        setTooltip({
          visible: true,
          x,
          y,
          title: `${d.deviceName} · ${d.deviceType.toUpperCase()}`,
          detail: `${pctText} · Screen ${d.screen}`,
        });
      })
      .on('mousemove', function (event) {
        const containerRect = containerRef.current?.getBoundingClientRect();
        if (!containerRect) return;
        setTooltip((prev) => ({
          ...prev,
          x: event.clientX - containerRect.left,
          y: event.clientY - containerRect.top,
        }));
      })
      .on('mouseleave', () => {
        setTooltip((prev) => ({ ...prev, visible: false }));
      });
  }, [devices, currentDeviceId]);

  return (
    <section
      ref={containerRef}
      className="relative rounded-xl border border-slate-800 bg-[#0B0E17] p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 pb-4">
        <div>
          <h3 className="text-lg font-semibold text-slate-100">
            Battery & Power Telemetry
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Live D3 power distribution across all paired PC, Laptop, Tablet, and Mobile terminals.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-cyan-500" />
            Charging
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500" />
            50–100%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-amber-500" />
            20–49%
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" />
            &lt;20%
          </span>
        </div>
      </div>

      {/* Summary KPI Strip */}
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3">
          <p className="text-[11px] font-medium text-slate-400">Connected</p>
          <p className="mt-1 font-mono text-xl font-semibold text-slate-100">
            {stats.total}
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3">
          <p className="text-[11px] font-medium text-slate-400">Charging Now</p>
          <p className="mt-1 flex items-center gap-1.5 font-mono text-xl font-semibold text-cyan-400">
            <BatteryCharging className="h-4 w-4" />
            {stats.chargingCount}
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3">
          <p className="text-[11px] font-medium text-slate-400">Fleet Average</p>
          <p className="mt-1 font-mono text-xl font-semibold text-amber-400">
            {stats.avgPct !== null ? `${stats.avgPct}%` : 'AC / N/A'}
          </p>
        </div>
        <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3">
          <p className="text-[11px] font-medium text-slate-400">Lowest Terminal</p>
          <p className="mt-1 truncate font-mono text-sm font-semibold text-slate-200">
            {stats.lowestPct !== null
              ? `${stats.lowestName} (${stats.lowestPct}%)`
              : 'N/A'}
          </p>
        </div>
      </div>

      {/* D3 Visualizations */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-12 items-center">
        <div className="lg:col-span-4 flex flex-col items-center justify-center rounded-xl border border-slate-800 bg-[#07090E] p-4">
          <svg ref={gaugeSvgRef} className="w-48 h-44" />
          <div className="mt-1 flex items-center gap-1.5 text-xs text-slate-400">
            <Zap className="h-3.5 w-3.5 text-amber-400" />
            <span>Fleet Charge Average</span>
          </div>
        </div>

        <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#07090E] p-4">
          {devices.length === 0 ? (
            <p className="py-10 text-center text-sm text-slate-500">
              Waiting for device telemetry...
            </p>
          ) : (
            <svg ref={barsSvgRef} className="w-full h-auto" />
          )}
        </div>
      </div>

      {tooltip.visible && (
        <div
          style={{
            left: Math.min(tooltip.x + 12, 520),
            top: Math.max(8, tooltip.y - 44),
          }}
          className="pointer-events-none absolute z-20 rounded-lg border border-slate-700 bg-[#07090E] px-3 py-2 shadow-xl"
        >
          <p className="text-xs font-semibold text-amber-300">{tooltip.title}</p>
          <p className="font-mono text-[11px] text-slate-300">{tooltip.detail}</p>
        </div>
      )}
    </section>
  );
};
