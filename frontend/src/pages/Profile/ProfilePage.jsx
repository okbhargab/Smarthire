import { useEffect, useState } from 'react';
import {
  Upload,
  Save,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Plus,
  Trash2,
  FileText,
} from 'lucide-react';
import { fetchProfile, updateProfile, uploadResumePdf } from '../../services/api';

function toCommaList(arr) {
  return Array.isArray(arr) ? arr.join(', ') : '';
}

function fromCommaList(text) {
  return text
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function ProfilePage() {
  const [profile, setProfile] = useState(null);
  const [userInfo, setUserInfo] = useState(null);

  const [headline, setHeadline] = useState('');
  const [skillsText, setSkillsText] = useState('');
  const [demonstratedSkillsText, setDemonstratedSkillsText] = useState('');
  const [rolesText, setRolesText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [inferredInterestsText, setInferredInterestsText] = useState('');
  const [technologiesText, setTechnologiesText] = useState('');
  const [projects, setProjects] = useState([]);

  const [selectedFile, setSelectedFile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [warnings, setWarnings] = useState([]);
  const [notice, setNotice] = useState('');

  const syncFormFromProfile = (p) => {
    setProfile(p);
    setHeadline(p.headline || '');
    setSkillsText(toCommaList(p.skills));
    setDemonstratedSkillsText(toCommaList(p.demonstratedSkills));
    setRolesText(toCommaList(p.preferredRoles));
    setInterestsText(toCommaList(p.interests));
    setInferredInterestsText(toCommaList(p.inferredInterests));
    setTechnologiesText(toCommaList(p.technologies));
    setProjects(
      Array.isArray(p.projects)
        ? p.projects.map((proj) => ({
            name: proj.name || '',
            description: proj.description || '',
            technologiesText: toCommaList(proj.technologies),
            evidenceText: proj.evidenceText || '',
          }))
        : []
    );
  };

  useEffect(() => {
    let active = true;
    fetchProfile()
      .then((data) => {
        if (!active) return;
        setUserInfo(data.user);
        syncFormFromProfile(data.profile);
      })
      .catch((err) => {
        if (!active) return;
        setError(err.response?.data?.message || 'Failed to load profile from PostgreSQL');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  const handleResumeUpload = async (e) => {
    e.preventDefault();
    if (!selectedFile) {
      setError('Please choose a PDF file first.');
      return;
    }

    setUploading(true);
    setError('');
    setNotice('');
    setWarnings([]);

    try {
      const data = await uploadResumePdf(selectedFile);
      syncFormFromProfile(data.profile);
      setWarnings(data.warnings || []);
      setNotice('Resume parsed with local Ollama. Please review and confirm your details below.');
      setSelectedFile(null);
    } catch (err) {
      const msg = err.response?.data?.message || err.message || 'Resume upload failed';
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setNotice('');

    try {
      const cleanProjects = projects
        .filter((p) => p.name.trim())
        .map((p) => ({
          name: p.name.trim(),
          description: p.description.trim(),
          technologies: fromCommaList(p.technologiesText),
          evidenceText: p.evidenceText.trim(),
        }));

      const data = await updateProfile({
        headline,
        skills: fromCommaList(skillsText),
        demonstratedSkills: fromCommaList(demonstratedSkillsText),
        preferredRoles: fromCommaList(rolesText),
        interests: fromCommaList(interestsText),
        inferredInterests: fromCommaList(inferredInterestsText),
        technologies: fromCommaList(technologiesText),
        projects: cleanProjects,
        profileConfirmed: true,
      });

      syncFormFromProfile(data.profile);
      setNotice('Profile confirmed and saved to PostgreSQL.');
    } catch (err) {
      const apiErr = err.response?.data;
      if (apiErr?.details?.length) {
        setError(apiErr.details.map((d) => `${d.path}: ${d.message}`).join(' • '));
      } else {
        setError(apiErr?.message || 'Failed to save profile');
      }
    } finally {
      setSaving(false);
    }
  };

  const updateProjectField = (index, field, value) => {
    setProjects((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, [field]: value } : item))
    );
  };

  const addProject = () => {
    setProjects((prev) => [
      ...prev,
      { name: '', description: '', technologiesText: '', evidenceText: '' },
    ]);
  };

  const removeProject = (index) => {
    setProjects((prev) => prev.filter((_, idx) => idx !== index));
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Loading your profile from PostgreSQL...</div>;
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">My Profile & Resume</h1>
          <p className="text-sm text-slate-500 mt-1">
            Signed in as <span className="font-medium text-slate-700">{userInfo?.name}</span> (
            {userInfo?.email})
          </p>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium border ${
            profile?.profileConfirmed
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-amber-50 text-amber-800 border-amber-200'
          }`}
        >
          {profile?.profileConfirmed ? (
            <>
              <CheckCircle2 className="w-3.5 h-3.5" />
              Profile Confirmed
            </>
          ) : (
            <>
              <AlertTriangle className="w-3.5 h-3.5" />
              Needs Review & Confirmation
            </>
          )}
        </span>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {notice && (
        <div className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{notice}</span>
        </div>
      )}

      {warnings.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1">
          <div className="font-semibold flex items-center gap-1.5">
            <AlertTriangle className="w-4 h-4" />
            Extraction Notes
          </div>
          <ul className="list-disc pl-5 space-y-0.5">
            {warnings.map((w, idx) => (
              <li key={idx}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      {/* PDF Upload Card */}
      <form
        onSubmit={handleResumeUpload}
        className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-4"
      >
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Upload PDF Resume</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Parsed locally using PyMuPDF + Ollama (<code>qwen2.5:3b</code>). No external AI APIs.
            </p>
          </div>
          {profile?.rawResumePath && (
            <span className="inline-flex items-center gap-1 text-xs text-slate-500">
              <FileText className="w-3.5 h-3.5" />
              Saved: {profile.rawResumePath}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <input
            type="file"
            accept=".pdf,application/pdf"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="text-sm text-slate-600 file:mr-3 file:py-2 file:px-4 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-slate-100 file:text-slate-800 hover:file:bg-slate-200"
          />
          <button
            type="submit"
            disabled={uploading || !selectedFile}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Upload className="w-4 h-4" />
            <span>{uploading ? 'Parsing with Ollama (may take 20-60s)...' : 'Upload & Parse PDF'}</span>
          </button>
        </div>
      </form>

      {/* Editable Candidate Profile Form */}
      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-5 shadow-xs"
      >
        <h2 className="text-base font-semibold text-slate-900">Review & Confirm Profile</h2>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Headline</label>
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="CS Undergraduate & Full-Stack / AI Engineer"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Explicit Skills <span className="text-xs text-slate-400">(listed in resume)</span>
            </label>
            <textarea
              rows={2}
              value={skillsText}
              onChange={(e) => setSkillsText(e.target.value)}
              placeholder="Python, JavaScript, PostgreSQL, React"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Demonstrated Skills{' '}
              <span className="text-xs text-slate-400">(proven in projects/work)</span>
            </label>
            <textarea
              rows={2}
              value={demonstratedSkillsText}
              onChange={(e) => setDemonstratedSkillsText(e.target.value)}
              placeholder="FastAPI, Docker, Reinforcement Learning, OpenTelemetry"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Explicit Interests <span className="text-xs text-slate-400">(stated by you)</span>
            </label>
            <input
              type="text"
              value={interestsText}
              onChange={(e) => setInterestsText(e.target.value)}
              placeholder="Distributed Systems, FinTech, Developer Tools"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Inferred Interests{' '}
              <span className="text-xs text-amber-700">(AI-inferred — verify or clear)</span>
            </label>
            <input
              type="text"
              value={inferredInterestsText}
              onChange={(e) => setInferredInterestsText(e.target.value)}
              placeholder="Applied AI, Cloud Infrastructure"
              className="w-full px-3 py-2 text-sm border border-amber-300 bg-amber-50/40 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              Preferred Roles
            </label>
            <input
              type="text"
              value={rolesText}
              onChange={(e) => setRolesText(e.target.value)}
              placeholder="Founding Engineer, Backend Intern, AI Engineer"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">
              All Technologies
            </label>
            <input
              type="text"
              value={technologiesText}
              onChange={(e) => setTechnologiesText(e.target.value)}
              placeholder="Python, FastAPI, Express, PostgreSQL, pgvector"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
            />
          </div>
        </div>

        {/* Editable Projects */}
        <div className="space-y-3 pt-2 border-t border-slate-200">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              Projects ({projects.length})
            </h3>
            <button
              type="button"
              onClick={addProject}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <Plus className="w-3.5 h-3.5" />
              Add Project
            </button>
          </div>

          {projects.map((proj, idx) => (
            <div key={idx} className="border border-slate-200 rounded-lg p-4 space-y-2 bg-slate-50/60">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={proj.name}
                  onChange={(e) => updateProjectField(idx, 'name', e.target.value)}
                  placeholder="Project Name"
                  className="flex-1 px-3 py-1.5 text-sm font-medium bg-white border border-slate-300 rounded-md"
                />
                <button
                  type="button"
                  onClick={() => removeProject(idx)}
                  title="Remove project"
                  className="p-1.5 text-slate-400 hover:text-rose-600"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <textarea
                rows={2}
                value={proj.description}
                onChange={(e) => updateProjectField(idx, 'description', e.target.value)}
                placeholder="Project summary"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              />
              <input
                type="text"
                value={proj.technologiesText}
                onChange={(e) => updateProjectField(idx, 'technologiesText', e.target.value)}
                placeholder="Technologies (comma-separated)"
                className="w-full px-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
              />
            </div>
          ))}
        </div>

        <div className="flex items-center justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Confirm & Save Profile'}</span>
          </button>
        </div>
      </form>

      {/* Education, Experience & Grounding Evidence */}
      {(profile?.education?.length > 0 || profile?.extractionEvidence?.length > 0) && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {profile?.education?.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">Extracted Education</h3>
              {profile.education.map((edu, i) => (
                <div key={i} className="text-xs text-slate-700 border-t border-slate-100 pt-2">
                  <div className="font-medium">{edu.institution}</div>
                  <div className="text-slate-500">
                    {[edu.degree, edu.field_of_study, edu.year].filter(Boolean).join(' • ')}
                  </div>
                </div>
              ))}
            </div>
          )}

          {profile?.extractionEvidence?.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-2">
              <h3 className="text-sm font-semibold text-slate-900">
                Verified Resume Evidence ({profile.extractionEvidence.length})
              </h3>
              {profile.extractionEvidence.map((ev, i) => (
                <div key={i} className="text-xs border-t border-slate-100 pt-2">
                  <div className="font-medium text-slate-800">
                    [{ev.field}] {ev.claim}
                  </div>
                  <div className="text-slate-500 italic mt-0.5 line-clamp-2">"{ev.snippet}"</div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}