// ============================================================================
// Sidebar.jsx — MechSight Light-Mode Navigation & Live Sensor Status
// ============================================================================

import React from 'react'
import { NavLink } from 'react-router-dom'
import { useAssetData } from '../context/DataContext.jsx'

const MAIN_NAV = [
  { to: '/', label: 'Overview Dashboard', icon: '◧' },
  { to: '/anomaly-detection', label: 'Anomaly Analysis', icon: '▲', badgeKey: 'anomalies' },
  { to: '/history', label: 'Condition History', icon: '▤' },
  { to: '/analytics', label: 'Temp Analytics', icon: '∿' },
  { to: '/timeline', label: 'Machine Timeline', icon: '◷' },
  { to: '/sessions', label: 'Session History', icon: '⏱' },
  { to: '/maintenance', label: 'Maintenance', icon: '✚', badgeKey: 'maintenance' },
]

const SYSTEM_NAV = [
  { to: '/sandbox', label: 'Sandbox Mode', icon: '◈', sandbox: true },
  { to: '/settings', label: 'ESP32 & Settings', icon: '⚙' },
]

function statusColor(val) {
  if (val === 'CONNECTED') return 'var(--green)'
  if (val === 'SIMULATED') return 'var(--sandbox)'
  if (val === 'DISCONNECTED') return 'var(--critical)'
  return 'var(--text-faint)'
}

function statusLabel(val) {
  if (val === 'CONNECTED') return 'CONNECTED'
  if (val === 'SIMULATED') return 'SIMULATED'
  if (val === 'DISCONNECTED') return 'DISCONNECTED'
  if (val === 'NOT_CONNECTED' || val === 'NOT_INCLUDED') return 'NOT CONNECTED'
  if (val === 'UNAVAILABLE') return 'NOT INSTALLED'
  return 'NO DATA'
}

export default function Sidebar({ open, onClose }) {
  const { isSandbox, hardwareStatus, sensorStatus, analyticsSummary, maintenance } = useAssetData()

  const activeAnomalyCount = analyticsSummary.activeAnomaliesCount || 0
  const pendingMaintCount = maintenance.filter(m => m.status !== 'Completed').length

  const badges = {
    anomalies: activeAnomalyCount,
    maintenance: pendingMaintCount,
  }

  return (
    <>
      <div className={`sidebar-backdrop${open ? ' open' : ''}`} onClick={onClose} />
      <aside className={`sidebar${open ? ' open' : ''}`}>
        <div className="sidebar-brand">
          <div className="brand-mark">MS</div>
          <div>
            <div className="sidebar-logo">MECHSIGHT</div>
            <div className="sidebar-tagline">AIoT Thermal Intelligence</div>
          </div>
        </div>

        <nav className="sidebar-nav">
          <div className="nav-section-label">Monitoring</div>
          {MAIN_NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              onClick={onClose}
              className={({ isActive }) => 'nav-item' + (isActive ? ' active' : '')}
            >
              <span style={{ fontSize: 13, width: 16, textAlign: 'center' }}>{item.icon}</span>
              <span>{item.label}</span>
              {item.badgeKey && badges[item.badgeKey] > 0 && (
                <span className="nav-badge" style={item.badgeKey === 'maintenance' ? { background: 'var(--navy)' } : undefined}>
                  {badges[item.badgeKey]}
                </span>
              )}
            </NavLink>
          ))}

          <div className="nav-section-label" style={{ marginTop: 12 }}>Simulation &amp; Setup</div>
          {SYSTEM_NAV.map(item => (
            <NavLink
              key={item.to}
              to={item.to}
              onClick={onClose}
              className={({ isActive }) =>
                'nav-item' + (item.sandbox ? ' sandbox-link' : '') + (isActive ? ' active' : '')
              }
            >
              <span style={{ fontSize: 13, width: 16, textAlign: 'center' }}>{item.icon}</span>
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="sidebar-status">
          <div className="status-row">
            <span className="k">MODE</span>
            <span className="v" style={{ color: isSandbox ? 'var(--sandbox)' : 'var(--teal-dark)' }}>
              {isSandbox ? 'SIMULATION' : 'REAL HARDWARE'}
            </span>
          </div>
          <div className="status-row">
            <span className="k">ESP32 LINK</span>
            <span className="v" style={{ color: isSandbox ? 'var(--sandbox)' : (hardwareStatus.isOnline ? 'var(--green)' : 'var(--critical)') }}>
              {isSandbox ? 'SANDBOX' : (hardwareStatus.isOnline ? (hardwareStatus.connectionState === 'DELAYED' ? 'DELAYED' : 'ONLINE') : 'OFFLINE')}
            </span>
          </div>
          <div className="status-row">
            <span className="k">DS18B20 (GPIO4)</span>
            <span className="v" style={{ color: isSandbox ? 'var(--sandbox)' : statusColor(sensorStatus.ds18b20) }}>
              {isSandbox ? 'SIMULATED' : statusLabel(hardwareStatus.isOnline ? sensorStatus.ds18b20 : (sensorStatus.ds18b20 === 'CONNECTED' ? 'DISCONNECTED' : sensorStatus.ds18b20))}
            </span>
          </div>
          <div className="status-row">
            <span className="k">MPU6050 (I2C)</span>
            <span className="v" style={{ color: isSandbox ? 'var(--sandbox)' : statusColor(sensorStatus.mpu6050) }}>
              {isSandbox ? 'OPTIONAL' : statusLabel(sensorStatus.mpu6050)}
            </span>
          </div>
          <div className="status-row">
            <span className="k">IR RPM (GPIO18)</span>
            <span className="v" style={{ color: isSandbox ? 'var(--sandbox)' : statusColor(sensorStatus.irSensor) }}>
              {isSandbox ? 'OPTIONAL' : statusLabel(sensorStatus.irSensor)}
            </span>
          </div>
        </div>
      </aside>
    </>
  )
}
