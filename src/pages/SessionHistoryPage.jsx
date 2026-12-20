// ============================================================================
// SessionHistoryPage.jsx — Discrete Machine Operating Sessions
// ============================================================================

import React from 'react'
import { useAssetData } from '../context/DataContext.jsx'
import { formatDuration } from '../utils/tempAnomalyEngine.js'

export default function SessionHistoryPage() {
  const { sessions, isSandbox } = useAssetData()

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Session History
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Discrete session logs are recorded for Real Hardware sessions only.'
              : 'Operating runs grouped by hardware telemetry activity with min/avg/max temperatures and anomaly counts.'}
          </p>
        </div>
      </div>

      <div className="card">
        {sessions.length === 0 ? (
          <div className="empty-state">
            <h3>{isSandbox ? 'Sandbox sessions are not persisted' : 'No hardware sessions recorded yet'}</h3>
            <p>
              {isSandbox
                ? 'Switch back to Real Hardware mode to inspect genuine ESP32 operating sessions.'
                : 'Sessions automatically start when ESP32 begins transmitting readings to POST /api/sensors.'}
            </p>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Session ID</th>
                  <th>Status</th>
                  <th>Start Time</th>
                  <th>Duration</th>
                  <th>Min / Avg / Max Temp</th>
                  <th>Anomalies</th>
                  <th>Final State</th>
                </tr>
              </thead>
              <tbody>
                {sessions.map(s => (
                  <tr key={s.id}>
                    <td className="mono" style={{ fontWeight: 700, color: 'var(--navy)' }}>{s.id}</td>
                    <td>
                      <span className={`badge ${s.status === 'ACTIVE' ? 'badge-teal' : 'badge-neutral'}`}>{s.status}</span>
                    </td>
                    <td className="mono" style={{ fontSize: 12 }}>{new Date(s.startTime).toLocaleString()}</td>
                    <td className="mono">{formatDuration(s.totalRuntime)}</td>
                    <td className="mono">
                      {s.minConditions?.temperature ?? '—'} / {s.avgConditions?.temperature ?? '—'} / {s.maxConditions?.temperature ?? '—'} °C
                    </td>
                    <td className="mono" style={{ fontWeight: 700, color: (s.anomaliesCount || 0) > 0 ? 'var(--critical)' : 'var(--navy)' }}>
                      {s.anomaliesCount || 0}
                    </td>
                    <td>
                      <span className={`badge ${s.finalMachineState === 'CRITICAL' ? 'badge-critical' : s.finalMachineState === 'ABNORMAL' ? 'badge-abnormal' : s.finalMachineState === 'WARNING' ? 'badge-warning' : 'badge-normal'}`}>
                        {s.finalMachineState || 'NORMAL'}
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
