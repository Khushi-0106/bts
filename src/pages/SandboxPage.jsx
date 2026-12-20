// ============================================================================
// SandboxPage.jsx — Completely Isolated Interactive Temperature Simulator
// ============================================================================

import React, { useEffect } from 'react'
import { useAssetData } from '../context/DataContext.jsx'
import TemperatureChart from '../components/TemperatureChart.jsx'
import AnomalyAnalysisView from '../components/AnomalyAnalysisView.jsx'

export default function SandboxPage() {
  const {
    dataSource,
    setDataSource,
    settings,
    history,
    tempClassification,
    currentAnalysis,
    sandboxTemp, setSandboxTemp,
    sandboxVib, setSandboxVib,
    sandboxRpm, setSandboxRpm,
    sandboxCurrent, setSandboxCurrent,
    sandboxIncludeVib, setSandboxIncludeVib,
    sandboxIncludeRpm, setSandboxIncludeRpm,
    sandboxIncludeCurrent, setSandboxIncludeCurrent,
    sandboxRamping, setSandboxRamping,
    applySandboxPreset,
    resetSandbox,
  } = useAssetData()

  // Automatically switch into isolated sandbox mode when visiting /sandbox
  useEffect(() => {
    if (dataSource !== 'sandbox') {
      setDataSource('sandbox')
    }
  }, [dataSource, setDataSource])

  const th = tempClassification.effectiveThresholds

  return (
    <div className="page-content fade-in">
      <div className="section-header" style={{ marginBottom: 18 }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <h1 style={{ fontSize: 22, fontWeight: 800, color: 'var(--navy)', margin: 0 }}>
              Interactive Sandbox Mode
            </h1>
            <span className="badge badge-sandbox">SIMULATION MODE – NOT REAL HARDWARE DATA</span>
          </div>
          <p style={{ fontSize: 13, color: 'var(--text-muted)', margin: '4px 0 0' }}>
            Test temperature thresholds, anomaly alerts, sensor correlations, and recovery workflows safely in memory. Nothing here touches real hardware records.
          </p>
        </div>

        <button className="btn btn-sm" onClick={resetSandbox}>
          Reset Sandbox
        </button>
      </div>

      {/* Controls + Chart Grid */}
      <div className="grid" style={{ gridTemplateColumns: '360px minmax(0, 1fr)', marginBottom: 20 }}>
        {/* Control Panel */}
        <div className="card card-pad" style={{ borderTop: '3px solid var(--sandbox)' }}>
          <h3 className="section-title">Simulation Controls</h3>
          <p className="section-sub">Adjust temperature manually or run a gradual heat ramp.</p>

          {/* Temperature Slider */}
          <div style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span className="label-xs">Simulated DS18B20 Temp</span>
              <strong className="mono" style={{ fontSize: 18, color: 'var(--navy)' }}>{sandboxTemp.toFixed(1)} °C</strong>
            </div>
            <input
              type="range"
              min={20}
              max={95}
              step={0.5}
              value={sandboxTemp}
              onChange={(e) => { setSandboxRamping(false); setSandboxTemp(Number(e.target.value)) }}
              style={{ width: '100%', accentColor: 'var(--sandbox)' }}
            />
            <div className="mono" style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: 'var(--text-muted)' }}>
              <span>20°C</span>
              <span>Warn {th.warning}°</span>
              <span>Crit {th.critical}°</span>
              <span>95°C</span>
            </div>
          </div>

          {/* Scenario Presets */}
          <div className="label-xs" style={{ marginBottom: 8 }}>Quick Scenarios</div>
          <div className="grid grid-2" style={{ gap: 8, marginBottom: 14 }}>
            <button className="btn btn-sm" style={{ borderColor: 'var(--green-border)', color: 'var(--green)' }} onClick={() => applySandboxPreset('normal')}>
              Normal ({th.baseline}°C)
            </button>
            <button className="btn btn-sm" style={{ borderColor: 'var(--warning-border)', color: '#9E621A' }} onClick={() => applySandboxPreset('warning')}>
              Warning ({(th.warning + 2).toFixed(0)}°C)
            </button>
            <button className="btn btn-sm" style={{ borderColor: 'var(--abnormal-border)', color: 'var(--abnormal)' }} onClick={() => applySandboxPreset('abnormal')}>
              Abnormal ({(th.abnormal + 2).toFixed(0)}°C)
            </button>
            <button className="btn btn-sm" style={{ borderColor: 'var(--critical-border)', color: 'var(--critical)' }} onClick={() => applySandboxPreset('critical')}>
              Critical ({(th.critical + 4).toFixed(0)}°C)
            </button>
          </div>

          <button
            className={`btn ${sandboxRamping ? 'btn-danger' : 'btn-navy'}`}
            style={{ width: '100%', marginBottom: 16 }}
            onClick={() => setSandboxRamping(v => !v)}
          >
            {sandboxRamping ? 'Stop Gradual Temperature Ramp' : 'Simulate Gradual Overheating Ramp'}
          </button>

          <hr className="divider" />

          {/* Secondary Sensor Correlation Toggles */}
          <div className="label-xs" style={{ marginBottom: 8 }}>Optional Sensor Correlation</div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <label style={{ fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <input type="checkbox" checked={sandboxIncludeVib} onChange={e => setSandboxIncludeVib(e.target.checked)} />
                  MPU6050 Vibration
                </span>
                <span className="mono">{sandboxIncludeVib ? `${sandboxVib.toFixed(2)} g` : 'Off'}</span>
              </div>
              {sandboxIncludeVib && (
                <input type="range" min={0.1} max={1.5} step={0.02} value={sandboxVib} onChange={e => setSandboxVib(Number(e.target.value))} style={{ width: '100%', marginTop: 4 }} />
              )}
            </label>

            <label style={{ fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <input type="checkbox" checked={sandboxIncludeRpm} onChange={e => setSandboxIncludeRpm(e.target.checked)} />
                  IR Optical RPM
                </span>
                <span className="mono">{sandboxIncludeRpm ? `${sandboxRpm} RPM` : 'Off'}</span>
              </div>
              {sandboxIncludeRpm && (
                <input type="range" min={0} max={450} step={5} value={sandboxRpm} onChange={e => setSandboxRpm(Number(e.target.value))} style={{ width: '100%', marginTop: 4 }} />
              )}
            </label>

            <label style={{ fontSize: 12.5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 600 }}>
                  <input type="checkbox" checked={sandboxIncludeCurrent} onChange={e => setSandboxIncludeCurrent(e.target.checked)} />
                  ACS712 Current
                </span>
                <span className="mono">{sandboxIncludeCurrent ? `${sandboxCurrent.toFixed(1)} A` : 'Off'}</span>
              </div>
              {sandboxIncludeCurrent && (
                <input type="range" min={1.0} max={12.0} step={0.1} value={sandboxCurrent} onChange={e => setSandboxCurrent(Number(e.target.value))} style={{ width: '100%', marginTop: 4 }} />
              )}
            </label>
          </div>
        </div>

        {/* Live Simulated Chart */}
        <div className="card card-pad">
          <TemperatureChart
            records={history}
            thresholds={th}
            isSandbox={true}
            height={360}
            defaultRange="Live"
          />
        </div>
      </div>

      {/* Live Explainable Analysis */}
      <div style={{ marginTop: 10 }}>
        <div className="section-header">
          <h2 className="section-title" style={{ fontSize: 17 }}>Live Simulated Explainable Analysis</h2>
          <span className="badge badge-sandbox">SIMULATED OUTPUT</span>
        </div>
        <AnomalyAnalysisView analysis={currentAnalysis} />
      </div>
    </div>
  )
}
