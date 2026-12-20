// ============================================================================
// AnomalyDetection.jsx — Dedicated Explainable Anomaly Analysis Page
// ============================================================================

import React, { useMemo, useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'
import AnomalyAnalysisView from '../components/AnomalyAnalysisView.jsx'
import { formatDuration } from '../utils/tempAnomalyEngine.js'

function badgeClass(sev) {
  if (sev === 'CRITICAL') return 'badge-critical'
  if (sev === 'ABNORMAL') return 'badge-abnormal'
  if (sev === 'WARNING') return 'badge-warning'
  return 'badge-normal'
}

export default function AnomalyDetection() {
  const {
    anomalies,
    currentAnalysis,
    isSandbox,
    acknowledgeAnomaly,
    resolveAnomaly,
  } = useAssetData()

  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [expandedId, setExpandedId] = useState(null)

  const filtered = useMemo(() => {
    return anomalies.filter(a => {
      if (severityFilter !== 'ALL' && a.severity !== severityFilter) return false
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false
      return true
    })
  }, [anomalies, severityFilter, statusFilter])

  const activeCount = anomalies.filter(a => a.status === 'ACTIVE').length

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Explainable Anomaly Analysis
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Investigating simulated Sandbox temperature anomalies (not real hardware data).'
              : 'Active and historical temperature anomalies with possible causes, risks, and corrective actions.'}
          </p>
        </div>
        <span className={`badge ${activeCount > 0 ? 'badge-critical' : 'badge-normal'}`}>
          {activeCount} Active Anomaly Incident(s)
        </span>
      </div>

      {/* Filters */}
      <div className="card card-pad-sm" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          <span className="label-xs" style={{ marginRight: 6 }}>Severity:</span>
          {['ALL', 'CRITICAL', 'ABNORMAL', 'WARNING'].map(sev => (
            <button key={sev} className={`btn-tab${severityFilter === sev ? ' active' : ''}`} onClick={() => setSeverityFilter(sev)}>
              {sev}
            </button>
          ))}
        </div>

        <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
          <span className="label-xs" style={{ marginRight: 6 }}>Status:</span>
          {['ALL', 'ACTIVE', 'RESOLVED'].map(st => (
            <button key={st} className={`btn-tab${statusFilter === st ? ' active' : ''}`} onClick={() => setStatusFilter(st)}>
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* Anomaly Incidents List */}
      <div className="card" style={{ marginBottom: 22 }}>
        <div className="card-pad" style={{ borderBottom: '1px solid var(--border)' }}>
          <h3 className="section-title">Anomaly Incidents ({filtered.length})</h3>
          <p className="section-sub">Click any incident to expand the full 4-section investigation view.</p>
        </div>

        {filtered.length === 0 ? (
          <div className="empty-state">
            <h3>No anomalies match the current filters</h3>
            <p>
              {isSandbox
                ? 'Trigger a Warning, Abnormal, or Critical temperature in Sandbox Mode to inspect an incident.'
                : 'No real hardware temperature anomalies have been recorded yet.'}
            </p>
          </div>
        ) : (
          <div>
            {filtered.map(anom => {
              const isExpanded = expandedId === anom.id || (expandedId === null && anom.status === 'ACTIVE')
              return (
                <div key={anom.id} style={{ borderBottom: '1px solid var(--border)' }}>
                  <div
                    onClick={() => setExpandedId(isExpanded ? '' : anom.id)}
                    style={{
                      padding: '15px 20px',
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 12,
                      flexWrap: 'wrap',
                      background: isExpanded ? 'var(--surface-muted)' : 'var(--surface)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                      <span className={`badge ${badgeClass(anom.severity)}`}>{anom.severity}</span>
                      <span className={`badge ${anom.status === 'ACTIVE' ? 'badge-critical' : 'badge-normal'}`}>{anom.status}</span>
                      <strong className="mono" style={{ fontSize: 15, color: 'var(--navy)' }}>
                        {anom.currentTemperature ?? anom.peakTemperature}°C
                      </strong>
                      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
                        Peak {anom.peakTemperature}°C · {anom.deviationLabel} · Duration {formatDuration(anom.durationSeconds)}
                      </span>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }} onClick={e => e.stopPropagation()}>
                      <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        {new Date(anom.startedAt || anom.timestamp).toLocaleString()}
                      </span>
                      {!anom.acknowledged && (
                        <button className="btn btn-sm" onClick={() => acknowledgeAnomaly(anom.id)}>
                          Acknowledge
                        </button>
                      )}
                      {anom.acknowledged && <span className="badge badge-blue">Ack’d</span>}
                      {anom.status === 'ACTIVE' && (
                        <button className="btn btn-sm btn-primary" onClick={() => resolveAnomaly(anom.id)}>
                          Mark Resolved
                        </button>
                      )}
                      <button className="btn btn-sm" onClick={() => setExpandedId(isExpanded ? '' : anom.id)}>
                        {isExpanded ? 'Hide' : 'Investigate'}
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div style={{ padding: 20, background: 'var(--bg)' }}>
                      <AnomalyAnalysisView analysis={anom.analysis || currentAnalysis} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Live Current Thermal Evaluation (if no active anomaly selected) */}
      {currentAnalysis && activeCount === 0 && (
        <div>
          <h3 className="section-title" style={{ marginBottom: 12 }}>Current Baseline Thermal Evaluation</h3>
          <AnomalyAnalysisView analysis={currentAnalysis} />
        </div>
      )}
    </div>
  )
}
