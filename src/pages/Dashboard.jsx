// ============================================================================
// Dashboard.jsx — MechSight Temperature-First Real-Time Monitoring Dashboard
// ============================================================================

import React from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAssetData } from '../context/DataContext.jsx'
import TemperatureChart from '../components/TemperatureChart.jsx'
import { formatDuration, isValidTemperature } from '../utils/tempAnomalyEngine.js'

function stateClass(state) {
  if (state === 'CRITICAL') return 'critical'
  if (state === 'ABNORMAL') return 'abnormal'
  if (state === 'WARNING') return 'warning'
  if (state === 'NORMAL') return 'normal'
  return 'offline'
}

function badgeClass(state) {
  if (state === 'CRITICAL') return 'badge-critical'
  if (state === 'ABNORMAL') return 'badge-abnormal'
  if (state === 'WARNING') return 'badge-warning'
  if (state === 'NORMAL') return 'badge-normal'
  return 'badge-neutral'
}

export default function Dashboard() {
  const navigate = useNavigate()
  const {
    settings,
    isSandbox,
    setDataSource,
    reading,
    history,
    hardwareStatus,
    sensorStatus,
    tempClassification,
    activeAnomaly,
    analyticsSummary,
    sessions,
    events,
  } = useAssetData()

  const th = tempClassification.effectiveThresholds
  const hasTemp = reading && isValidTemperature(reading.temperature)
  const isConnectedOrSim = isSandbox || hardwareStatus.isOnline
  const currentState = isConnectedOrSim && hasTemp ? tempClassification.state : (hasTemp ? 'OFFLINE' : 'NO_DATA')

  // Compute meter marker % across [baseline-10, critical+15]
  const meterMin = th.baseline - 10
  const meterMax = th.critical + 15
  const markerPct = hasTemp
    ? Math.max(0, Math.min(100, ((reading.temperature - meterMin) / Math.max(1, meterMax - meterMin)) * 100))
    : 0

  const lastReadingTime = reading?.timestamp
    ? new Date(reading.timestamp).toLocaleString()
    : 'No reading received yet'

  const latestSession = sessions[0] || null

  return (
    <div className="page-content fade-in">
      {/* Page Title Row */}
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0, letterSpacing: '-0.02em' }}>
            {isSandbox ? 'Sandbox Temperature Dashboard' : 'Real-Time Temperature Monitoring'}
          </h1>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '3px 0 0' }}>
            {isSandbox
              ? 'Displaying isolated simulated readings — real hardware records are untouched.'
              : 'Live DS18B20 telemetry pipeline from ESP32 over Wi-Fi to MechSight backend.'}
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <Link to="/anomaly-detection" className="btn btn-sm">Anomaly Analysis</Link>
          <Link to="/history" className="btn btn-sm">Condition History</Link>
          {!isSandbox && (
            <button
              className="btn btn-sm"
              style={{ borderColor: 'var(--sandbox-border)', color: 'var(--sandbox)', background: 'var(--sandbox-soft)' }}
              onClick={() => { setDataSource('sandbox'); navigate('/sandbox') }}
            >
              Open Sandbox Mode
            </button>
          )}
        </div>
      </div>

      {/* Disconnected Hardware Explicit Notice (Real Mode Only) */}
      {!isSandbox && !hardwareStatus.isOnline && (
        <div className="card card-pad-sm" style={{ marginBottom: 16, background: '#FFF9F2', borderColor: 'var(--warning-border)', borderLeft: '4px solid var(--warning)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 13, fontWeight: 800, color: '#9E621A' }}>
              HARDWARE NOT CONNECTED
            </div>
            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 2 }}>
              No live telemetry received from ESP32 within the last {settings.staleTimeoutSec || 10}s.
              {reading ? ` Showing last recorded real reading from ${lastReadingTime} (not live).` : ' No fabricated values are displayed.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link to="/settings" className="btn btn-sm">ESP32 Setup</Link>
            <button className="btn btn-sm btn-primary" onClick={() => { setDataSource('sandbox'); navigate('/sandbox') }}>
              Try Sandbox
            </button>
          </div>
        </div>
      )}

      {/* Active Anomaly Alert Banner */}
      {activeAnomaly ? (
        <div className={`anomaly-alert-banner sev-${stateClass(activeAnomaly.severity)}`} style={{ marginBottom: 18 }}>
          <div style={{ maxWidth: 820 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
              {activeAnomaly.severity === 'CRITICAL' && <span className="pulse-critical" />}
              <span className={`badge ${badgeClass(activeAnomaly.severity)}`}>
                {activeAnomaly.severity}
              </span>
              <strong style={{ fontSize: 14, color: 'var(--navy)' }}>
                TEMPERATURE {activeAnomaly.severity} DETECTED — {activeAnomaly.currentTemperature} °C
              </strong>
            </div>
            <div style={{ fontSize: 13, color: 'var(--text)' }}>
              {activeAnomaly.explanation}
            </div>
            <div className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 6 }}>
              Exceeded: {activeAnomaly.thresholdLabel || 'Threshold'} · Peak: {activeAnomaly.peakTemperature}°C · Duration: {formatDuration(activeAnomaly.durationSeconds)} · Readings: {activeAnomaly.readingsCount}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <Link to="/anomaly-detection" className="btn btn-navy btn-sm">
              View Full Analysis →
            </Link>
          </div>
        </div>
      ) : (
        hasTemp && isConnectedOrSim && (
          <div className="card card-pad-sm" style={{ marginBottom: 18, background: 'var(--green-soft)', borderColor: 'var(--green-border)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <span className="pulse-live" />
              <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--green)' }}>
                NORMAL THERMAL CONDITION — No Active Temperature Anomalies
              </span>
            </div>
            <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
              Margin to warning: {(th.warning - reading.temperature).toFixed(1)} °C
            </span>
          </div>
        )
      )}

      {/* MAIN TEMPERATURE HERO CARD */}
      <div className="temp-hero" style={{ marginBottom: 18 }}>
        <div className={`temp-hero-left state-${stateClass(currentState)}`}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              <span className="label-xs">{isSandbox ? 'Simulated Temp' : 'DS18B20 Temperature'}</span>
              <span className={`badge ${badgeClass(currentState)}`}>
                <span className="badge-dot" /> {currentState === 'NO_DATA' ? 'NO DATA' : currentState}
              </span>
            </div>

            {hasTemp ? (
              <div className="temp-readout">
                {Number(reading.temperature).toFixed(1)}
                <span className="temp-unit">°C</span>
              </div>
            ) : (
              <div className="temp-readout" style={{ fontSize: 42, color: 'var(--text-faint)' }}>
                —<span className="temp-unit">°C</span>
              </div>
            )}

            <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
              {hasTemp ? (
                <>
                  Deviation from baseline:{' '}
                  <strong className="mono" style={{ color: tempClassification.deviation > 0 ? 'var(--abnormal)' : 'var(--green)' }}>
                    {tempClassification.deviation >= 0 ? '+' : ''}{tempClassification.deviation} °C
                  </strong>
                </>
              ) : (
                'Awaiting valid DS18B20 reading (GPIO4)'
              )}
            </div>

            {/* Threshold Range Meter */}
            <div className="threshold-meter" title="Temperature position relative to configured limits">
              {hasTemp && <div className="threshold-marker" style={{ left: `${markerPct}%` }} />}
            </div>
            <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}>
              <span>Base {th.baseline}°</span>
              <span>Warn {th.warning}°</span>
              <span>Abn {th.abnormal}°</span>
              <span>Crit {th.critical}°</span>
            </div>
          </div>

          <div style={{ borderTop: '1px solid var(--border)', paddingTop: 12, marginTop: 18, display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Sensor Status</span>
              <strong className="mono" style={{ color: isSandbox ? 'var(--sandbox)' : (hardwareStatus.isOnline && sensorStatus.ds18b20 === 'CONNECTED' ? 'var(--green)' : 'var(--critical)') }}>
                {isSandbox ? 'SIMULATED' : (hardwareStatus.isOnline && sensorStatus.ds18b20 === 'CONNECTED' ? 'CONNECTED' : 'DISCONNECTED')}
              </strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Data Source</span>
              <strong className="mono">{isSandbox ? 'SIMULATED' : 'REAL_SENSOR'}</strong>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between' }}>
              <span style={{ color: 'var(--text-muted)' }}>Last Timestamp</span>
              <span className="mono" style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                {reading?.timestamp ? new Date(reading.timestamp).toLocaleTimeString() : '—'}
              </span>
            </div>
          </div>
        </div>

        <div className="temp-hero-right">
          <TemperatureChart
            records={history}
            thresholds={th}
            isSandbox={isSandbox}
            height={265}
            defaultRange="Live"
          />
        </div>
      </div>

      {/* MACHINE CONDITION KPI ROW */}
      <div className="grid grid-4" style={{ marginBottom: 18 }}>
        <div className="metric-tile">
          <span className="label-xs">Health Score</span>
          <div className="metric-tile-val" style={{ color: reading?.healthScore >= 80 ? 'var(--green)' : reading?.healthScore >= 55 ? 'var(--warning)' : (reading?.healthScore != null ? 'var(--critical)' : 'var(--text-faint)') }}>
            {reading?.healthScore !== null && reading?.healthScore !== undefined ? `${reading.healthScore}%` : '—'}
          </div>
          <div className="metric-tile-foot">
            {reading?.healthScore != null ? 'Computed from available sensors' : 'Insufficient live sensor data'}
          </div>
        </div>

        <div className="metric-tile">
          <span className="label-xs">Active Anomalies</span>
          <div className="metric-tile-val" style={{ color: analyticsSummary.activeAnomaliesCount > 0 ? 'var(--critical)' : 'var(--navy)' }}>
            {analyticsSummary.activeAnomaliesCount}
          </div>
          <div className="metric-tile-foot">
            {analyticsSummary.anomaliesCount} total recorded incident(s)
          </div>
        </div>

        <div className="metric-tile">
          <span className="label-xs">Recorded Min / Avg / Max</span>
          <div className="metric-tile-val" style={{ fontSize: 19 }}>
            {analyticsSummary.minTemp ?? '—'} / {analyticsSummary.avgTemp ?? '—'} / {analyticsSummary.maxTemp ?? '—'} °C
          </div>
          <div className="metric-tile-foot">
            Across {analyticsSummary.totalReadings} reading(s)
          </div>
        </div>

        <div className="metric-tile">
          <span className="label-xs">Session Runtime</span>
          <div className="metric-tile-val">
            {isSandbox ? 'Sandbox' : (latestSession ? formatDuration(latestSession.totalRuntime) : '—')}
          </div>
          <div className="metric-tile-foot">
            {isSandbox ? 'In-memory session only' : (latestSession ? `${latestSession.id} (${latestSession.status})` : 'No active session')}
          </div>
        </div>
      </div>

      {/* SUPPORTING SENSOR CHANNELS + RECENT EVENTS */}
      <div className="grid grid-2">
        <div className="card card-pad">
          <div className="section-header">
            <div>
              <h3 className="section-title">Supporting Sensor Channels</h3>
              <p className="section-sub">Used for anomaly root-cause correlation when actually connected.</p>
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {[
              {
                name: 'MPU6050 Vibration',
                pin: 'I2C SDA 21 / SCL 22',
                value: reading?.vibration !== null && reading?.vibration !== undefined ? `${reading.vibration} g` : 'Not Connected',
                status: sensorStatus.mpu6050,
              },
              {
                name: 'IR Optical Speed / RPM',
                pin: 'GPIO 18 Interrupt',
                value: reading?.rpm !== null && reading?.rpm !== undefined ? `${reading.rpm} RPM` : 'Not Connected',
                status: sensorStatus.irSensor,
              },
              {
                name: 'Optical Cycle Counter',
                pin: 'GPIO 18 Accumulator',
                value: reading?.cycleCount !== null && reading?.cycleCount !== undefined ? `${reading.cycleCount.toLocaleString()} revs` : 'No Data',
                status: sensorStatus.irSensor,
              },
              {
                name: 'Current Sensor (ACS712)',
                pin: 'Optional Analog',
                value: reading?.current !== null && reading?.current !== undefined ? `${reading.current} A` : 'Not Installed',
                status: sensorStatus.currentSensor,
              },
            ].map(ch => (
              <div key={ch.name} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 12px', background: 'var(--surface-muted)', border: '1px solid var(--border)', borderRadius: 8 }}>
                <div>
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>{ch.name}</div>
                  <div className="mono" style={{ fontSize: 11, color: 'var(--text-muted)' }}>{ch.pin}</div>
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="mono" style={{ fontSize: 13.5, fontWeight: 700, color: ch.value.includes('Not') || ch.value === 'No Data' ? 'var(--text-faint)' : 'var(--navy)' }}>
                    {ch.value}
                  </div>
                  <div className="mono" style={{ fontSize: 10, fontWeight: 700, color: ch.status === 'CONNECTED' ? 'var(--green)' : ch.status === 'SIMULATED' ? 'var(--sandbox)' : 'var(--text-faint)' }}>
                    {ch.status}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="card card-pad">
          <div className="section-header">
            <div>
              <h3 className="section-title">Recent Machine Events</h3>
              <p className="section-sub">Hardware transitions, threshold breaches, and recoveries.</p>
            </div>
            <Link to="/timeline" className="btn btn-sm">Full Timeline</Link>
          </div>

          {events.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px 12px' }}>
              <h3>No events recorded yet</h3>
              <p>Connection state changes, anomalies, and recoveries will appear here automatically.</p>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {events.slice(0, 6).map(evt => (
                <div key={evt.id} style={{ padding: '9px 12px', borderLeft: `3px solid ${evt.severity === 'CRITICAL' ? 'var(--critical)' : evt.severity === 'ABNORMAL' ? 'var(--abnormal)' : evt.severity === 'WARNING' ? 'var(--warning)' : evt.severity === 'NORMAL' ? 'var(--green)' : 'var(--blue)'}`, background: 'var(--surface-muted)', borderRadius: '0 6px 6px 0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
                    <strong style={{ fontSize: 12.5, color: 'var(--navy)' }}>{evt.title}</strong>
                    <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-faint)', whiteSpace: 'nowrap' }}>
                      {new Date(evt.timestamp).toLocaleTimeString()}
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2 }}>{evt.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
