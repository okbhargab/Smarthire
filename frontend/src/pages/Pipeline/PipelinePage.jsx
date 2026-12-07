import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Kanban,
  RefreshCw,
  ExternalLink,
  MessageSquare,
  CalendarPlus,
  AlertCircle,
  CheckCircle2,
  GripVertical,
} from 'lucide-react';
import {
  fetchConversations,
  updateConversationStatus,
} from '../../services/api';

const STAGES = [
  {
    key: 'draft',
    label: 'Draft',
    headerClass: 'bg-slate-100 text-slate-800 border-slate-200',
    dropHighlight: 'ring-2 ring-slate-400 bg-slate-50',
  },
  {
    key: 'contacted',
    label: 'Contacted',
    headerClass: 'bg-blue-50 text-blue-900 border-blue-200',
    dropHighlight: 'ring-2 ring-blue-400 bg-blue-50/40',
  },
  {
    key: 'replied',
    label: 'Replied',
    headerClass: 'bg-emerald-50 text-emerald-900 border-emerald-200',
    dropHighlight: 'ring-2 ring-emerald-400 bg-emerald-50/40',
  },
  {
    key: 'meeting_set',
    label: 'Meeting Set',
    headerClass: 'bg-violet-50 text-violet-900 border-violet-200',
    dropHighlight: 'ring-2 ring-violet-400 bg-violet-50/40',
  },
  {
    key: 'completed',
    label: 'Completed',
    headerClass: 'bg-teal-50 text-teal-900 border-teal-200',
    dropHighlight: 'ring-2 ring-teal-400 bg-teal-50/40',
  },
];

export default function PipelinePage() {
  const navigate = useNavigate();
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [movingId, setMovingId] = useState(null);
  const [draggedConvId, setDraggedConvId] = useState(null);
  const [dragOverStage, setDragOverStage] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadPipeline = async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchConversations();
      setConversations(data.conversations || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load pipeline conversations');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPipeline();
  }, []);

  const handleMoveStage = async (conv, nextStatus) => {
    if (!conv || conv.status === nextStatus) return;
    const prevStatus = conv.status;
    setMovingId(conv.id);
    setError('');
    setNotice('');

    setConversations((prev) =>
      prev.map((c) => (c.id === conv.id ? { ...c, status: nextStatus } : c))
    );

    try {
      await updateConversationStatus(conv.id, nextStatus);
      const stageLabel = STAGES.find((s) => s.key === nextStatus)?.label || nextStatus;
      setNotice(`Moved ${conv.founderName} (${conv.startupName}) to ${stageLabel}.`);
    } catch (err) {
      setConversations((prev) =>
        prev.map((c) => (c.id === conv.id ? { ...c, status: prevStatus } : c))
      );
      setError(err.response?.data?.message || 'Failed to update conversation stage');
    } finally {
      setMovingId(null);
    }
  };

  const handleDropOnStage = async (stageKey) => {
    setDragOverStage(null);
    if (!draggedConvId) return;
    const conv = conversations.find((c) => c.id === draggedConvId);
    setDraggedConvId(null);
    if (conv && conv.status !== stageKey) {
      await handleMoveStage(conv, stageKey);
    }
  };

  return (
    <div className="max-w-7xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Kanban className="w-6 h-6 text-slate-700" />
            Outreach Pipeline
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Drag cards across stages or use the stage selector. Sends, IMAP replies, and meetings update stages automatically.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-lg px-3 py-2">
            Total Active Outreach: <strong>{conversations.length}</strong>
          </span>
          <button
            type="button"
            onClick={loadPipeline}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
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
        <div className="text-sm text-slate-500">Loading Kanban board...</div>
      ) : conversations.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-600 space-y-2">
          <p>No outreach cards yet.</p>
          <p>
            Go to{' '}
            <Link to="/startups" className="text-blue-600 font-medium hover:underline">
              People / Startups
            </Link>{' '}
            → open a Founder Dossier → click <strong>Generate Email Draft</strong> to create your first pipeline card.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-5 gap-4 items-start">
          {STAGES.map((stage) => {
            const stageCards = conversations.filter((c) => c.status === stage.key);
            const isDropTarget = dragOverStage === stage.key;
            return (
              <div
                key={stage.key}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (dragOverStage !== stage.key) setDragOverStage(stage.key);
                }}
                onDragLeave={() => {
                  if (dragOverStage === stage.key) setDragOverStage(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  handleDropOnStage(stage.key);
                }}
                className={`rounded-xl border border-slate-200 bg-slate-50/70 p-3 min-h-[260px] space-y-3 transition-all ${
                  isDropTarget ? stage.dropHighlight : ''
                }`}
              >
                <div
                  className={`flex items-center justify-between px-3 py-2 rounded-lg border text-xs font-semibold ${stage.headerClass}`}
                >
                  <span>{stage.label}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/80 text-slate-900">
                    {stageCards.length}
                  </span>
                </div>

                <div className="space-y-3">
                  {stageCards.length === 0 ? (
                    <div className="border border-dashed border-slate-300 rounded-lg p-4 text-center text-[11px] text-slate-400">
                      Drop card here
                    </div>
                  ) : (
                    stageCards.map((conv) => {
                      const latestMsg = (conv.messages || [])[conv.messages.length - 1];
                      const isBusy = movingId === conv.id;
                      return (
                        <div
                          key={conv.id}
                          draggable={!isBusy}
                          onDragStart={() => setDraggedConvId(conv.id)}
                          onDragEnd={() => {
                            setDraggedConvId(null);
                            setDragOverStage(null);
                          }}
                          className={`bg-white border border-slate-200 rounded-lg p-3 shadow-xs space-y-2.5 cursor-grab active:cursor-grabbing ${
                            isBusy ? 'opacity-60' : 'hover:border-slate-400'
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-semibold text-sm text-slate-900 truncate">
                                {conv.startupName}
                              </div>
                              <div className="text-xs text-slate-600 truncate">
                                {conv.founderName} · {conv.founderRole}
                              </div>
                            </div>
                            <GripVertical className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                          </div>

                          <div className="text-[11px] font-mono text-slate-500 truncate">
                            {conv.intendedEmail}
                          </div>

                          {latestMsg && (
                            <div className="text-xs text-slate-700 bg-slate-50 border border-slate-100 rounded-md px-2 py-1.5 truncate">
                              {latestMsg.subject}
                            </div>
                          )}

                          <div className="text-[11px] text-slate-400 flex items-center justify-between">
                            <span>{(conv.messages || []).length} msg(s)</span>
                            <span>
                              {conv.lastActivityAt
                                ? new Date(conv.lastActivityAt).toLocaleDateString()
                                : ''}
                            </span>
                          </div>

                          <div>
                            <label className="sr-only">Move stage</label>
                            <select
                              value={conv.status}
                              disabled={isBusy}
                              onChange={(e) => handleMoveStage(conv, e.target.value)}
                              className="w-full px-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-800"
                            >
                              {STAGES.map((opt) => (
                                <option key={opt.key} value={opt.key}>
                                  Stage: {opt.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-100 text-[11px]">
                            <Link
                              to="/messages"
                              className="inline-flex items-center gap-1 text-blue-600 font-medium hover:underline"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>Thread</span>
                            </Link>
                            <Link
                              to={`/founders/${conv.founderId}`}
                              className="inline-flex items-center gap-1 text-slate-600 hover:underline"
                            >
                              <span>Dossier</span>
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => navigate(`/meetings?conversationId=${conv.id}`)}
                              className="inline-flex items-center gap-1 text-violet-700 font-medium hover:underline"
                            >
                              <CalendarPlus className="w-3 h-3" />
                              <span>Meet</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
