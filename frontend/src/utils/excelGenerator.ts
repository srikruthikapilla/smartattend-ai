import * as XLSX from 'xlsx';
import { AttendanceRecord } from '../types/attendance';

function formatMethodLabel(method?: string): string {
  switch (method) {
    case 'face_recognition':
      return 'Face AI + Blink';
    case 'biometric_fallback':
    case 'webauthn_platform':
      return 'Biometric Passkey';
    case 'qr_gps':
      return 'QR + GPS';
    default:
      return 'Manual Override';
  }
}

export function exportAttendanceToExcel(records: AttendanceRecord[], filenamePrefix = 'SBIT_Attendance_Report') {
  const data = records.map(rec => {
    const d = new Date(rec.markedAt);
    return {
      'Date': d.toLocaleDateString(),
      'Time': d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      'Hall Ticket Number': rec.hallTicketNo,
      'Student Name': rec.studentName,
      'Branch': rec.branch,
      'Section': rec.section,
      'Year': rec.year,
      'Semester': rec.semester || 'N/A',
      'Attendance Status': rec.status.toUpperCase(),
      'Verification Method': formatMethodLabel(rec.verificationMethod),
      'Session Title': rec.sessionTitle || 'Campus Attendance Session',
      'Faculty': rec.facultyName || 'Faculty',
      'GPS Distance (m)': rec.gpsDistanceMeters !== undefined ? rec.gpsDistanceMeters : 'N/A',
      'Manual Reason': rec.manualReason || 'N/A',
      'Marked By': rec.markedBy ? (typeof rec.markedBy === 'string' ? rec.markedBy : (rec.markedBy as any).name || 'System') : 'System'
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Attendance Records');

  worksheet['!cols'] = [
    { wch: 12 }, // Date
    { wch: 10 }, // Time
    { wch: 18 }, // Hall Ticket Number
    { wch: 24 }, // Student Name
    { wch: 10 }, // Branch
    { wch: 8 },  // Section
    { wch: 8 },  // Year
    { wch: 10 }, // Semester
    { wch: 16 }, // Attendance Status
    { wch: 18 }, // Verification Method
    { wch: 24 }, // Session Title
    { wch: 18 }, // Faculty
    { wch: 16 }, // GPS Distance (m)
    { wch: 24 }, // Manual Reason
    { wch: 20 }, // Marked By
  ];

  const dateStr = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${filenamePrefix}_${dateStr}.xlsx`);
}

export function exportAttendanceToCSV(records: AttendanceRecord[], filenamePrefix = 'SBIT_Attendance_Report') {
  const data = records.map(rec => {
    const d = new Date(rec.markedAt);
    return {
      'Date': d.toLocaleDateString(),
      'Time': d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      'Hall Ticket Number': rec.hallTicketNo,
      'Student Name': rec.studentName,
      'Branch': rec.branch,
      'Section': rec.section,
      'Year': rec.year,
      'Semester': rec.semester || 'N/A',
      'Attendance Status': rec.status.toUpperCase(),
      'Verification Method': formatMethodLabel(rec.verificationMethod),
      'Session Title': rec.sessionTitle || 'Campus Session',
      'Faculty': rec.facultyName || 'Faculty',
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(data);
  const csvOutput = XLSX.utils.sheet_to_csv(worksheet);

  const blob = new Blob([csvOutput], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const dateStr = new Date().toISOString().slice(0, 10);
  link.href = URL.createObjectURL(blob);
  link.setAttribute('download', `${filenamePrefix}_${dateStr}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
