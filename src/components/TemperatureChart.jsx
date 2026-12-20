// ============================================================================
// TemperatureChart.jsx — Real-Time Threshold-Annotated Temperature Graph
// ============================================================================

import React, { useMemo, useState } from 'react'
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ReferenceLine,
} from 'recharts'
import { isValidTemperature } from '../utils/tempAnomalyEngine.js'

const RANGES = ['Live', '1H', '6H', '24H', '7D']

function CustomTooltip({ active, payload, label, thresholds }) {
  if (!active || !payload || !payload.length) return null
  const pt = payload[0].payload
  const temp = pt.temperature
  let sev = 'NORMAL'
  let color = '#1E8A5E'
  if (temp >= thresholds.critical) { sev = 'CRITICAL'; color = '#D94B50' }
  else if (temp >= thresholds.abnormal) { sev = 'ABNORMAL'; color = '#C86428' }
  else if (temp >= thresholds.warning) { sev = 'WARNING'; color = '#D58A32' }

  return (
    <div style={{
      background: '#FFFFFF',
      border: '1px solid #CBD5E1',
      borderRadius: 8,
      padding: '10px 12px',
      boxShadow: '0 6px 18px rgba(25,50,77,0.1)',
      fontSize: 12,
    }}>
      <div className="mono" style={{ color: '#718096', fontSize: 11, marginBottom: 4 }}>
        {new Date(pt.timestamp).toLocaleString()}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <span className="mono" style={{ fontSize: 18, fontWeight: 700, color: '#19324D' }}>
          {temp.toFixed(1)} °C
        </span>
        <span style={{ fontSize: 10.5, fontWeight: 700, color }}>{sev}</span>
      </div>
      <div style={{ marginTop: 4, color: '#5A6B7D', fontSize: 11 }}>
        Source: <strong>{pt.dataSource === 'SIMULATED' ? 'SIMULATED' : 'REAL SENSOR'}</strong>
        {pt.rpm !== null && pt.rpm !== undefined ? ` · ${pt.rpm} RPM` : ''}
        {pt.vibration !== null && pt.vibration !== undefined ? ` · ${pt.vibration} g` : ''}
      </div>
    </div>
  )
}

export default function TemperatureChart({ records = [], thresholds, isSandbox = false, height = 270, defaultRange = 'Live' }) {
  const [range, setRange] = useState(defaultRange)

  const chartData = useMemo(() => {
    const valid = records.filter(r => isValidTemperature(r.temperature))
    const now = Date.now()
    let filtered = valid
    if (range === 'Live') filtered = valid.slice(-60)
    else if (range === '1H') filtered = valid.filter(r => new Date(r.timestamp).getTime() >= now - 3600 * 1000)
    else if (range === '6H') filtered = valid.filter(r => new Date(r.timestamp).getTime() >= now - 6 * 3600 * 1000)
    else if (range === '24H') filtered = valid.filter(r => new Date(r.timestamp).getTime() >= now - 24 * 3600 * 1000)
    else if (range === '7D') filtered = valid.filter(r => new Date(r.timestamp).getTime() >= now - 7 * 24 * 3600 * 1000)

    return filtered.map(r => ({
      ...r,
      label: new Date(r.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    }))
  }, [records, range])

  const yDomain = useMemo(() => {
    const maxData = chartData.length ? Math.max(...chartData.map(d => d.temperature)) : thresholds.baseline
    const minData = chartData.length ? Math.min(...chartData.map(d => d.temperature)) : thresholds.baseline
    const low = Math.floor(Math.min(minData, thresholds.baseline) - 5)
    const high = Math.ceil(Math.max(maxData, thresholds.critical) + 5)
    return [Math.max(0, low), high]
  }, [chartData, thresholds])

  const strokeColor = isSandbox ? '#5B5FC7' : '#168C89'

  return (
    <div>
      <div className="section-header" style={{ marginBottom: 10 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <h3 className="section-title">Temperature Trend</h3>
            <span className={`badge ${isSandbox ? 'badge-sandbox' : 'badge-teal'}`} style={{ fontSize: 10 }}>
              {isSandbox ? 'SIMULATED' : 'DS18B20 REAL'}
            </span>
          </div>
          <p className="section-sub">
            Reference lines show baseline ({thresholds.baseline}°C), warning ({thresholds.warning}°C), abnormal ({thresholds.abnormal}°C), and critical ({thresholds.critical}°C).
          </p>
        </div>

        <div className="range-pills">
          {RANGES.map(r => (
            <button key={r} className={range === r ? 'active' : ''} onClick={() => setRange(r)}>
              {r}
            </button>
          ))}
        </div>
      </div>

      {chartData.length === 0 ? (
        <div className="empty-state" style={{ height, display: 'flex', flexDirection: 'column', justifyContent: 'center', background: 'var(--surface-muted)', borderRadius: 8, border: '1px dashed var(--border-strong)' }}>
          <h3>No temperature readings in this window</h3>
          <p>
            {isSandbox
              ? 'Use the Sandbox temperature controls to generate simulated readings.'
              : 'Waiting for valid DS18B20 telemetry packets from ESP32 at POST /api/sensors.'}
          </p>
        </div>
      ) : (
        <div style={{ width: '100%', height }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={chartData} margin={{ top: 10, right: 20, left: -12, bottom: 0 }}>
              <defs>
                <linearGradient id={isSandbox ? 'tempGradSim' : 'tempGradReal'} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor={strokeColor} stopOpacity={0.22} />
                  <stop offset="95%" stopColor={strokeColor} stopOpacity={0.01} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#E3E9EF" vertical={false} />
              <XAxis
                dataKey="label"
                tick={{ fontSize: 11, fill: '#718096' }}
                axisLine={{ stroke: '#E3E9EF' }}
                tickLine={false}
                minTickGap={28}
              />
              <YAxis
                domain={yDomain}
                unit="°C"
                tick={{ fontSize: 11, fill: '#718096' }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTooltip thresholds={thresholds} />} />

              <ReferenceLine y={thresholds.warning} stroke="#D58A32" strokeDasharray="4 4" label={{ value: `Warn ${thresholds.warning}°`, position: 'insideTopRight', fill: '#9E621A', fontSize: 10, fontWeight: 700 }} />
              <ReferenceLine y={thresholds.abnormal} stroke="#C86428" strokeDasharray="4 4" label={{ value: `Abn ${thresholds.abnormal}°`, position: 'insideTopRight', fill: '#C86428', fontSize: 10, fontWeight: 700 }} />
              <ReferenceLine y={thresholds.critical} stroke="#D94B50" strokeDasharray="3 3" strokeWidth={1.5} label={{ value: `Crit ${thresholds.critical}°`, position: 'insideTopRight', fill: '#D94B50', fontSize: 10, fontWeight: 700 }} />

              <Area
                type="monotone"
                dataKey="temperature"
                stroke={strokeColor}
                strokeWidth={2.2}
                fillOpacity={1}
                fill={`url(#${isSandbox ? 'tempGradSim' : 'tempGradReal'})`}
                isAnimationActive={false}
                dot={chartData.length <= 25 ? { r: 3, fill: strokeColor, strokeWidth: 0 } : false}
                activeDot={{ r: 5, fill: '#19324D', stroke: '#FFFFFF', strokeWidth: 2 }}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      )}
    </div>
  )
}
