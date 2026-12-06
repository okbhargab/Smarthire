import { useEffect, useState } from 'react';
import { Save, CheckCircle2, AlertCircle } from 'lucide-react';
import { fetchProfile, updateProfile } from '../../services/api';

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
  const [rolesText, setRolesText] = useState('');
  const [interestsText, setInterestsText] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [savedNotice, setSavedNotice] = useState('');

  useEffect(() => {
    let active = true;
    fetchProfile()
      .then((data) => {
        if (!active) return;
        setUserInfo(data.user);
        setProfile(data.profile);
        setHeadline(data.profile.headline || '');
        setSkillsText(toCommaList(data.profile.skills));
        setRolesText(toCommaList(data.profile.preferredRoles));
        setInterestsText(toCommaList(data.profile.interests));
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

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    setError('');
    setSavedNotice('');
    try {
      const data = await updateProfile({
        headline,
        skills: fromCommaList(skillsText),
        preferredRoles: fromCommaList(rolesText),
        interests: fromCommaList(interestsText),
        profileConfirmed: true,
      });
      setProfile(data.profile);
      setSavedNotice('Profile saved to PostgreSQL.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save profile');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="text-sm text-slate-500">Loading your profile from PostgreSQL...</div>;
  }

  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">My Profile & Resume</h1>
        <p className="text-sm text-slate-500 mt-1">
          Signed in as <span className="font-medium text-slate-700">{userInfo?.name}</span> (
          {userInfo?.email}). PDF resume parsing via PyMuPDF + Ollama arrives in Phase 2.
        </p>
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {savedNotice && (
        <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedNotice}</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="bg-white border border-slate-200 rounded-xl p-6 space-y-4 shadow-xs"
      >
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Headline</label>
          <input
            type="text"
            value={headline}
            onChange={(e) => setHeadline(e.target.value)}
            placeholder="Full-Stack & AI Engineer interested in early-stage startups"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Skills (comma-separated)
          </label>
          <input
            type="text"
            value={skillsText}
            onChange={(e) => setSkillsText(e.target.value)}
            placeholder="Python, Node.js, React, PostgreSQL"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">
            Preferred Roles (comma-separated)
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
            Domain Interests (comma-separated)
          </label>
          <input
            type="text"
            value={interestsText}
            onChange={(e) => setInterestsText(e.target.value)}
            placeholder="Developer Tools, FinTech, Applied AI"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
          />
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500">
            Profile ID: <code>{profile?.id}</code> • Confirmed:{' '}
            {profile?.profileConfirmed ? 'Yes' : 'No'}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Profile'}</span>
          </button>
        </div>
      </form>

      {profile?.projects?.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3 shadow-xs">
          <h2 className="text-sm font-semibold text-slate-900">Saved Projects</h2>
          {profile.projects.map((proj) => (
            <div key={proj.id} className="border border-slate-200 rounded-lg p-3">
              <div className="text-sm font-medium text-slate-900">{proj.name}</div>
              {proj.description && (
                <p className="text-xs text-slate-600 mt-1">{proj.description}</p>
              )}
              {proj.technologies?.length > 0 && (
                <p className="text-xs text-slate-500 mt-1">
                  Tech: {proj.technologies.join(', ')}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}