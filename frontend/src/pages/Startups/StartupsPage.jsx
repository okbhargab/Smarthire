import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2,
  Search,
  Plus,
  Sparkles,
  ExternalLink,
  CheckCircle2,
  XCircle,
  Clock,
  Briefcase,
  AlertCircle,
  Users,
  SlidersHorizontal,
  Target,
} from 'lucide-react';
import {
  discoverStartupFounders,
  fetchStartupDetail,
  fetchStartups,
  fetchYcCandidates,
  ingestManualStartup,
  runStartupMatching,
  updateStartupVerificationStatus,
} from '../../services/api';

const STATUS_BADGES = {
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  probable: 'bg-amber-50 text-amber-800 border-amber-200',
  pending: 'bg-slate-100 text-slate-700 border-slate-200',
  rejected: 'bg-rose-50 text-rose-700 border-rose-200',
};

const HIRING_LABELS = {
  verified_open: 'Hiring (Open Roles Found)',
  uncertain: 'Careers Page Found',
  none_found: 'No Public Openings Found',
  unknown: 'Hiring Unknown',
};

export default function StartupsPage() {
  const [startups, setStartups] = useState([]);
  const [selectedDetail, setSelectedDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState('');

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [manualName, setManualName] = useState('');
  const [manualWebsite, setManualWebsite] = useState('');
  const [manualAdding, setManualAdding] = useState(false);

  const [batchLimit, setBatchLimit] = useState(15);
  const [batchRunning, setBatchRunning] = useState(false);
  const [batchProgress, setBatchProgress] = useState('');
  const [batchReport, setBatchReport] = useState(null);

  const [discoveringFounders, setDiscoveringFounders] = useState(false);
  const [enableSmtpProbe, setEnableSmtpProbe] = useState(false);
  const [founderPatternInfo, setFounderPatternInfo] = useState(null);

  const [matching, setMatching] = useState(false);
  const [matchNotice, setMatchNotice] = useState('');
  const [showWeights, setShowWeights] = useState(false);
  const [weights, setWeights] = useState({
    domain: 0.25,
    skill: 0.25,
    project: 0.25,
    role: 0.15,
    experience: 0.1,
  });

  const loadStartups = async (overrides = {}) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchStartups({
        q: overrides.q !== undefined ? overrides.q : query,
        verificationStatus:
          overrides.verificationStatus !== undefined ? overrides.verificationStatus : statusFilter,
      });
      setStartups(data.startups || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load startups');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadStartups();
  }, []);

  const openDetail = async (id) => {
    setDetailLoading(true);
    setFounderPatternInfo(null);
    try {
      const detail = await fetchStartupDetail(id);
      setSelectedDetail(detail);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load startup details');
    } finally {
      setDetailLoading(false);
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    if (!manualName.trim() || !manualWebsite.trim()) return;
    setManualAdding(true);
    setError('');
    try {
      const res = await ingestManualStartup({
        name: manualName.trim(),
        website: manualWebsite.trim(),
        source: 'manual',
        useLlm: true,
      });
      setManualName('');
      setManualWebsite('');
      await loadStartups();
      if (res.startup?.id) {
        await openDetail(res.startup.id);
      }
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to ingest startup');
    } finally {
      setManualAdding(false);
    }
  };

  const handleYcDiscovery = async () => {
    setBatchRunning(true);
    setBatchReport(null);
    setBatchProgress('Fetching Indian YC candidate list...');
    setError('');

    const report = { discovered: 0, accepted: 0, rejected: 0, duplicates: 0 };
    try {
      const candRes = await fetchYcCandidates(Number(batchLimit) || 15);
      const candidates = candRes.candidates || [];
      report.discovered = candidates.length;

      for (let i = 0; i < candidates.length; i += 1) {
        const c = candidates[i];
        setBatchProgress(`[${i + 1}/${candidates.length}] Verifying ${c.name} (${c.domain})...`);
        try {
          const res = await ingestManualStartup({
            name: c.name,
            website: c.website,
            source: c.source || 'yc_oss',
            sourceUrl: c.source_url || c.website,
            seedDescription: c.seed_description || '',
            seedIndustry: c.seed_industry || '',
            seedLocation: c.seed_location || '',
            useLlm: true,
          });
          if (res.status === 'duplicate') {
            report.duplicates += 1;
          } else if (res.startup?.verificationStatus === 'rejected') {
            report.rejected += 1;
          } else {
            report.accepted += 1;
          }
        } catch {
          report.rejected += 1;
        }
      }

      setBatchReport(report);
      setBatchProgress('');
      await loadStartups();
    } catch (err) {
      setError(err.response?.data?.message || 'YC batch discovery failed');
      setBatchProgress('');
    } finally {
      setBatchRunning(false);
    }
  };

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await updateStartupVerificationStatus(id, nextStatus);
      await loadStartups();
      await openDetail(id);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update status');
    }
  };

  const handleDiscoverFounders = async (startupId) => {
    setDiscoveringFounders(true);
    setError('');
    try {
      const res = await discoverStartupFounders(startupId, {
        useLlm: true,
        enableSmtpProbe,
        enablePassiveChecks: true,
      });
      setFounderPatternInfo({
        pattern: res.detectedEmailPattern,
        observed: res.observedCompanyEmails || [],
      });
      await loadStartups();
      await openDetail(startupId);
    } catch (err) {
      setError(err.response?.data?.message || 'Founder discovery failed');
    } finally {
      setDiscoveringFounders(false);
    }
  };

  const weightSum = Number(
    (weights.domain + weights.skill + weights.project + weights.role + weights.experience).toFixed(2)
  );

  const handleRunMatching = async () => {
    if (Math.abs(weightSum - 1.0) > 0.01) {
      setError(`Matching weights must sum to 1.00 (currently ${weightSum.toFixed(2)}).`);
      return;
    }
    setMatching(true);
    setError('');
    setMatchNotice('');
    try {
      const res = await runStartupMatching({ weights, explainTopN: 5 });
      await loadStartups();
      setMatchNotice(`Ranked ${res.count} active startups using nomic-embed-text + qwen2.5:3b.`);
    } catch (err) {
      setError(err.response?.data?.message || 'Startup matching failed');
    } finally {
      setMatching(false);
    }
  };

  const selectedMatchInfo = selectedDetail?.startup
    ? startups.find((item) => item.id === selectedDetail.startup.id)
    : null;

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">People / Startups</h1>
          <p className="text-sm text-slate-500 mt-1">
            Self-sourced Indian startup database ({startups.length} loaded). Ranked by your resume match when scored.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowWeights((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-medium hover:bg-slate-50"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Tune Weights</span>
          </button>
          <button
            type="button"
            onClick={handleRunMatching}
            disabled={matching}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            <Target className="w-4 h-4" />
            <span>{matching ? 'Scoring & Explaining...' : 'Run Startup Matching'}</span>
          </button>
        </div>
      </div>

      {showWeights && (
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-800">
              Configurable Startup-First Weights (must sum to 1.00)
            </span>
            <span
              className={`text-xs font-medium ${
                Math.abs(weightSum - 1.0) <= 0.01 ? 'text-emerald-700' : 'text-rose-600'
              }`}
            >
              Sum: {weightSum.toFixed(2)}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {['domain', 'skill', 'project', 'role', 'experience'].map((key) => (
              <label key={key} className="text-xs text-slate-600 space-y-1">
                <span className="capitalize block font-medium">{key}</span>
                <input
                  type="number"
                  step="0.05"
                  min="0"
                  max="1"
                  value={weights[key]}
                  onChange={(e) =>
                    setWeights((prev) => ({ ...prev, [key]: Number(e.target.value) || 0 }))
                  }
                  className="w-full px-2.5 py-1.5 text-sm border border-slate-300 rounded-lg"
                />
              </label>
            ))}
          </div>
        </div>
      )}

      {matchNotice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{matchNotice}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Ingestion Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <form
          onSubmit={handleManualAdd}
          className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3"
        >
          <div className="text-sm font-semibold text-slate-900">Add & Verify Indian Startup</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              required
              value={manualName}
              onChange={(e) => setManualName(e.target.value)}
              placeholder="Startup name (e.g. Sarvam AI)"
              className="flex-1 min-w-36 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              value={manualWebsite}
              onChange={(e) => setManualWebsite(e.target.value)}
              placeholder="https://sarvam.ai"
              className="flex-1 min-w-40 px-3 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              disabled={manualAdding}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
            >
              <Plus className="w-4 h-4" />
              <span>{manualAdding ? 'Verifying...' : 'Verify & Add'}</span>
            </button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="text-sm font-semibold text-slate-900">Discover & Verify YC India Batch</div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-slate-600">Batch limit:</label>
            <input
              type="number"
              min={1}
              max={50}
              value={batchLimit}
              onChange={(e) => setBatchLimit(e.target.value)}
              className="w-20 px-2.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <button
              type="button"
              onClick={handleYcDiscovery}
              disabled={batchRunning}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-slate-50 text-slate-800 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
            >
              <Sparkles className="w-4 h-4" />
              <span>{batchRunning ? 'Running...' : 'Run YC India Verification'}</span>
            </button>
          </div>
          {batchProgress && <p className="text-xs text-slate-600">{batchProgress}</p>}
          {batchReport && (
            <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-md px-3 py-1.5">
              Discovered: {batchReport.discovered} • Accepted: {batchReport.accepted} • Duplicates:{' '}
              {batchReport.duplicates} • Rejected: {batchReport.rejected}
            </div>
          )}
        </div>
      </div>

      {/* Search & Filter */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          loadStartups();
        }}
        className="flex flex-wrap items-center gap-3"
      >
        <div className="relative flex-1 min-w-56">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search startups, domains, or industries..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            const val = e.target.value;
            setStatusFilter(val);
            loadStartups({ verificationStatus: val });
          }}
          className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg"
        >
          <option value="">All Statuses</option>
          <option value="verified">Verified</option>
          <option value="probable">Probable</option>
          <option value="pending">Pending</option>
          <option value="rejected">Rejected</option>
        </select>
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800"
        >
          Search
        </button>
      </form>

      {/* Main Split View */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="text-sm text-slate-500">Loading startups from PostgreSQL...</div>
          ) : startups.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
              No startups match this filter yet.
            </div>
          ) : (
            startups.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => openDetail(s.id)}
                className={`w-full text-left bg-white border rounded-xl p-4 shadow-xs transition-colors hover:border-slate-400 ${
                  selectedDetail?.startup?.id === s.id
                    ? 'border-slate-900 ring-1 ring-slate-900'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <Building2 className="w-4 h-4 text-slate-500" />
                      <span className="font-semibold text-slate-900">{s.name}</span>
                      <span className="text-xs text-slate-400">{s.domain}</span>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {[s.industry, s.location].filter(Boolean).join(' • ') || 'Indian Startup'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {s.matchScore !== null && (
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-600 text-white">
                        {s.matchScore.toFixed(1)}% Match
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                        STATUS_BADGES[s.verificationStatus] || STATUS_BADGES.pending
                      }`}
                    >
                      {s.verificationStatus}
                    </span>
                  </div>
                </div>

                {s.description && (
                  <p className="text-xs text-slate-600 mt-2 line-clamp-2">{s.description}</p>
                )}

                {s.matchExplanation && (
                  <p className="text-[11px] text-emerald-900 bg-emerald-50/70 border border-emerald-200 rounded-md px-2.5 py-1.5 mt-2 line-clamp-2">
                    {s.matchExplanation}
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-2 mt-3">
                  {s.relevantProjectName && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-800 bg-indigo-50 border border-indigo-200 px-2 py-0.5 rounded">
                      Project: {s.relevantProjectName}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-slate-600 bg-slate-100 px-2 py-0.5 rounded">
                    <Briefcase className="w-3 h-3" />
                    {HIRING_LABELS[s.hiringStatus] || s.hiringStatus}
                  </span>
                  <span className="text-[11px] text-slate-500">
                    Evidence: {s.evidenceCount} • Founders: {s.founderCount}
                  </span>
                </div>
              </button>
            ))
          )}
        </div>

        {/* Detail Inspector + Founders */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 shadow-xs sticky top-6 max-h-[85vh] overflow-y-auto">
          {detailLoading ? (
            <div className="text-sm text-slate-500">Loading startup details...</div>
          ) : !selectedDetail ? (
            <div className="text-sm text-slate-500">
              Select a startup on the left to inspect evidence, discover founders, and open dossiers.
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">{selectedDetail.startup.name}</h2>
                  <a
                    href={selectedDetail.startup.website}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline mt-0.5"
                  >
                    <span>{selectedDetail.startup.website}</span>
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                    STATUS_BADGES[selectedDetail.startup.verificationStatus] || STATUS_BADGES.pending
                  }`}
                >
                  {selectedDetail.startup.verificationStatus}
                </span>
              </div>

              {selectedDetail.startup.description && (
                <p className="text-xs text-slate-700 leading-relaxed">
                  {selectedDetail.startup.description}
                </p>
              )}

              {selectedDetail.startup.technologies?.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {selectedDetail.startup.technologies.map((tech, idx) => (
                    <span
                      key={idx}
                      className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[11px]"
                    >
                      {tech}
                    </span>
                  ))}
                </div>
              )}

              {/* Match Breakdown Card */}
              {selectedMatchInfo && selectedMatchInfo.matchScore !== null && (
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-emerald-950">
                      Candidate Match Score
                    </span>
                    <span className="text-sm font-bold text-emerald-700">
                      {selectedMatchInfo.matchScore.toFixed(1)} / 100
                    </span>
                  </div>
                  {selectedMatchInfo.relevantProjectName && (
                    <div className="text-[11px] text-indigo-900 font-medium">
                      Best Project: {selectedMatchInfo.relevantProjectName}
                    </div>
                  )}
                  {selectedMatchInfo.matchBreakdown && (
                    <div className="grid grid-cols-5 gap-1.5 text-[10px] text-slate-700">
                      {['domain', 'skill', 'project', 'role', 'experience'].map((dim) => (
                        <div key={dim} className="bg-white border border-emerald-200 rounded p-1.5 text-center">
                          <div className="capitalize text-slate-500">{dim}</div>
                          <div className="font-semibold text-slate-900">
                            {Math.round(selectedMatchInfo.matchBreakdown[dim] || 0)}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                  {selectedMatchInfo.matchExplanation && (
                    <p className="text-xs text-slate-700">{selectedMatchInfo.matchExplanation}</p>
                  )}
                </div>
              )}

              {/* Founder & Email Discovery Section */}
              <div className="pt-3 border-t border-slate-200 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-semibold text-slate-900 flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5" />
                    Founders & Decision-Makers ({selectedDetail.founders?.length || 0})
                  </h3>
                  <button
                    type="button"
                    onClick={() => handleDiscoverFounders(selectedDetail.startup.id)}
                    disabled={discoveringFounders}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{discoveringFounders ? 'Discovering...' : 'Discover Founders & Emails'}</span>
                  </button>
                </div>

                <label className="flex items-center gap-2 text-[11px] text-slate-600">
                  <input
                    type="checkbox"
                    checked={enableSmtpProbe}
                    onChange={(e) => setEnableSmtpProbe(e.target.checked)}
                  />
                  <span>Try live SMTP port-25 probe (uncheck for faster passive-only verification)</span>
                </label>

                {founderPatternInfo && (
                  <div className="rounded-lg bg-teal-50 border border-teal-200 p-2.5 text-[11px] text-teal-900">
                    <div>
                      <strong>Detected Pattern:</strong>{' '}
                      {founderPatternInfo.pattern || 'None observed yet'}
                    </div>
                    {founderPatternInfo.observed.length > 0 && (
                      <div className="mt-0.5 break-all">
                        <strong>Observed Emails:</strong> {founderPatternInfo.observed.join(', ')}
                      </div>
                    )}
                  </div>
                )}

                {(selectedDetail.founders || []).map((f) => {
                  const topContact = f.contacts?.[0];
                  return (
                    <div key={f.id} className="border border-slate-200 rounded-lg p-3 bg-slate-50 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-semibold text-slate-900">{f.name}</div>
                          <div className="text-[11px] text-slate-500">
                            {f.role} • {f.contactType}
                          </div>
                        </div>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded bg-white border border-slate-200 text-slate-700">
                          ID: {f.identityStatus} ({f.identityConfidence}%)
                        </span>
                      </div>
                      {topContact && (
                        <div className="text-[11px] font-mono text-slate-700">
                          {topContact.email}{' '}
                          <span className="font-sans text-slate-500">
                            — {topContact.verificationStatus} ({topContact.confidenceScore}%)
                          </span>
                        </div>
                      )}
                      <div className="pt-1">
                        <Link
                          to={`/founders/${f.id}`}
                          className="text-xs font-medium text-blue-600 hover:underline"
                        >
                          Open Founder Dossier →
                        </Link>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Inspection Approve / Reject */}
              <div className="flex items-center gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => handleStatusChange(selectedDetail.startup.id, 'verified')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() => handleStatusChange(selectedDetail.startup.id, 'rejected')}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-rose-600 text-white text-xs font-medium hover:bg-rose-700"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  Reject
                </button>
                <span className="ml-auto inline-flex items-center gap-1 text-[11px] text-slate-400">
                  <Clock className="w-3 h-3" />
                  {selectedDetail.startup.source}
                </span>
              </div>

              {/* Source Evidence */}
              <div className="pt-3 border-t border-slate-200 space-y-2">
                <h3 className="text-xs font-semibold text-slate-900">
                  Source Evidence ({selectedDetail.evidence?.length || 0})
                </h3>
                {(selectedDetail.evidence || []).map((ev) => (
                  <div key={ev.id} className="rounded-lg bg-slate-50 border border-slate-200 p-2.5 text-xs">
                    <div className="font-medium text-slate-800">{ev.claim}</div>
                    {ev.snippet && (
                      <p className="text-slate-600 italic mt-1 line-clamp-3">"{ev.snippet}"</p>
                    )}
                    <a
                      href={ev.sourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline mt-1 break-all"
                    >
                      <span>{ev.sourceUrl}</span>
                      <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                    </a>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}