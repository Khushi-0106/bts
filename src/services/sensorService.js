// ============================================================================
// sensorService.js — Real Hardware Telemetry & SSE Client Service
// ============================================================================

export async function fetchLatestHardwareReading(assetId) {
  try {
    const q = assetId ? `?assetId=${encodeURIComponent(assetId)}` : ''
    const res = await fetch(`/api/sensors/latest${q}`)
    if (res.ok) return await res.json()
  } catch { /* backend offline */ }
  return {
    latest: null,
    isOnline: false,
    connectionState: 'OFFLINE',
    secondsAgo: null,
    statusText: 'HARDWARE NOT CONNECTED',
    totalRecords: 0,
    activeAnomaly: null,
    sensorStatus: {
      ds18b20: 'NO_DATA',
      irSensor: 'NO_DATA',
      mpu6050: 'NOT_CONNECTED',
      currentSensor: 'UNAVAILABLE',
      voltageSensor: 'UNAVAILABLE',
    },
  }
}

export async function fetchHardwareHistory(assetId, range = 'all') {
  try {
    const params = new URLSearchParams()
    if (assetId) params.set('assetId', assetId)
    if (range) params.set('range', range)
    const res = await fetch(`/api/sensors/history?${params.toString()}`)
    if (res.ok) return await res.json()
  } catch { /* ignore */ }
  return { count: 0, range, analytics: {}, records: [] }
}

export async function fetchHardwareSessions(assetId) {
  try {
    const q = assetId ? `?assetId=${encodeURIComponent(assetId)}` : ''
    const res = await fetch(`/api/sensors/sessions${q}`)
    if (res.ok) {
      const data = await res.json()
      return data.sessions || []
    }
  } catch { /* ignore */ }
  return []
}

export async function fetchHardwareAnomalies(assetId) {
  try {
    const q = assetId ? `?assetId=${encodeURIComponent(assetId)}` : ''
    const res = await fetch(`/api/anomalies${q}`)
    if (res.ok) {
      const data = await res.json()
      return data.anomalies || []
    }
  } catch { /* ignore */ }
  return []
}

export async function acknowledgeHardwareAnomaly(id) {
  const res = await fetch(`/api/anomalies/${encodeURIComponent(id)}/acknowledge`, { method: 'PATCH' })
  return res.ok ? await res.json() : null
}

export async function resolveHardwareAnomaly(id) {
  const res = await fetch(`/api/anomalies/${encodeURIComponent(id)}/resolve`, { method: 'PATCH' })
  return res.ok ? await res.json() : null
}

export async function fetchHardwareEvents(assetId) {
  try {
    const q = assetId ? `?assetId=${encodeURIComponent(assetId)}` : ''
    const res = await fetch(`/api/events${q}`)
    if (res.ok) {
      const data = await res.json()
      return data.events || []
    }
  } catch { /* ignore */ }
  return []
}

export async function fetchMaintenanceItems(assetId) {
  try {
    const q = assetId ? `?assetId=${encodeURIComponent(assetId)}` : ''
    const res = await fetch(`/api/maintenance${q}`)
    if (res.ok) {
      const data = await res.json()
      return data.items || []
    }
  } catch { /* ignore */ }
  return []
}

export async function updateMaintenanceItem(id, payload) {
  const res = await fetch(`/api/maintenance/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.ok ? await res.json() : null
}

export async function createMaintenanceItem(payload) {
  const res = await fetch('/api/maintenance', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  return res.ok ? await res.json() : null
}

export async function fetchSettings() {
  try {
    const res = await fetch('/api/settings')
    if (res.ok) return await res.json()
  } catch { /* ignore */ }
  return null
}

export async function saveSettings(payload) {
  const res = await fetch('/api/settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await res.json().catch(() => ({}))
  return { ok: res.ok, data }
}

export async function fetchDeviceDiagnostics() {
  try {
    const res = await fetch('/api/device/status')
    if (res.ok) return await res.json()
  } catch { /* ignore */ }
  return null
}

/**
 * Opens an SSE connection to /api/sensors/stream for zero-latency live push.
 */
export function connectHardwareStream(handlers = {}) {
  let es = null
  try {
    es = new EventSource('/api/sensors/stream')

    es.addEventListener('reading', (e) => {
      try { handlers.onReading?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('device_status', (e) => {
      try { handlers.onDeviceStatus?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('anomaly', (e) => {
      try { handlers.onAnomaly?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('anomaly_updated', (e) => {
      try { handlers.onAnomalyUpdated?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('recovery', (e) => {
      try { handlers.onRecovery?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('timeline_event', (e) => {
      try { handlers.onEvent?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('settings', (e) => {
      try { handlers.onSettings?.(JSON.parse(e.data)) } catch { /* ignore */ }
    })
    es.addEventListener('cleared', () => {
      handlers.onCleared?.()
    })
    es.onerror = () => {
      handlers.onError?.()
    }
  } catch {
    handlers.onError?.()
  }
  return () => {
    if (es) es.close()
  }
}
