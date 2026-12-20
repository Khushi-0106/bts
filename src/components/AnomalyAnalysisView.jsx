// ============================================================================
// AnomalyAnalysisView.jsx — Explainable 4-Section Anomaly Investigation Panel
// ============================================================================
// Clearly separates:
//   A. Observed Facts (Detected Problem)
//   B. Possible Root Causes (Explicitly NOT confirmed diagnoses)
//   C. Potential Consequences if Left Unattended
//   D. Recommended Corrective Actions (Immediate Safety vs Routine Maintenance)
// ============================================================================

import React from 'react'
import { formatDuration } from '../utils/tempAnomalyEngine.js'

function severityBadgeClass(sev) {
  if (sev === 'CRITICAL') return 'badge-critical'
  if (sev === 'ABNORMAL') return 'badge-abnormal'
  if (sev === 'WARNING') return 'badge-warning'
  return 'badge-normal'
}

export default function AnomalyAnalysisView({ analysis }) {
  if (!analysis) {
    return (
      <div className="empty-state">
        <h3>No anomaly analysis available</h3>
        <p>Connect hardware or open Sandbox Mode to generate explainable temperature analysis.</p>
      </div>
    )
  }

  const { detectedProblem, sensorCorrelation, possibleCauses, potentialConsequences, recommendedActions, disclaimer } = analysis

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* A. OBSERVED FACTS — DETECTED PROBLEM */}
      <div className="card card-pad">
        <div className="section-header">
          <div>
            <span className="label-xs">A · Observed Facts</span>
            <h3 className="section-title" style={{ marginTop: 2 }}>{detectedProblem.headline}</h3>
          </div>
          <span className={`badge ${severityBadgeClass(detectedProblem.severity)}`}>
            <span className="badge-dot" /> {detectedProblem.severity}
          </span>
        </div>

        <p style={{ fontSize: 13.5, color: 'var(--text)', margin: '0 0 14px' }}>{detectedProblem.summary}</p>

        <div className="grid grid-4" style={{ gap: 12 }}>
          <div style={{ background: 'var(--surface-muted)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border)' }}>
            <div className="label-xs">Current Temp</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--navy)', marginTop: 2 }}>
              {detectedProblem.currentTemperature} °C
            </div>
          </div>
          <div style={{ background: 'var(--surface-muted)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border)' }}>
            <div className="label-xs">Normal Baseline</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 600, color: 'var(--text-secondary)', marginTop: 2 }}>
              {detectedProblem.baselineTemperature} °C
            </div>
          </div>
          <div style={{ background: 'var(--surface-muted)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border)' }}>
            <div className="label-xs">Deviation</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 700, color: detectedProblem.deviation > 0 ? 'var(--critical)' : 'var(--green)', marginTop: 2 }}>
              {detectedProblem.deviationLabel}
            </div>
          </div>
          <div style={{ background: 'var(--surface-muted)', padding: '12px 14px', borderRadius: 8, border: '1px solid var(--border)' }}>
            <div className="label-xs">Duration</div>
            <div className="mono" style={{ fontSize: 22, fontWeight: 600, color: 'var(--navy)', marginTop: 2 }}>
              {formatDuration(detectedProblem.durationSeconds)}
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, marginTop: 14, fontSize: 12.5, color: 'var(--text-secondary)' }}>
          <span>Warning limit: <strong className="mono">{detectedProblem.warningThreshold}°C</strong></span>
          <span>Abnormal limit: <strong className="mono">{detectedProblem.abnormalThreshold}°C</strong></span>
          <span>Critical limit: <strong className="mono">{detectedProblem.criticalThreshold}°C</strong></span>
          <span>Peak temp: <strong className="mono">{detectedProblem.peakTemperature}°C</strong></span>
          <span>Detected: <strong className="mono">{new Date(detectedProblem.detectedAt).toLocaleString()}</strong></span>
        </div>

        {sensorCorrelation && (
          <div style={{ marginTop: 14, padding: '12px 14px', borderRadius: 8, background: 'var(--blue-soft)', border: '1px solid #C7D9EF' }}>
            <div className="label-xs" style={{ color: 'var(--blue)' }}>Sensor Correlation Evidence</div>
            <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--navy)', marginTop: 3 }}>{sensorCorrelation.headline}</div>
            <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
              Measured channels: <strong>{sensorCorrelation.measuredChannels.join(', ')}</strong>
              {sensorCorrelation.missingChannels.length > 0 && (
                <span> · Not connected: {sensorCorrelation.missingChannels.join(', ')}</span>
              )}
            </div>
          </div>
        )}
      </div>

      {/* B. POSSIBLE ROOT CAUSES */}
      <div className="card card-pad">
        <div className="section-header">
          <div>
            <span className="label-xs">B · Possible Causes (Not Confirmed Diagnoses)</span>
            <h3 className="section-title" style={{ marginTop: 2 }}>Possible Reasons for Temperature Increase</h3>
          </div>
          <span className="badge badge-blue">Physical Verification Required</span>
        </div>

        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', background: 'var(--surface-muted)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', marginBottom: 14 }}>
          {disclaimer}
        </div>

        <div className="grid grid-2" style={{ gap: 12 }}>
          {possibleCauses.map((cause, idx) => (
            <div key={cause.id} className="cause-card">
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginBottom: 6 }}>
                <strong style={{ fontSize: 13.5, color: 'var(--navy)' }}>{idx + 1}. {cause.name}</strong>
                <span className={`badge ${cause.relevance === 'HIGH' ? 'badge-warning' : 'badge-neutral'}`} style={{ fontSize: 10 }}>
                  {cause.relevance}
                </span>
              </div>
              <p style={{ fontSize: 12.5, color: 'var(--text)', margin: '0 0 6px' }}>{cause.explanation}</p>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                <strong>Why temp rises:</strong> {cause.whyTempRises}
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginBottom: 4 }}>
                <strong>Inspection:</strong> {cause.inspectionMethod}
              </div>
              <div style={{ fontSize: 11.5, color: cause.evidenceStatus === 'SUPPORTED_BY_SENSOR' ? 'var(--abnormal)' : 'var(--text-muted)', marginTop: 6, paddingTop: 6, borderTop: '1px dashed var(--border)' }}>
                <strong>Sensor evidence:</strong> {cause.evidenceNote}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* C. POTENTIAL CONSEQUENCES */}
      <div className="card card-pad">
        <div className="section-header">
          <div>
            <span className="label-xs">C · Potential Risks</span>
            <h3 className="section-title" style={{ marginTop: 2 }}>Potential Consequences if Left Unattended</h3>
          </div>
        </div>
        <div className="grid grid-2" style={{ gap: 10 }}>
          {potentialConsequences.map(item => (
            <div key={item.id} style={{ display: 'flex', gap: 10, padding: '11px 13px', background: 'var(--surface-muted)', border: '1px solid var(--border)', borderRadius: 8 }}>
              <span className={`badge ${item.severity === 'CRITICAL' ? 'badge-critical' : item.severity === 'HIGH' ? 'badge-abnormal' : 'badge-neutral'}`} style={{ height: 'fit-content', fontSize: 10 }}>
                {item.severity}
              </span>
              <div>
                <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>{item.title}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{item.detail}</div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* D. RECOMMENDED CORRECTIVE ACTIONS */}
      <div className="card card-pad">
        <div className="section-header">
          <div>
            <span className="label-xs">D · Recommended Actions</span>
            <h3 className="section-title" style={{ marginTop: 2 }}>Corrective &amp; Preventive Actions</h3>
          </div>
        </div>

        <div className="grid grid-2" style={{ gap: 16 }}>
          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--critical)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Immediate Safety Actions
            </div>
            {recommendedActions.immediateSafety.length === 0 ? (
              <div style={{ fontSize: 12.5, color: 'var(--text-muted)', padding: '12px 14px', background: 'var(--green-soft)', borderRadius: 8, border: '1px solid var(--green-border)' }}>
                No immediate shutdown or emergency action required while temperature stays within safe limits.
              </div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
                {recommendedActions.immediateSafety.map((a, i) => (
                  <li key={i} style={{ fontSize: 13, color: 'var(--text)' }}>
                    {a.action}
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--teal-dark)', marginBottom: 8, textTransform: 'uppercase', letterSpacing: '0.04em' }}>
              Routine Maintenance Recommendations
            </div>
            <ul style={{ margin: 0, paddingLeft: 18, display: 'flex', flexDirection: 'column', gap: 8 }}>
              {recommendedActions.routineMaintenance.map((a, i) => (
                <li key={i} style={{ fontSize: 13, color: 'var(--text)' }}>
                  {a.action}
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </div>
  )
}
