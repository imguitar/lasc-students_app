import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Outlet, useLocation } from 'react-router-dom';
import { BASE_PATH } from './services/api';
import { AuthProvider, useAuth } from './context/AuthContext';
import { NotificationProvider } from './context/NotificationContext';
import { Toaster } from './components/ui/use-toast';
import PrivateRoute from './components/PrivateRoute';
import CentralLoginRedirect from './components/CentralLoginRedirect';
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
  const startedRef = React.useRef(typeof performance === 'undefined' ? 0 : performance.now());
  const [holdSplash, setHoldSplash] = React.useState(true);

  React.useEffect(() => {
    if (loading) return undefined;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const wait = reduced ? 0 : Math.max(0, 1500 - (performance.now() - startedRef.current));
    if (wait <= 0) { setHoldSplash(false); return undefined; }
    const timer = window.setTimeout(() => setHoldSplash(false), wait);
    return () => window.clearTimeout(timer);
  }, [loading]);

  if (loading || holdSplash) {
    return <CentralLoginRedirect statusText="กำลังโหลดระบบฐานข้อมูลนักศึกษา..." />;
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
