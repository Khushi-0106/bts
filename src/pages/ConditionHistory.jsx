// ============================================================================
// ConditionHistory.jsx — Timestamped Condition Log with Search, Filter & CSV
// ============================================================================

import React, { useMemo, useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'

function badgeClass(state) {
  if (state === 'CRITICAL') return 'badge-critical'
  if (state === 'ABNORMAL') return 'badge-abnormal'
  if (state === 'WARNING') return 'badge-warning'
  if (state === 'NORMAL') return 'badge-normal'
  return 'badge-neutral'
}

export default function ConditionHistory() {
  const { history, isSandbox, exportCSV, clearRealHistory } = useAssetData()
  const [search, setSearch] = useState('')
  const [stateFilter, setStateFilter] = useState('ALL')

  const filtered = useMemo(() => {
    const rev = [...history].reverse()
    return rev.filter(r => {
      if (stateFilter !== 'ALL' && r.anomalyStatus !== stateFilter) return false
      if (search.trim()) {
        const q = search.toLowerCase()
        const hay = `${r.assetId} ${r.deviceId} ${r.timestamp} ${r.anomalyStatus} ${r.temperature}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [history, search, stateFilter])

  const handleClear = async () => {
    if (!window.confirm('Clear all recorded real hardware telemetry? (Configured thresholds will be preserved.)')) return
    await clearRealHistory()
  }

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Condition History
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Simulated readings recorded in memory during this Sandbox session.'
              : 'Timestamped real sensor observations stored in data/real_sensor_db.json.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn btn-sm btn-primary" onClick={exportCSV} disabled={history.length === 0}>
            Export CSV
          </button>
          {!isSandbox && history.length > 0 && (
            <button className="btn btn-sm btn-danger" onClick={handleClear}>
              Clear History
            </button>
          )}
        </div>
      </div>

      {/* Filter Bar */}
      <div className="card card-pad-sm" style={{ marginBottom: 16, display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
        <input
          className="input"
          style={{ maxWidth: 320 }}
          placeholder="Search timestamp, asset ID, or value..."
          value={search}
          onChange={e => setSearch(e.target.value)}
        />

        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {['ALL', 'NORMAL', 'WARNING', 'ABNORMAL', 'CRITICAL'].map(st => (
            <button key={st} className={`btn-tab${stateFilter === st ? ' active' : ''}`} onClick={() => setStateFilter(st)}>
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Table */}
      <div className="card">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No sensor records found</h3>
            <p>
              {isSandbox
                ? 'Generate readings in Sandbox Mode to populate the simulated log.'
                : 'Connect the ESP32 and DS18B20 to begin logging timestamped hardware readings.'}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Timestamp</th>
                  <th>Asset / Device</th>
                  <th>Temperature</th>
                  <th>Vibration</th>
                  <th>RPM</th>
                  <th>Health</th>
                  <th>State</th>
                  <th>Source</th>
                </tr>
              </thead>
              <tbody>
                {filtered.slice(0, 200).map(r => (
                  <tr key={r.id}>
                    <td className="mono" style={{ fontSize: 12 }}>{new Date(r.timestamp).toLocaleString()}</td>
                    <td>
                      <div style={{ fontWeight: 700, fontSize: 12.5, color: 'var(--navy)' }}>{r.assetId}</div>
                      <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{r.deviceId}</div>
                    </td>
                    <td className="mono" style={{ fontWeight: 700, color: 'var(--navy)' }}>
                      {r.temperature !== null && r.temperature !== undefined ? `${r.temperature.toFixed(1)} °C` : '—'}
                    </td>
                    <td className="mono">{r.vibration !== null && r.vibration !== undefined ? `${r.vibration} g` : '—'}</td>
                    <td className="mono">{r.rpm !== null && r.rpm !== undefined ? `${r.rpm}` : '—'}</td>
                    <td className="mono">{r.healthScore !== null && r.healthScore !== undefined ? `${r.healthScore}%` : '—'}</td>
                    <td>
                      <span className={`badge ${badgeClass(r.anomalyStatus)}`}>{r.anomalyStatus || 'NO_DATA'}</span>
                    </td>
                    <td>
                      <span className={`badge ${r.dataSource === 'SIMULATED' ? 'badge-sandbox' : 'badge-teal'}`} style={{ fontSize: 10 }}>
                        {r.dataSource === 'SIMULATED' ? 'SIMULATED' : 'REAL SENSOR'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}
