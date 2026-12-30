import { useCallback, useEffect, useMemo, useState } from 'react';
import { AttendanceRecord } from '../types/attendance';
import { StaffDayCount, toDateKey } from '../components/common/AttendanceCalendar';

function mapBackendRecord(r: any): AttendanceRecord {
  return {
    recordId: r.id || r.recordId,
    sessionId: r.session_id || r.sessionId,
    studentId: r.student_id || r.studentId,
    studentName: r.student_name || r.studentName,
    hallTicketNo: r.hall_ticket_no || r.hallTicketNo,
    branch: r.branch,
    section: r.section,
    year: r.year,
    markedAt: r.marked_at || r.markedAt,
    status: r.status,
    verificationMethod: r.verification_method || r.verificationMethod,
    faceMatchConfidence: r.face_match_confidence ?? r.faceMatchConfidence,
    faceDistance: r.face_distance ?? r.faceDistance,
    blinkVerified: r.blink_verified ?? r.blinkVerified,
    biometricVerified: r.biometric_verified ?? r.biometricVerified,
    gpsDistanceMeters: r.gps_distance_meters ?? r.gpsDistanceMeters,
    studentLat: r.student_lat ?? r.studentLat,
    studentLng: r.student_lng ?? r.studentLng,
    manualReason: r.manual_reason ?? r.manualReason,
    markedBy: r.marked_by ?? r.markedBy,
  };
}

export function useStaffCalendar(attendanceRecords: AttendanceRecord[]) {
  const [selectedDate, setSelectedDate] = useState<string | null>(() => toDateKey(new Date()));
  const [activeMonth, setActiveMonth] = useState<string>(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  });
  const [apiDayCounts, setApiDayCounts] = useState<Record<string, StaffDayCount>>({});
  const [holidays, setHolidays] = useState<Record<string, string>>({});
  const [dateRecords, setDateRecords] = useState<AttendanceRecord[] | null>(null);
  const [isLoadingDate, setIsLoadingDate] = useState(false);

  const fetchCalendarMonth = useCallback(async (ym: string) => {
    try {
      const res = await fetch(`/api/attendance/calendar?month=${encodeURIComponent(ym)}`, {
        credentials: 'include',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.days && typeof data.days === 'object') {
        setApiDayCounts(data.days);
      }
      if (data?.holidays && typeof data.holidays === 'object') {
        setHolidays(prev => ({ ...prev, ...data.holidays }));
      }
    } catch {
      // Fallback to local records
    }
  }, []);

  const fetchHolidays = useCallback(async () => {
    try {
      const res = await fetch('/api/attendance/holidays', { credentials: 'include' });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.holidays && typeof data.holidays === 'object') {
        setHolidays(data.holidays);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void fetchHolidays();
  }, [fetchHolidays]);

  const declareHoliday = useCallback(async (dateKey: string, reason: string) => {
    const res = await fetch('/api/attendance/holidays', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ date: dateKey, reason }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(typeof err.detail === 'string' ? err.detail : 'Could not declare holiday.');
      return;
    }
    setHolidays(prev => ({ ...prev, [dateKey]: reason }));
  }, []);

  const removeHoliday = useCallback(async (dateKey: string) => {
    const res = await fetch(`/api/attendance/holidays/${encodeURIComponent(dateKey)}`, {
      method: 'DELETE',
      credentials: 'include',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(typeof err.detail === 'string' ? err.detail : 'Could not remove holiday.');
      return;
    }
    setHolidays(prev => {
      const next = { ...prev };
      delete next[dateKey];
      return next;
    });
  }, []);

  useEffect(() => {
    void fetchCalendarMonth(activeMonth);
  }, [activeMonth, fetchCalendarMonth]);

  useEffect(() => {
    if (!selectedDate) {
      setDateRecords(null);
      return;
    }
    const controller = new AbortController();
    setIsLoadingDate(true);
    fetch(`/api/attendance/date/${encodeURIComponent(selectedDate)}`, {
      credentials: 'include',
      signal: controller.signal,
    })
      .then(async (res) => {
        if (!res.ok) throw new Error('Failed to load date records');
        const data = await res.json();
        if (!controller.signal.aborted && Array.isArray(data?.records)) {
          setDateRecords(data.records.map(mapBackendRecord));
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDateRecords(
            attendanceRecords.filter((r) => r.markedAt && toDateKey(new Date(r.markedAt)) === selectedDate)
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingDate(false);
      });
    return () => controller.abort();
  }, [selectedDate, attendanceRecords.length]);

  // Merge API counts with live context counts so UI updates immediately when toggling attendance
  const dayCounts = useMemo<Record<string, StaffDayCount>>(() => {
    const merged: Record<string, StaffDayCount> = { ...apiDayCounts };
    const localCounts: Record<string, StaffDayCount> = {};

    attendanceRecords.forEach((r) => {
      if (!r.markedAt) return;
      const key = toDateKey(new Date(r.markedAt));
      const bucket = localCounts[key] || { present: 0, late: 0, absent: 0, total: 0 };
      const st = (r.status || 'present').toLowerCase();
      if (st === 'present') bucket.present += 1;
      else if (st === 'late') bucket.late = (bucket.late || 0) + 1;
      else if (st === 'absent') bucket.absent = (bucket.absent || 0) + 1;
      bucket.total = (bucket.total || 0) + 1;
      localCounts[key] = bucket;
    });

    Object.entries(localCounts).forEach(([k, val]) => {
      if (!merged[k]) {
        merged[k] = val;
      }
    });

    return merged;
  }, [apiDayCounts, attendanceRecords]);

  return {
    selectedDate,
    setSelectedDate,
    setActiveMonth,
    dayCounts,
    holidays,
    declareHoliday,
    removeHoliday,
    dateRecords: selectedDate ? dateRecords : null,
    isLoadingDate,
    refreshCalendar: () => fetchCalendarMonth(activeMonth),
  };
}
