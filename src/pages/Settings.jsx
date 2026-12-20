// ============================================================================
// Settings.jsx — Configurable Thresholds, Machine Identity & ESP32 Setup
// ============================================================================

import React, { useEffect, useState } from 'react'
import { useAssetData } from '../context/DataContext.jsx'

export default function Settings() {
  const { settings, updateSettings, localIps, diagnostics } = useAssetData()

  const [form, setForm] = useState(settings)
  const [statusMsg, setStatusMsg] = useState(null)
  const [errors, setErrors] = useState([])
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    setForm(settings)
  }, [settings])

  const handleSave = async (e) => {
    e.preventDefault()
    setStatusMsg(null)
    setErrors([])

    const t = form.temperature
    const localErrors = []
    if (Number(t.warning) <= Number(t.baseline)) localErrors.push('Warning threshold must be higher than baseline temperature.')
    if (Number(t.abnormal) <= Number(t.warning)) localErrors.push('Abnormal threshold must be higher than warning threshold.')
    if (Number(t.critical) <= Number(t.abnormal)) localErrors.push('Critical threshold must be higher than abnormal threshold.')
    if (localErrors.length > 0) {
      setErrors(localErrors)
      return
    }

    setSaving(true)
    const res = await updateSettings({
      ...form,
      temperature: {
        baseline: Number(t.baseline),
        warning: Number(t.warning),
        abnormal: Number(t.abnormal),
        critical: Number(t.critical),
        baselineDeviationWarn: Number(t.baselineDeviationWarn),
        hysteresis: Number(t.hysteresis ?? 1.5),
      },
      monitoringIntervalSec: Number(form.monitoringIntervalSec || 1),
      staleTimeoutSec: Number(form.staleTimeoutSec || 10),
      dataRetentionDays: Number(form.dataRetentionDays || 30),
    })
    setSaving(false)

    if (res.ok) {
      setStatusMsg('Settings saved and applied to live anomaly detection.')
    } else {
      setErrors(res.errors || ['Failed to save settings.'])
    }
  }

  const targetUrl = localIps.length > 0
    ? `http://${localIps[0].address}:5000/api/sensors`
    : 'http://<YOUR_PC_LAN_IP>:5000/api/sensors'

  const samplePayload = JSON.stringify({
    assetId: form.assetId || 'MOTOR-001',
    deviceId: form.deviceId || 'ESP32-001',
    temperature: 36.4,
    rpm: 285,
    cycleCount: 120,
    vibration: null,
    dataSource: 'REAL_SENSOR',
  }, null, 2)

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
            ESP32 Hardware &amp; Threshold Settings
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            Configure machine-specific safe temperature limits, anomaly sensitivity, and ESP32 Wi-Fi setup.
          </p>
        </div>
      </div>

      <form onSubmit={handleSave}>
        {errors.length > 0 && (
          <div className="card card-pad-sm" style={{ marginBottom: 16, background: 'var(--critical-soft)', borderColor: 'var(--critical-border)', color: 'var(--critical)' }}>
            {errors.map((er, i) => <div key={i} style={{ fontSize: 13, fontWeight: 600 }}>• {er}</div>)}
          </div>
        )}

        {statusMsg && (
          <div className="card card-pad-sm" style={{ marginBottom: 16, background: 'var(--green-soft)', borderColor: 'var(--green-border)', color: 'var(--green)', fontSize: 13, fontWeight: 700 }}>
            {statusMsg}
          </div>
        )}

        {/* Machine Identity */}
        <div className="card card-pad" style={{ marginBottom: 18 }}>
          <h3 className="section-title" style={{ marginBottom: 12 }}>Machine Identity &amp; Monitoring</h3>
          <div className="grid grid-3" style={{ gap: 14 }}>
            <div>
              <label className="label-xs">Machine Name</label>
              <input className="input" style={{ marginTop: 4 }} value={form.machineName} onChange={e => setForm({ ...form, machineName: e.target.value })} />
            </div>
            <div>
              <label className="label-xs">Asset ID</label>
              <input className="input mono" style={{ marginTop: 4 }} value={form.assetId} onChange={e => setForm({ ...form, assetId: e.target.value })} />
            </div>
            <div>
              <label className="label-xs">ESP32 Device ID</label>
              <input className="input mono" style={{ marginTop: 4 }} value={form.deviceId} onChange={e => setForm({ ...form, deviceId: e.target.value })} />
            </div>
            <div>
              <label className="label-xs">ESP32 IP Address (optional)</label>
              <input className="input mono" style={{ marginTop: 4 }} value={form.esp32Ip || ''} onChange={e => setForm({ ...form, esp32Ip: e.target.value })} placeholder="e.g., 192.168.1.42" />
            </div>
            <div>
              <label className="label-xs">Anomaly Sensitivity</label>
              <select className="select" style={{ marginTop: 4 }} value={form.sensitivity} onChange={e => setForm({ ...form, sensitivity: e.target.value })}>
                <option value="low">Low (+2°C tolerance)</option>
                <option value="normal">Normal (Exact thresholds)</option>
                <option value="high">High (-2°C early warning)</option>
              </select>
            </div>
            <div>
              <label className="label-xs">Stale Disconnect Timeout (sec)</label>
              <input className="input mono" type="number" min={5} max={120} style={{ marginTop: 4 }} value={form.staleTimeoutSec || 10} onChange={e => setForm({ ...form, staleTimeoutSec: e.target.value })} />
            </div>
          </div>
        </div>

        {/* Temperature Thresholds */}
        <div className="card card-pad" style={{ marginBottom: 18 }}>
          <h3 className="section-title">Temperature Operating Limits (°C)</h3>
          <p className="section-sub">Configure safe operating limits specific to your motor. Values must satisfy Baseline &lt; Warning &lt; Abnormal &lt; Critical.</p>

          <div className="grid grid-3" style={{ gap: 14 }}>
            <div>
              <label className="label-xs">Normal Baseline (°C)</label>
              <input className="input mono" type="number" step="0.5" style={{ marginTop: 4 }} value={form.temperature.baseline}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, baseline: e.target.value } })} />
            </div>
            <div>
              <label className="label-xs" style={{ color: '#9E621A' }}>Warning Threshold (°C)</label>
              <input className="input mono" type="number" step="0.5" style={{ marginTop: 4 }} value={form.temperature.warning}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, warning: e.target.value } })} />
            </div>
            <div>
              <label className="label-xs" style={{ color: 'var(--abnormal)' }}>Abnormal Threshold (°C)</label>
              <input className="input mono" type="number" step="0.5" style={{ marginTop: 4 }} value={form.temperature.abnormal}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, abnormal: e.target.value } })} />
            </div>
            <div>
              <label className="label-xs" style={{ color: 'var(--critical)' }}>Critical Safety Limit (°C)</label>
              <input className="input mono" type="number" step="0.5" style={{ marginTop: 4 }} value={form.temperature.critical}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, critical: e.target.value } })} />
            </div>
            <div>
              <label className="label-xs">Baseline Rise Warning (+°C)</label>
              <input className="input mono" type="number" step="0.5" style={{ marginTop: 4 }} value={form.temperature.baselineDeviationWarn}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, baselineDeviationWarn: e.target.value } })} />
            </div>
            <div>
              <label className="label-xs">Recovery Hysteresis (°C)</label>
              <input className="input mono" type="number" step="0.5" min={0.5} max={10} style={{ marginTop: 4 }} value={form.temperature.hysteresis ?? 1.5}
                onChange={e => setForm({ ...form, temperature: { ...form.temperature, hysteresis: e.target.value } })} />
            </div>
          </div>

          <div style={{ marginTop: 18 }}>
            <button className="btn btn-primary" type="submit" disabled={saving}>
              {saving ? 'Saving...' : 'Save Configuration'}
            </button>
          </div>
        </div>
      </form>

      {/* ESP32 Connection Guide */}
      <div className="card card-pad">
        <h3 className="section-title">ESP32 Wi-Fi Connection Guide</h3>
        <p className="section-sub">Update <code className="mono">firmware/MechSight_ESP32/MechSight_ESP32.ino</code> with your Wi-Fi credentials and target URL below:</p>

        <div className="grid grid-2" style={{ gap: 16 }}>
          <div>
            <div className="label-xs" style={{ marginBottom: 6 }}>Target Ingestion Endpoint</div>
            <div className="code-block">POST {targetUrl}</div>

            <div className="label-xs" style={{ margin: '14px 0 6px' }}>Hardware Pinout</div>
            <div className="code-block">
{`DS18B20 Temperature : GPIO 4 (4.7kΩ pull-up to 3.3V)
IR Optical RPM      : GPIO 18 (Interrupt FALLING)
MPU6050 Vibration   : SDA -> GPIO 21 | SCL -> GPIO 22
Packet Stats        : Received ${diagnostics?.stats?.totalPacketsReceived ?? 0} | Accepted ${diagnostics?.stats?.totalPacketsAccepted ?? 0} | Rejected ${diagnostics?.stats?.totalPacketsRejected ?? 0}`}
            </div>
          </div>

          <div>
            <div className="label-xs" style={{ marginBottom: 6 }}>Expected JSON Payload</div>
            <div className="code-block">{samplePayload}</div>
          </div>
        </div>
      </div>
    </div>
  )
}
