// ============================================================================
// server.js — MechSight Real-Time Hardware Telemetry & Explainable Anomaly API
// ============================================================================
// Ingestion endpoint for physical ESP32 + DS18B20 + IR Sensor + MPU6050.
// Listens on 0.0.0.0:5000 so ESP32 on local Wi-Fi can stream readings.
// Strictly isolates REAL_SENSOR data from simulated sandbox data.
// ============================================================================

import express from 'express'
import cors from 'cors'
import fs from 'fs'
import path from 'path'
import os from 'os'
import { fileURLToPath } from 'url'
import {
  DEFAULT_SETTINGS,
  SEVERITY_RANK,
  classifyTemperature,
  buildExplainableAnalysis,
  isValidTemperature,
} from './src/utils/tempAnomalyEngine.js'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)

const PORT = process.env.PORT || 5000
const HOST = '0.0.0.0'
const DATA_DIR = path.join(__dirname, 'data')
const DB_FILE = path.join(DATA_DIR, 'real_sensor_db.json')

const app = express()
app.use(cors({ origin: '*' }))
app.use(express.json({ limit: '1mb' }))

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true })
}

function createEmptyDb() {
  return {
    records: [],
    sessions: [],
    anomalies: [],
    events: [],
    maintenance: [],
    settings: JSON.parse(JSON.stringify(DEFAULT_SETTINGS)),
    stats: {
      totalPacketsReceived: 0,
      totalPacketsAccepted: 0,
      totalPacketsRejected: 0,
      lastPacketTimestamp: null,
      activeDeviceId: null,
    },
  }
}

let db = createEmptyDb()

function mergeSettings(existing) {
  return {
    ...DEFAULT_SETTINGS,
    ...(existing || {}),
    temperature: {
      ...DEFAULT_SETTINGS.temperature,
      ...(existing?.temperature || {}),
    },
    vibration: {
      ...DEFAULT_SETTINGS.vibration,
      ...(existing?.vibration || {}),
    },
    rpm: {
      ...DEFAULT_SETTINGS.rpm,
      ...(existing?.rpm || {}),
    },
    notifications: {
      ...DEFAULT_SETTINGS.notifications,
      ...(existing?.notifications || {}),
    },
  }
}

if (fs.existsSync(DB_FILE)) {
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf-8')
    const parsed = JSON.parse(raw)
    db = {
      ...createEmptyDb(),
      ...parsed,
      records: Array.isArray(parsed.records) ? parsed.records : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
      anomalies: Array.isArray(parsed.anomalies) ? parsed.anomalies : [],
      events: Array.isArray(parsed.events) ? parsed.events : [],
      maintenance: Array.isArray(parsed.maintenance) ? parsed.maintenance : [],
      settings: mergeSettings(parsed.settings),
      stats: { ...createEmptyDb().stats, ...(parsed.stats || {}) },
    }
    console.log(`[Database] Loaded ${db.records.length} real sensor record(s), ${db.anomalies.length} anomaly record(s).`)
  } catch (err) {
    console.error('[Database] Error loading database file. Initializing clean db:', err)
  }
}

let saveTimeout = null
function saveDb() {
  clearTimeout(saveTimeout)
  saveTimeout = setTimeout(() => {
    try {
      if (db.records.length > 20000) {
        db.records = db.records.slice(-20000)
      }
      if (db.events.length > 2000) {
        db.events = db.events.slice(0, 2000)
      }
      fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8')
    } catch (e) {
      console.error('[Database] Failed to write database to disk:', e)
    }
  }, 400)
}

// ============================================================================
// SSE REAL-TIME BROADCAST
// ============================================================================
let sseClients = []

function broadcastSSE(type, data) {
  const payload = `event: ${type}\ndata: ${JSON.stringify(data)}\n\n`
  sseClients.forEach(client => {
    try {
      client.res.write(payload)
    } catch {
      // client closed
    }
  })
}

function getLocalIps() {
  const interfaces = os.networkInterfaces()
  const ips = []
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        ips.push({ interface: name, address: iface.address })
      }
    }
  }
  return ips
}

function addEvent({ type, severity = 'INFO', assetId, deviceId, title, detail, timestamp }) {
  const evt = {
    id: `evt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    timestamp: timestamp || new Date().toISOString(),
    type,
    severity,
    assetId: assetId || db.settings.assetId,
    deviceId: deviceId || db.stats.activeDeviceId || db.settings.deviceId,
    title,
    detail,
    dataSource: 'REAL_SENSOR',
  }
  db.events.unshift(evt)
  broadcastSSE('timeline_event', evt)
  return evt
}

// ============================================================================
// VALIDATION
// ============================================================================
function validateReading(body) {
  const errors = []
  if (!body || typeof body !== 'object') {
    return { valid: false, errors: ['Body must be a valid JSON object.'] }
  }

  // Strictly block simulated payloads on the real hardware endpoint
  if (body.dataSource && body.dataSource !== 'REAL_SENSOR') {
    errors.push(`Rejected non-hardware payload (dataSource=${body.dataSource}). Real endpoint only accepts REAL_SENSOR.`)
  }

  if (body.temperature !== undefined && body.temperature !== null) {
    const t = Number(body.temperature)
    if (!Number.isFinite(t) || t <= -126 || t < -40 || t > 125) {
      errors.push(`Invalid DS18B20 temperature value: ${body.temperature}. Must be between -40 and 125 °C (disconnected sentinel -127 rejected).`)
    }
  }

  if (body.rpm !== undefined && body.rpm !== null) {
    const r = Number(body.rpm)
    if (!Number.isFinite(r) || r < 0 || r > 15000) {
      errors.push(`Invalid RPM value: ${body.rpm}. Must be between 0 and 15000.`)
    }
  }

  if (body.cycleCount !== undefined && body.cycleCount !== null) {
    const c = Number(body.cycleCount)
    if (!Number.isFinite(c) || c < 0) {
      errors.push(`Invalid cycleCount: ${body.cycleCount}. Must be non-negative.`)
    }
  }

  if (body.vibration !== undefined && body.vibration !== null) {
    const v = Number(body.vibration)
    if (!Number.isFinite(v) || v < 0 || v > 50) {
      errors.push(`Invalid vibration: ${body.vibration}. Must be between 0 and 50 g.`)
    }
  }

  if (body.current !== undefined && body.current !== null) {
    const cur = Number(body.current)
    if (!Number.isFinite(cur) || cur < 0 || cur > 200) {
      errors.push(`Invalid current: ${body.current}. Must be between 0 and 200 A.`)
    }
  }

  if (body.voltage !== undefined && body.voltage !== null) {
    const vol = Number(body.voltage)
    if (!Number.isFinite(vol) || vol < 0 || vol > 1000) {
      errors.push(`Invalid voltage: ${body.voltage}. Must be between 0 and 1000 V.`)
    }
  }

  return { valid: errors.length === 0, errors }
}

function validateSettings(body) {
  const errors = []
  const temp = body.temperature || {}
  const baseline = Number(temp.baseline ?? db.settings.temperature.baseline)
  const warning = Number(temp.warning ?? db.settings.temperature.warning)
  const abnormal = Number(temp.abnormal ?? db.settings.temperature.abnormal)
  const critical = Number(temp.critical ?? db.settings.temperature.critical)
  const devWarn = Number(temp.baselineDeviationWarn ?? db.settings.temperature.baselineDeviationWarn)

  if (![baseline, warning, abnormal, critical, devWarn].every(Number.isFinite)) {
    errors.push('All temperature threshold values must be valid finite numbers.')
  } else {
    if (baseline < -20 || baseline > 100) errors.push('Baseline temperature must be between -20°C and 100°C.')
    if (warning <= baseline) errors.push('Warning threshold must be higher than baseline temperature.')
    if (abnormal <= warning) errors.push('Abnormal threshold must be higher than warning threshold.')
    if (critical <= abnormal) errors.push('Critical threshold must be higher than abnormal threshold.')
    if (critical > 125) errors.push('Critical threshold cannot exceed DS18B20 maximum rating (125°C).')
    if (devWarn < 2 || devWarn > 60) errors.push('Baseline deviation warning must be between 2°C and 60°C.')
  }

  if (body.sensitivity && !['low', 'normal', 'high'].includes(body.sensitivity)) {
    errors.push('Sensitivity must be low, normal, or high.')
  }

  return { valid: errors.length === 0, errors }
}

// ============================================================================
// HEALTH SCORE (ONLY FROM AVAILABLE REAL SENSORS)
// ============================================================================
function computeRealHealth(temp, rpm, vib, settings) {
  const th = settings.temperature
  const vibCfg = settings.vibration
  const rpmCfg = settings.rpm
  const factors = []

  if (isValidTemperature(temp)) {
    const cls = classifyTemperature(temp, th, settings.sensitivity)
    let tHealth = 100
    if (cls.state === 'CRITICAL') {
      const over = (temp - cls.effectiveThresholds.critical) / Math.max(1, cls.effectiveThresholds.critical - th.baseline)
      tHealth = Math.max(5, 30 - over * 30)
    } else if (cls.state === 'ABNORMAL') {
      const t = (temp - cls.effectiveThresholds.abnormal) / Math.max(1, cls.effectiveThresholds.critical - cls.effectiveThresholds.abnormal)
      tHealth = 55 - t * 25
    } else if (cls.state === 'WARNING') {
      const t = (temp - cls.effectiveThresholds.warning) / Math.max(1, cls.effectiveThresholds.abnormal - cls.effectiveThresholds.warning)
      tHealth = 82 - Math.max(0, t) * 27
    } else if (temp > th.baseline) {
      const t = (temp - th.baseline) / Math.max(1, cls.effectiveThresholds.warning - th.baseline)
      tHealth = 100 - t * 18
    }
    factors.push({ name: 'Temperature (DS18B20)', health: Math.round(tHealth), weight: 0.55, available: true })
  } else {
    factors.push({ name: 'Temperature (DS18B20)', health: null, weight: 0, available: false })
  }

  if (rpm !== null && rpm !== undefined && Number.isFinite(Number(rpm))) {
    let rHealth = 100
    if (rpm === 0) rHealth = 92
    else if (rpm < rpmCfg.minCritical || rpm > rpmCfg.maxCritical) rHealth = 30
    else if (rpm < rpmCfg.minWarning || rpm > rpmCfg.maxWarning) rHealth = 68
    factors.push({ name: 'Rotation (IR Optical)', health: Math.round(rHealth), weight: 0.25, available: true })
  } else {
    factors.push({ name: 'Rotation (IR Optical)', health: null, weight: 0, available: false })
  }

  if (vib !== null && vib !== undefined && Number.isFinite(Number(vib))) {
    let vHealth = 100
    if (vib >= vibCfg.critical) vHealth = 20
    else if (vib >= vibCfg.warning) vHealth = 65
    else if (vib > vibCfg.baseline) vHealth = 88
    factors.push({ name: 'Vibration (MPU6050)', health: Math.round(vHealth), weight: 0.20, available: true })
  } else {
    factors.push({ name: 'Vibration (MPU6050)', health: null, weight: 0, available: false })
  }

  const active = factors.filter(f => f.available && f.weight > 0)
  const score = active.length > 0
    ? Math.round(Math.max(0, Math.min(100, active.reduce((s, f) => s + f.health * f.weight, 0) / active.reduce((s, f) => s + f.weight, 0))))
    : null

  const tempCls = isValidTemperature(temp) ? classifyTemperature(temp, th, settings.sensitivity) : null
  let operatingState = 'NO_DATA'
  if (tempCls?.state === 'CRITICAL' || (vib !== null && vib >= vibCfg.critical)) {
    operatingState = 'CRITICAL'
  } else if (tempCls?.state === 'ABNORMAL') {
    operatingState = 'ABNORMAL'
  } else if (tempCls?.state === 'WARNING' || (vib !== null && vib >= vibCfg.warning)) {
    operatingState = 'WARNING'
  } else if (score !== null) {
    operatingState = 'NORMAL'
  }

  return { score, operatingState, factors, tempClassification: tempCls }
}

function computeTempTrendCPerMin(assetId, latestTemp, latestTs) {
  const recent = db.records
    .filter(r => r.assetId === assetId && isValidTemperature(r.temperature))
    .slice(-15)
  if (recent.length < 2) return null
  const first = recent[0]
  const dtMin = (new Date(latestTs).getTime() - new Date(first.timestamp).getTime()) / 60000
  if (dtMin <= 0.05) return null
  return +((latestTemp - first.temperature) / dtMin).toFixed(2)
}

// ============================================================================
// SESSION MANAGER
// ============================================================================
let activeSession = null
let lastSessionPacketTime = 0

function updateSession(assetId, deviceId, record) {
  const now = Date.now()
  const timeoutMs = 45000

  if (!activeSession || (now - lastSessionPacketTime > timeoutMs) || activeSession.assetId !== assetId) {
    if (activeSession && !activeSession.endTime) {
      activeSession.endTime = new Date(lastSessionPacketTime).toISOString()
      activeSession.status = 'COMPLETED'
    }

    const sessionId = `SES-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${Date.now().toString().slice(-4)}`
    activeSession = {
      id: sessionId,
      assetId,
      deviceId,
      startTime: record.timestamp,
      endTime: null,
      status: 'ACTIVE',
      totalRuntime: 0,
      totalCyclesStart: record.cycleCount ?? 0,
      totalCycles: 0,
      readingsCount: 1,
      minConditions: { temperature: record.temperature, rpm: record.rpm, vibration: record.vibration },
      maxConditions: { temperature: record.temperature, rpm: record.rpm, vibration: record.vibration },
      avgConditions: { temperature: record.temperature, rpm: record.rpm, vibration: record.vibration },
      tempSum: record.temperature !== null ? record.temperature : 0,
      tempCount: record.temperature !== null ? 1 : 0,
      rpmSum: record.rpm !== null ? record.rpm : 0,
      rpmCount: record.rpm !== null ? 1 : 0,
      anomaliesCount: 0,
      finalHealthScore: record.healthScore,
      finalMachineState: record.operatingState,
    }
    db.sessions.unshift(activeSession)
  } else {
    activeSession.readingsCount = (activeSession.readingsCount || 0) + 1
    activeSession.totalRuntime = Math.max(0, Math.round((now - new Date(activeSession.startTime).getTime()) / 1000))
    if (record.cycleCount !== null && activeSession.totalCyclesStart !== null) {
      activeSession.totalCycles = Math.max(0, record.cycleCount - activeSession.totalCyclesStart)
    }

    if (record.temperature !== null) {
      activeSession.tempSum = (activeSession.tempSum || 0) + record.temperature
      activeSession.tempCount = (activeSession.tempCount || 0) + 1
      activeSession.minConditions.temperature = activeSession.minConditions.temperature === null
        ? record.temperature : Math.min(activeSession.minConditions.temperature, record.temperature)
      activeSession.maxConditions.temperature = activeSession.maxConditions.temperature === null
        ? record.temperature : Math.max(activeSession.maxConditions.temperature, record.temperature)
      activeSession.avgConditions.temperature = +(activeSession.tempSum / activeSession.tempCount).toFixed(1)
    }

    if (record.rpm !== null) {
      activeSession.rpmSum = (activeSession.rpmSum || 0) + record.rpm
      activeSession.rpmCount = (activeSession.rpmCount || 0) + 1
      activeSession.minConditions.rpm = activeSession.minConditions.rpm === null
        ? record.rpm : Math.min(activeSession.minConditions.rpm, record.rpm)
      activeSession.maxConditions.rpm = activeSession.maxConditions.rpm === null
        ? record.rpm : Math.max(activeSession.maxConditions.rpm, record.rpm)
      activeSession.avgConditions.rpm = Math.round(activeSession.rpmSum / activeSession.rpmCount)
    }

    if (record.vibration !== null) {
      activeSession.minConditions.vibration = activeSession.minConditions.vibration === null
        ? record.vibration : Math.min(activeSession.minConditions.vibration, record.vibration)
      activeSession.maxConditions.vibration = activeSession.maxConditions.vibration === null
        ? record.vibration : Math.max(activeSession.maxConditions.vibration, record.vibration)
    }

    activeSession.finalHealthScore = record.healthScore
    activeSession.finalMachineState = record.operatingState
  }

  lastSessionPacketTime = now
}

// ============================================================================
// STATEFUL TEMPERATURE ANOMALY GROUPING & RECOVERY ENGINE
// ============================================================================
function processTemperatureAnomalyState(record, tempCls, trendRate) {
  if (!tempCls || !tempCls.valid) return null

  const assetId = record.assetId
  const nowTs = record.timestamp
  const hysteresis = db.settings.temperature.hysteresis ?? 1.5
  const warnLimit = tempCls.effectiveThresholds.warning

  // Find existing ACTIVE temperature anomaly for this asset
  const activeIdx = db.anomalies.findIndex(
    a => a.assetId === assetId && a.parameter === 'Temperature' && a.status === 'ACTIVE'
  )
  const existing = activeIdx >= 0 ? db.anomalies[activeIdx] : null

  const isAbnormal = SEVERITY_RANK[tempCls.state] >= SEVERITY_RANK.WARNING

  if (isAbnormal) {
    if (!existing) {
      // NEW anomaly incident
      const analysis = buildExplainableAnalysis({
        reading: record,
        settings: db.settings,
        trendRateCPerMin: trendRate,
        durationSeconds: 0,
        startedAt: nowTs,
        peakTemperature: record.temperature,
      })

      const anom = {
        id: `anom_t_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        assetId,
        deviceId: record.deviceId,
        parameter: 'Temperature',
        status: 'ACTIVE',
        acknowledged: false,
        acknowledgedAt: null,
        startedAt: nowTs,
        lastObservedAt: nowTs,
        recoveredAt: null,
        recoveryTemperature: null,
        durationSeconds: 0,
        readingsCount: 1,
        severity: tempCls.state,
        peakSeverity: tempCls.state,
        currentTemperature: record.temperature,
        peakTemperature: record.temperature,
        baselineTemperature: tempCls.effectiveThresholds.baseline,
        warningThreshold: tempCls.effectiveThresholds.warning,
        abnormalThreshold: tempCls.effectiveThresholds.abnormal,
        criticalThreshold: tempCls.effectiveThresholds.critical,
        thresholdExceeded: tempCls.thresholdExceeded,
        thresholdLabel: tempCls.thresholdLabel,
        deviation: tempCls.deviation,
        observedValue: `${record.temperature} °C`,
        expectedRange: `< ${tempCls.effectiveThresholds.warning} °C`,
        deviationLabel: `${tempCls.deviation >= 0 ? '+' : ''}${tempCls.deviation.toFixed(1)} °C`,
        explanation: tempCls.summary,
        analysis,
        dataSource: 'REAL_SENSOR',
      }

      db.anomalies.unshift(anom)
      if (activeSession) activeSession.anomaliesCount = (activeSession.anomaliesCount || 0) + 1

      addEvent({
        type: 'ANOMALY_DETECTED',
        severity: tempCls.state,
        assetId,
        deviceId: record.deviceId,
        title: `Temperature ${tempCls.state}: ${record.temperature}°C`,
        detail: `${tempCls.thresholdLabel} exceeded (+${tempCls.deviation.toFixed(1)}°C vs ${tempCls.effectiveThresholds.baseline}°C baseline).`,
        timestamp: nowTs,
      })

      // Auto-create a linked maintenance inspection item (not duplicated)
      db.maintenance.unshift({
        id: `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        anomalyId: anom.id,
        assetId,
        createdAt: nowTs,
        updatedAt: nowTs,
        status: 'Pending',
        priority: tempCls.state === 'CRITICAL' ? 'CRITICAL' : tempCls.state === 'ABNORMAL' ? 'HIGH' : 'MEDIUM',
        title: `Inspect thermal condition (${record.temperature}°C ${tempCls.state})`,
        summary: `Possible overheating detected on DS18B20 (+${tempCls.deviation.toFixed(1)}°C above baseline). Physical inspection recommended; cause is not confirmed by temperature alone.`,
        suggestedInspection: 'Inspect cooling/ventilation, check motor load and shaft freedom, verify electrical terminals.',
        notes: '',
        dataSource: 'REAL_SENSOR',
      })

      broadcastSSE('anomaly', anom)
      return anom
    } else {
      // UPDATE existing incident (NO duplicate alert spam!)
      const startedMs = new Date(existing.startedAt).getTime()
      const currentMs = new Date(nowTs).getTime()
      const durationSeconds = Math.max(0, Math.round((currentMs - startedMs) / 1000))
      const prevSeverity = existing.severity
      const escalated = SEVERITY_RANK[tempCls.state] > SEVERITY_RANK[prevSeverity]

      existing.lastObservedAt = nowTs
      existing.durationSeconds = durationSeconds
      existing.readingsCount = (existing.readingsCount || 1) + 1
      existing.currentTemperature = record.temperature
      existing.peakTemperature = Math.max(existing.peakTemperature ?? record.temperature, record.temperature)
      existing.severity = tempCls.state
      if (SEVERITY_RANK[tempCls.state] > SEVERITY_RANK[existing.peakSeverity || 'WARNING']) {
        existing.peakSeverity = tempCls.state
      }
      existing.deviation = tempCls.deviation
      existing.observedValue = `${record.temperature} °C`
      existing.deviationLabel = `${tempCls.deviation >= 0 ? '+' : ''}${tempCls.deviation.toFixed(1)} °C`
      existing.thresholdExceeded = tempCls.thresholdExceeded
      existing.thresholdLabel = tempCls.thresholdLabel
      existing.explanation = tempCls.summary
      existing.analysis = buildExplainableAnalysis({
        reading: record,
        settings: db.settings,
        trendRateCPerMin: trendRate,
        durationSeconds,
        startedAt: existing.startedAt,
        peakTemperature: existing.peakTemperature,
      })

      if (escalated) {
        addEvent({
          type: 'ANOMALY_ESCALATED',
          severity: tempCls.state,
          assetId,
          deviceId: record.deviceId,
          title: `Severity escalated: ${prevSeverity} → ${tempCls.state}`,
          detail: `Temperature reached ${record.temperature}°C (peak ${existing.peakTemperature}°C).`,
          timestamp: nowTs,
        })
        broadcastSSE('anomaly', existing)
      }
      return existing
    }
  } else if (existing) {
    // RECOVERY check with hysteresis
    const recoveryCutoff = warnLimit - hysteresis
    if (record.temperature <= recoveryCutoff) {
      const startedMs = new Date(existing.startedAt).getTime()
      const currentMs = new Date(nowTs).getTime()
      existing.status = 'RESOLVED'
      existing.recoveredAt = nowTs
      existing.recoveryTemperature = record.temperature
      existing.durationSeconds = Math.max(0, Math.round((currentMs - startedMs) / 1000))
      existing.lastObservedAt = nowTs

      addEvent({
        type: 'RECOVERY',
        severity: 'NORMAL',
        assetId,
        deviceId: record.deviceId,
        title: `Temperature recovered to ${record.temperature}°C`,
        detail: `Returned safely below ${recoveryCutoff.toFixed(1)}°C after ${existing.durationSeconds}s (peak was ${existing.peakTemperature}°C).`,
        timestamp: nowTs,
      })

      broadcastSSE('recovery', existing)
    }
    return existing
  }

  return null
}

// ============================================================================
// CONNECTION STATE TRACKER
// ============================================================================
let lastHardwareOnlineState = null // null | 'ONLINE' | 'OFFLINE'

function computeConnectionStatus(assetId) {
  const assetRecords = assetId ? db.records.filter(r => r.assetId === assetId) : db.records
  const latest = assetRecords.length > 0 ? assetRecords[assetRecords.length - 1] : null
  const now = Date.now()

  if (!latest || !latest.timestamp) {
    return {
      isOnline: false,
      connectionState: 'NO_DATA',
      secondsAgo: null,
      statusText: 'HARDWARE NOT CONNECTED',
      latest: null,
      totalRecords: 0,
    }
  }

  const secondsAgo = Math.max(0, Math.round((now - new Date(latest.timestamp).getTime()) / 1000))
  const staleLimit = db.settings.staleTimeoutSec || 10

  let connectionState = 'OFFLINE'
  let isOnline = false
  let statusText = 'HARDWARE NOT CONNECTED'

  if (secondsAgo <= staleLimit) {
    connectionState = 'ONLINE'
    isOnline = true
    statusText = 'REAL HARDWARE CONNECTED'
  } else if (secondsAgo <= staleLimit * 3) {
    connectionState = 'DELAYED'
    isOnline = true
    statusText = 'DATA DELAYED'
  }

  return { isOnline, connectionState, secondsAgo, statusText, latest, totalRecords: assetRecords.length }
}

// Periodically detect stale disconnect transitions
setInterval(() => {
  const st = computeConnectionStatus()
  if (st.connectionState === 'OFFLINE' && lastHardwareOnlineState === 'ONLINE') {
    lastHardwareOnlineState = 'OFFLINE'
    addEvent({
      type: 'HARDWARE_DISCONNECTED',
      severity: 'WARNING',
      title: 'ESP32 hardware disconnected',
      detail: `No telemetry received for ${st.secondsAgo}s.`,
    })
    broadcastSSE('device_status', {
      isOnline: false,
      connectionState: 'OFFLINE',
      secondsAgo: st.secondsAgo,
      statusText: 'HARDWARE NOT CONNECTED',
    })
  }
}, 4000)

// ============================================================================
// API ENDPOINTS
// ============================================================================

// 1. POST /api/sensors — Ingest Real Hardware Sensor Data
app.post('/api/sensors', (req, res) => {
  db.stats.totalPacketsReceived++

  const validation = validateReading(req.body)
  if (!validation.valid) {
    db.stats.totalPacketsRejected++
    saveDb()
    return res.status(400).json({
      status: 'error',
      message: 'Invalid sensor data payload',
      errors: validation.errors,
    })
  }

  const {
    assetId = db.settings.assetId || 'MOTOR-001',
    deviceId = db.settings.deviceId || 'ESP32-001',
    timestamp = new Date().toISOString(),
    temperature = null,
    rotationDetected = false,
    rpm = null,
    cycleCount = null,
    vibration = null,
    current = null,
    voltage = null,
    ds18b20Connected,
    mpu6050Connected,
  } = req.body

  // Duplicate packet guard (same deviceId + timestamp)
  const isDuplicate = db.records.slice(-10).some(r => r.deviceId === deviceId && r.timestamp === timestamp)
  if (isDuplicate) {
    return res.status(200).json({ status: 'duplicate_ignored', message: 'Reading already recorded' })
  }

  const tempVal = isValidTemperature(temperature) ? +Number(temperature).toFixed(1) : null
  const rpmVal = rpm !== null && rpm !== undefined ? Math.round(Number(rpm)) : null
  const cycleVal = cycleCount !== null && cycleCount !== undefined ? Math.round(Number(cycleCount)) : null
  const vibVal = vibration !== null && vibration !== undefined ? +Number(vibration).toFixed(2) : null
  const curVal = current !== null && current !== undefined ? +Number(current).toFixed(2) : null
  const volVal = voltage !== null && voltage !== undefined ? +Number(voltage).toFixed(2) : null

  // Track hardware online transition
  if (lastHardwareOnlineState !== 'ONLINE') {
    lastHardwareOnlineState = 'ONLINE'
    addEvent({
      type: 'HARDWARE_CONNECTED',
      severity: 'NORMAL',
      assetId,
      deviceId,
      title: 'ESP32 hardware connected',
      detail: `Live telemetry stream started from ${deviceId}.`,
      timestamp,
    })
  }

  // Compute health & temperature classification
  const { score: healthScore, operatingState, tempClassification } = computeRealHealth(tempVal, rpmVal, vibVal, db.settings)
  const trendRate = tempVal !== null ? computeTempTrendCPerMin(assetId, tempVal, timestamp) : null

  const sensorStatus = {
    ds18b20: tempVal !== null ? 'CONNECTED' : (ds18b20Connected === false ? 'DISCONNECTED' : 'NO_DATA'),
    irSensor: (rpmVal !== null || cycleVal !== null || rotationDetected) ? 'CONNECTED' : 'DISCONNECTED',
    mpu6050: vibVal !== null ? 'CONNECTED' : (mpu6050Connected === false ? 'NOT_CONNECTED' : 'NOT_CONNECTED'),
    currentSensor: curVal !== null ? 'CONNECTED' : 'UNAVAILABLE',
    voltageSensor: volVal !== null ? 'CONNECTED' : 'UNAVAILABLE',
  }

  const record = {
    id: `rec_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    assetId,
    deviceId,
    timestamp,
    temperature: tempVal,
    rotationDetected: Boolean(rotationDetected),
    rpm: rpmVal,
    cycleCount: cycleVal,
    vibration: vibVal,
    current: curVal,
    voltage: volVal,
    healthScore,
    anomalyScore: tempClassification?.deviationPct ?? 0,
    anomalyStatus: tempClassification?.state || 'NO_DATA',
    operatingState,
    trendRateCPerMin: trendRate,
    dataSource: 'REAL_SENSOR',
    sensorStatus,
  }

  db.records.push(record)
  db.stats.totalPacketsAccepted++
  db.stats.lastPacketTimestamp = timestamp
  db.stats.activeDeviceId = deviceId

  // Session + Anomaly lifecycle
  updateSession(assetId, deviceId, record)
  const anomalyIncident = processTemperatureAnomalyState(record, tempClassification, trendRate)
  saveDb()

  // Push live updates via SSE
  broadcastSSE('reading', record)
  broadcastSSE('device_status', {
    isOnline: true,
    connectionState: 'ONLINE',
    secondsAgo: 0,
    statusText: 'REAL HARDWARE CONNECTED',
  })

  console.log(`[ESP32] ${assetId} | Temp: ${tempVal ?? 'N/A'}°C (${operatingState}) | RPM: ${rpmVal ?? 'N/A'} | Vib: ${vibVal ?? 'N/A'} | Health: ${healthScore ?? 'N/A'}%`)

  res.status(201).json({
    status: 'success',
    recordId: record.id,
    healthScore,
    anomalyStatus: record.anomalyStatus,
    operatingState,
    activeAnomalyId: anomalyIncident?.status === 'ACTIVE' ? anomalyIncident.id : null,
    timestamp,
  })
})

// 2. GET /api/sensors/latest
app.get('/api/sensors/latest', (req, res) => {
  const assetId = req.query.assetId || null
  const st = computeConnectionStatus(assetId)
  const activeAnomaly = db.anomalies.find(
    a => (!assetId || a.assetId === assetId) && a.status === 'ACTIVE'
  ) || null

  res.json({
    latest: st.latest,
    isOnline: st.isOnline,
    connectionState: st.connectionState,
    secondsAgo: st.secondsAgo,
    statusText: st.statusText,
    totalRecords: st.totalRecords,
    activeSession: activeSession || null,
    activeAnomaly,
    sensorStatus: st.latest?.sensorStatus || {
      ds18b20: 'NO_DATA',
      irSensor: 'NO_DATA',
      mpu6050: 'NOT_CONNECTED',
      currentSensor: 'UNAVAILABLE',
      voltageSensor: 'UNAVAILABLE',
    },
    settings: db.settings,
  })
})

// 3. GET /api/sensors/history
app.get('/api/sensors/history', (req, res) => {
  const assetId = req.query.assetId || null
  const range = (req.query.range || 'all').toLowerCase()
  let records = assetId ? db.records.filter(r => r.assetId === assetId) : [...db.records]

  const now = Date.now()
  if (range === 'live') records = records.slice(-60)
  else if (range === '1h') records = records.filter(r => new Date(r.timestamp).getTime() >= now - 3600 * 1000)
  else if (range === '6h') records = records.filter(r => new Date(r.timestamp).getTime() >= now - 6 * 3600 * 1000)
  else if (range === '24h') records = records.filter(r => new Date(r.timestamp).getTime() >= now - 24 * 3600 * 1000)
  else if (range === '7d') records = records.filter(r => new Date(r.timestamp).getTime() >= now - 7 * 24 * 3600 * 1000)

  const temps = records.map(r => r.temperature).filter(isValidTemperature)
  const abnormalCount = records.filter(r => ['WARNING', 'ABNORMAL', 'CRITICAL'].includes(r.anomalyStatus)).length

  res.json({
    count: records.length,
    range,
    analytics: {
      minTemp: temps.length ? Math.min(...temps) : null,
      maxTemp: temps.length ? Math.max(...temps) : null,
      avgTemp: temps.length ? +(temps.reduce((a, b) => a + b, 0) / temps.length).toFixed(1) : null,
      abnormalReadings: abnormalCount,
      anomaliesCount: db.anomalies.filter(a => !assetId || a.assetId === assetId).length,
    },
    records,
  })
})

// 4. GET /api/sensors/sessions
app.get('/api/sensors/sessions', (req, res) => {
  const assetId = req.query.assetId
  const sessions = assetId ? db.sessions.filter(s => s.assetId === assetId) : db.sessions
  res.json({ sessions })
})

// 5. GET /api/anomalies & actions
app.get('/api/anomalies', (req, res) => {
  const assetId = req.query.assetId
  const anomalies = assetId ? db.anomalies.filter(a => a.assetId === assetId) : db.anomalies
  res.json({ anomalies })
})

app.patch('/api/anomalies/:id/acknowledge', (req, res) => {
  const anom = db.anomalies.find(a => a.id === req.params.id)
  if (!anom) return res.status(404).json({ error: 'Anomaly not found' })
  anom.acknowledged = true
  anom.acknowledgedAt = new Date().toISOString()
  addEvent({
    type: 'ANOMALY_ACKNOWLEDGED',
    severity: 'INFO',
    assetId: anom.assetId,
    title: `Anomaly acknowledged (${anom.severity})`,
    detail: `Operator acknowledged temperature anomaly (peak ${anom.peakTemperature ?? anom.currentTemperature}°C).`,
  })
  saveDb()
  broadcastSSE('anomaly_updated', anom)
  res.json({ status: 'success', anomaly: anom })
})

app.patch('/api/anomalies/:id/resolve', (req, res) => {
  const anom = db.anomalies.find(a => a.id === req.params.id)
  if (!anom) return res.status(404).json({ error: 'Anomaly not found' })
  anom.status = 'RESOLVED'
  anom.recoveredAt = anom.recoveredAt || new Date().toISOString()
  addEvent({
    type: 'RECOVERY',
    severity: 'NORMAL',
    assetId: anom.assetId,
    title: `Anomaly manually resolved`,
    detail: `Operator closed temperature anomaly incident.`,
  })
  saveDb()
  broadcastSSE('anomaly_updated', anom)
  res.json({ status: 'success', anomaly: anom })
})

// 6. GET /api/events — Timeline events
app.get('/api/events', (req, res) => {
  const assetId = req.query.assetId
  const events = assetId ? db.events.filter(e => e.assetId === assetId) : db.events
  res.json({ events })
})

// 7. GET/PATCH/POST /api/maintenance
app.get('/api/maintenance', (req, res) => {
  const assetId = req.query.assetId
  const items = assetId ? db.maintenance.filter(m => m.assetId === assetId) : db.maintenance
  res.json({ items })
})

app.post('/api/maintenance', (req, res) => {
  const { title, summary, suggestedInspection, priority = 'MEDIUM', assetId } = req.body || {}
  if (!title) return res.status(400).json({ error: 'Title is required' })
  const item = {
    id: `mnt_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    anomalyId: null,
    assetId: assetId || db.settings.assetId,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: 'Pending',
    priority,
    title,
    summary: summary || '',
    suggestedInspection: suggestedInspection || 'Perform routine physical check.',
    notes: '',
    dataSource: 'REAL_SENSOR',
  }
  db.maintenance.unshift(item)
  addEvent({ type: 'MAINTENANCE', severity: 'INFO', assetId: item.assetId, title: `Maintenance task added: ${title}`, detail: summary || '' })
  saveDb()
  res.status(201).json({ status: 'success', item })
})

app.patch('/api/maintenance/:id', (req, res) => {
  const item = db.maintenance.find(m => m.id === req.params.id)
  if (!item) return res.status(404).json({ error: 'Maintenance item not found' })
  const allowed = ['Pending', 'In Progress', 'Completed']
  if (req.body.status && !allowed.includes(req.body.status)) {
    return res.status(400).json({ error: `Status must be one of: ${allowed.join(', ')}` })
  }
  if (req.body.status) item.status = req.body.status
  if (req.body.notes !== undefined) item.notes = String(req.body.notes)
  item.updatedAt = new Date().toISOString()

  addEvent({
    type: 'MAINTENANCE',
    severity: 'INFO',
    assetId: item.assetId,
    title: `Inspection marked ${item.status}: ${item.title}`,
    detail: item.notes || 'Status updated by operator.',
  })
  saveDb()
  res.json({ status: 'success', item })
})

// 8. GET/PUT /api/settings
app.get('/api/settings', (req, res) => {
  res.json({ settings: db.settings, localIps: getLocalIps() })
})

app.put('/api/settings', (req, res) => {
  const validation = validateSettings(req.body || {})
  if (!validation.valid) {
    return res.status(400).json({ status: 'error', errors: validation.errors })
  }
  db.settings = mergeSettings({
    ...db.settings,
    ...req.body,
    temperature: { ...db.settings.temperature, ...(req.body.temperature || {}) },
    vibration: { ...db.settings.vibration, ...(req.body.vibration || {}) },
    rpm: { ...db.settings.rpm, ...(req.body.rpm || {}) },
    notifications: { ...db.settings.notifications, ...(req.body.notifications || {}) },
  })
  addEvent({
    type: 'SETTINGS_UPDATED',
    severity: 'INFO',
    assetId: db.settings.assetId,
    title: 'Monitoring thresholds updated',
    detail: `Baseline ${db.settings.temperature.baseline}°C | Warn ${db.settings.temperature.warning}°C | Abnormal ${db.settings.temperature.abnormal}°C | Crit ${db.settings.temperature.critical}°C`,
  })
  saveDb()
  broadcastSSE('settings', db.settings)
  res.json({ status: 'success', settings: db.settings })
})

// 9. GET /api/device/status
app.get('/api/device/status', (req, res) => {
  const st = computeConnectionStatus()
  res.json({
    deviceId: db.stats.activeDeviceId || db.settings.deviceId,
    isOnline: st.isOnline,
    connectionState: st.connectionState,
    statusText: st.statusText,
    lastPacketSecondsAgo: st.secondsAgo,
    stats: db.stats,
    localIps: getLocalIps(),
    serverTime: new Date().toISOString(),
    sensors: st.latest?.sensorStatus || {
      ds18b20: 'NO_DATA',
      irSensor: 'NO_DATA',
      mpu6050: 'NOT_CONNECTED',
      currentSensor: 'UNAVAILABLE',
      voltageSensor: 'UNAVAILABLE',
    },
  })
})

// 10. GET /api/diagnostics
app.get('/api/diagnostics', (req, res) => {
  res.json({
    server: { uptimeSeconds: Math.round(process.uptime()), host: HOST, port: PORT, localIps: getLocalIps() },
    database: {
      totalRealRecords: db.records.length,
      totalSessions: db.sessions.length,
      totalAnomalies: db.anomalies.length,
      totalEvents: db.events.length,
      totalMaintenance: db.maintenance.length,
      dbFileSizeKb: fs.existsSync(DB_FILE) ? +(fs.statSync(DB_FILE).size / 1024).toFixed(1) : 0,
    },
    hardwareStats: db.stats,
    latestRecord: db.records[db.records.length - 1] || null,
  })
})

// 11. GET /api/sensors/stream — SSE
app.get('/api/sensors/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream')
  res.setHeader('Cache-Control', 'no-cache')
  res.setHeader('Connection', 'keep-alive')
  res.flushHeaders()

  const clientId = Date.now() + Math.random()
  sseClients.push({ id: clientId, res })

  res.write(`event: connected\ndata: ${JSON.stringify({ status: 'connected', time: new Date().toISOString() })}\n\n`)
  const st = computeConnectionStatus()
  res.write(`event: device_status\ndata: ${JSON.stringify({
    isOnline: st.isOnline,
    connectionState: st.connectionState,
    secondsAgo: st.secondsAgo,
    statusText: st.statusText,
  })}\n\n`)
  if (st.latest) {
    res.write(`event: reading\ndata: ${JSON.stringify(st.latest)}\n\n`)
  }

  const keepAlive = setInterval(() => {
    try { res.write(': ping\n\n') } catch { /* ignore */ }
  }, 15000)

  req.on('close', () => {
    clearInterval(keepAlive)
    sseClients = sseClients.filter(c => c.id !== clientId)
  })
})

// 12. GET /api/sensors/export — CSV
app.get('/api/sensors/export', (req, res) => {
  const assetId = req.query.assetId
  const records = assetId ? db.records.filter(r => r.assetId === assetId) : db.records

  const headers = [
    'Timestamp', 'Asset ID', 'Device ID', 'Temperature (°C)', 'RPM', 'Cycle Count',
    'Vibration (g)', 'Current (A)', 'Voltage (V)', 'Health Score (%)',
    'Anomaly Status', 'Machine State', 'Data Source',
  ]
  const rows = records.map(r => [
    `"${r.timestamp}"`, `"${r.assetId}"`, `"${r.deviceId}"`,
    r.temperature ?? '', r.rpm ?? '', r.cycleCount ?? '',
    r.vibration ?? '', r.current ?? '', r.voltage ?? '',
    r.healthScore ?? '', `"${r.anomalyStatus || 'NORMAL'}"`,
    `"${r.operatingState || 'NORMAL'}"`, `"${r.dataSource || 'REAL_SENSOR'}"`,
  ])

  const csv = [headers.join(','), ...rows.map(row => row.join(','))].join('\n')
  res.setHeader('Content-Type', 'text/csv')
  res.setHeader('Content-Disposition', `attachment; filename="MechSight_Real_Hardware_${new Date().toISOString().slice(0, 10)}.csv"`)
  res.send(csv)
})

// 13. POST /api/sensors/clear
app.post('/api/sensors/clear', (req, res) => {
  db.records = []
  db.sessions = []
  db.anomalies = []
  db.events = []
  db.maintenance = []
  activeSession = null
  lastHardwareOnlineState = null
  db.stats = createEmptyDb().stats
  saveDb()
  broadcastSSE('cleared', { time: new Date().toISOString() })
  res.json({ status: 'success', message: 'Real sensor database cleared (settings preserved).' })
})

// Serve production frontend if built
const DIST_DIR = path.join(__dirname, 'dist')
if (fs.existsSync(DIST_DIR)) {
  app.use(express.static(DIST_DIR))
  app.use((req, res, next) => {
    if (req.method === 'GET' && !req.path.startsWith('/api')) {
      return res.sendFile(path.join(DIST_DIR, 'index.html'))
    }
    next()
  })
}

app.listen(PORT, HOST, () => {
  const ips = getLocalIps()
  console.log('\n===============================================================')
  console.log('  MechSight Real Hardware API Server Online (v2.0)')
  console.log(`  Listening on: http://0.0.0.0:${PORT}`)
  console.log(`  Local Access: http://localhost:${PORT}`)
  console.log('  ESP32 Wi-Fi Ingestion Target URL:')
  ips.forEach(ip => console.log(`     -> http://${ip.address}:${PORT}/api/sensors  (${ip.interface})`))
  console.log('===============================================================\n')
})
