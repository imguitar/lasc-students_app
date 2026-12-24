import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { BASE_PATH } from './services/api';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { Toaster } from './components/ui/use-toast';
import PrivateRoute from './components/PrivateRoute';
import './components/CentralLoginRedirect.css';
import Layout from './components/Layout';
import Home from './pages/Home';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Students from './pages/Students';
import Alumni from './pages/Alumni';
import Projects from './pages/Projects';
import Advisors from './pages/Advisors';
import Profile from './pages/Profile';
import Departments from './pages/Departments';
import Portfolio from './pages/Portfolio';
import NewsEvents from './pages/NewsEvents';
import ChatBoard from './pages/ChatBoard';
import StudentPromotion from './pages/StudentPromotion';

function RootGate() {
  const { isAuthenticated, loading, error, reload } = useAuth();
  const { pathname } = useLocation();
  const isHomePath = pathname === '/' || pathname === '';

  if (loading) {
    return (
      <main className="central-login-redirect">
        <div className="central-login-bg" aria-hidden="true">
          <span className="central-login-glow central-login-glow-a" />
          <span className="central-login-glow central-login-glow-b" />
        </div>
        <div className="central-login-content">
          <div className="central-login-emblem" aria-hidden="true">
            <span className="central-login-halo" />
            <img className="central-login-logo" src={`${BASE_PATH}/LASC-SSKRU-1.png`} width="48" height="48" alt="" />
          </div>
          <p role="status" className="central-login-text">กำลังโหลด...</p>
        </div>
      </main>
    );
  }

  if (isHomePath) return <Home sessionError={error} onRetry={reload} />;
  if (!isAuthenticated) return <Outlet />;

  return <Layout />;
}

function App() {
  return (
    <AuthProvider>
      <NotificationProvider>
        <Router basename={BASE_PATH} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/" element={<RootGate />}>
            <Route index element={null} />
            <Route path="dashboard" element={<PrivateRoute><Dashboard /></PrivateRoute>} />
            <Route path="students" element={<PrivateRoute><Students /></PrivateRoute>} />
            <Route path="student-promotion" element={<PrivateRoute><StudentPromotion /></PrivateRoute>} />
            <Route path="alumni" element={<PrivateRoute><Alumni /></PrivateRoute>} />
            <Route path="projects" element={<PrivateRoute><Projects /></PrivateRoute>} />
            <Route path="news-events" element={<PrivateRoute><NewsEvents /></PrivateRoute>} />
            <Route path="chat-board" element={<PrivateRoute><ChatBoard /></PrivateRoute>} />
            <Route path="advisors" element={<PrivateRoute><Advisors /></PrivateRoute>} />
            <Route path="profile" element={<PrivateRoute><Profile /></PrivateRoute>} />
            <Route path="departments" element={<PrivateRoute><Departments /></PrivateRoute>} />
            <Route path="portfolio" element={<PrivateRoute><Portfolio /></PrivateRoute>} />
            <Route path="resume" element={<Navigate to="/profile?tab=resume" replace />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
      <Toaster />
    </NotificationProvider>
  </AuthProvider>
  );
}

export default App;
