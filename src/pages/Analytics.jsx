// ============================================================================
// Analytics.jsx — Temperature Analytics & Statistical Summary
// ============================================================================

import React, { useMemo, useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'
import TemperatureChart from '../components/TemperatureChart.jsx'
import { isValidTemperature } from '../utils/tempAnomalyEngine.js'

const RANGES = ['Live', '1H', '6H', '24H', '7D', 'ALL']

export default function Analytics() {
  const { history, anomalies, tempClassification, isSandbox } = useAssetData()
  const [range, setRange] = useState('24H')

  const scopedRecords = useMemo(() => {
    const now = Date.now()
    if (range === 'Live') return history.slice(-60)
    if (range === '1H') return history.filter(r => new Date(r.timestamp).getTime() >= now - 3600 * 1000)
    if (range === '6H') return history.filter(r => new Date(r.timestamp).getTime() >= now - 6 * 3600 * 1000)
    if (range === '24H') return history.filter(r => new Date(r.timestamp).getTime() >= now - 24 * 3600 * 1000)
    if (range === '7D') return history.filter(r => new Date(r.timestamp).getTime() >= now - 7 * 24 * 3600 * 1000)
    return history
  }, [history, range])

  const stats = useMemo(() => {
    const temps = scopedRecords.map(r => r.temperature).filter(isValidTemperature)
    const warnCount = scopedRecords.filter(r => r.anomalyStatus === 'WARNING').length
    const abnCount = scopedRecords.filter(r => r.anomalyStatus === 'ABNORMAL').length
    const critCount = scopedRecords.filter(r => r.anomalyStatus === 'CRITICAL').length
    return {
      min: temps.length ? Math.min(...temps).toFixed(1) : '—',
      max: temps.length ? Math.max(...temps).toFixed(1) : '—',
      avg: temps.length ? (temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) : '—',
      total: scopedRecords.length,
      abnormalReadings: warnCount + abnCount + critCount,
      warnCount,
      abnCount,
      critCount,
    }
  }, [scopedRecords])

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Temperature Analytics
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Statistical analysis of simulated Sandbox temperature data.'
              : 'Historical envelope statistics and anomaly frequency from real DS18B20 telemetry.'}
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

      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="metric-tile">
          <span className="label-xs">Minimum Temp</span>
          <div className="metric-tile-val">{stats.min === '—' ? '—' : `${stats.min} °C`}</div>
          <div className="metric-tile-foot">Window: {range}</div>
        </div>
        <div className="metric-tile">
          <span className="label-xs">Average Temp</span>
          <div className="metric-tile-val">{stats.avg === '—' ? '—' : `${stats.avg} °C`}</div>
          <div className="metric-tile-foot">Baseline: {tempClassification.effectiveThresholds.baseline} °C</div>
        </div>
        <div className="metric-tile">
          <span className="label-xs">Maximum Temp</span>
          <div className="metric-tile-val" style={{ color: stats.max !== '—' && Number(stats.max) >= tempClassification.effectiveThresholds.critical ? 'var(--critical)' : 'var(--navy)' }}>
            {stats.max === '—' ? '—' : `${stats.max} °C`}
          </div>
          <div className="metric-tile-foot">Critical limit: {tempClassification.effectiveThresholds.critical} °C</div>
        </div>
        <div className="metric-tile">
          <span className="label-xs">Abnormal Readings</span>
          <div className="metric-tile-val" style={{ color: stats.abnormalReadings > 0 ? 'var(--abnormal)' : 'var(--navy)' }}>
            {stats.abnormalReadings}
          </div>
          <div className="metric-tile-foot">{anomalies.length} grouped incident(s)</div>
        </div>
      </div>

      <div className="card card-pad" style={{ marginBottom: 18 }}>
        <TemperatureChart
          records={scopedRecords}
          thresholds={tempClassification.effectiveThresholds}
          isSandbox={isSandbox}
          height={340}
          defaultRange={range === 'ALL' ? '7D' : range}
        />
      </div>

      <div className="card card-pad">
        <h3 className="section-title" style={{ marginBottom: 12 }}>Severity Breakdown ({range})</h3>
        <div className="grid grid-3">
          <div style={{ padding: '14px 16px', borderRadius: 8, background: 'var(--warning-soft)', border: '1px solid var(--warning-border)' }}>
            <div className="label-xs" style={{ color: '#9E621A' }}>Warning Readings</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 700, color: '#9E621A', marginTop: 4 }}>{stats.warnCount}</div>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: 8, background: 'var(--abnormal-soft)', border: '1px solid var(--abnormal-border)' }}>
            <div className="label-xs" style={{ color: 'var(--abnormal)' }}>Abnormal Readings</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 700, color: 'var(--abnormal)', marginTop: 4 }}>{stats.abnCount}</div>
          </div>
          <div style={{ padding: '14px 16px', borderRadius: 8, background: 'var(--critical-soft)', border: '1px solid var(--critical-border)' }}>
            <div className="label-xs" style={{ color: 'var(--critical)' }}>Critical Readings</div>
            <div className="mono" style={{ fontSize: 26, fontWeight: 700, color: 'var(--critical)', marginTop: 4 }}>{stats.critCount}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
