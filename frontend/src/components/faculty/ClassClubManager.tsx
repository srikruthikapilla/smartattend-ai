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
  const [branch, setBranch] = useState('');
  const [section, setSection] = useState('');
  const [semester, setSemester] = useState('');
  const [year, setYear] = useState('');
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [directory, setDirectory] = useState<RosterStudent[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [uploadIds, setUploadIds] = useState<string[]>([]);
  const [unmatched, setUnmatched] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) return;
    request('/directory').then(setDirectory).catch(e => setMessage(e.message));
  }, [isOpen]);

  useEffect(() => {
    setChosen([]);
    setSearch('');
    setUploadIds([]);
    setUnmatched([]);
  }, [selectedId]);

  const readRoster = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setUploadIds([]);
    setUnmatched([]);
    setMessage('');
    if (!file || !group) return;
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(workbook.Sheets[workbook.SheetNames[0]], { defval: '', raw: false });
      const tickets = new Set<string>();
      for (const row of rows) {
        const normalized: Record<string, string> = {};
        Object.entries(row).forEach(([key, value]) => {
          normalized[key.toLowerCase().replace(/[^a-z0-9]/g, '')] = String(value).trim().toUpperCase();
        });
        const ticket = normalized.hallticketno || normalized.hallticket || normalized.rollno || normalized.rollnumber;
        if (ticket) tickets.add(ticket);
      }
      const byTicket = new Map(directory.map(s => [s.hall_ticket_no.toUpperCase(), s.id]));
      const members = new Set(group.students.map(s => s.id));
      setUploadIds([...tickets].map(t => byTicket.get(t)).filter((id): id is string => Boolean(id) && !members.has(id!)));
      setUnmatched([...tickets].filter(t => !byTicket.has(t)));
      if (!tickets.size) setMessage('No hall ticket column or values found.');
      else if (![...tickets].some(t => byTicket.has(t))) setMessage('No existing students matched.');
    } catch { setMessage('Could not read this spreadsheet.'); }
    finally { event.target.value = ''; }
  };

  const addUploaded = async () => {
    if (!group || !uploadIds.length) return;
    setBusy(true);
    try {
      update(await request('/' + group.id + '/members', {
        method: 'POST', body: JSON.stringify({ student_ids: uploadIds }),
      }));
      setMessage('Matched students added to this roster.');
      setUploadIds([]);
      setUnmatched([]);
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };

  const downloadTemplate = () => {
    const book = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(book, XLSX.utils.aoa_to_sheet([['Hall Ticket No', 'Student Name']]), 'Students');
    XLSX.writeFile(book, 'class-club-roster-template.xlsx');
  };

  const available = useMemo(() => {
    const members = new Set(group?.students.map(s => s.id));
    const query = search.trim().toLowerCase();
    return directory.filter(s => !members.has(s.id) &&
      (!query || s.name.toLowerCase().includes(query) || s.hall_ticket_no.toLowerCase().includes(query)));
  }, [directory, group, search]);

  const availableBranches = useMemo(() => {
    const set = new Set<string>(['CSE', 'AI', 'DS']);
    directory.forEach(s => {
      const b = (s.branch || '').trim().toUpperCase();
      if (b) set.add(b);
    });
    return Array.from(set).sort();
  }, [directory]);

  const availableYears = useMemo(() => {
    const set = new Set<string>(['1', '2', '3', '4']);
    directory.forEach(s => {
      const y = String(s.year || '').trim();
      if (y) set.add(y);
    });
    return Array.from(set).sort((a, b) => Number(a) - Number(b));
  }, [directory]);

  const matchingClassStudents = useMemo(() => {
    if (kind !== 'class' || !branch || !year) return [];
    const targetB = branch.trim().toUpperCase();
    const targetY = String(year).trim();
    return directory.filter(
      s =>
        (s.branch || '').trim().toUpperCase() === targetB &&
        String(s.year || '').trim() === targetY
    );
  }, [directory, kind, branch, year]);

  const classGroups = useMemo(() => groups.filter(g => g.kind === 'class'), [groups]);
  const clubGroups = useMemo(() => groups.filter(g => g.kind === 'club'), [groups]);

  const create = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      const finalBranch = (branch || availableBranches[0] || 'CSE').trim().toUpperCase();
      const finalYear = Number(year || availableYears[0] || 3);
      const computedName =
        kind === 'class'
          ? `${finalBranch} · Year ${finalYear}`
          : name.trim();
      if (!computedName) {
        setMessage(kind === 'club' ? 'Enter a club name.' : 'Select branch and year.');
        return;
      }

      const details = {
        name: computedName,
        kind,
        branch: finalBranch,
        year: finalYear,
      };
      let created: ClassClub = await request(editing && group ? '/' + group.id : '', {
        method: editing ? 'PUT' : 'POST',
        body: JSON.stringify(details),
      });

      // Automatically link matching students from the students table when creating a Class
      if (!editing && kind === 'class' && matchingClassStudents.length > 0) {
        created = await request('/' + created.id + '/members', {
          method: 'POST',
          body: JSON.stringify({ student_ids: matchingClassStudents.map(s => s.id) }),
        });
      }

      update(created);
      setSelectedId(created.id);
      setName('');
      setBranch('');
      setYear('');
      setEditing(false);
      setCreating(false);
      setMessage(
        !editing && kind === 'class'
          ? `Class "${created.name}" created with ${created.students.length} matching student(s).`
          : `${kind === 'club' ? 'Club' : 'Class'} "${created.name}" saved.`
      );
    } catch (e) { setMessage((e as Error).message); }
    finally { setBusy(false); }
  };
  const edit = () => {
    if (!group) return;
    setName(group.name); setKind(group.kind);
    setBranch(group.branch || ''); setSection(group.section || '');
    setSemester(group.semester?.toString() || ''); setYear(group.year?.toString() || '');
    setEditing(true); setCreating(true);
  };
  const toggleCreate = () => {
    setEditing(false); setName(''); setBranch(''); setSection(''); setSemester(''); setYear('');
    setCreating(!creating);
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
  const control = 'w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 text-sm min-h-[44px]';
  return <Modal isOpen={isOpen} onClose={onClose} title="Classes & Clubs" maxWidth="2xl">
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button className="btn-primary min-h-[42px]" onClick={toggleCreate}>
          {creating ? 'Cancel' : 'Create Class or Club'}
        </button>
      </div>
      {creating && (
        <form className="space-y-3 rounded-xl border border-slate-200 dark:border-slate-700 p-4 bg-slate-50/50 dark:bg-surface-dim/40" onSubmit={create}>
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-xl text-xs font-bold">
            <button
              type="button"
              disabled={editing}
              onClick={() => { setKind('class'); setName(''); }}
              className={`min-h-[38px] rounded-lg transition ${kind === 'class' ? 'bg-accent text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Class (Branch + Year)
            </button>
            <button
              type="button"
              disabled={editing}
              onClick={() => setKind('club')}
              className={`min-h-[38px] rounded-lg transition ${kind === 'club' ? 'bg-accent text-white shadow-xs' : 'text-slate-600 dark:text-slate-300'}`}
            >
              Club (Custom Roster)
            </button>
          </div>

          {kind === 'class' ? (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Branch
                  <select className={control + ' mt-1'} required value={branch} onChange={e => setBranch(e.target.value)}>
                    <option value="">Select branch</option>
                    {availableBranches.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Year
                  <select className={control + ' mt-1'} required value={year} onChange={e => setYear(e.target.value)}>
                    <option value="">Select year</option>
                    {availableYears.map(y => (
                      <option key={y} value={y}>Year {y}</option>
                    ))}
                  </select>
                </label>
              </div>
              {branch && year && (
                <p className="text-xs text-accent-dark dark:text-accent-light rounded-lg bg-accent-muted px-3 py-2">
                  Class label: <strong>{branch} · Year {year}</strong> — matches <strong>{matchingClassStudents.length}</strong> student(s) in the database (auto-added on create).
                </p>
              )}
            </>
          ) : (
            <>
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Club Name
                <input
                  className={control + ' mt-1'}
                  required
                  maxLength={150}
                  placeholder="e.g. Coding Club, Robotics Club"
                  value={name}
                  onChange={e => setName(e.target.value)}
                />
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Reference Branch
                  <select className={control + ' mt-1'} required value={branch} onChange={e => setBranch(e.target.value)}>
                    <option value="">Select branch</option>
                    {availableBranches.map(b => (
                      <option key={b} value={b}>{b}</option>
                    ))}
                  </select>
                </label>
                <label className="block text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                  Reference Year
                  <select className={control + ' mt-1'} required value={year} onChange={e => setYear(e.target.value)}>
                    <option value="">Select year</option>
                    {availableYears.map(y => (
                      <option key={y} value={y}>Year {y}</option>
                    ))}
                  </select>
                </label>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                After saving the club, select or upload students from the student directory below.
              </p>
            </>
          )}

          <button disabled={busy} className="btn-primary min-h-[42px]">
            {busy ? 'Saving…' : editing ? 'Update' : kind === 'class' ? 'Create Class' : 'Create Club'}
          </button>
        </form>
      )}
      <label className="block text-sm font-semibold">Select Class or Club
        <select className={control + ' mt-1'} value={selectedId} onFocus={() => void state.refresh()} onChange={e => { setSelectedId(e.target.value); setMessage(''); setCreating(false); setEditing(false); }}>
          <option value="">Choose a class or club</option>
          {classGroups.length > 0 && (
            <optgroup label="Classes">
              {classGroups.map(g => (
                <option key={g.id} value={g.id}>{g.branch || 'Branch unset'} · Year {g.year || '—'} ({g.students.length} students)</option>
              ))}
            </optgroup>
          )}
          {clubGroups.length > 0 && (
            <optgroup label="Clubs">
              {clubGroups.map(g => (
                <option key={g.id} value={g.id}>{g.name} ({g.students.length} members)</option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      {group && <>
        <div className="flex flex-wrap gap-2">
          <h3 className="font-semibold grow">{group.name} · {group.students.length} students</h3>
          {group.can_edit && <button className="btn-outline" onClick={edit}>Edit details</button>}
          <button className="btn-outline" onClick={exportRoster}>Export Excel</button>
        </div>
        <div className="space-y-2 max-h-48 overflow-y-auto">
          {group.students.map(s => <div key={s.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
            <div><p className="font-semibold text-sm">{s.name}</p><p className="text-xs text-slate-500">{s.hall_ticket_no}</p></div>
            {group.can_edit && <button disabled={busy} className="text-xs text-red-600" onClick={() => remove(s.id)}>Remove</button>}
          </div>)}
          {!group.students.length && <p className="text-sm text-slate-500">No students in this roster yet.</p>}
        </div>
        {group.can_edit && <>
        <h3 className="font-semibold">Upload roster</h3>
        <p className="text-sm text-slate-500">Match existing students by hall ticket. Email and phone are not needed.</p>
        <button className="btn-outline" onClick={downloadTemplate}>Download roster template</button>
        <input type="file" accept=".xlsx,.xls,.csv" onChange={readRoster} className="block w-full text-sm" />
        {unmatched.length > 0 && <p className="text-sm text-amber-700">Unrecognized hall tickets: {unmatched.join(', ')}</p>}
        {uploadIds.length > 0 && <button disabled={busy} className="btn-primary" onClick={addUploaded}>Add {uploadIds.length} matched students</button>}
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
      </>}
      {(message || error) && <p role="status" className="text-sm break-words">{message || error}</p>}
    </div>
  </Modal>;
}
