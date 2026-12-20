// ============================================================================
// MachineTimelinePage.jsx — Chronological Operational Audit Trail
// ============================================================================

import React, { useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'

function colorForSeverity(sev) {
  if (sev === 'CRITICAL') return 'var(--critical)'
  if (sev === 'ABNORMAL') return 'var(--abnormal)'
  if (sev === 'WARNING') return 'var(--warning)'
  if (sev === 'NORMAL') return 'var(--green)'
  return 'var(--blue)'
}

export default function MachineTimelinePage() {
  const { events, isSandbox } = useAssetData()
  const [typeFilter, setTypeFilter] = useState('ALL')

  const filtered = events.filter(e => typeFilter === 'ALL' || e.type === typeFilter)

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Machine Timeline
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Simulated timeline events for the active Sandbox session.'
              : 'Hardware connections, threshold breaches, escalations, recoveries, and maintenance logs.'}
          </p>
        </div>
      </div>

      <div className="card card-pad-sm" style={{ marginBottom: 16, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
        {['ALL', 'HARDWARE_CONNECTED', 'HARDWARE_DISCONNECTED', 'ANOMALY_DETECTED', 'ANOMALY_ESCALATED', 'RECOVERY', 'MAINTENANCE', 'SETTINGS_UPDATED'].map(t => (
          <button key={t} className={`btn-tab${typeFilter === t ? ' active' : ''}`} onClick={() => setTypeFilter(t)}>
            {t.replace(/_/g, ' ')}
          </button>
        ))}
      </div>

      <div className="card card-pad">
        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No timeline events recorded</h3>
            <p>Events appear automatically when hardware connects/disconnects, anomalies trigger, or temperature recovers.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {filtered.map(evt => (
              <div
                key={evt.id}
                style={{
                  padding: '12px 16px',
                  borderLeft: `4px solid ${colorForSeverity(evt.severity)}`,
                  background: 'var(--surface-muted)',
                  borderRadius: '0 8px 8px 0',
                  borderTop: '1px solid var(--border)',
                  borderRight: '1px solid var(--border)',
                  borderBottom: '1px solid var(--border)',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <strong style={{ fontSize: 13.5, color: 'var(--navy)' }}>{evt.title}</strong>
                    <span className="badge badge-neutral" style={{ fontSize: 10 }}>{evt.type?.replace(/_/g, ' ')}</span>
                  </div>
                  <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                    {new Date(evt.timestamp).toLocaleString()}
                  </span>
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 4 }}>{evt.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
