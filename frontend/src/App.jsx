import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import SidebarLayout from './components/layout/SidebarLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import AuthPage from './pages/Auth/AuthPage';
import DashboardPage from './pages/Dashboard/DashboardPage';
import FounderDossierPage from './pages/FounderDossier/FounderDossierPage';
import MessagesPage from './pages/Messages/MessagesPage';
import ProfilePage from './pages/Profile/ProfilePage';
import StartupsPage from './pages/Startups/StartupsPage';

function PlaceholderPage({ title, phase }) {
  return (
    <div className="max-w-4xl bg-white border border-slate-200 rounded-xl p-6">
      <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
      <p className="text-sm text-slate-500 mt-2">
        Workspace scaffolded in Phase 0. Full functionality arrives in {phase}.
      </p>
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) {
    return <div className="text-sm text-slate-500">Checking session...</div>;
  }
  if (!user) {
    return <Navigate to="/login" replace />;
  }
  return children;
}

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route element={<SidebarLayout />}>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/login" element={<AuthPage />} />
            <Route
              path="/startups"
              element={
                <ProtectedRoute>
                  <StartupsPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/founders/:id"
              element={
                <ProtectedRoute>
                  <FounderDossierPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/pipeline"
              element={<PlaceholderPage title="Outreach Pipeline" phase="Phase 8" />}
            />
            <Route
              path="/messages"
              element={
                <ProtectedRoute>
                  <MessagesPage />
                </ProtectedRoute>
              }
            />
            <Route
              path="/meetings"
              element={<PlaceholderPage title="Meetings" phase="Phase 8" />}
            />
            <Route
              path="/profile"
              element={
                <ProtectedRoute>
                  <ProfilePage />
                </ProtectedRoute>
              }
            />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}