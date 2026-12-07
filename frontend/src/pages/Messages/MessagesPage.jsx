import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Mail,
  ShieldCheck,
  Sparkles,
  Save,
  Send,
  RefreshCw,
  MessageSquare,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  ExternalLink,
} from 'lucide-react';
import {
  fetchEmailConversations,
  generateEmailDraft,
  sendTestEmailMessage,
  syncInboxReplies,
  updateEmailDraft,
} from '../../services/api';

function countWords(text) {
  const matches = (text || '').trim().match(/\S+/g);
  return matches ? matches.length : 0;
}

export default function MessagesPage() {
  const [conversations, setConversations] = useState([]);
  const [testEmail, setTestEmail] = useState('');
  const [mailConfig, setMailConfig] = useState({
    testEmailConfigured: false,
    smtpConfigured: false,
    imapConfigured: false,
  });
  const [selectedConvId, setSelectedConvId] = useState(null);

  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [editingMessageId, setEditingMessageId] = useState(null);
  const [sendableMessageId, setSendableMessageId] = useState(null);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);
  const [validation, setValidation] = useState(null);
  const [explanation, setExplanation] = useState(null);

  const [regenPurpose, setRegenPurpose] = useState('cold_outreach');
  const [regenContactType, setRegenContactType] = useState('founder');

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const syncEditorFromConversation = (conv) => {
    setConfirmSendOpen(false);
    if (!conv) {
      setEditingMessageId(null);
      setSendableMessageId(null);
      setSubject('');
      setBody('');
      setValidation(null);
      setExplanation(null);
      return;
    }
    setRegenContactType(conv.founderContactType || 'founder');
    const messages = conv.messages || [];
    const latestSendable =
      [...messages].reverse().find((m) => m.direction === 'outbound' && ['draft', 'failed'].includes(m.status)) ||
      null;
    const latestOutbound =
      latestSendable ||
      [...messages].reverse().find((m) => m.direction === 'outbound') ||
      messages[messages.length - 1];

    if (latestOutbound) {
      setEditingMessageId(latestOutbound.status === 'draft' ? latestOutbound.id : null);
      setSendableMessageId(latestSendable ? latestSendable.id : null);
      setSubject(latestOutbound.subject || '');
      setBody(latestOutbound.body || '');
      setValidation(latestOutbound.evidenceUsed?.validation || null);
      setExplanation(latestOutbound.evidenceUsed?.explanation || null);
    } else {
      setEditingMessageId(null);
      setSendableMessageId(null);
      setSubject('');
      setBody('');
      setValidation(null);
      setExplanation(null);
    }
  };

  const loadConversations = async (preferredConvId = null) => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchEmailConversations();
      const list = data.conversations || [];
      setConversations(list);
      setTestEmail(data.configuredTestEmail || '');
      setMailConfig({
        testEmailConfigured: Boolean(data.testEmailConfigured),
        smtpConfigured: Boolean(data.smtpConfigured),
        imapConfigured: Boolean(data.imapConfigured),
      });

      const targetId = preferredConvId || selectedConvId || list[0]?.id || null;
      setSelectedConvId(targetId);
      const activeConv = list.find((c) => c.id === targetId) || list[0] || null;
      syncEditorFromConversation(activeConv);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load email drafts');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadConversations();
  }, []);

  const selectedConv = conversations.find((c) => c.id === selectedConvId) || null;
  const liveWordCount = countWords(body);

  const handleSelectConversation = (conv) => {
    setSelectedConvId(conv.id);
    setNotice('');
    setError('');
    syncEditorFromConversation(conv);
  };

  const handleSaveDraft = async (e) => {
    e.preventDefault();
    if (!editingMessageId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      const res = await updateEmailDraft(editingMessageId, { subject, body });
      setValidation(res.validation);
      setNotice('Draft saved and re-validated.');
      await loadConversations(selectedConvId);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to save draft');
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    if (!selectedConv) return;
    setRegenerating(true);
    setError('');
    setNotice('');
    try {
      const res = await generateEmailDraft({
        founderId: selectedConv.founderId,
        contactType: regenContactType,
        outreachPurpose: regenPurpose,
        contactEmail: selectedConv.intendedEmail,
      });
      await loadConversations(res.conversation?.id || selectedConvId);
      setNotice('Generated a fresh grounded email draft with Ollama.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to regenerate draft');
    } finally {
      setRegenerating(false);
    }
  };

  const handleSendTestEmail = async () => {
    if (!sendableMessageId) return;
    setSending(true);
    setError('');
    setNotice('');
    try {
      if (editingMessageId) {
        await updateEmailDraft(editingMessageId, { subject, body });
      }
      const res = await sendTestEmailMessage(sendableMessageId);
      setConfirmSendOpen(false);
      await loadConversations(selectedConvId);
      setNotice(
        `Test email sent safely to ${res.delivery?.actualRecipient || testEmail} (Message-ID: ${
          res.delivery?.messageId || res.message?.messageId
        }). Intended founder (${res.delivery?.intendedRecipient || selectedConv?.intendedEmail}) was NOT contacted.`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send test email');
    } finally {
      setSending(false);
    }
  };

  const handleSyncReplies = async () => {
    setSyncing(true);
    setError('');
    setNotice('');
    try {
      const res = await syncInboxReplies(7);
      await loadConversations(selectedConvId);
      setNotice(
        `IMAP sync complete: checked ${res.checkedMessages} inbox message(s), recorded ${res.insertedReplies} new reply/replies (${res.skippedDuplicates} already synced).`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to sync inbox replies');
    } finally {
      setSyncing(false);
    }
  };

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Messages & Drafts</h1>
          <p className="text-sm text-slate-500 mt-1">
            Review grounded cold-email drafts, send test emails safely to your own inbox, and sync real replies via IMAP.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 rounded-lg bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Test Mode Enforced: routes only to <strong>{testEmail || 'TEST_EMAIL'}</strong>
            </span>
          </div>
          <button
            type="button"
            onClick={handleSyncReplies}
            disabled={syncing || !mailConfig.imapConfigured}
            title={
              mailConfig.imapConfigured
                ? 'Fetch recent replies from your IMAP inbox'
                : 'Configure IMAP_USER and IMAP_PASS in .env to enable reply sync'
            }
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-medium hover:bg-slate-50 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>{syncing ? 'Syncing Inbox...' : 'Sync Inbox Replies'}</span>
          </button>
        </div>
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

      {loading ? (
        <div className="text-sm text-slate-500">Loading drafts and conversations...</div>
      ) : conversations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600 space-y-2">
          <p>No email drafts generated yet.</p>
          <p>
            Go to{' '}
            <Link to="/startups" className="text-blue-600 font-medium hover:underline">
              People / Startups
            </Link>
            , open a Founder Dossier, and click <strong>Generate Email Draft</strong>.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Conversations / Draft List */}
          <div className="lg:col-span-4 space-y-3">
            {conversations.map((conv) => {
              const latest = (conv.messages || [])[conv.messages.length - 1];
              const isActive = conv.id === selectedConvId;
              return (
                <button
                  key={conv.id}
                  type="button"
                  onClick={() => handleSelectConversation(conv)}
                  className={`w-full text-left bg-white border rounded-xl p-4 shadow-xs transition-colors ${
                    isActive
                      ? 'border-slate-900 ring-1 ring-slate-900'
                      : 'border-slate-200 hover:border-slate-400'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-sm text-slate-900 truncate">
                      {conv.founderName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-slate-100 text-slate-700 border border-slate-200">
                      {conv.status}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {conv.founderRole} • {conv.startupName}
                  </div>
                  <div className="text-[11px] font-mono text-slate-600 mt-1.5 truncate">
                    Intended: {conv.intendedEmail}
                  </div>
                  {latest && (
                    <div className="text-xs text-slate-700 font-medium mt-2 truncate">
                      {latest.subject}
                    </div>
                  )}
                </button>
              );
            })}
          </div>

          {/* Right: Draft Editor & Personalisation Evidence */}
          <div className="lg:col-span-8 space-y-5">
            {selectedConv && (
              <>
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 pb-3">
                    <div>
                      <h2 className="text-lg font-bold text-slate-900">
                        {selectedConv.founderName} — {selectedConv.startupName}
                      </h2>
                      <div className="text-xs text-slate-500 mt-0.5">
                        Intended recipient: <span className="font-mono">{selectedConv.intendedEmail}</span>{' '}
                        → Test SMTP destination:{' '}
                        <span className="font-mono text-amber-800">{testEmail || selectedConv.actualTestRecipient}</span>
                      </div>
                    </div>
                    <Link
                      to={`/founders/${selectedConv.founderId}`}
                      className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                    >
                      <span>View Dossier</span>
                      <ExternalLink className="w-3 h-3" />
                    </Link>
                  </div>

                  {/* Regenerate Controls */}
                  <div className="flex flex-wrap items-center gap-2 bg-slate-50 border border-slate-200 rounded-lg p-3">
                    <select
                      value={regenContactType}
                      onChange={(e) => setRegenContactType(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="founder">Angle: Founder</option>
                      <option value="recruiter">Angle: Recruiter</option>
                      <option value="senior_engineer">Angle: Senior Engineer</option>
                    </select>
                    <select
                      value={regenPurpose}
                      onChange={(e) => setRegenPurpose(e.target.value)}
                      className="px-2.5 py-1.5 text-xs bg-white border border-slate-300 rounded-md"
                    >
                      <option value="cold_outreach">Purpose: Cold Outreach</option>
                      <option value="referral">Purpose: Referral</option>
                      <option value="coffee_chat">Purpose: Coffee Chat</option>
                    </select>
                    <button
                      type="button"
                      onClick={handleRegenerate}
                      disabled={regenerating}
                      className="ml-auto inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{regenerating ? 'Generating...' : 'Generate New Draft'}</span>
                    </button>
                  </div>

                  {/* Draft Editor */}
                  <form onSubmit={handleSaveDraft} className="space-y-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-700 mb-1">Subject</label>
                      <input
                        type="text"
                        required
                        value={subject}
                        onChange={(e) => setSubject(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="text-xs font-medium text-slate-700">Email Body</label>
                        <span
                          className={`text-xs font-medium ${
                            liveWordCount >= 100 && liveWordCount <= 150
                              ? 'text-emerald-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {liveWordCount} words (target: 100–150)
                        </span>
                      </div>
                      <textarea
                        rows={9}
                        required
                        value={body}
                        onChange={(e) => setBody(e.target.value)}
                        className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg leading-relaxed focus:outline-none focus:ring-2 focus:ring-slate-900"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                      <span className="text-xs text-slate-500">
                        Draft status: {editingMessageId ? 'Editable Draft' : 'Sent / Read-only'}
                      </span>
                      <div className="flex flex-wrap items-center gap-2">
                        {editingMessageId && (
                          <button
                            type="submit"
                            disabled={saving || sending}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-sm font-medium hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <Save className="w-4 h-4" />
                            <span>{saving ? 'Saving...' : 'Save & Validate Draft'}</span>
                          </button>
                        )}
                        {sendableMessageId && (
                          <button
                            type="button"
                            onClick={() => setConfirmSendOpen(true)}
                            disabled={sending || !mailConfig.testEmailConfigured || !mailConfig.smtpConfigured}
                            title={
                              !mailConfig.testEmailConfigured || !mailConfig.smtpConfigured
                                ? 'Configure TEST_EMAIL, SMTP_USER, and SMTP_PASS in .env to enable test sending'
                                : `Send test email to ${testEmail}`
                            }
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
                          >
                            <Send className="w-4 h-4" />
                            <span>{sending ? 'Sending...' : 'Send Test Email'}</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {confirmSendOpen && sendableMessageId && (
                      <div className="rounded-lg border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-2.5">
                        <div className="font-semibold flex items-center gap-1.5">
                          <ShieldCheck className="w-4 h-4 text-amber-700" />
                          Confirm Test-Mode Email Send
                        </div>
                        <p>
                          This will send via SMTP exclusively to your test inbox{' '}
                          <span className="font-mono font-semibold">{testEmail}</span>. The intended founder{' '}
                          <span className="font-mono">{selectedConv.intendedEmail}</span> will{' '}
                          <strong>not</strong> receive this email.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={handleSendTestEmail}
                            disabled={sending}
                            className="px-3 py-1.5 rounded-md bg-blue-600 text-white font-medium hover:bg-blue-700 disabled:opacity-50"
                          >
                            {sending ? 'Sending via SMTP...' : 'Confirm & Send to Test Inbox'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmSendOpen(false)}
                            disabled={sending}
                            className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 font-medium hover:bg-slate-50"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </form>
                </div>

                {/* Conversation Thread History */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="font-semibold text-sm text-slate-900 flex items-center gap-1.5">
                      <MessageSquare className="w-4 h-4 text-slate-600" />
                      Conversation Thread ({(selectedConv.messages || []).length})
                    </div>
                    <span className="text-xs text-slate-500">
                      Status: <strong className="text-slate-800">{selectedConv.status}</strong>
                    </span>
                  </div>
                  <div className="space-y-3">
                    {(selectedConv.messages || []).map((msg) => {
                      const isInbound = msg.direction === 'inbound';
                      const timestamp = msg.receivedAt || msg.sentAt || msg.createdAt;
                      return (
                        <div
                          key={msg.id}
                          className={`rounded-lg border p-3.5 text-xs space-y-2 ${
                            isInbound
                              ? 'border-emerald-200 bg-emerald-50/70'
                              : 'border-slate-200 bg-slate-50'
                          }`}
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span
                                className={`px-2 py-0.5 rounded-full font-medium ${
                                  isInbound
                                    ? 'bg-emerald-600 text-white'
                                    : msg.status === 'sent'
                                    ? 'bg-blue-600 text-white'
                                    : msg.status === 'failed'
                                    ? 'bg-rose-600 text-white'
                                    : 'bg-slate-200 text-slate-700'
                                }`}
                              >
                                {isInbound ? 'Inbound Reply' : `Outbound · ${msg.status}`}
                              </span>
                              <span className="font-semibold text-slate-900">{msg.subject}</span>
                            </div>
                            <span className="text-[11px] text-slate-500">
                              {timestamp ? new Date(timestamp).toLocaleString() : ''}
                            </span>
                          </div>
                          <div className="text-[11px] font-mono text-slate-600">
                            {isInbound
                              ? `From: ${msg.evidenceUsed?.from || msg.actualRecipient || 'Inbox reply'}`
                              : `Intended: ${msg.intendedRecipient} • Actual SMTP: ${msg.actualRecipient}`}
                            {msg.messageId ? ` • ID: ${msg.messageId}` : ''}
                          </div>
                          <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 leading-relaxed">
                            {msg.body}
                          </pre>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Personalisation Evidence & Validation */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-2 text-xs">
                    <div className="font-semibold text-slate-900 flex items-center gap-1.5">
                      <Mail className="w-4 h-4 text-slate-600" />
                      Personalisation Explainability
                    </div>
                    {explanation ? (
                      <div className="space-y-1.5 text-slate-700">
                        <div>
                          <strong>Selected Project:</strong>{' '}
                          {explanation.selected_project || 'None'}
                        </div>
                        <div>
                          <strong>Contact Angle:</strong> {explanation.contact_type} (
                          {explanation.outreach_purpose})
                        </div>
                        <div>
                          <strong>Founder Fact Used:</strong> {explanation.founder_fact_used}
                        </div>
                        <div>
                          <strong>Startup Fact Used:</strong> {explanation.startup_fact_used}
                        </div>
                        <div>
                          <strong>Job Opening Claimed:</strong>{' '}
                          {explanation.job_opening_mentioned ? 'Yes' : 'No (Speculative)'}
                        </div>
                      </div>
                    ) : (
                      <p className="text-slate-500">No explanation metadata recorded.</p>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-2 text-xs">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-slate-900">
                        Deterministic Claim Validation
                      </span>
                      {validation && (
                        <span
                          className={`px-2 py-0.5 rounded-full font-medium ${
                            validation.valid
                              ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                              : 'bg-rose-50 text-rose-700 border border-rose-200'
                          }`}
                        >
                          {validation.valid ? 'Passed' : 'Needs Fix'}
                        </span>
                      )}
                    </div>
                    {validation ? (
                      <div className="space-y-1.5">
                        {validation.errors?.length > 0 && (
                          <div className="text-rose-700 space-y-0.5">
                            {validation.errors.map((err, i) => (
                              <div key={i} className="flex items-start gap-1">
                                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{err}</span>
                              </div>
                            ))}
                          </div>
                        )}
                        {validation.warnings?.length > 0 ? (
                          <div className="text-amber-800 space-y-0.5">
                            {validation.warnings.map((w, i) => (
                              <div key={i} className="flex items-start gap-1">
                                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>{w}</span>
                              </div>
                            ))}
                          </div>
                        ) : (
                          validation.valid && (
                            <p className="text-emerald-700">
                              All length, grounding, and anti-fabrication checks passed.
                            </p>
                          )
                        )}
                      </div>
                    ) : (
                      <p className="text-slate-500">Save or generate a draft to see validation.</p>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
