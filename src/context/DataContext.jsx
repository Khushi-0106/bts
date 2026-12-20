// ============================================================================
// DataContext.jsx — Dual-Mode Telemetry Engine (Real Hardware | Isolated Sandbox)
// ============================================================================
// Real Hardware Mode is ALWAYS the default.
// Sandbox Mode is 100% isolated in React state and NEVER writes to real_sensor_db.json.
// ============================================================================

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import {
  connectHardwareStream,
  fetchLatestHardwareReading,
  fetchHardwareHistory,
  fetchHardwareSessions,
  fetchHardwareAnomalies,
  fetchHardwareEvents,
  fetchMaintenanceItems,
  fetchSettings,
  fetchDeviceDiagnostics,
  acknowledgeHardwareAnomaly,
  resolveHardwareAnomaly,
  updateMaintenanceItem,
  createMaintenanceItem,
  saveSettings as apiSaveSettings,
} from '../services/sensorService.js'
import {
  DEFAULT_SETTINGS,
  SEVERITY_RANK,
  classifyTemperature,
  buildExplainableAnalysis,
  isValidTemperature,
} from '../utils/tempAnomalyEngine.js'

const DataContext = createContext(null)

export function DataProvider({ children }) {
  // Primary mode: 'live' (Real Hardware) | 'sandbox' (Isolated Simulation)
  const [dataSource, setDataSource] = useState('live')
  const [settings, setSettings] = useState(DEFAULT_SETTINGS)
  const [localIps, setLocalIps] = useState([])
  const [notifications, setNotifications] = useState([])

  // --------------------------------------------------------------------------
  // REAL HARDWARE STATE (Backed by Express + data/real_sensor_db.json)
  // --------------------------------------------------------------------------
  const [realReading, setRealReading] = useState(null)
  const [realHistory, setRealHistory] = useState([])
  const [realSessions, setRealSessions] = useState([])
  const [realAnomalies, setRealAnomalies] = useState([])
  const [realEvents, setRealEvents] = useState([])
  const [realMaintenance, setRealMaintenance] = useState([])
  const [diagnostics, setDiagnostics] = useState(null)
  const [hardwareStatus, setHardwareStatus] = useState({
    isOnline: false,
    connectionState: 'NO_DATA',
    secondsAgo: null,
    statusText: 'HARDWARE NOT CONNECTED',
  })
  const [sensorStatus, setSensorStatus] = useState({
    ds18b20: 'NO_DATA',
    irSensor: 'NO_DATA',
    mpu6050: 'NOT_CONNECTED',
    currentSensor: 'UNAVAILABLE',
    voltageSensor: 'UNAVAILABLE',
  })

  // --------------------------------------------------------------------------
  // ISOLATED SANDBOX STATE (In-memory ONLY — never persisted to real DB)
  // --------------------------------------------------------------------------
  const [sandboxTemp, setSandboxTemp] = useState(35.0)
  const [sandboxVib, setSandboxVib] = useState(0.28)
  const [sandboxRpm, setSandboxRpm] = useState(285)
  const [sandboxCurrent, setSandboxCurrent] = useState(3.8)
  const [sandboxIncludeVib, setSandboxIncludeVib] = useState(true)
  const [sandboxIncludeRpm, setSandboxIncludeRpm] = useState(true)
  const [sandboxIncludeCurrent, setSandboxIncludeCurrent] = useState(false)
  const [sandboxRamping, setSandboxRamping] = useState(false)
  const [sandboxHistory, setSandboxHistory] = useState([])
  const [sandboxAnomalies, setSandboxAnomalies] = useState([])
  const [sandboxEvents, setSandboxEvents] = useState([])
  const [sandboxMaintenance, setSandboxMaintenance] = useState([])
  const sandboxStartRef = useRef(Date.now())

  const pushNotification = useCallback((notif) => {
    setNotifications(prev => [
      {
        id: `notif_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        timestamp: new Date().toISOString(),
        read: false,
        ...notif,
      },
      ...prev.slice(0, 29),
    ])
  }, [])

  const markAllNotificationsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })))
  }, [])

  // Fetch all real hardware state
  const refreshRealData = useCallback(async () => {
    const [latestRes, histRes, sess, anoms, evts, maint, diag, settingsRes] = await Promise.all([
      fetchLatestHardwareReading(),
      fetchHardwareHistory(null, 'all'),
      fetchHardwareSessions(),
      fetchHardwareAnomalies(),
      fetchHardwareEvents(),
      fetchMaintenanceItems(),
      fetchDeviceDiagnostics(),
      fetchSettings(),
    ])

    if (latestRes) {
      if (latestRes.latest) setRealReading(latestRes.latest)
      setHardwareStatus({
        isOnline: latestRes.isOnline,
        connectionState: latestRes.connectionState || (latestRes.isOnline ? 'ONLINE' : 'OFFLINE'),
        secondsAgo: latestRes.secondsAgo,
        statusText: latestRes.statusText || 'HARDWARE NOT CONNECTED',
      })
      if (latestRes.sensorStatus) setSensorStatus(latestRes.sensorStatus)
    }
    if (histRes?.records) setRealHistory(histRes.records)
    setRealSessions(sess || [])
    setRealAnomalies(anoms || [])
    setRealEvents(evts || [])
    setRealMaintenance(maint || [])
    if (diag) setDiagnostics(diag)
    if (settingsRes?.settings) setSettings(settingsRes.settings)
    if (settingsRes?.localIps) setLocalIps(settingsRes.localIps)
  }, [])

  // Initial load + gentle 5s status refresh
  useEffect(() => {
    refreshRealData()
    const timer = setInterval(async () => {
      const latestRes = await fetchLatestHardwareReading()
      setHardwareStatus({
        isOnline: latestRes.isOnline,
        connectionState: latestRes.connectionState || (latestRes.isOnline ? 'ONLINE' : 'OFFLINE'),
        secondsAgo: latestRes.secondsAgo,
        statusText: latestRes.statusText || 'HARDWARE NOT CONNECTED',
      })
      if (latestRes.sensorStatus) setSensorStatus(latestRes.sensorStatus)
    }, 3000)
    return () => clearInterval(timer)
  }, [refreshRealData])

  // Real-time SSE subscription for zero-latency hardware telemetry
  useEffect(() => {
    const close = connectHardwareStream({
      onReading: (record) => {
        setRealReading(record)
        if (record.sensorStatus) setSensorStatus(record.sensorStatus)
        setRealHistory(prev => {
          if (prev.some(r => r.id === record.id)) return prev
          return [...prev.slice(-1999), record]
        })
      },
      onDeviceStatus: (st) => {
        setHardwareStatus(st)
      },
      onAnomaly: (anom) => {
        setRealAnomalies(prev => {
          const idx = prev.findIndex(a => a.id === anom.id)
          if (idx >= 0) {
            const next = [...prev]
            next[idx] = anom
            return next
          }
          return [anom, ...prev]
        })
        pushNotification({
          source: 'REAL_SENSOR',
          severity: anom.severity,
          title: `Real Hardware ${anom.severity}: ${anom.currentTemperature}°C`,
          detail: anom.explanation,
          anomalyId: anom.id,
        })
        // Refresh maintenance items since backend auto-creates linked inspection
        fetchMaintenanceItems().then(setRealMaintenance)
      },
      onAnomalyUpdated: (anom) => {
        setRealAnomalies(prev => prev.map(a => a.id === anom.id ? anom : a))
      },
      onRecovery: (anom) => {
        setRealAnomalies(prev => prev.map(a => a.id === anom.id ? anom : a))
        pushNotification({
          source: 'REAL_SENSOR',
          severity: 'NORMAL',
          title: `Recovered: ${anom.recoveryTemperature}°C`,
          detail: 'Temperature returned safely below threshold.',
        })
      },
      onEvent: (evt) => {
        setRealEvents(prev => [evt, ...prev.slice(0, 199)])
      },
      onSettings: (nextSettings) => {
        setSettings(nextSettings)
      },
      onCleared: () => {
        setRealReading(null)
        setRealHistory([])
        setRealSessions([])
        setRealAnomalies([])
        setRealEvents([])
        setRealMaintenance([])
      },
    })
    return close
  }, [pushNotification])

  // --------------------------------------------------------------------------
  // SANDBOX SIMULATION ENGINE (Strictly isolated)
  // --------------------------------------------------------------------------
  const recordSandboxPoint = useCallback((tempVal, vibVal, rpmVal, curVal) => {
    const ts = new Date().toISOString()
    const temp = +Number(tempVal).toFixed(1)
    const vib = sandboxIncludeVib ? +Number(vibVal).toFixed(2) : null
    const rpm = sandboxIncludeRpm ? Math.round(Number(rpmVal)) : null
    const current = sandboxIncludeCurrent ? +Number(curVal).toFixed(2) : null

    const cls = classifyTemperature(temp, settings.temperature, settings.sensitivity)
    const score = cls.state === 'CRITICAL' ? 22
      : cls.state === 'ABNORMAL' ? 48
        : cls.state === 'WARNING' ? 72
          : Math.round(Math.max(82, 100 - Math.max(0, temp - settings.temperature.baseline) * 1.5))

    const rec = {
      id: `sim_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      assetId: settings.assetId,
      deviceId: 'SANDBOX-SIM',
      timestamp: ts,
      temperature: temp,
      vibration: vib,
      rpm,
      cycleCount: Math.round((Date.now() - sandboxStartRef.current) / 300),
      current,
      voltage: sandboxIncludeCurrent ? 12.0 : null,
      healthScore: score,
      anomalyScore: cls.deviationPct ?? 0,
      anomalyStatus: cls.state,
      operatingState: cls.state,
      dataSource: 'SIMULATED',
      sensorStatus: {
        ds18b20: 'SIMULATED',
        irSensor: sandboxIncludeRpm ? 'SIMULATED' : 'NOT_INCLUDED',
        mpu6050: sandboxIncludeVib ? 'SIMULATED' : 'NOT_INCLUDED',
        currentSensor: sandboxIncludeCurrent ? 'SIMULATED' : 'UNAVAILABLE',
        voltageSensor: sandboxIncludeCurrent ? 'SIMULATED' : 'UNAVAILABLE',
      },
    }

    setSandboxHistory(prev => [...prev.slice(-179), rec])

    // Isolated sandbox anomaly grouping & recovery
    setSandboxAnomalies(prev => {
      const idx = prev.findIndex(a => a.status === 'ACTIVE')
      const existing = idx >= 0 ? prev[idx] : null
      const isAbn = SEVERITY_RANK[cls.state] >= SEVERITY_RANK.WARNING
      const hysteresis = settings.temperature.hysteresis ?? 1.5

      if (isAbn) {
        if (!existing) {
          const analysis = buildExplainableAnalysis({
            reading: rec, settings, durationSeconds: 0, startedAt: ts, peakTemperature: temp,
          })
          const newAnom = {
            id: `sim_anom_${Date.now()}`,
            assetId: settings.assetId,
            deviceId: 'SANDBOX-SIM',
            parameter: 'Temperature',
            status: 'ACTIVE',
            acknowledged: false,
            startedAt: ts,
            lastObservedAt: ts,
            recoveredAt: null,
            durationSeconds: 0,
            readingsCount: 1,
            severity: cls.state,
            peakSeverity: cls.state,
            currentTemperature: temp,
            peakTemperature: temp,
            baselineTemperature: cls.effectiveThresholds.baseline,
            warningThreshold: cls.effectiveThresholds.warning,
            abnormalThreshold: cls.effectiveThresholds.abnormal,
            criticalThreshold: cls.effectiveThresholds.critical,
            thresholdExceeded: cls.thresholdExceeded,
            thresholdLabel: cls.thresholdLabel,
            deviation: cls.deviation,
            observedValue: `${temp} °C`,
            deviationLabel: `${cls.deviation >= 0 ? '+' : ''}${cls.deviation.toFixed(1)} °C`,
            explanation: cls.summary,
            analysis,
            dataSource: 'SIMULATED',
          }
          setSandboxEvents(ev => [{
            id: `sim_evt_${Date.now()}`,
            timestamp: ts,
            type: 'ANOMALY_DETECTED',
            severity: cls.state,
            title: `[SANDBOX] Temperature ${cls.state}: ${temp}°C`,
            detail: `${cls.thresholdLabel} exceeded.`,
            dataSource: 'SIMULATED',
          }, ...ev.slice(0, 99)])
          setSandboxMaintenance(m => [{
            id: `sim_mnt_${Date.now()}`,
            anomalyId: newAnom.id,
            assetId: settings.assetId,
            createdAt: ts,
            updatedAt: ts,
            status: 'Pending',
            priority: cls.state === 'CRITICAL' ? 'CRITICAL' : cls.state === 'ABNORMAL' ? 'HIGH' : 'MEDIUM',
            title: `[SANDBOX] Inspect simulated overheating (${temp}°C ${cls.state})`,
            summary: 'Simulated inspection task — does not affect real machine history.',
            suggestedInspection: 'Inspect ventilation, load, and bearings.',
            notes: '',
            dataSource: 'SIMULATED',
          }, ...m])
          return [newAnom, ...prev]
        } else {
          const durationSeconds = Math.max(0, Math.round((new Date(ts).getTime() - new Date(existing.startedAt).getTime()) / 1000))
          const peakTemperature = Math.max(existing.peakTemperature, temp)
          const updated = {
            ...existing,
            lastObservedAt: ts,
            durationSeconds,
            readingsCount: (existing.readingsCount || 1) + 1,
            currentTemperature: temp,
            peakTemperature,
            severity: cls.state,
            peakSeverity: SEVERITY_RANK[cls.state] > SEVERITY_RANK[existing.peakSeverity] ? cls.state : existing.peakSeverity,
            deviation: cls.deviation,
            observedValue: `${temp} °C`,
            deviationLabel: `${cls.deviation >= 0 ? '+' : ''}${cls.deviation.toFixed(1)} °C`,
            thresholdExceeded: cls.thresholdExceeded,
            thresholdLabel: cls.thresholdLabel,
            explanation: cls.summary,
            analysis: buildExplainableAnalysis({
              reading: rec, settings, durationSeconds, startedAt: existing.startedAt, peakTemperature,
            }),
          }
          const copy = [...prev]
          copy[idx] = updated
          return copy
        }
      } else if (existing && temp <= cls.effectiveThresholds.warning - hysteresis) {
        const durationSeconds = Math.max(0, Math.round((new Date(ts).getTime() - new Date(existing.startedAt).getTime()) / 1000))
        const resolved = { ...existing, status: 'RESOLVED', recoveredAt: ts, recoveryTemperature: temp, durationSeconds }
        setSandboxEvents(ev => [{
          id: `sim_evt_rec_${Date.now()}`,
          timestamp: ts,
          type: 'RECOVERY',
          severity: 'NORMAL',
          title: `[SANDBOX] Recovered to ${temp}°C`,
          detail: `Returned safely below threshold after ${durationSeconds}s.`,
          dataSource: 'SIMULATED',
        }, ...ev.slice(0, 99)])
        const copy = [...prev]
        copy[idx] = resolved
        return copy
      }
      return prev
    })

    return rec
  }, [settings, sandboxIncludeVib, sandboxIncludeRpm, sandboxIncludeCurrent])

  // Record a sandbox reading every 1.5s while in Sandbox Mode
  useEffect(() => {
    if (dataSource !== 'sandbox') return
    recordSandboxPoint(sandboxTemp, sandboxVib, sandboxRpm, sandboxCurrent)
    const timer = setInterval(() => {
      recordSandboxPoint(sandboxTemp, sandboxVib, sandboxRpm, sandboxCurrent)
    }, 1500)
    return () => clearInterval(timer)
  }, [dataSource, sandboxTemp, sandboxVib, sandboxRpm, sandboxCurrent, recordSandboxPoint])

  // Gradual temperature ramp in Sandbox Mode
  useEffect(() => {
    if (!sandboxRamping || dataSource !== 'sandbox') return
    const timer = setInterval(() => {
      setSandboxTemp(prev => {
        const next = +(prev + 1.5).toFixed(1)
        if (next >= settings.temperature.critical + 8) {
          setSandboxRamping(false)
          return +(settings.temperature.critical + 8).toFixed(1)
        }
        return next
      })
    }, 1200)
    return () => clearInterval(timer)
  }, [sandboxRamping, dataSource, settings.temperature.critical])

  const applySandboxPreset = useCallback((preset) => {
    setSandboxRamping(false)
    const th = settings.temperature
    if (preset === 'normal') {
      setSandboxTemp(th.baseline)
      setSandboxVib(0.28)
      setSandboxRpm(285)
      setSandboxCurrent(3.8)
    } else if (preset === 'warning') {
      setSandboxTemp(+(th.warning + 2).toFixed(1))
      setSandboxVib(0.34)
      setSandboxRpm(272)
      setSandboxCurrent(4.6)
    } else if (preset === 'abnormal') {
      setSandboxTemp(+(th.abnormal + 2).toFixed(1))
      setSandboxVib(0.62)
      setSandboxRpm(215)
      setSandboxCurrent(6.5)
    } else if (preset === 'critical') {
      setSandboxTemp(+(th.critical + 4).toFixed(1))
      setSandboxVib(0.94)
      setSandboxRpm(148)
      setSandboxCurrent(8.4)
    }
  }, [settings.temperature])

  const resetSandbox = useCallback(() => {
    setSandboxRamping(false)
    setSandboxTemp(settings.temperature.baseline)
    setSandboxVib(0.28)
    setSandboxRpm(285)
    setSandboxCurrent(3.8)
    setSandboxHistory([])
    setSandboxAnomalies([])
    setSandboxEvents([])
    setSandboxMaintenance([])
  }, [settings.temperature.baseline])

  // --------------------------------------------------------------------------
  // ACTIVE MODE PROJECTION (Strict separation between real & sandbox)
  // --------------------------------------------------------------------------
  const isSandbox = dataSource === 'sandbox'
  const activeReading = isSandbox
    ? (sandboxHistory[sandboxHistory.length - 1] || null)
    : (hardwareStatus.isOnline ? realReading : realReading)
  const activeHistory = isSandbox ? sandboxHistory : realHistory
  const activeAnomalies = isSandbox ? sandboxAnomalies : realAnomalies
  const activeEvents = isSandbox ? sandboxEvents : realEvents
  const activeMaintenance = isSandbox ? sandboxMaintenance : realMaintenance
  const activeAnomaly = useMemo(
    () => activeAnomalies.find(a => a.status === 'ACTIVE') || null,
    [activeAnomalies]
  )

  const tempClassification = useMemo(() => {
    if (!activeReading || !isValidTemperature(activeReading.temperature)) {
      return classifyTemperature(null, settings.temperature, settings.sensitivity)
    }
    return classifyTemperature(activeReading.temperature, settings.temperature, settings.sensitivity)
  }, [activeReading, settings.temperature, settings.sensitivity])

  const currentAnalysis = useMemo(() => {
    if (!activeReading || !isValidTemperature(activeReading.temperature)) return null
    return buildExplainableAnalysis({
      reading: activeReading,
      settings,
      trendRateCPerMin: activeReading.trendRateCPerMin ?? null,
      durationSeconds: activeAnomaly?.durationSeconds ?? 0,
      startedAt: activeAnomaly?.startedAt ?? activeReading.timestamp,
      peakTemperature: activeAnomaly?.peakTemperature ?? activeReading.temperature,
    })
  }, [activeReading, settings, activeAnomaly])

  const analyticsSummary = useMemo(() => {
    const temps = activeHistory.map(r => r.temperature).filter(isValidTemperature)
    const abnormalReadings = activeHistory.filter(r => ['WARNING', 'ABNORMAL', 'CRITICAL'].includes(r.anomalyStatus)).length
    const activeSessions = isSandbox ? [] : realSessions
    return {
      minTemp: temps.length ? Math.min(...temps) : null,
      maxTemp: temps.length ? Math.max(...temps) : null,
      avgTemp: temps.length ? +(temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) : null,
      totalReadings: activeHistory.length,
      anomaliesCount: activeAnomalies.length,
      activeAnomaliesCount: activeAnomalies.filter(a => a.status === 'ACTIVE').length,
      abnormalReadings,
      sessionsCount: activeSessions.length,
    }
  }, [activeHistory, activeAnomalies, realSessions, isSandbox])

  // Actions
  const acknowledgeAnomaly = useCallback(async (id) => {
    if (isSandbox) {
      setSandboxAnomalies(prev => prev.map(a => a.id === id ? { ...a, acknowledged: true, acknowledgedAt: new Date().toISOString() } : a))
    } else {
      const res = await acknowledgeHardwareAnomaly(id)
      if (res?.anomaly) setRealAnomalies(prev => prev.map(a => a.id === id ? res.anomaly : a))
    }
  }, [isSandbox])

  const resolveAnomaly = useCallback(async (id) => {
    if (isSandbox) {
      setSandboxAnomalies(prev => prev.map(a => a.id === id ? { ...a, status: 'RESOLVED', recoveredAt: new Date().toISOString() } : a))
    } else {
      const res = await resolveHardwareAnomaly(id)
      if (res?.anomaly) setRealAnomalies(prev => prev.map(a => a.id === id ? res.anomaly : a))
    }
  }, [isSandbox])

  const setMaintenanceStatus = useCallback(async (id, status, notes) => {
    if (isSandbox) {
      setSandboxMaintenance(prev => prev.map(m => m.id === id ? { ...m, status, notes: notes ?? m.notes, updatedAt: new Date().toISOString() } : m))
    } else {
      const res = await updateMaintenanceItem(id, { status, notes })
      if (res?.item) setRealMaintenance(prev => prev.map(m => m.id === id ? res.item : m))
    }
  }, [isSandbox])

  const addMaintenanceTask = useCallback(async (payload) => {
    if (isSandbox) {
      setSandboxMaintenance(prev => [{
        id: `sim_mnt_${Date.now()}`,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        status: 'Pending',
        priority: payload.priority || 'MEDIUM',
        title: `[SANDBOX] ${payload.title}`,
        summary: payload.summary || '',
        suggestedInspection: payload.suggestedInspection || 'Perform inspection.',
        notes: '',
        dataSource: 'SIMULATED',
      }, ...prev])
    } else {
      const res = await createMaintenanceItem(payload)
      if (res?.item) setRealMaintenance(prev => [res.item, ...prev])
    }
  }, [isSandbox])

  const updateSettings = useCallback(async (next) => {
    const res = await apiSaveSettings(next)
    if (res.ok && res.data?.settings) {
      setSettings(res.data.settings)
      return { ok: true }
    }
    return { ok: false, errors: res.data?.errors || ['Failed to save settings'] }
  }, [])

  const exportCSV = useCallback(() => {
    if (!isSandbox) {
      window.open('/api/sensors/export', '_blank')
      return
    }
    const headers = ['Timestamp', 'Asset ID', 'Temperature (°C)', 'Vibration (g)', 'RPM', 'State', 'Data Source']
    const rows = sandboxHistory.map(r => [
      `"${r.timestamp}"`, `"${r.assetId}"`, r.temperature ?? '', r.vibration ?? '', r.rpm ?? '', `"${r.anomalyStatus}"`, '"SIMULATED"',
    ])
    const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `MechSight_SANDBOX_${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }, [isSandbox, sandboxHistory])

  const clearRealHistory = useCallback(async () => {
    await fetch('/api/sensors/clear', { method: 'POST' })
    setRealReading(null)
    setRealHistory([])
    setRealSessions([])
    setRealAnomalies([])
    setRealEvents([])
    setRealMaintenance([])
  }, [])

  const value = {
    // Mode
    dataSource, setDataSource, isSandbox,
    // Settings & network
    settings, updateSettings, localIps,
    // Active data (strictly isolated by mode)
    reading: activeReading,
    realReading,
    history: activeHistory,
    sessions: isSandbox ? [] : realSessions,
    anomalies: activeAnomalies,
    activeAnomaly,
    events: activeEvents,
    maintenance: activeMaintenance,
    analyticsSummary,
    tempClassification,
    currentAnalysis,
    // Hardware connection status
    hardwareStatus,
    sensorStatus,
    diagnostics,
    // Notifications
    notifications,
    unreadCount: notifications.filter(n => !n.read).length,
    markAllNotificationsRead,
    // Actions
    acknowledgeAnomaly,
    resolveAnomaly,
    setMaintenanceStatus,
    addMaintenanceTask,
    exportCSV,
    clearRealHistory,
    refreshRealData,
    // Sandbox controls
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
  }

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useAssetData() {
  const ctx = useContext(DataContext)
  if (!ctx) throw new Error('useAssetData must be used within DataProvider')
  return ctx
}
