import React, { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useAttendance } from '../../context/AttendanceContext';
import { QRGenerator } from '../../components/qr/QRGenerator';
import { getCurrentLocation } from '../../utils/gps';
import { EditSessionModal } from '../../components/attendance/EditSessionModal';
import { LiveAttendanceRoster } from '../../components/attendance/LiveAttendanceRoster';
import { StudentAttendanceLookupModal } from '../../components/attendance/StudentAttendanceLookupModal';
import { AttendanceCalendar } from '../../components/common/AttendanceCalendar';
import { useStaffCalendar } from '../../utils/useStaffCalendar';
import { ClassClubManager } from '../../components/faculty/ClassClubManager';
import { useClassClubs } from '../../utils/useClassClubs';
import {
  PlusCircle, StopCircle, FileSpreadsheet, Edit3, UserCheck
} from 'lucide-react';

export const FacultyDashboard: React.FC = () => {
  const { currentUser } = useAuth();
  const {
    activeSession,
    activeSessions,
    selectActiveSession,
    attendanceRecords,
    endSession,
    startSession,
  } = useAttendance();

  // Strictly isolate displayed sessions/QRs to the logged-in faculty member
  const mySessions = activeSessions.filter(s => s.facultyId === currentUser?.uid);
  const myActiveSession = activeSession && activeSession.facultyId === currentUser?.uid ? activeSession : mySessions[0] || null;

  const {
    selectedDate,
    setSelectedDate,
    setActiveMonth,
    dayCounts,
    holidays,
    dateRecords,
  } = useStaffCalendar(attendanceRecords);

  const classClubs = useClassClubs();
  const [isGroupsOpen, setIsGroupsOpen] = useState(false);
  const [isEditSessionModalOpen, setIsEditSessionModalOpen] = useState(false);
  const [isStudentLookupOpen, setIsStudentLookupOpen] = useState(false);
  const [selectedStudentLookup, setSelectedStudentLookup] = useState('');

  const [isStartingSession, setIsStartingSession] = useState(false);

  const handleStartSession = async () => {
    if (!currentUser) {
      alert("Please log in as a Faculty member to start an attendance session.");
      return;
    }
    const selected = classClubs.group;
    if (!selected) {
      alert('Select a class before starting a session.');
      return;
    }

    setIsStartingSession(true);

    try {
    const location = await getCurrentLocation().catch(error => {
      alert(error instanceof Error ? error.message : 'Could not obtain an accurate faculty location.');
      throw error;
    });
    await startSession({
      sessionTitle: selected.name,
      facultyId: currentUser.uid,
      facultyName: currentUser.name || "Faculty Member",
      branch: selected.branch || currentUser.assignedBranch || "CSE",
      section: '',
      year: selected.year || 3,
      room: "Innovation Lab 301",
      durationMinutes: 90,
      radiusMeters: 200,
      latitude: location.latitude,
      longitude: location.longitude
    });

    } catch { /* startSession displays the failure. */ } finally {
      setIsStartingSession(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto w-full space-y-6 animate-fade-up">

      {/* ── Page Header ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-3xl md:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight font-heading">
              Faculty Command Portal
            </h2>
          </div>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1 font-sans">
            {activeSession
              ? `Dynamic Lecture Broadcasting • ${activeSession.sessionTitle || "Campus Session"}`
              : `Welcome, ${currentUser?.name || 'Faculty Member'} • SBIT Innovation Centre`
            }
          </p>
        </div>

        {/* Header Action Buttons */}
        <div className="grid grid-cols-1 gap-2.5 max-sm:[&>button]:min-h-11 sm:flex sm:flex-wrap sm:items-center">
          <button className="btn-outline" onClick={() => setIsGroupsOpen(true)}>Classes &amp; Clubs</button>
          <button
            onClick={() => {
              setSelectedStudentLookup('');
              setIsStudentLookupOpen(true);
            }}
            className="btn-outline"
            title="Lookup student's individual attendance profile, exam eligibility, and history"
          >
            <UserCheck className="w-4 h-4 text-accent" />
            <span>Check Student Attendance</span>
          </button>

          {activeSession && (
            <button
              onClick={() => setIsEditSessionModalOpen(true)}
              className="btn-outline"
              title="Edit session parameters, room, or geofence radius"
            >
              <Edit3 className="w-4 h-4 text-accent" />
              <span>Edit Session</span>
            </button>
          )}

          {myActiveSession && (
            <button
              onClick={() => endSession()}
              className="btn-premium bg-red-600 hover:bg-red-500 text-white shadow-xs hover:shadow-red-600/20"
            >
              <StopCircle className="w-4 h-4" />
              <span>End Session</span>
            </button>
          )}
          <button
            onClick={handleStartSession}
            disabled={isStartingSession}
            className="btn-primary disabled:opacity-50"
          >
            <PlusCircle className={`w-4 h-4 ${isStartingSession ? 'animate-spin' : ''}`} />
            <span>{isStartingSession ? 'Locating GPS...' : myActiveSession ? 'New Class QR' : 'Start Session'}</span>
          </button>
        </div>
      </div>

      {/* ── Daily Attendance Calendar (present count per day) ── */}
      <AttendanceCalendar
        mode="staff"
        title="Attendance Calendar"
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        staffDayCounts={dayCounts}
        holidays={holidays}
        onMonthChange={setActiveMonth}
      />

      {/* ── Individual Active Class Sessions & QR Switcher ── */}
      {mySessions.length > 0 && (
        <div className="card-elevation p-3.5 sm:p-4 flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400 mr-1 font-heading">
            My Active QRs ({mySessions.length}):
          </span>
          {mySessions.map(sess => {
            const isCurrent = myActiveSession?.sessionId === sess.sessionId;
            return (
              <button
                key={sess.sessionId}
                type="button"
                onClick={() => selectActiveSession(sess.sessionId)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition border flex items-center gap-1.5 ${
                  isCurrent
                    ? 'bg-accent text-white border-accent shadow-xs'
                    : 'bg-slate-50 dark:bg-surface-dim text-slate-700 dark:text-slate-200 border-slate-200 dark:border-white/[0.08] hover:border-accent/50'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${isCurrent ? 'bg-white animate-pulse' : 'bg-accent'}`} />
                <span>{sess.sessionTitle || sess.branch}</span>
              </button>
            );
          })}
        </div>
      )}

      {/* ── Active Session Controls & Dynamic QR Grid ── */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">

        {/* Left Column: Dynamic QR Generator (5 cols) */}
        <div className="min-w-0 lg:col-span-5 flex flex-col gap-4">

          {/* QR Card */}
          <div className="card-elevation p-5 sm:p-6 flex flex-col items-center">

            {/* Status Bar */}
            <div className="w-full flex justify-between items-center mb-4 pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2">
                {activeSession ? (
                  <>
                    <div className="relative w-2.5 h-2.5">
                      <div className="absolute inset-0 bg-accent rounded-full"></div>
                      <div className="absolute inset-0 bg-accent rounded-full animate-ping"></div>
                    </div>
                    <span className="text-xs font-bold text-accent uppercase tracking-wider font-heading">
                      Session Live & Broadcasting
                    </span>
                  </>
                ) : (
                  <>
                    <div className="w-2.5 h-2.5 bg-slate-300 dark:bg-slate-600 rounded-full"></div>
                    <span className="text-xs font-bold text-slate-400 uppercase tracking-wider font-heading">
                      Broadcasting Inactive
                    </span>
                  </>
                )}
              </div>

              {activeSession && (
                <span className="text-xs text-slate-500 dark:text-slate-400 font-mono font-bold bg-slate-100 dark:bg-slate-800 px-2.5 py-1 rounded-md">
                  {activeSession.room || "Innovation Lab"}
                </span>
              )}
            </div>

            {/* QR Code */}
            {activeSession ? (
              <QRGenerator />
            ) : (
              <div className="w-full p-8 border-2 border-dashed border-slate-200 dark:border-slate-800 rounded-xl bg-slate-50/50 dark:bg-surface-dim/40 text-center space-y-3">
                <div className="w-12 h-12 mx-auto bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center text-slate-400">
                  <PlusCircle className="w-6 h-6" />
                </div>
                <div>
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-200 font-heading">No Active Session</p>
                  <p className="text-xs text-slate-400 mt-0.5">Click "Start Session" above to activate dynamic QR rotation.</p>
                </div>
              </div>
            )}
          </div>

          {/* Session Details Card */}
          {activeSession && (
            <div className="card-elevation p-5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-400 uppercase tracking-wider font-heading">
                  Active Session Parameters
                </span>
                <button
                  onClick={() => setIsEditSessionModalOpen(true)}
                  className="text-xs text-accent font-bold hover:underline flex items-center gap-1 font-heading"
                >
                  <Edit3 className="w-3 h-3" />
                  <span>Edit</span>
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 dark:bg-surface-dim border border-slate-100 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Topic</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 truncate font-heading mt-0.5">{activeSession.sessionTitle}</div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-surface-dim border border-slate-100 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Target Class</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 font-heading mt-0.5">{activeSession.branch} (Yr {activeSession.year})</div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-surface-dim border border-slate-100 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Classroom</div>
                  <div className="font-bold text-slate-800 dark:text-slate-200 font-heading mt-0.5">{activeSession.room}</div>
                </div>

                <div className="p-3 rounded-lg bg-slate-50 dark:bg-surface-dim border border-slate-100 dark:border-slate-800">
                  <div className="text-[10px] text-slate-400 font-semibold uppercase tracking-wider">Geofence Radius</div>
                  <div className="font-mono font-bold text-accent mt-0.5">{activeSession.radiusMeters || 150}m Active</div>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Live Attendance Student Roster (7 cols) */}
        <div className="min-w-0 lg:col-span-7 flex flex-col gap-4">
          <LiveAttendanceRoster
            title="Real-Time Student Attendance Roster"
            classClubs={classClubs}
            showSectionFilter={false}
            selectedDate={selectedDate}
            onClearDate={() => setSelectedDate(null)}
            recordsOverride={dateRecords || undefined}
          />
        </div>

      </div>

      {/* Insert & Bulk Import Students Modal */}
      <ClassClubManager isOpen={isGroupsOpen} onClose={() => setIsGroupsOpen(false)} state={classClubs} />

      {/* Edit Active Session Modal */}
      <EditSessionModal
        isOpen={isEditSessionModalOpen}
        onClose={() => setIsEditSessionModalOpen(false)}
        groups={classClubs.groups}
      />

      {/* Individual Student Attendance Lookup Modal */}
      <StudentAttendanceLookupModal
        isOpen={isStudentLookupOpen}
        onClose={() => setIsStudentLookupOpen(false)}
        initialHallTicket={selectedStudentLookup}
      />

    </div>
  );
};

