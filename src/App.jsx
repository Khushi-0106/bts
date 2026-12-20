// ============================================================================
// App.jsx — MechSight Root Application Router (Light Mode)
// ============================================================================

import React, { useState } from 'react'
import { Routes, Route } from 'react-router-dom'
import { DataProvider } from './context/DataContext.jsx'
import Sidebar from './components/Sidebar.jsx'
import Header from './components/Header.jsx'
import './styles.css'

import Dashboard from './pages/Dashboard.jsx'
import AnomalyDetection from './pages/AnomalyDetection.jsx'
import ConditionHistory from './pages/ConditionHistory.jsx'
import Analytics from './pages/Analytics.jsx'
import MachineTimelinePage from './pages/MachineTimelinePage.jsx'
import SessionHistoryPage from './pages/SessionHistoryPage.jsx'
import Maintenance from './pages/Maintenance.jsx'
import SandboxPage from './pages/SandboxPage.jsx'
import Settings from './pages/Settings.jsx'

export default function App() {
  const [sidebarOpen, setSidebarOpen] = useState(false)

  return (
    <DataProvider>
      <div className="app-shell">
        <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <div className="main-area">
          <Header onMenuClick={() => setSidebarOpen(v => !v)} />
          <Routes>
            <Route path="/" element={<Dashboard />} />
            <Route path="/anomaly-detection" element={<AnomalyDetection />} />
            <Route path="/history" element={<ConditionHistory />} />
            <Route path="/analytics" element={<Analytics />} />
            <Route path="/timeline" element={<MachineTimelinePage />} />
            <Route path="/sessions" element={<SessionHistoryPage />} />
            <Route path="/maintenance" element={<Maintenance />} />
            <Route path="/sandbox" element={<SandboxPage />} />
            <Route path="/settings" element={<Settings />} />
            <Route path="*" element={<Dashboard />} />
          </Routes>
        </div>
      </div>
    </DataProvider>
  )
}
