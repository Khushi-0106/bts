// ============================================================================
// Header.jsx — MechSight Top Command Bar (Light Mode)
// ============================================================================

import React, { useState, useRef, useEffect } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAssetData } from '../context/DataContext.jsx'

export default function Header({ onMenuClick }) {
  const {
    settings,
    dataSource,
    setDataSource,
    isSandbox,
    hardwareStatus,
    reading,
    notifications,
    unreadCount,
    markAllNotificationsRead,
  } = useAssetData()

  const [notifOpen, setNotifOpen] = useState(false)
  const notifRef = useRef(null)
  const navigate = useNavigate()

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  const lastUpdatedText = reading?.timestamp
    ? new Date(reading.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : 'Never'

  const handleModeSwitch = (mode) => {
    setDataSource(mode)
    if (mode === 'sandbox') {
      navigate('/sandbox')
    }
  }

  return (
    <>
      <header className="topbar">
        <div className="topbar-left">
          <button className="mobile-menu-btn" onClick={onMenuClick} aria-label="Open menu">
            ☰
          </button>
          <div style={{ minWidth: 0 }}>
            <div className="topbar-title">{settings.machineName}</div>
            <div className="topbar-sub mono">
              {settings.assetId} · {settings.deviceId} · Last reading: {lastUpdatedText}
            </div>
          </div>
        </div>

        <div className="topbar-right">
          {/* Hardware Connection Indicator */}
          {!isSandbox ? (
            <span
              className={`badge ${
                hardwareStatus.isOnline
                  ? (hardwareStatus.connectionState === 'DELAYED' ? 'badge-warning' : 'badge-normal')
                  : 'badge-critical'
              }`}
            >
              <span className={hardwareStatus.isOnline ? 'pulse-live' : 'badge-dot'} />
              {hardwareStatus.isOnline
                ? (hardwareStatus.connectionState === 'DELAYED' ? 'DATA DELAYED' : 'HARDWARE ONLINE')
                : 'HARDWARE NOT CONNECTED'}
            </span>
          ) : (
            <span className="badge badge-sandbox">
              <span className="badge-dot" /> SIMULATION MODE
            </span>
          )}

          {/* Mode Selector */}
          <div className="mode-switch" role="group" aria-label="Data Source Mode">
            <button
              className={!isSandbox ? 'active-live' : ''}
              onClick={() => handleModeSwitch('live')}
            >
              Real Hardware
            </button>
            <button
              className={isSandbox ? 'active-sandbox' : ''}
              onClick={() => handleModeSwitch('sandbox')}
            >
              Sandbox
            </button>
          </div>

          {/* Notifications */}
          <div className="notif-wrapper" ref={notifRef}>
            <button
              className="btn btn-sm"
              onClick={() => {
                const next = !notifOpen
                setNotifOpen(next)
                if (next && unreadCount > 0) markAllNotificationsRead()
              }}
              aria-label="Notifications"
              title="Notifications"
            >
              🔔 {unreadCount > 0 && <span className="mono" style={{ color: 'var(--critical)', fontWeight: 800 }}>{unreadCount}</span>}
            </button>

            {notifOpen && (
              <div className="notif-dropdown">
                <div style={{ padding: '12px 14px', borderBottom: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <strong style={{ fontSize: 13, color: 'var(--navy)' }}>Alerts &amp; Notifications</strong>
                  <Link to="/anomaly-detection" onClick={() => setNotifOpen(false)} style={{ fontSize: 12, color: 'var(--teal-dark)', fontWeight: 600 }}>
                    View all
                  </Link>
                </div>
                {notifications.length === 0 ? (
                  <div style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)', fontSize: 12.5 }}>
                    No recent alert notifications.
                  </div>
                ) : (
                  <div>
                    {notifications.slice(0, 10).map(n => (
                      <div key={n.id} style={{ padding: '11px 14px', borderBottom: '1px solid var(--border)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                          <span className={`badge ${
                            n.severity === 'CRITICAL' ? 'badge-critical'
                              : n.severity === 'ABNORMAL' ? 'badge-abnormal'
                                : n.severity === 'WARNING' ? 'badge-warning'
                                  : 'badge-normal'
                          }`} style={{ fontSize: 10 }}>
                            {n.severity}
                          </span>
                          <span className="mono" style={{ fontSize: 10.5, color: 'var(--text-faint)' }}>
                            {new Date(n.timestamp).toLocaleTimeString()}
                          </span>
                        </div>
                        <div style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--navy)', marginTop: 4 }}>{n.title}</div>
                        <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 2 }}>{n.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <Link to="/settings" className="btn btn-sm" title="ESP32 & Threshold Settings">
            Settings
          </Link>
        </div>
      </header>

      {isSandbox && (
        <div className="sandbox-banner">
          <span>⚠ SIMULATION MODE – NOT REAL HARDWARE DATA · Isolated from real machine history</span>
          <button className="btn btn-sm" onClick={() => setDataSource('live')}>
            Return to Real Hardware
          </button>
        </div>
      )}
    </>
  )
}
