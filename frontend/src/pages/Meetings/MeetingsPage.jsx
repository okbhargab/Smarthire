import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Calendar,
  CalendarPlus,
  CheckCircle2,
  AlertCircle,
  Clock,
  XCircle,
  ExternalLink,
  RefreshCw,
} from 'lucide-react';
import {
  createMeeting,
  fetchConversations,
  fetchMeetings,
  updateMeeting,
} from '../../services/api';

const STATUS_BADGE = {
  scheduled: 'bg-violet-50 text-violet-800 border-violet-200',
  rescheduled: 'bg-amber-50 text-amber-800 border-amber-200',
  completed: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
};

function defaultDateTimeLocal() {
  const nextDay = new Date(Date.now() + 24 * 60 * 60 * 1000);
  nextDay.setMinutes(0, 0, 0);
  const offset = nextDay.getTimezoneOffset();
  const local = new Date(nextDay.getTime() - offset * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

function toInputDateTimeLocal(isoString) {
  if (!isoString) return defaultDateTimeLocal();
  const dt = new Date(isoString);
  if (Number.isNaN(dt.getTime())) return defaultDateTimeLocal();
  const local = new Date(dt.getTime() - dt.getTimezoneOffset() * 60 * 1000);
  return local.toISOString().slice(0, 16);
}

export default function MeetingsPage() {
  const [searchParams] = useSearchParams();
  const preselectedConvId = searchParams.get('conversationId') || '';

  const [meetings, setMeetings] = useState([]);
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [updatingId, setUpdatingId] = useState(null);

  const [selectedConvId, setSelectedConvId] = useState(preselectedConvId);
  const [scheduledAt, setScheduledAt] = useState(defaultDateTimeLocal());
  const [notes, setNotes] = useState('');

  const [rescheduleTargetId, setRescheduleTargetId] = useState(null);
  const [rescheduleAt, setRescheduleAt] = useState('');
  const [rescheduleNotes, setRescheduleNotes] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      const [meetData, convData] = await Promise.all([fetchMeetings(), fetchConversations()]);
      const convList = convData.conversations || [];
      setMeetings(meetData.meetings || []);
      setConversations(convList);
      setSelectedConvId((prev) => {
        if (prev && convList.some((c) => c.id === prev)) return prev;
        if (preselectedConvId && convList.some((c) => c.id === preselectedConvId)) {
          return preselectedConvId;
        }
        return convList[0]?.id || '';
      });
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load meetings');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleSchedule = async (e) => {
    e.preventDefault();
    if (!selectedConvId || !scheduledAt) return;
    setSubmitting(true);
    setError('');
    setNotice('');
    try {
      const iso = new Date(scheduledAt).toISOString();
      const res = await createMeeting({
        conversationId: selectedConvId,
        scheduledAt: iso,
        notes,
      });
      setNotes('');
      await loadData();
      setNotice(
        `Scheduled meeting with ${res.meeting?.founderName} (${res.meeting?.startupName}). Pipeline stage automatically moved to Meeting Set.`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to schedule meeting');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (meeting, nextStatus) => {
    setUpdatingId(meeting.id);
    setError('');
    setNotice('');
    try {
      await updateMeeting(meeting.id, { status: nextStatus });
      await loadData();
      setNotice(
        nextStatus === 'completed'
          ? `Marked meeting with ${meeting.founderName} completed. Pipeline stage moved to Completed.`
          : `Updated meeting status to ${nextStatus}.`
      );
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update meeting');
    } finally {
      setUpdatingId(null);
    }
  };

  const openReschedule = (meeting) => {
    setRescheduleTargetId(meeting.id);
    setRescheduleAt(toInputDateTimeLocal(meeting.scheduledAt));
    setRescheduleNotes(meeting.notes || '');
  };

  const handleSaveReschedule = async (e) => {
    e.preventDefault();
    if (!rescheduleTargetId || !rescheduleAt) return;
    setUpdatingId(rescheduleTargetId);
    setError('');
    setNotice('');
    try {
      await updateMeeting(rescheduleTargetId, {
        scheduledAt: new Date(rescheduleAt).toISOString(),
        status: 'rescheduled',
        notes: rescheduleNotes,
      });
      setRescheduleTargetId(null);
      await loadData();
      setNotice('Meeting rescheduled.');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to reschedule meeting');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Calendar className="w-6 h-6 text-slate-700" />
            Meetings & Intro Calls
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Schedule founder calls from outreach threads. Scheduling updates the Kanban pipeline to Meeting Set; completing moves it to Completed.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 text-white text-xs font-medium hover:bg-slate-800 disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </button>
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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Schedule New Meeting */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="font-semibold text-base text-slate-900 flex items-center gap-2">
            <CalendarPlus className="w-4 h-4 text-violet-700" />
            Schedule a Meeting
          </div>

          {conversations.length === 0 ? (
            <div className="text-sm text-slate-600 space-y-2">
              <p>You need at least one outreach conversation before scheduling a meeting.</p>
              <Link to="/startups" className="text-blue-600 font-medium hover:underline">
                Discover startups & founders →
              </Link>
            </div>
          ) : (
            <form onSubmit={handleSchedule} className="space-y-3.5">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Outreach Conversation
                </label>
                <select
                  required
                  value={selectedConvId}
                  onChange={(e) => setSelectedConvId(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                >
                  {conversations.map((conv) => (
                    <option key={conv.id} value={conv.id}>
                      {conv.founderName} — {conv.startupName} ({conv.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Date & Time
                </label>
                <input
                  type="datetime-local"
                  required
                  value={scheduledAt}
                  onChange={(e) => setScheduledAt(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Agenda / Notes
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="e.g., 15-min demo of PhoenixGuard & internship backend architecture discussion"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-violet-700 text-white text-sm font-medium hover:bg-violet-800 disabled:opacity-50"
              >
                <CalendarPlus className="w-4 h-4" />
                <span>{submitting ? 'Scheduling...' : 'Schedule Meeting'}</span>
              </button>
            </form>
          )}
        </div>

        {/* Right: Meetings List */}
        <div className="lg:col-span-7 space-y-3">
          {loading ? (
            <div className="text-sm text-slate-500">Loading scheduled meetings...</div>
          ) : meetings.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-6 text-sm text-slate-500">
              No meetings scheduled yet. Use the form on the left once a founder replies.
            </div>
          ) : (
            meetings.map((mt) => {
              const isBusy = updatingId === mt.id;
              const isRescheduling = rescheduleTargetId === mt.id;
              const badgeCls = STATUS_BADGE[mt.status] || 'bg-slate-100 text-slate-700 border-slate-200';

              return (
                <div
                  key={mt.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold text-base text-slate-900">
                        {mt.founderName} — {mt.startupName}
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        {mt.founderRole} • Pipeline stage: <strong>{mt.conversationStatus}</strong>
                      </div>
                    </div>
                    <span className={`px-2.5 py-0.5 rounded-full text-xs font-medium border ${badgeCls}`}>
                      {mt.status}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 text-xs text-slate-700 font-medium">
                    <Clock className="w-4 h-4 text-slate-500" />
                    <span>{new Date(mt.scheduledAt).toLocaleString()}</span>
                  </div>

                  {mt.notes && (
                    <div className="rounded-lg bg-slate-50 border border-slate-200 px-3 py-2 text-xs text-slate-700 whitespace-pre-wrap">
                      {mt.notes}
                    </div>
                  )}

                  {isRescheduling ? (
                    <form
                      onSubmit={handleSaveReschedule}
                      className="rounded-lg border border-amber-200 bg-amber-50 p-3 space-y-2.5 text-xs"
                    >
                      <div className="font-semibold text-amber-900">Reschedule Meeting</div>
                      <input
                        type="datetime-local"
                        required
                        value={rescheduleAt}
                        onChange={(e) => setRescheduleAt(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                      />
                      <textarea
                        rows={2}
                        value={rescheduleNotes}
                        onChange={(e) => setRescheduleNotes(e.target.value)}
                        className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-md"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="submit"
                          disabled={isBusy}
                          className="px-3 py-1.5 rounded-md bg-slate-900 text-white font-medium hover:bg-slate-800 disabled:opacity-50"
                        >
                          Save Time
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleTargetId(null)}
                          className="px-3 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700"
                        >
                          Cancel
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <div className="flex flex-wrap items-center gap-2">
                        {mt.status !== 'completed' && mt.status !== 'cancelled' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(mt, 'completed')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-emerald-600 text-white text-xs font-medium hover:bg-emerald-700 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Mark Completed</span>
                          </button>
                        )}
                        {mt.status !== 'cancelled' && mt.status !== 'completed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => openReschedule(mt)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-slate-300 text-slate-700 text-xs font-medium hover:bg-slate-50"
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>Reschedule</span>
                          </button>
                        )}
                        {mt.status !== 'cancelled' && mt.status !== 'completed' && (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleStatusChange(mt, 'cancelled')}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md bg-white border border-rose-200 text-rose-700 text-xs font-medium hover:bg-rose-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        )}
                      </div>

                      {mt.founderId && (
                        <Link
                          to={`/founders/${mt.founderId}`}
                          className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:underline"
                        >
                          <span>Dossier</span>
                          <ExternalLink className="w-3 h-3" />
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
