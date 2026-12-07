import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import SidebarLayout from './components/layout/SidebarLayout';
import { AuthProvider, useAuth } from './context/AuthContext';
import AuthPage from './pages/Auth/AuthPage';
import DashboardPage from './pages/Dashboard/DashboardPage';
import FounderDossierPage from './pages/FounderDossier/FounderDossierPage';
import MeetingsPage from './pages/Meetings/MeetingsPage';
import MessagesPage from './pages/Messages/MessagesPage';
import PipelinePage from './pages/Pipeline/PipelinePage';
import ProfilePage from './pages/Profile/ProfilePage';
import StartupsPage from './pages/Startups/StartupsPage';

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
              element={
                <ProtectedRoute>
                  <PipelinePage />
                </ProtectedRoute>
              }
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
              element={
                <ProtectedRoute>
                  <MeetingsPage />
                </ProtectedRoute>
              }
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