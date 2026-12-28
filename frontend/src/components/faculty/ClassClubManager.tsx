import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { Modal } from '../common/Modal';
import { ClassClub, ClassClubState, RosterStudent } from '../../utils/useClassClubs';

export function ClassClubManager({ isOpen, onClose, state }: {
  isOpen: boolean; onClose: () => void; state: ClassClubState;
}) {
  const { groups, selectedId, setSelectedId, group, request, update, error } = state;
  const [kind, setKind] = useState<'class' | 'club'>('class');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [directory, setDirectory] = useState<RosterStudent[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    request('/directory').then(setDirectory).catch(e => setMessage(e.message));
  }, [isOpen]);

  useEffect(() => {
    setChosen([]);
    setSearch('');
  }, [selectedId]);

  const available = useMemo(() => {
    const members = new Set(group?.students.map(s => s.id));
    const query = search.trim().toLowerCase();
    return directory.filter(s => !members.has(s.id) &&
      (!query || s.name.toLowerCase().includes(query) || s.hall_ticket_no.toLowerCase().includes(query)));
  }, [directory, group, search]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const created: ClassClub = await request('', { method: 'POST', body: JSON.stringify({ name, kind }) });
      update(created);
      setSelectedId(created.id);
      setName('');
      setCreating(false);
      setMessage('Created.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const add = async () => {
    if (!group || !chosen.length) return;
    setBusy(true);
    try {
      const updated: ClassClub = await request('/' + group.id + '/members', {
        method: 'POST', body: JSON.stringify({ student_ids: chosen }),
      });
      update(updated);
      setChosen([]);
      setMessage('Students added to this roster.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!group) return;
    setBusy(true);
    try {
      update(await request('/' + group.id + '/members/' + id, { method: 'DELETE' }));
      setMessage('Student removed from this roster.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const exportRoster = () => {
    if (!group) return;
    const rows = group.students.map((s, i) => ({ 'S.No': i + 1, 'Hall Ticket No': s.hall_ticket_no, 'Student Name': s.name }));
    const book = XLSX.utils.book_new();
    const sheet = XLSX.utils.json_to_sheet(rows, { header: ['S.No', 'Hall Ticket No', 'Student Name'] });
    XLSX.utils.book_append_sheet(book, sheet, 'Students');
    XLSX.writeFile(book, group.name.replace(/[^a-zA-Z0-9_-]/g, '_') + '_roster.xlsx');
  };
  const control = 'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm';
  return <Modal isOpen={isOpen} onClose={onClose} title="Classes and clubs" maxWidth="2xl">
    <div className="space-y-4">
      <button className="btn-primary" onClick={() => setCreating(!creating)}>{creating ? 'Cancel creation' : 'Create class or club'}</button>
      {creating && <form className="space-y-3" onSubmit={create}>
        <select className={control} value={kind} onChange={e => setKind(e.target.value as 'class' | 'club')}>
          <option value="class">Class</option><option value="club">Club</option>
        </select>
        <input className={control} required maxLength={150} placeholder="Class or club name" value={name} onChange={e => setName(e.target.value)} />
        <button disabled={busy} className="btn-primary">Save</button>
      </form>}
      <label className="block text-sm font-semibold">Select roster
        <select className={control} value={selectedId} onChange={e => { setSelectedId(e.target.value); setMessage(''); }}>
          <option value="">Select a class or club</option>
          {groups.map(g => <option key={g.id} value={g.id}>{g.kind === 'class' ? 'Class' : 'Club'} · {g.name}</option>)}
        </select>
      </label>
      {group && <>
        <div className="flex flex-wrap gap-2">
          <h3 className="font-semibold grow">{group.name} · {group.students.length} students</h3>
          <button className="btn-outline" onClick={exportRoster}>Export Excel</button>
        </div>
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {group.students.map(s => <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
            <div><p className="font-semibold text-sm">{s.name}</p><p className="text-xs text-slate-500">{s.hall_ticket_no}</p></div>
            <button disabled={busy} className="text-xs text-red-600" onClick={() => remove(s.id)}>Remove</button>
          </div>)}
          {!group.students.length && <p className="text-sm text-slate-500">No students in this roster yet.</p>}
        </div>
        <h3 className="font-semibold">Select existing students</h3>
        <input className={control} placeholder="Search name or hall ticket" value={search} onChange={e => setSearch(e.target.value)} />
        <div className="space-y-1 max-h-56 overflow-y-auto">
          {available.map(s => <label key={s.id} className="flex items-center gap-3 p-2 text-sm">
            <input type="checkbox" checked={chosen.includes(s.id)} onChange={e => setChosen(old => e.target.checked ? [...old, s.id] : old.filter(id => id !== s.id))} />
            <span>{s.name} · {s.hall_ticket_no}</span>
          </label>)}
          {!available.length && <p className="text-sm text-slate-500">No matching available students.</p>}
        </div>
        <button disabled={busy || !chosen.length} className="btn-primary disabled:opacity-50" onClick={add}>Add selected ({chosen.length})</button>
      </>}
      {(message || error) && <p role="status" className="text-sm break-words">{message || error}</p>}
    </div>
  </Modal>;
}
