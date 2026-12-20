// ============================================================================
// tempAnomalyEngine.js — Shared Explainable Temperature Anomaly Engine
// ============================================================================
// Used by BOTH the Node.js backend (server.js) and the React frontend.
// Pure ESM module with zero browser-only or Node-only dependencies.
//
// IMPORTANT DATA INTEGRITY RULES:
// - Never fabricate missing sensor measurements.
// - Never present possible causes as confirmed mechanical diagnoses.
// - Classify states strictly against configured machine-specific thresholds.
// ============================================================================

export const DEFAULT_TEMP_THRESHOLDS = {
  baseline: 35.0,
  warning: 45.0,
  abnormal: 55.0,
  critical: 65.0,
  baselineDeviationWarn: 10.0,
  hysteresis: 1.5,
}

export const DEFAULT_SETTINGS = {
  assetId: 'MOTOR-001',
  machineName: 'Industrial DC Motor — ESP32 Testbed',
  deviceId: 'ESP32-001',
  location: 'AIoT Hardware Testbed — Rig 1',
  esp32Ip: '',
  monitoringIntervalSec: 1,
  staleTimeoutSec: 10,
  dataRetentionDays: 30,
  sensitivity: 'normal', // 'low' | 'normal' | 'high'
  temperature: { ...DEFAULT_TEMP_THRESHOLDS },
  vibration: {
    baseline: 0.28,
    warning: 0.50,
    critical: 0.85,
  },
  rpm: {
    baseline: 285,
    minWarning: 200,
    minCritical: 120,
    maxWarning: 350,
    maxCritical: 450,
  },
  notifications: {
    inAppAlerts: true,
    criticalOnly: false,
    soundAlerts: false,
  },
}

const SENSITIVITY_OFFSETS = {
  low: 2.0,
  normal: 0.0,
  high: -2.0,
}

export const SEVERITY_RANK = {
  NORMAL: 0,
  WARNING: 1,
  ABNORMAL: 2,
  CRITICAL: 3,
}

export function normalizeThresholds(raw) {
  const t = { ...DEFAULT_TEMP_THRESHOLDS, ...(raw || {}) }
  return {
    baseline: Number(t.baseline),
    warning: Number(t.warning),
    abnormal: Number(t.abnormal),
    critical: Number(t.critical),
    baselineDeviationWarn: Number(t.baselineDeviationWarn ?? 10),
    hysteresis: Number(t.hysteresis ?? 1.5),
  }
}

export function isValidTemperature(value) {
  if (value === null || value === undefined || value === '') return false
  const n = Number(value)
  if (!Number.isFinite(n)) return false
  // DS18B20 returns -127.0 when disconnected; valid range -40..125 C
  if (n <= -126 || n < -40 || n > 125) return false
  return true
}

/**
 * Classifies a temperature reading against configured thresholds & sensitivity.
 */
export function classifyTemperature(temp, rawThresholds = DEFAULT_TEMP_THRESHOLDS, sensitivity = 'normal') {
  if (!isValidTemperature(temp)) {
    return {
      valid: false,
      state: 'NO_DATA',
      severity: 'NO_DATA',
      deviation: null,
      deviationPct: null,
      thresholdExceeded: null,
      thresholdLabel: null,
      effectiveThresholds: normalizeThresholds(rawThresholds),
      summary: 'No valid DS18B20 temperature reading is available.',
    }
  }

  const value = +Number(temp).toFixed(1)
  const th = normalizeThresholds(rawThresholds)
  const offset = SENSITIVITY_OFFSETS[sensitivity] ?? 0
  const effWarn = +(Math.max(th.baseline + 1, th.warning + offset)).toFixed(1)
  const effAbnormal = +(Math.max(effWarn + 1, th.abnormal + offset)).toFixed(1)
  const effCrit = +(Math.max(effAbnormal + 1, th.critical + offset)).toFixed(1)
  const effDevWarn = +(Math.max(2, th.baselineDeviationWarn + offset)).toFixed(1)

  const deviation = +(value - th.baseline).toFixed(1)
  const rangeSpan = Math.max(1, effCrit - th.baseline)
  const deviationPct = Math.round(Math.max(0, (deviation / rangeSpan) * 100))

  let state = 'NORMAL'
  let thresholdExceeded = null
  let thresholdLabel = null
  let summary = `Temperature (${value}°C) is within the normal operating range below ${effWarn}°C.`

  if (value >= effCrit) {
    state = 'CRITICAL'
    thresholdExceeded = effCrit
    thresholdLabel = `Critical Limit (${effCrit}°C)`
    summary = `Temperature (${value}°C) has exceeded the critical safety limit of ${effCrit}°C (+${deviation}°C above baseline).`
  } else if (value >= effAbnormal) {
    state = 'ABNORMAL'
    thresholdExceeded = effAbnormal
    thresholdLabel = `Abnormal Threshold (${effAbnormal}°C)`
    summary = `Temperature (${value}°C) has exceeded the abnormal operating threshold of ${effAbnormal}°C (+${deviation}°C above baseline).`
  } else if (value >= effWarn) {
    state = 'WARNING'
    thresholdExceeded = effWarn
    thresholdLabel = `Warning Threshold (${effWarn}°C)`
    summary = `Temperature (${value}°C) has reached the warning zone (≥ ${effWarn}°C, +${deviation}°C above baseline).`
  } else if (deviation >= effDevWarn) {
    state = 'WARNING'
    thresholdExceeded = +(th.baseline + effDevWarn).toFixed(1)
    thresholdLabel = `Baseline Deviation (+${effDevWarn}°C)`
    summary = `Temperature (${value}°C) shows an elevated rise of +${deviation}°C relative to the configured baseline (${th.baseline}°C).`
  }

  return {
    valid: true,
    value,
    state,
    severity: state,
    deviation,
    deviationPct,
    thresholdExceeded,
    thresholdLabel,
    marginToCritical: +(effCrit - value).toFixed(1),
    effectiveThresholds: {
      baseline: th.baseline,
      warning: effWarn,
      abnormal: effAbnormal,
      critical: effCrit,
      baselineDeviationWarn: effDevWarn,
      hysteresis: th.hysteresis,
    },
    summary,
  }
}

/**
 * Generates full explainable temperature anomaly analysis using ONLY available real evidence.
 */
export function buildExplainableAnalysis({
  reading,
  settings = DEFAULT_SETTINGS,
  trendRateCPerMin = null,
  durationSeconds = 0,
  startedAt = null,
  peakTemperature = null,
}) {
  const th = settings?.temperature || DEFAULT_TEMP_THRESHOLDS
  const vibCfg = settings?.vibration || DEFAULT_SETTINGS.vibration
  const rpmCfg = settings?.rpm || DEFAULT_SETTINGS.rpm
  const sensitivity = settings?.sensitivity || 'normal'

  const cls = classifyTemperature(reading?.temperature, th, sensitivity)
  if (!cls.valid) {
    return null
  }

  const temp = cls.value
  const vib = reading?.vibration !== null && reading?.vibration !== undefined && Number.isFinite(Number(reading.vibration))
    ? Number(reading.vibration)
    : null
  const rpm = reading?.rpm !== null && reading?.rpm !== undefined && Number.isFinite(Number(reading.rpm))
    ? Number(reading.rpm)
    : null
  const current = reading?.current !== null && reading?.current !== undefined && Number.isFinite(Number(reading.current))
    ? Number(reading.current)
    : null
  const voltage = reading?.voltage !== null && reading?.voltage !== undefined && Number.isFinite(Number(reading.voltage))
    ? Number(reading.voltage)
    : null

  const highVib = vib !== null && vib >= vibCfg.warning
  const critVib = vib !== null && vib >= vibCfg.critical
  const lowRpm = rpm !== null && rpm > 0 && rpm <= rpmCfg.minWarning
  const highRpm = rpm !== null && rpm >= rpmCfg.maxWarning
  const motorStopped = rpm !== null && rpm === 0
  const highCurrent = current !== null && current >= 6.0
  const lowVoltage = voltage !== null && voltage <= 10.5

  // Build sensor correlation summary (strictly from actually measured channels)
  const measuredChannels = ['DS18B20 Temperature']
  const findings = []
  if (vib !== null) {
    measuredChannels.push('MPU6050 Vibration')
    if (critVib) findings.push(`Vibration is critically elevated (${vib.toFixed(2)} g, limit ${vibCfg.critical} g).`)
    else if (highVib) findings.push(`Vibration is elevated (${vib.toFixed(2)} g, warning ${vibCfg.warning} g).`)
    else findings.push(`Vibration is within nominal bounds (${vib.toFixed(2)} g).`)
  }
  if (rpm !== null) {
    measuredChannels.push('IR Optical RPM')
    if (motorStopped) findings.push('Motor shaft appears stopped (0 RPM) while temperature remains elevated.')
    else if (lowRpm) findings.push(`Rotation speed is lower than baseline (${rpm} RPM vs ${rpmCfg.baseline} RPM nominal), suggesting possible drag or overload.`)
    else if (highRpm) findings.push(`Rotation speed is above nominal (${rpm} RPM vs ${rpmCfg.baseline} RPM baseline).`)
    else findings.push(`Rotation speed is steady (${rpm} RPM).`)
  }
  if (current !== null) {
    measuredChannels.push('Current Sensor')
    if (highCurrent) findings.push(`Current draw is elevated (${current.toFixed(2)} A).`)
    else findings.push(`Current draw is nominal (${current.toFixed(2)} A).`)
  }
  if (voltage !== null) {
    measuredChannels.push('Voltage Sensor')
    if (lowVoltage) findings.push(`Supply voltage is depressed (${voltage.toFixed(2)} V).`)
    else findings.push(`Supply voltage is nominal (${voltage.toFixed(2)} V).`)
  }

  let correlationHeadline = 'Temperature-only observation (no secondary abnormal sensor readings).'
  if (highVib && highCurrent) {
    correlationHeadline = 'High temperature correlates with elevated vibration AND high current — mechanical friction or severe overload should be prioritized during inspection.'
  } else if (highVib) {
    correlationHeadline = 'High temperature correlates with elevated MPU6050 vibration — mechanical friction, misalignment, or bearing wear are higher-priority possibilities.'
  } else if (highCurrent) {
    correlationHeadline = 'High temperature correlates with elevated current draw — electrical overload, binding, or winding stress are higher-priority possibilities.'
  } else if (lowRpm) {
    correlationHeadline = 'High temperature correlates with reduced RPM — possible mechanical drag, heavy load, or insufficient supply torque.'
  } else if (vib === null && current === null) {
    correlationHeadline = 'Only DS18B20 temperature (and optionally IR RPM) is currently available. Secondary vibration/current evidence is not connected, so prioritize cooling, ventilation, and direct physical inspection.'
  }

  // A. Detected Problem
  const detectedProblem = {
    headline: cls.state === 'NORMAL'
      ? 'TEMPERATURE WITHIN NORMAL RANGE'
      : `TEMPERATURE ${cls.state} DETECTED`,
    currentTemperature: temp,
    baselineTemperature: cls.effectiveThresholds.baseline,
    warningThreshold: cls.effectiveThresholds.warning,
    abnormalThreshold: cls.effectiveThresholds.abnormal,
    criticalThreshold: cls.effectiveThresholds.critical,
    deviation: cls.deviation,
    deviationLabel: `${cls.deviation >= 0 ? '+' : ''}${cls.deviation.toFixed(1)} °C`,
    thresholdExceeded: cls.thresholdExceeded,
    thresholdLabel: cls.thresholdLabel,
    marginToCritical: cls.marginToCritical,
    severity: cls.state,
    detectedAt: startedAt || reading?.timestamp || new Date().toISOString(),
    durationSeconds: Math.max(0, Math.round(durationSeconds || 0)),
    peakTemperature: peakTemperature !== null ? Math.max(peakTemperature, temp) : temp,
    trendRateCPerMin: trendRateCPerMin !== null ? +Number(trendRateCPerMin).toFixed(2) : null,
    summary: cls.summary,
  }

  // B. Possible Root Causes (explicitly framed as possibilities, NOT confirmed faults)
  const possibleCauses = [
    {
      id: 'cooling_ventilation',
      name: 'Insufficient Cooling or Ventilation',
      relevance: (!highVib && !highCurrent) ? 'HIGH' : 'MEDIUM',
      explanation: 'Blocked air vents, dust accumulation, or restricted airflow prevents heat from dissipating off the motor housing.',
      whyTempRises: 'When generated heat exceeds the rate of passive or forced convective cooling, housing and winding temperatures climb steadily.',
      inspectionMethod: 'Visually check cooling fins, fan blades, vents, and surrounding clearance with the machine safely de-energized.',
      evidenceStatus: (!highVib && !highCurrent) ? 'POSSIBLE_PRIMARY' : 'POSSIBLE_NO_CORROBORATING_SENSOR',
      evidenceNote: (!highVib && !highCurrent)
        ? 'Consistent with temperature rise occurring without elevated vibration or current readings.'
        : 'Cannot be ruled out without physical airflow inspection.',
    },
    {
      id: 'motor_overload',
      name: 'Motor Overload',
      relevance: (highCurrent || lowRpm) ? 'HIGH' : 'MEDIUM',
      explanation: 'The driven mechanical load exceeds the motor’s continuous rated torque capacity.',
      whyTempRises: 'Higher torque demand forces the motor to draw more current, increasing copper (I²R) heating losses in the windings.',
      inspectionMethod: 'Compare actual driven load against nameplate rating and verify free rotation when uncoupled.',
      evidenceStatus: highCurrent ? 'SUPPORTED_BY_SENSOR' : (lowRpm ? 'CORRELATED_WITH_RPM' : 'NOT_MEASURED'),
      evidenceNote: highCurrent
        ? `Elevated current (${current.toFixed(2)} A) is consistent with overload conditions.`
        : lowRpm
          ? `Reduced RPM (${rpm} RPM) may indicate increased load drag.`
          : current === null
            ? 'Current sensor (ACS712) is not connected — verify load manually.'
            : `Current (${current.toFixed(2)} A) is currently within normal bounds.`,
    },
    {
      id: 'mechanical_friction',
      name: 'Excessive Mechanical Friction',
      relevance: (highVib || lowRpm) ? 'HIGH' : 'MEDIUM',
      explanation: 'Rubbing components, misaligned shafts, overly tight belts, or dry sliding surfaces create drag.',
      whyTempRises: 'Mechanical energy lost to friction converts directly into localized heat that conducts into the motor casing.',
      inspectionMethod: 'After isolating power and letting the unit cool, rotate the shaft by hand to check for roughness, tight spots, or rubbing noise.',
      evidenceStatus: highVib ? 'SUPPORTED_BY_SENSOR' : 'POSSIBLE_NO_CORROBORATING_SENSOR',
      evidenceNote: highVib
        ? `MPU6050 vibration (${vib.toFixed(2)} g) is elevated, which can accompany friction or misalignment.`
        : vib === null
          ? 'MPU6050 vibration sensor is not connected — cannot confirm or rule out vibration evidence.'
          : `Vibration (${vib.toFixed(2)} g) is currently nominal.`,
    },
    {
      id: 'bearing_wear',
      name: 'Worn-Out or Damaged Bearings',
      relevance: highVib ? 'HIGH' : 'LOW',
      explanation: 'Degraded lubrication, contamination, or surface pitting inside bearings increases rolling resistance.',
      whyTempRises: 'Damaged bearing races produce localized frictional heating and transfer heat along the shaft to the housing.',
      inspectionMethod: 'Listen for abnormal grinding/whining noises and inspect bearing temperature & axial play (requires physical check).',
      evidenceStatus: highVib ? 'SUPPORTED_BY_SENSOR' : (vib === null ? 'NOT_MEASURED' : 'UNCORROBORATED'),
      evidenceNote: highVib
        ? `Elevated vibration (${vib.toFixed(2)} g) warrants bearing inspection — still NOT a confirmed diagnosis.`
        : vib === null
          ? 'Vibration sensor not connected; temperature alone cannot confirm bearing condition.'
          : `Vibration (${vib.toFixed(2)} g) does not currently indicate severe bearing shock.`,
    },
    {
      id: 'electrical_fault',
      name: 'Electrical Faults (Wiring / Winding / Supply)',
      relevance: (highCurrent || lowVoltage) ? 'HIGH' : 'LOW',
      explanation: 'Loose terminals, voltage imbalance/drop, driver faults, or degraded winding insulation increase losses.',
      whyTempRises: 'Contact resistance at loose joints generates heat, and low supply voltage can force higher current draw for the same power.',
      inspectionMethod: 'Check terminal tightness, measure supply voltage under load, and inspect driver (L298N) and insulation condition.',
      evidenceStatus: (highCurrent || lowVoltage) ? 'SUPPORTED_BY_SENSOR' : 'NOT_MEASURED',
      evidenceNote: lowVoltage
        ? `Supply voltage (${voltage.toFixed(2)} V) is below nominal range.`
        : (current === null && voltage === null)
          ? 'Current/voltage sensors are not connected — perform manual multimeter inspection.'
          : 'No corroborating electrical abnormality detected from connected channels.',
    },
    {
      id: 'excessive_current',
      name: 'Excessive Current Consumption',
      relevance: highCurrent ? 'HIGH' : 'MEDIUM',
      explanation: 'Sustained over-current operation caused by stalling, binding, or improper driver PWM/voltage setting.',
      whyTempRises: 'Electrical heat generation rises proportionally to the square of current (I²R).',
      inspectionMethod: 'Measure DC current draw with a clamp meter, multimeter, or optional ACS712-05A Hall-effect sensor.',
      evidenceStatus: highCurrent ? 'SUPPORTED_BY_SENSOR' : 'NOT_MEASURED',
      evidenceNote: highCurrent
        ? `Measured current is ${current.toFixed(2)} A, above normal running baseline.`
        : 'Optional ACS712 current sensor is not connected.',
    },
    {
      id: 'duty_cycle',
      name: 'Continuous Operation Beyond Duty Cycle',
      relevance: (durationSeconds > 600 || (!highVib && !highCurrent)) ? 'MEDIUM' : 'LOW',
      explanation: 'Running an intermittently rated motor continuously without cool-down periods allows heat to accumulate.',
      whyTempRises: 'Even normal load produces more heat than the housing can shed indefinitely if the duty cycle rating is exceeded.',
      inspectionMethod: 'Review session runtime duration and verify the motor nameplate duty rating (e.g., S1 vs S2/S3).',
      evidenceStatus: 'POSSIBLE_NO_CORROBORATING_SENSOR',
      evidenceNote: durationSeconds > 0
        ? `Current abnormal condition has persisted for ${Math.round(durationSeconds / 60)} min ${durationSeconds % 60} sec.`
        : 'Check total continuous runtime in Session History.',
    },
    {
      id: 'ambient_environment',
      name: 'Environmental Temperature Conditions',
      relevance: (!highVib && !highCurrent && cls.state === 'WARNING') ? 'MEDIUM' : 'LOW',
      explanation: 'High room/enclosure temperature or nearby heat sources raise the motor’s thermal equilibrium point.',
      whyTempRises: 'A smaller temperature difference between the motor and ambient air reduces passive heat dissipation rate.',
      inspectionMethod: 'Measure ambient room/enclosure temperature near the machine and ensure proper ventilation.',
      evidenceStatus: 'NOT_MEASURED',
      evidenceNote: 'No separate ambient temperature sensor is installed.',
    },
  ]

  // Sort causes: HIGH -> MEDIUM -> LOW
  const rankMap = { HIGH: 0, MEDIUM: 1, LOW: 2 }
  possibleCauses.sort((a, b) => rankMap[a.relevance] - rankMap[b.relevance])

  // C. Potential Consequences if Left Unattended
  const potentialConsequences = [
    {
      id: 'insulation_degradation',
      title: 'Motor Winding Insulation Degradation',
      severity: cls.state === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      detail: 'Sustained overheating accelerates thermal aging of enamel winding insulation, increasing the risk of short circuits.',
    },
    {
      id: 'bearing_deterioration',
      title: 'Bearing Deterioration & Failure',
      severity: (highVib || cls.state === 'CRITICAL') ? 'HIGH' : 'MEDIUM',
      detail: 'Elevated heat thins bearing grease and reduces lubricant film strength, accelerating wear and eventual seizure.',
    },
    {
      id: 'permanent_damage',
      title: 'Permanent Motor Damage',
      severity: cls.state === 'CRITICAL' ? 'CRITICAL' : 'HIGH',
      detail: 'Prolonged operation above rated thermal limits can demagnetize permanent magnets or burn out motor windings.',
    },
    {
      id: 'reduced_efficiency',
      title: 'Reduced Operating Efficiency',
      severity: 'MEDIUM',
      detail: 'Copper winding resistance increases with temperature, wasting more input power as heat instead of mechanical torque.',
    },
    {
      id: 'unexpected_shutdown',
      title: 'Unexpected Machine Shutdown',
      severity: cls.state === 'CRITICAL' ? 'CRITICAL' : 'MEDIUM',
      detail: 'Thermal overload protection or sudden seizure can halt operation abruptly, causing unplanned downtime.',
    },
    {
      id: 'connected_components',
      title: 'Damage to Connected Mechanical Components',
      severity: (highVib || cls.state === 'CRITICAL') ? 'HIGH' : 'MEDIUM',
      detail: 'Heat conduction and thermal expansion can stress couplings, seals, belts, mounts, and plastic housings.',
    },
    {
      id: 'maintenance_cost',
      title: 'Increased Maintenance & Repair Costs',
      severity: 'MEDIUM',
      detail: 'Minor thermal or friction issues left unresolved typically escalate from simple cleaning/lubrication to full replacement.',
    },
    {
      id: 'safety_hazard',
      title: 'Fire or Electrical Safety Hazard',
      severity: cls.state === 'CRITICAL' ? 'CRITICAL' : 'LOW',
      detail: 'In severe fault conditions, extreme overheating can melt insulation, damage wiring, or create burn/fire hazards.',
    },
  ]

  // D. Recommended Corrective Actions (separated: Immediate Safety vs Routine Maintenance)
  const immediateSafety = []
  const routineMaintenance = []

  if (cls.state === 'CRITICAL') {
    immediateSafety.push(
      { action: 'Stop the machine immediately via standard safe shutdown procedure.', priority: 'CRITICAL' },
      { action: 'De-energize power before touching or inspecting the motor housing (burn hazard).', priority: 'CRITICAL' },
      { action: 'Do NOT restart until the cause of overheating is investigated and temperature drops safely below warning threshold.', priority: 'CRITICAL' },
      { action: 'Ensure area is clear of flammable materials and inspect for smoke, odor, or melted wiring.', priority: 'HIGH' },
    )
  } else if (cls.state === 'ABNORMAL') {
    immediateSafety.push(
      { action: 'Reduce mechanical load immediately if safe to do so.', priority: 'HIGH' },
      { action: 'Prepare to shut down the machine if temperature continues climbing toward the critical limit (' + cls.effectiveThresholds.critical + '°C).', priority: 'HIGH' },
      { action: 'Verify cooling airflow is unobstructed while keeping hands clear of moving parts.', priority: 'MEDIUM' },
    )
  } else if (cls.state === 'WARNING') {
    immediateSafety.push(
      { action: 'Monitor temperature trend closely over the next several minutes.', priority: 'MEDIUM' },
      { action: 'Check that load conditions are within normal rated limits.', priority: 'MEDIUM' },
    )
  }

  routineMaintenance.push(
    { action: 'Inspect ventilation openings, cooling fins, and fan blades for dust or blockage.', priority: 'MEDIUM' },
    { action: 'Check motor loading and test shaft rotation freedom once cooled and de-energized.', priority: 'MEDIUM' },
    { action: 'Inspect bearings, couplings, mounting bolts, and moving components for wear or friction.', priority: highVib ? 'HIGH' : 'MEDIUM' },
    { action: 'Check electrical terminals, power supply voltage, and motor driver (L298N) connections.', priority: (highCurrent || lowVoltage) ? 'HIGH' : 'MEDIUM' },
    {
      action: current === null
        ? 'Measure current draw with a multimeter/clamp meter (or connect an ACS712 current sensor for continuous monitoring).'
        : 'Review current consumption trend against baseline to confirm no hidden overload.',
      priority: 'LOW',
    },
    { action: 'Schedule a preventive maintenance inspection and record findings in the Maintenance Log.', priority: 'LOW' },
  )

  return {
    disclaimer: 'Possible root causes are generated from threshold analysis and available sensor evidence. Temperature alone cannot confirm a specific mechanical or electrical fault; always verify physically.',
    detectedProblem,
    sensorCorrelation: {
      headline: correlationHeadline,
      measuredChannels,
      findings,
      missingChannels: [
        vib === null ? 'MPU6050 Vibration' : null,
        rpm === null ? 'IR Optical RPM' : null,
        current === null ? 'ACS712 Current' : null,
        voltage === null ? 'Supply Voltage' : null,
      ].filter(Boolean),
    },
    possibleCauses,
    potentialConsequences,
    recommendedActions: {
      immediateSafety,
      routineMaintenance,
    },
  }
}

export function formatDuration(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const sec = s % 60
  if (h > 0) return `${h}h ${m}m ${sec}s`
  if (m > 0) return `${m}m ${sec}s`
  return `${sec}s`
}
