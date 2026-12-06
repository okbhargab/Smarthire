import { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, AlertCircle } from 'lucide-react';
import { fetchSystemHealth } from '../../services/api';

function StatusCard({ title, ok, detail }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-slate-600">{title}</span>
        {ok ? (
          <CheckCircle2 className="w-5 h-5 text-emerald-600" />
        ) : (
          <AlertCircle className="w-5 h-5 text-rose-600" />
        )}
      </div>
      <div className="mt-2 text-lg font-semibold text-slate-900">
        {ok ? 'Connected' : 'Unavailable'}
      </div>
      <p className="mt-1 text-xs text-slate-500 break-words">{detail}</p>
    </div>
  );
}

export default function DashboardPage() {
  const [health, setHealth] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadHealth = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchSystemHealth();
      setHealth(data);
    } catch (err) {
      setHealth(err.response?.data || null);
      setError(
        err.response?.data
          ? 'Backend responded with degraded service status.'
          : `Cannot reach Express backend: ${err.message}`
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHealth();
  }, []);

  return (
    <div className="max-w-5xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            Phase 0 foundation status — live checks against Express, PostgreSQL, and FastAPI.
          </p>
        </div>
        <button
          onClick={loadHealth}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Re-check Services
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatusCard
          title="Express Backend"
          ok={Boolean(health)}
          detail={
            health
              ? `Test mode enforced: ${String(health.testModeEnforced)}`
              : 'Waiting for Express /health response'
          }
        />
        <StatusCard
          title="PostgreSQL + pgvector"
          ok={Boolean(health?.database?.connected)}
          detail={
            health?.database?.connected
              ? `pgvector: ${health.database.pgvectorEnabled ? 'enabled' : 'missing'} (${health.database.latencyMs}ms)`
              : health?.database?.error || 'Not connected'
          }
        />
        <StatusCard
          title="FastAPI AI Service"
          ok={Boolean(health?.aiService?.connected)}
          detail={
            health?.aiService?.connected
              ? `Ollama URL: ${health.aiService.details?.ollama_base_url}`
              : health?.aiService?.error || 'Not connected'
          }
        />
      </div>
    </div>
  );
}
