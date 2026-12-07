import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  UserCheck,
  Building2,
  Mail,
  Calendar,
  Activity,
  ArrowRight,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { fetchDashboardMetrics, fetchSystemHealth } from '../../services/api';

function StatusCard({ title, ok, detail }) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-600">{title}</span>
        {ok ? (
          <CheckCircle2 className="w-4 h-4 text-emerald-600" />
        ) : (
          <AlertCircle className="w-4 h-4 text-rose-600" />
        )}
      </div>
      <div className="mt-1.5 text-base font-semibold text-slate-900">
        {ok ? 'Connected' : 'Unavailable'}
      </div>
      <p className="mt-1 text-xs text-slate-500 break-words">{detail}</p>
    </div>
  );
}

function MetricCard({ icon: Icon, label, value, subtext, to }) {
  return (
    <Link
      to={to}
      className="block bg-white border border-slate-200 rounded-xl p-5 shadow-xs hover:border-slate-400 transition-colors"
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-slate-500">{label}</span>
        <Icon className="w-4 h-4 text-slate-500" />
      </div>
      <div className="mt-2 text-2xl font-bold text-slate-900">{value}</div>
      <div className="mt-1 text-xs text-slate-600">{subtext}</div>
    </Link>
  );
}

const ACTION_LABELS = {
  email_draft_generated: 'Generated grounded email draft',
  email_draft_edited: 'Saved & validated email draft',
  test_email_sent: 'Sent test email via SMTP',
  test_email_send_failed: 'SMTP test send failed',
  reply_received: 'Synced real reply via IMAP',
  pipeline_status_updated: 'Updated Kanban pipeline stage',
  meeting_scheduled: 'Scheduled intro meeting',
  meeting_updated: 'Updated meeting details',
  matches_computed: 'Ran startup-first matching',
  dossier_generated: 'Generated founder dossier',
  founders_discovered: 'Discovered startup founders',
  startup_ingested: 'Ingested verified startup',
  resume_parsed: 'Parsed PDF resume with Ollama',
};

export default function DashboardPage() {
  const { user } = useAuth();
  const [health, setHealth] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const loadDashboard = async () => {
    setLoading(true);
    setError('');
    try {
      const healthPromise = fetchSystemHealth();
      const metricsPromise = user ? fetchDashboardMetrics() : Promise.resolve(null);
      const [healthData, metricsData] = await Promise.all([healthPromise, metricsPromise]);
      setHealth(healthData);
      setMetrics(metricsData);
    } catch (err) {
      setHealth(err.response?.data || null);
      setError(
        err.response?.data?.message ||
          `Cannot reach Express backend: ${err.message}`
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [user]);

  const stages = [
    { key: 'draft', label: 'Draft', value: metrics?.pipeline?.draft ?? 0 },
    { key: 'contacted', label: 'Contacted', value: metrics?.pipeline?.contacted ?? 0 },
    { key: 'replied', label: 'Replied', value: metrics?.pipeline?.replied ?? 0 },
    { key: 'meeting_set', label: 'Meeting Set', value: metrics?.pipeline?.meeting_set ?? 0 },
    { key: 'completed', label: 'Completed', value: metrics?.pipeline?.completed ?? 0 },
  ];

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Dashboard</h1>
          <p className="text-sm text-slate-500 mt-1">
            {user
              ? 'Live outreach funnel, scheduled meetings, and local AI/infrastructure status.'
              : 'Live checks against Express, PostgreSQL + pgvector, and FastAPI + Ollama. Sign in for outreach analytics.'}
          </p>
        </div>
        <button
          onClick={loadDashboard}
          disabled={loading}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {error}
        </div>
      )}

      {/* Authenticated Live Metrics */}
      {user && metrics && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <MetricCard
              icon={UserCheck}
              label="Candidate Profile"
              value={metrics.profile.exists ? `${metrics.profile.projectCount} Projects` : 'Not uploaded'}
              subtext={
                metrics.profile.exists
                  ? `${metrics.profile.skillCount} skills • ${metrics.profile.confirmed ? 'Confirmed' : 'Pending review'}`
                  : 'Upload PDF resume in My Profile'
              }
              to="/profile"
            />
            <MetricCard
              icon={Building2}
              label="Matched Startups"
              value={metrics.startups.activeCount}
              subtext={`${metrics.startups.matchedCount} ranked • Top fit: ${metrics.startups.topMatchScore}%`}
              to="/startups"
            />
            <MetricCard
              icon={Mail}
              label="Test Outreach & Replies"
              value={`${metrics.messaging.sent} Sent`}
              subtext={`${metrics.messaging.replies} replies (${metrics.messaging.replyRatePct}% reply rate) • ${metrics.messaging.drafts} drafts`}
              to="/messages"
            />
            <MetricCard
              icon={Calendar}
              label="Meetings"
              value={metrics.meetings.scheduled + metrics.meetings.rescheduled}
              subtext={`${metrics.meetings.completed} completed • ${metrics.meetings.total} total`}
              to="/meetings"
            />
          </div>

          {/* 5-Stage Pipeline Summary */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Outreach Pipeline Funnel ({metrics.pipeline.total} total)
              </h2>
              <Link
                to="/pipeline"
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
              >
                <span>Open Kanban Board</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              {stages.map((s) => (
                <Link
                  key={s.key}
                  to="/pipeline"
                  className="rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-3 hover:border-slate-400 transition-colors"
                >
                  <div className="text-xs text-slate-500">{s.label}</div>
                  <div className="text-xl font-bold text-slate-900 mt-1">{s.value}</div>
                </Link>
              ))}
            </div>
          </div>

          {/* Upcoming Meetings + Recent Activity */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4 text-violet-700" />
                  Upcoming Meetings
                </h2>
                <Link to="/meetings" className="text-xs font-medium text-blue-600 hover:underline">
                  Manage all
                </Link>
              </div>
              {metrics.upcomingMeetings.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No upcoming meetings scheduled yet.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {metrics.upcomingMeetings.map((mt) => (
                    <div
                      key={mt.id}
                      className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs flex items-center justify-between gap-3"
                    >
                      <div>
                        <div className="font-semibold text-slate-900">
                          {mt.founderName} — {mt.startupName}
                        </div>
                        <div className="text-slate-500 mt-0.5">{mt.notes || mt.founderRole}</div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="font-medium text-slate-800">
                          {new Date(mt.scheduledAt).toLocaleString()}
                        </div>
                        <div className="text-[11px] text-violet-700">{mt.status}</div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-slate-600" />
                Recent Outreach Activity
              </h2>
              {metrics.recentActivity.length === 0 ? (
                <p className="text-xs text-slate-500">No activity logged yet.</p>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                  {metrics.recentActivity.map((act) => (
                    <div
                      key={act.id}
                      className="flex items-center justify-between gap-2 text-xs border-b border-slate-100 pb-2 last:border-0"
                    >
                      <div className="text-slate-800">
                        <span className="font-medium">
                          {ACTION_LABELS[act.action] || act.action}
                        </span>
                        {act.metadata?.domain && (
                          <span className="text-slate-500 ml-1">({act.metadata.domain})</span>
                        )}
                        {act.metadata?.toStatus && (
                          <span className="text-slate-500 ml-1">→ {act.metadata.toStatus}</span>
                        )}
                      </div>
                      <span className="text-[11px] text-slate-400 shrink-0">
                        {new Date(act.createdAt).toLocaleTimeString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      {!user && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 text-sm text-slate-700 flex items-center justify-between gap-4">
          <span>Sign in to view your live candidate profile, ranked Indian startups, pipeline board, and outreach analytics.</span>
          <Link
            to="/login"
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 shrink-0"
          >
            Sign In
          </Link>
        </div>
      )}

      {/* System Health Cards */}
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
