// ============================================================================
// Maintenance.jsx — Actionable Inspection & Maintenance Tracker
// ============================================================================

import React, { useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'

function statusBadge(status) {
  if (status === 'Completed') return 'badge-normal'
  if (status === 'In Progress') return 'badge-blue'
  return 'badge-warning'
}

export default function Maintenance() {
  const { maintenance, setMaintenanceStatus, addMaintenanceTask, isSandbox } = useAssetData()
  const [title, setTitle] = useState('')
  const [suggested, setSuggested] = useState('')
  const [priority, setPriority] = useState('MEDIUM')
  const [showAdd, setShowAdd] = useState(false)

  const handleAdd = async (e) => {
    e.preventDefault()
    if (!title.trim()) return
    await addMaintenanceTask({ title: title.trim(), suggestedInspection: suggested.trim(), priority })
    setTitle('')
    setSuggested('')
    setShowAdd(false)
  }

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            Maintenance &amp; Inspections
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Simulated inspection items for Sandbox Mode (isolated from real maintenance logs).'
              : 'Suggested inspections and corrective actions linked to detected temperature anomalies.'}
          </p>
        </div>

        <button className="btn btn-sm btn-primary" onClick={() => setShowAdd(v => !v)}>
          {showAdd ? 'Cancel' : '+ Add Inspection'}
        </button>
      </div>

      {showAdd && (
        <form className="card card-pad" onSubmit={handleAdd} style={{ marginBottom: 16 }}>
          <h3 className="section-title" style={{ marginBottom: 12 }}>New Inspection Task</h3>
          <div className="grid grid-3" style={{ gap: 12, marginBottom: 12 }}>
            <div>
              <label className="label-xs">Task Title</label>
              <input className="input" style={{ marginTop: 4 }} required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g., Clean motor cooling vents" />
            </div>
            <div>
              <label className="label-xs">Suggested Check</label>
              <input className="input" style={{ marginTop: 4 }} value={suggested} onChange={e => setSuggested(e.target.value)} placeholder="Inspect airflow, terminals, or shaft" />
            </div>
            <div>
              <label className="label-xs">Priority</label>
              <select className="select" style={{ marginTop: 4 }} value={priority} onChange={e => setPriority(e.target.value)}>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="CRITICAL">Critical</option>
              </select>
            </div>
          </div>
          <button className="btn btn-navy btn-sm" type="submit">Save Inspection Task</button>
        </form>
      )}

      <div className="card card-pad">
        {maintenance.length === 0 ? (
          <div className="empty-state">
            <h3>No maintenance items queued</h3>
            <p>Inspection tasks are automatically suggested whenever a temperature anomaly occurs, or you can add one manually above.</p>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {maintenance.map(item => (
              <div key={item.id} style={{ padding: '14px 16px', background: 'var(--surface-muted)', border: '1px solid var(--border)', borderRadius: 10 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 4 }}>
                      <span className={`badge ${item.priority === 'CRITICAL' ? 'badge-critical' : item.priority === 'HIGH' ? 'badge-abnormal' : 'badge-neutral'}`} style={{ fontSize: 10 }}>
                        {item.priority}
                      </span>
                      <span className={`badge ${statusBadge(item.status)}`} style={{ fontSize: 10 }}>
                        {item.status}
                      </span>
                      <strong style={{ fontSize: 14, color: 'var(--navy)' }}>{item.title}</strong>
                    </div>
                    {item.summary && <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: '4px 0' }}>{item.summary}</p>}
                    <div style={{ fontSize: 12.5, color: 'var(--text)' }}>
                      <strong>Suggested inspection:</strong> {item.suggestedInspection}
                    </div>
                    <div className="mono" style={{ fontSize: 11, color: 'var(--text-faint)', marginTop: 6 }}>
                      Created {new Date(item.createdAt).toLocaleString()} · Updated {new Date(item.updatedAt || item.createdAt).toLocaleString()}
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {['Pending', 'In Progress', 'Completed'].map(st => (
                      <button
                        key={st}
                        className={`btn btn-sm${item.status === st ? ' btn-primary' : ''}`}
                        onClick={() => setMaintenanceStatus(item.id, st)}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div style={{ marginTop: 14, fontSize: 12, color: 'var(--text-muted)' }}>
        Note: Maintenance recommendations linked to temperature anomalies are advisory inspection prompts, not confirmed mechanical fault diagnoses.
      </div>
    </div>
  )
}
