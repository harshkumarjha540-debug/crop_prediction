import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, FileJson, GitCompareArrows, Pencil, Play, Search, Trash2 } from 'lucide-react';
import { api } from '../api';
import { Card, ErrorState, Note, StatusPill, formatPercent } from '../components/ui';
import { useAsync } from '../hooks';
import {
  addRerun,
  deleteRecord,
  downloadText,
  exportRecordsCsv,
  exportRecordsJson,
  loadRecords,
  updateRecord,
  type FieldRecord,
} from '../lib/notebook';
import { FEATURE_KEYS, validateFeatureValues } from '../lib/validation';
import type { FeatureKey, FeatureValues } from '../types';

export function FieldsPage() {
  const navigate = useNavigate();
  const meta = useAsync(api.metadata);
  const [records, setRecords] = useState<FieldRecord[]>([]);
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftDate, setDraftDate] = useState('');
  const [draftNotes, setDraftNotes] = useState('');
  const [draftValues, setDraftValues] = useState<FeatureValues | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRecords(loadRecords());
  }, []);

  const refresh = () => setRecords(loadRecords());
  const visible = records.filter((record) =>
    `${record.fieldName} ${record.notes} ${record.date} ${record.modelVersion}`.toLowerCase().includes(query.toLowerCase()),
  );

  const beginEdit = (record: FieldRecord) => {
    setEditingId(record.id);
    setDraftName(record.fieldName);
    setDraftDate(record.date);
    setDraftNotes(record.notes);
    setDraftValues({ ...record.measurements });
    setError(null);
  };

  const saveEdit = () => {
    if (!editingId || !draftValues) return;
    const problem = validateFeatureValues(draftValues);
    if (problem) { setError(problem); return; }
    updateRecord(editingId, { fieldName: draftName, date: draftDate, notes: draftNotes, measurements: draftValues });
    setEditingId(null);
    setError(null);
    refresh();
  };

  const rerun = async (record: FieldRecord) => {
    setBusyId(record.id);
    setError(null);
    try {
      const prediction = await api.predict(record.measurements, true, 32);
      addRerun(record.id, prediction);
      refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rerun failed.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <Note>
        <strong>My Fields is browser-local.</strong> Saved records live only in this browser's local
        storage. They are not synced to a server or another device. Reruns keep the original
        prediction unchanged.
      </Note>

      <Card
        title={`Saved fields (${records.length})`}
        subtitle="Search, edit, rerun, compare or export your records"
        action={
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn-ghost" onClick={() => downloadText('agrisense-fields.csv', exportRecordsCsv(records), 'text/csv;charset=utf-8')} disabled={records.length === 0}>
              <Download className="h-4 w-4" aria-hidden="true" /> CSV
            </button>
            <button type="button" className="btn-ghost" onClick={() => downloadText('agrisense-fields.json', exportRecordsJson(records), 'application/json')} disabled={records.length === 0}>
              <FileJson className="h-4 w-4" aria-hidden="true" /> JSON
            </button>
          </div>
        }
      >
        <label className="block max-w-md text-sm">
          <span className="mb-1 block font-semibold text-forest-800">Search saved fields</span>
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-forest-700/60" aria-hidden="true" />
            <input className="input pl-9" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, note, date or model version" />
          </div>
        </label>
        {error && <div className="mt-4"><ErrorState message={error} /></div>}
      </Card>

      {records.length === 0 && (
        <Card title="No saved fields yet">
          <p className="text-sm text-forest-800/70">
            Run a prediction, then choose “Save to My Fields” to create the first record.
          </p>
        </Card>
      )}

      {records.length > 0 && visible.length === 0 && (
        <Card title="No matching records"><p className="text-sm text-forest-800/70">Try a different search term.</p></Card>
      )}

      <div className="space-y-5">
        {visible.map((record) => {
          const latest = record.latestPrediction ?? record.originalPrediction;
          return (
            <Card key={record.id} title={record.fieldName} subtitle={`${record.date} · model ${record.modelVersion} · ${record.reruns.length} rerun(s)`}>
              <div className="flex flex-wrap items-center gap-2">
                <StatusPill status={latest.decision_status} />
                <span className="text-sm capitalize">Original: {record.originalPrediction.recommended_crop ?? 'abstained'}</span>
                <span className="text-sm capitalize">Latest: {latest.recommended_crop ?? 'abstained'}</span>
                <span className="text-sm">{formatPercent(latest.candidates[0]?.probability)} top model probability</span>
              </div>
              {record.notes && <p className="mt-2 text-sm text-forest-800/70">{record.notes}</p>}
              {record.originalPrediction.warnings.length > 0 && (
                <p className="mt-2 text-xs text-amber-800">Original warnings: {record.originalPrediction.warnings.join(' | ')}</p>
              )}

              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="btn-ghost" onClick={() => navigate(`/predict?load=${record.id}`)}>
                  <Play className="h-4 w-4" aria-hidden="true" /> Load into form
                </button>
                <button type="button" className="btn-ghost" onClick={() => void rerun(record)} disabled={busyId === record.id}>
                  <Play className="h-4 w-4" aria-hidden="true" /> {busyId === record.id ? 'Rerunning…' : 'Rerun prediction'}
                </button>
                <button type="button" className="btn-ghost" onClick={() => navigate(`/report?record=${record.id}`)}>
                  Report
                </button>
                <button type="button" className="btn-ghost" onClick={() => beginEdit(record)}>
                  <Pencil className="h-4 w-4" aria-hidden="true" /> Edit
                </button>
                <button type="button" className="btn-ghost" onClick={() => navigate(`/compare?ids=${record.id}`)}>
                  <GitCompareArrows className="h-4 w-4" aria-hidden="true" /> Compare
                </button>
                <button
                  type="button"
                  className="btn-ghost text-red-700"
                  onClick={() => { if (window.confirm(`Delete “${record.fieldName}” from this browser?`)) { deleteRecord(record.id); refresh(); } }}
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" /> Delete
                </button>
              </div>

              {editingId === record.id && draftValues && (
                <div className="mt-5 rounded-2xl border border-forest-900/10 bg-parchment p-4">
                  <h3 className="font-display text-lg font-semibold text-forest-950">Edit profile</h3>
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <label className="text-sm">Field name<input className="input mt-1" value={draftName} onChange={(event) => setDraftName(event.target.value)} /></label>
                    <label className="text-sm">Date<input className="input mt-1" type="date" value={draftDate} onChange={(event) => setDraftDate(event.target.value)} /></label>
                    <label className="text-sm">Notes<input className="input mt-1" value={draftNotes} onChange={(event) => setDraftNotes(event.target.value)} /></label>
                  </div>
                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {FEATURE_KEYS.map((feature: FeatureKey) => (
                      <label key={feature} className="text-xs">
                        {meta.data?.feature_meta[feature]?.label ?? feature} ({meta.data?.feature_meta[feature]?.unit ?? ''})
                        <input
                          className="input mt-1"
                          type="number"
                          step="any"
                          value={draftValues[feature]}
                          onChange={(event) => setDraftValues({ ...draftValues, [feature]: Number(event.target.value) })}
                        />
                      </label>
                    ))}
                  </div>
                  <div className="mt-4 flex gap-2">
                    <button type="button" className="btn-primary" onClick={saveEdit}>Save profile</button>
                    <button type="button" className="btn-ghost" onClick={() => setEditingId(null)}>Cancel</button>
                  </div>
                  <p className="mt-2 text-xs text-forest-800/60">Editing keeps the stored original prediction; use “Rerun prediction” to add a new result.</p>
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}
