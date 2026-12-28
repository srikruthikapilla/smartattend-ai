import React, { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { useAttendance } from '../../context/AttendanceContext';
import { Sliders, CheckCircle2, AlertCircle, MapPin, Building, BookOpen, Clock } from 'lucide-react';
import { ClassClub } from '../../utils/useClassClubs';

interface EditSessionModalProps {
  isOpen: boolean;
  onClose: () => void;
  groups: ClassClub[];
}

export const EditSessionModal: React.FC<EditSessionModalProps> = ({ isOpen, onClose, groups }) => {
  const { activeSession, updateSession } = useAttendance();

  const [sessionTitle, setSessionTitle] = useState('');
  const [room, setRoom] = useState('');
  const [branch, setBranch] = useState('');
  const [section, setSection] = useState('');
  const [year, setYear] = useState(0);
  const [semester, setSemester] = useState<number | undefined>();
  const [groupId, setGroupId] = useState('');
  const [radiusMeters, setRadiusMeters] = useState(150);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (activeSession) {
      setSessionTitle(activeSession.sessionTitle || 'Campus Lecture Session');
      setRoom(activeSession.room || 'Innovation Lab');
      setBranch(activeSession.branch || '');
      setSection(activeSession.section || '');
      setYear(activeSession.year || 0);
      setSemester(activeSession.semester);
      setGroupId(groups.find(g => g.branch === activeSession.branch && g.section === activeSession.section &&
        g.year === activeSession.year && g.semester === activeSession.semester)?.id || '');
      setRadiusMeters(activeSession.radiusMeters || 150);
    }
  }, [activeSession, isOpen, groups]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSession) return;

    updateSession({
      sessionTitle,
      room,
      branch,
      section,
      year: Number(year),
      semester,
      radiusMeters: Number(radiusMeters)
    });

    setSuccessMsg('Session parameters updated in real-time!');
    setTimeout(() => {
      setSuccessMsg(null);
      onClose();
    }, 1200);
  };

  if (!activeSession) return null;

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Edit Active Session Parameters" maxWidth="lg">
      <form onSubmit={handleSubmit} className="space-y-4 text-left">
        {successMsg && (
          <div className="p-3 rounded-xl bg-teal-50 dark:bg-teal-950/40 border border-teal-200 dark:border-teal-800 text-teal-700 dark:text-teal-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Topic Title */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading flex items-center gap-1.5">
            <BookOpen className="w-3.5 h-3.5 text-blue-500" />
            <span>Lecture Topic / Subject Name</span>
          </label>
          <input
            type="text"
            value={sessionTitle}
            onChange={(e) => setSessionTitle(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500"
          />
        </div>

        {/* Room / Location */}
        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading flex items-center gap-1.5">
            <Building className="w-3.5 h-3.5 text-indigo-500" />
            <span>Classroom / Lab Location</span>
          </label>
          <input
            type="text"
            value={room}
            onChange={(e) => setRoom(e.target.value)}
            required
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-900 dark:text-white text-sm focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div className="space-y-2">
          <label className="block text-xs font-bold uppercase text-slate-700 dark:text-slate-300">
            Created class or club
            <select required value={groupId} onChange={e => {
              const id = e.target.value;
              setGroupId(id);
              const group = groups.find(g => g.id === id);
              setBranch(group?.branch || '');
              setSection(group?.section || '');
              setYear(group?.year || 0);
              setSemester(group?.semester || undefined);
            }} className="mt-1 w-full p-3 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800">
              <option value="">Select a created class or club</option>
              {groups.filter(g => g.branch && g.section && g.year && g.semester).map(g =>
                <option key={g.id} value={g.id}>{g.name} · {g.kind} · {g.branch} · Sem {g.semester} · Year {g.year}</option>
              )}
            </select>
          </label>
          {groupId && <p className="text-sm text-slate-500">{branch} · Section {section} · Semester {semester} · Year {year}</p>}
        </div>

        {/* Geofence Radius */}
        <div>
          <div className="flex items-center justify-between mb-1">
            <label className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-heading flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-teal-500" />
              <span>Geofencing Radius</span>
            </label>
            <span className="text-xs font-mono font-bold text-teal-600 dark:text-teal-400">
              {radiusMeters} meters
            </span>
          </div>
          <input
            type="range"
            min={30}
            max={500}
            step={10}
            value={radiusMeters}
            onChange={(e) => setRadiusMeters(Number(e.target.value))}
            className="w-full h-2 bg-slate-200 dark:bg-slate-700 rounded-lg appearance-none cursor-pointer accent-teal-600"
          />
          <div className="flex justify-between text-[10px] text-slate-400 mt-1">
            <span>Tight Classroom (30m)</span>
            <span>Campus Lab (150m)</span>
            <span>Entire Campus (500m)</span>
          </div>
        </div>

        {/* Buttons */}
        <div className="flex items-center justify-end gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-5 py-2 rounded-xl text-xs font-bold text-white bg-slate-900 dark:bg-white dark:text-slate-900 hover:opacity-90 transition shadow-sm font-heading"
          >
            Save Changes
          </button>
        </div>
      </form>
    </Modal>
  );
};
