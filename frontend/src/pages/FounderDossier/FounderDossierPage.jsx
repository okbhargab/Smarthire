import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  UserCheck,
  Mail,
  ShieldCheck,
  Sparkles,
  ExternalLink,
  AlertCircle,
  AlertTriangle,
  Building2,
  CheckCircle2,
  Send,
} from 'lucide-react';
import {
  fetchFounderDossier,
  generateEmailDraft,
  generateFounderDossier,
} from '../../services/api';

const IDENTITY_BADGES = {
  verified: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  probable: 'bg-amber-50 text-amber-800 border-amber-200',
  unverified: 'bg-slate-100 text-slate-700 border-slate-200',
  conflicting: 'bg-rose-50 text-rose-700 border-rose-200',
};

const EMAIL_BADGES = {
  publicly_listed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  smtp_mailbox_confirmed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  pattern_confirmed_passive: 'bg-teal-50 text-teal-800 border-teal-200',
  smtp_catch_all_candidate: 'bg-amber-50 text-amber-800 border-amber-200',
  pattern_inferred_unverified: 'bg-amber-50 text-amber-800 border-amber-200',
  domain_valid: 'bg-slate-100 text-slate-700 border-slate-200',
  syntax_valid: 'bg-slate-100 text-slate-700 border-slate-200',
  smtp_inconclusive: 'bg-slate-100 text-slate-700 border-slate-200',
  unverified: 'bg-slate-100 text-slate-600 border-slate-200',
  conflicting: 'bg-rose-50 text-rose-700 border-rose-200',
};

export default function FounderDossierPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [generatingEmail, setGeneratingEmail] = useState(false);
  const [outreachPurpose, setOutreachPurpose] = useState('cold_outreach');
  const [error, setError] = useState('');

  const loadDossier = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetchFounderDossier(id);
      setData(res);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load founder dossier');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDossier();
  }, [id]);

  const handleGenerateDossier = async () => {
    setGenerating(true);
    setError('');
    try {
      const res = await generateFounderDossier(id);
      setData((prev) => (prev ? { ...prev, dossier: res.dossier } : prev));
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate dossier via Ollama');
    } finally {
      setGenerating(false);
    }
  };

  const handleGenerateEmail = async () => {
    setGeneratingEmail(true);
    setError('');
    try {
      await generateEmailDraft({
        founderId: id,
        outreachPurpose,
      });
      navigate('/messages');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to generate email draft');
    } finally {
      setGeneratingEmail(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Loading founder dossier...</div>;
  }

  if (!data?.founder) {
    return (
      <div className="max-w-3xl space-y-4">
        <Link to="/startups" className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900">
          <ArrowLeft className="w-4 h-4" />
          Back to Startups
        </Link>
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
          {error || 'Founder not found.'}
        </div>
      </div>
    );
  }

  const { founder, startup, evidence = [], startupEvidence = [], dossier } = data;
  const contacts = founder.contacts || [];
  const bestContact = contacts[0] || null;

  return (
    <div className="max-w-5xl space-y-6">
      <Link
        to="/startups"
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to People / Startups
      </Link>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900">{founder.name}</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-medium bg-slate-100 text-slate-800 border border-slate-200">
              {founder.contactType}
            </span>
          </div>
          <p className="text-sm text-slate-600 mt-1">
            {founder.role} {startup ? `at ${startup.name}` : ''}
          </p>
          {startup && (
            <div className="flex items-center gap-2 mt-2 text-xs text-slate-500">
              <Building2 className="w-3.5 h-3.5" />
              <span>{startup.domain}</span>
              {startup.industry && <span>• {startup.industry}</span>}
              {startup.location && <span>• {startup.location}</span>}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleGenerateDossier}
            disabled={generating}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {generating
                ? 'Generating with Ollama...'
                : dossier
                  ? 'Refresh Dossier'
                  : 'Generate Candidate Dossier'}
            </span>
          </button>

          <select
            value={outreachPurpose}
            onChange={(e) => setOutreachPurpose(e.target.value)}
            className="px-2.5 py-2 text-xs bg-white border border-slate-300 rounded-lg"
          >
            <option value="cold_outreach">Cold Outreach</option>
            <option value="referral">Referral</option>
            <option value="coffee_chat">Coffee Chat</option>
          </select>

          <button
            type="button"
            onClick={handleGenerateEmail}
            disabled={generatingEmail}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            <span>{generatingEmail ? 'Drafting...' : 'Generate Email Draft'}</span>
          </button>
        </div>
      </div>

      {/* Independent Two-Confidence-Score Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <UserCheck className="w-4 h-4 text-slate-600" />
              Founder Identity Confidence
            </span>
            <span
              className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                IDENTITY_BADGES[founder.identityStatus] || IDENTITY_BADGES.unverified
              }`}
            >
              {founder.identityStatus} ({founder.identityConfidence}%)
            </span>
          </div>
          <div className="w-full bg-slate-100 rounded-full h-2">
            <div
              className="bg-slate-900 h-2 rounded-full"
              style={{ width: `${founder.identityConfidence}%` }}
            />
          </div>
          {founder.bio && <p className="text-xs text-slate-600 pt-1">{founder.bio}</p>}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
          <div className="flex items-center justify-between">
            <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-800">
              <Mail className="w-4 h-4 text-slate-600" />
              Best Email Verification Confidence
            </span>
            {bestContact ? (
              <span
                className={`px-2 py-0.5 rounded-full text-xs font-medium border ${
                  EMAIL_BADGES[bestContact.verificationStatus] || EMAIL_BADGES.unverified
                }`}
              >
                {bestContact.verificationStatus} ({bestContact.confidenceScore}%)
              </span>
            ) : (
              <span className="text-xs text-slate-400">No contact found</span>
            )}
          </div>
          {bestContact && (
            <>
              <div className="w-full bg-slate-100 rounded-full h-2">
                <div
                  className="bg-emerald-600 h-2 rounded-full"
                  style={{ width: `${bestContact.confidenceScore}%` }}
                />
              </div>
              <div className="text-xs font-mono text-slate-800 pt-1">{bestContact.email}</div>
            </>
          )}
        </div>
      </div>

      {/* Candidate-Specific AI Dossier */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">
            Evidence-Backed Dossier & Outreach Strategy
          </h2>
          {dossier?.recommended_project && (
            <span className="inline-flex items-center gap-1 text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200 px-2.5 py-1 rounded-full">
              <CheckCircle2 className="w-3.5 h-3.5" />
              Project: {dossier.recommended_project}
            </span>
          )}
        </div>

        {!dossier ? (
          <p className="text-sm text-slate-500">
            Click <strong>Generate Candidate Dossier</strong> above to synthesize a personalized outreach angle from your profile and this founder&apos;s verified evidence.
          </p>
        ) : (
          <div className="space-y-4 text-sm">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Background Summary
              </h3>
              <p className="text-slate-800 mt-1">{dossier.background_summary}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Candidate-Specific Relevance
              </h3>
              <p className="text-slate-800 mt-1">{dossier.candidate_relevance}</p>
            </div>
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Suggested Outreach Angle ({founder.contactType})
              </h3>
              <p className="text-slate-800 mt-1">{dossier.outreach_angle}</p>
            </div>
            {dossier.what_to_mention?.length > 0 && (
              <div>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  What to Mention
                </h3>
                <ul className="list-disc pl-5 mt-1 space-y-1 text-slate-700 text-xs">
                  {dossier.what_to_mention.map((item, i) => (
                    <li key={i}>{item}</li>
                  ))}
                </ul>
              </div>
            )}
            {dossier.uncertainties?.length > 0 && (
              <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
                <div className="font-semibold flex items-center gap-1.5 mb-1">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Uncertainties / Gaps (Not Invented)
                </div>
                <ul className="list-disc pl-5 space-y-0.5">
                  {dossier.uncertainties.map((u, i) => (
                    <li key={i}>{u}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Discovered Email Candidates & 4-Layer Verification Signals */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-3">
        <h2 className="text-base font-semibold text-slate-900">
          Email Candidates & Verification Evidence ({contacts.length})
        </h2>
        {contacts.length === 0 ? (
          <p className="text-sm text-slate-500">No email candidates discovered yet.</p>
        ) : (
          <div className="space-y-3">
            {contacts.map((c) => (
              <div key={c.id} className="border border-slate-200 rounded-lg p-4 bg-slate-50/60 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-sm font-semibold text-slate-900">{c.email}</div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${
                      EMAIL_BADGES[c.verificationStatus] || EMAIL_BADGES.unverified
                    }`}
                  >
                    {c.verificationStatus} ({c.confidenceScore}%)
                  </span>
                </div>
                <div className="flex flex-wrap gap-2 text-[11px] text-slate-600">
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    Method: {c.discoveryMethod}
                  </span>
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    Provider: {c.checkDetails?.mail_provider || 'Unknown'}
                  </span>
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    MX: {c.mxValid ? 'Valid' : 'None'}
                  </span>
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    Gravatar: {c.checkDetails?.gravatar_hit ? 'Hit' : 'No'}
                  </span>
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    OpenPGP: {c.checkDetails?.openpgp_hit ? 'Hit' : 'No'}
                  </span>
                  <span className="bg-white border border-slate-200 px-2 py-0.5 rounded">
                    SMTP: {c.checkDetails?.smtp_status || 'not_checked'}
                  </span>
                </div>
                {c.sourceUrl && (
                  <a
                    href={c.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-blue-600 hover:underline break-all"
                  >
                    <span>Source: {c.sourceUrl}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Supporting Source Evidence */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
          <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
            <ShieldCheck className="w-4 h-4 text-emerald-600" />
            Founder Identity Evidence ({evidence.length})
          </h3>
          {evidence.map((ev) => (
            <div key={ev.id} className="text-xs border-t border-slate-100 pt-2">
              <div className="font-medium text-slate-800">{ev.claim}</div>
              {ev.snippet && <p className="text-slate-600 italic mt-0.5">"{ev.snippet}"</p>}
              <a
                href={ev.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline mt-0.5 break-all"
              >
                <span>{ev.sourceUrl}</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </a>
            </div>
          ))}
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
          <h3 className="text-sm font-semibold text-slate-900">
            Startup Evidence ({startupEvidence.length})
          </h3>
          {startupEvidence.map((ev) => (
            <div key={ev.id} className="text-xs border-t border-slate-100 pt-2">
              <div className="font-medium text-slate-800">{ev.claim}</div>
              {ev.snippet && <p className="text-slate-600 italic mt-0.5 line-clamp-2">"{ev.snippet}"</p>}
              <a
                href={ev.sourceUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-blue-600 hover:underline mt-0.5 break-all"
              >
                <span>{ev.sourceUrl}</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0" />
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}