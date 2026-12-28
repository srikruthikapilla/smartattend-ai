import React, { useEffect, useRef, useState } from 'react';
import * as XLSX from 'xlsx';
import { Modal } from '../common/Modal';
import { useAuth } from '../../context/AuthContext';
import { isValidHallTicketNo } from '../../types/auth';

type Member = { id: string; name: string; hall_ticket_no: string; email: string };
type Group = { id: string; name: string; kind: 'class' | 'club'; students: Member[] };
type Row = {
  name: string; hall_ticket_no: string; email: string;
  branch: string; section: string; year: string; semester: string;
};

async function request(path: string, authHeaders: Record<string, string>, options?: RequestInit) {
  const response = await fetch('/api/student-groups' + path, {
    credentials: 'include',
    ...options,
    headers: { ...authHeaders, 'Content-Type': 'application/json', ...options?.headers },
  });
  const data = await response.json();
  if (!response.ok) throw new Error(typeof data.detail === 'string' ? data.detail : 'Request failed.');
  return data;
}

export function ClassClubManager({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  const { getAuthHeaders } = useAuth();
  const [groups, setGroups] = useState<Group[]>([]);
  const [selected, setSelected] = useState('');
  const [kind, setKind] = useState<'class' | 'club'>('class');
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [rows, setRows] = useState<Row[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const group = groups.find(g => g.id === selected);

  useEffect(() => {
    if (!isOpen) return;
    request('', getAuthHeaders()).then((data: Group[]) => {
      setGroups(data);
      setSelected(old => data.some(g => g.id === old) ? old : data[0]?.id || '');
    }).catch(e => setMessage(e.message));
  }, [isOpen]);

  const selectGroup = (id: string) => {
    setSelected(id);
    setRows([]);
    setMessage('');
    if (file.current) file.current.value = '';
  };
  const createGroup = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const created: Group = await request('', getAuthHeaders(), { method: 'POST', body: JSON.stringify({ name, kind }) });
      setGroups(old => [...old, created]);
      selectGroup(created.id);
      setName('');
      setCreating(false);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const readFile = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const uploaded = event.target.files?.[0];
    setRows([]);
    setMessage('');
    if (!uploaded) return;
    try {
      const workbook = XLSX.read(await uploaded.arrayBuffer(), { type: 'array' });
      const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: '', raw: false });
      const valid: Row[] = [];
      let skipped = 0;
      for (const item of raw) {
        const normalized: Record<string, string> = {};
        Object.entries(item).forEach(([key, value]) => {
          normalized[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = String(value).trim();
        });
        const row = {
          name: normalized.name || normalized.fullname || normalized.studentname || '',
          hall_ticket_no: (normalized.hallticketno || normalized.hallticket || normalized.rollno || normalized.rollnumber || '').toUpperCase(),
          email: (normalized.email || normalized.emailaddress || normalized.gmail || '').toLowerCase(),
          branch: normalized.branch || 'CSE', section: normalized.section || 'A',
          year: normalized.year || '3', semester: normalized.semester || '1',
        };
        if (!row.name || !isValidHallTicketNo(row.hall_ticket_no) || !row.email.includes('@')) skipped++;
        else valid.push(row);
      }
      setRows(valid);
      setMessage(skipped ? `Skipped ${skipped} rows with an invalid name, hall ticket or email.` : valid.length ? '' : 'No student rows found.');
    } catch { setMessage('Could not read the spreadsheet.'); }
  };
  const importRows = async () => {
    if (!group || !rows.length) return;
    setBusy(true);
    try {
      const result = await request('/' + group.id + '/import', getAuthHeaders(), { method: 'POST', body: JSON.stringify({ students: rows }) });
      setGroups(old => old.map(g => g.id === group.id ? result.group : g));
      setMessage(`Created ${result.created} students and linked ${result.linked} members. ${result.errors.join(' ')}`);
      setRows([]);
      if (file.current) file.current.value = '';
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const remove = async (id: string) => {
    if (!group) return;
    setBusy(true);
    try {
      const updated: Group = await request('/' + group.id + '/members/' + id, getAuthHeaders(), { method: 'DELETE' });
      setGroups(old => old.map(g => g.id === updated.id ? updated : g));
      setMessage('Removed from this roster.');
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const download = (template: boolean) => {
    const data = template
      ? [{ 'Hall Ticket No': '', Name: '', Email: '', Branch: 'CSE', Section: 'A', Year: '3', Semester: '1' }]
      : (group?.students || []).map(s => ({ 'Hall Ticket No': s.hall_ticket_no, Name: s.name, Email: s.email }));
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet(data), 'Students');
    XLSX.writeFile(book, template ? 'student-roster-template.xlsx' : 'student-roster.xlsx');
  };
  const control = 'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm';
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Classes and clubs" maxWidth="2xl">
      <div className="space-y-4">
        <p className="text-sm text-slate-500">Each class and club has a separate roster. A student can belong to multiple rosters.</p>
        <button className="btn-primary" onClick={() => setCreating(!creating)}>{creating ? 'Cancel creation' : 'Create class or club'}</button>
        {creating && <form className="space-y-3" onSubmit={createGroup}>
          <select className={control} value={kind} onChange={e => setKind(e.target.value as 'class' | 'club')}>
            <option value="class">Class</option><option value="club">Club</option>
          </select>
          <input className={control} required maxLength={150} placeholder="Class or club name" value={name} onChange={e => setName(e.target.value)} />
          <button disabled={busy} className="btn-primary">Save</button>
        </form>}
        <label className="block text-sm font-semibold">Select roster
          <select className={control} value={selected} onChange={e => selectGroup(e.target.value)}>
            <option value="">Select a class or club</option>
            {groups.map(g => <option key={g.id} value={g.id}>{g.kind === 'class' ? 'Class' : 'Club'} · {g.name}</option>)}
          </select>
        </label>
        {group && <>
          <div className="flex flex-wrap gap-2">
            <button className="btn-outline" onClick={() => download(true)}>Excel template</button>
            <button className="btn-outline" onClick={() => download(false)}>Export roster</button>
          </div>
          <label className="block text-sm font-semibold">Upload Excel or CSV
            <input ref={file} type="file" accept=".xlsx,.xls,.csv" className="block w-full mt-2 text-sm" onChange={readFile} />
          </label>
          {rows.length > 0 && <button disabled={busy} className="btn-primary" onClick={importRows}>Import {rows.length} students</button>}
          <h3 className="font-semibold">Students · {group.students.length}</h3>
          <div className="space-y-2 max-h-72 overflow-y-auto">
            {group.students.map(s => <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
              <div className="min-w-0"><p className="font-semibold text-sm">{s.name}</p><p className="text-xs text-slate-500 break-all">{s.hall_ticket_no} · {s.email}</p></div>
              <button disabled={busy} className="text-xs text-red-600 shrink-0" onClick={() => remove(s.id)}>Remove</button>
            </div>)}
          </div>
        </>}
        {message && <p role="status" className="text-sm text-teal-700 dark:text-teal-300 break-words">{message}</p>}
      </div>
    </Modal>
  );
}
