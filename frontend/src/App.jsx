import { BrowserRouter, Route, Routes } from 'react-router-dom';
import SidebarLayout from './components/layout/SidebarLayout';
import DashboardPage from './pages/Dashboard/DashboardPage';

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

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<SidebarLayout />}>
          <Route path="/" element={<DashboardPage />} />
          <Route
            path="/startups"
            element={<PlaceholderPage title="People / Startups" phase="Phases 3–5" />}
          />
          <Route
            path="/pipeline"
            element={<PlaceholderPage title="Outreach Pipeline" phase="Phase 8" />}
          />
          <Route
            path="/messages"
            element={<PlaceholderPage title="Messages & Drafts" phase="Phases 6–7" />}
          />
          <Route
            path="/meetings"
            element={<PlaceholderPage title="Meetings" phase="Phase 8" />}
          />
          <Route
            path="/profile"
            element={<PlaceholderPage title="My Profile & Resume" phase="Phases 1–2" />}
          />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
