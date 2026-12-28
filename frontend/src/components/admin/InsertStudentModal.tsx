import React, { useState, useRef } from 'react';
import * as XLSX from 'xlsx';
import confetti from 'canvas-confetti';
import {
  UserPlus,
  FileSpreadsheet,
  Upload,
  Download,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FileCheck,
  Sparkles,
} from 'lucide-react';
import { Modal } from '../common/Modal';
import { useAuth } from '../../context/AuthContext';
import { isValidHallTicketNo } from '../../types/auth';

interface InsertStudentModalProps {
  isOpen: boolean;
  onClose: () => void;
  defaultBranch?: string;
  defaultSection?: string;
  defaultYear?: number;
}

export const InsertStudentModal: React.FC<InsertStudentModalProps> = ({
  isOpen,
  onClose,
  defaultBranch = 'CSE',
  defaultSection = 'A',
  defaultYear = 3
}) => {
  const { insertStudent, bulkInsertStudents } = useAuth();
  const [activeTab, setActiveTab] = useState<'single' | 'bulk'>('single');

  // Single Student Form State (no Gmail needed — student enters & verifies Gmail on first login)
  const [singleForm, setSingleForm] = useState({
    name: '',
    hallTicketNo: '',
    branch: defaultBranch,
    section: defaultSection,
    year: defaultYear,
    semester: 1,
    status: 'approved' as 'approved' | 'pending'
  });
  const [singleLoading, setSingleLoading] = useState(false);
  const [singleSuccess, setSingleSuccess] = useState<string | null>(null);
  const [singleError, setSingleError] = useState<string | null>(null);

  // Bulk Upload State
  const [file, setFile] = useState<File | null>(null);
  const [parsedStudents, setParsedStudents] = useState<any[]>([]);
  const [parseErrors, setParseErrors] = useState<string[]>([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkSuccess, setBulkSuccess] = useState<{ added: number; duplicates: number } | null>(null);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleHTChange = (ht: string) => {
    setSingleForm(prev => ({
      ...prev,
      hallTicketNo: ht.toUpperCase()
    }));
  };

  const handleSingleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSingleError(null);
    setSingleSuccess(null);

    const ht = singleForm.hallTicketNo.trim().toUpperCase();
    if (!isValidHallTicketNo(ht)) {
      setSingleError('Invalid Hall Ticket / Roll No (must be 9 or 10 alphanumeric characters starting with 2).');
      return;
    }

    setSingleLoading(true);
    try {
      const created = await insertStudent({
        name: singleForm.name.trim(),
        hallTicketNo: ht,
        branch: singleForm.branch,
        section: singleForm.section,
        year: Number(singleForm.year),
        semester: Number(singleForm.semester),
        status: singleForm.status
      });

      setSingleSuccess(`Student ${created.name} (${created.hallTicketNo}) added! They will verify their Gmail on first login.`);
      confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });

      setSingleForm({
        name: '',
        hallTicketNo: '',
        branch: defaultBranch,
        section: defaultSection,
        year: defaultYear,
        semester: 1,
        status: 'approved'
      });
    } catch (err: any) {
      setSingleError(err.message || 'Failed to insert student');
    } finally {
      setSingleLoading(false);
    }
  };

  // Parse Excel / CSV File
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const uploadedFile = e.target.files?.[0];
    if (!uploadedFile) return;

    setFile(uploadedFile);
    setBulkError(null);
    setBulkSuccess(null);
    setParseErrors([]);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = new Uint8Array(evt.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        const rows: any[] = XLSX.utils.sheet_to_json(worksheet, { defval: '' });

        if (rows.length === 0) {
          setBulkError('The uploaded file is empty.');
          return;
        }

        const validList: any[] = [];
        const errors: string[] = [];

        rows.forEach((row, idx) => {
          const normalized: Record<string, any> = {};
          Object.keys(row).forEach(k => {
            const cleanKey = k.toLowerCase().replace(/[^a-z0-9]/g, '');
            normalized[cleanKey] = row[k];
          });

          const rawHT = (
            normalized['rollnumber'] ||
            normalized['rollno'] ||
            normalized['rollnum'] ||
            normalized['hallticketno'] ||
            normalized['hallticket'] ||
            normalized['hallticketnumber'] ||
            normalized['htno'] ||
            normalized['ht'] ||
            normalized['regno'] ||
            normalized['registrationno'] ||
            normalized['pin'] ||
            normalized['studentid'] ||
            ''
          ).toString().trim().toUpperCase();

          const name = (
            normalized['name'] ||
            normalized['fullname'] ||
            normalized['studentname'] ||
            normalized['studentfullname'] ||
            normalized['nameofstudent'] ||
            normalized['nameofcandidate'] ||
            normalized['candidatename'] ||
            ''
          ).toString().trim();

          const branch = (
            normalized['branch'] ||
            normalized['department'] ||
            normalized['dept'] ||
            normalized['course'] ||
            normalized['stream'] ||
            defaultBranch
          ).toString().trim().toUpperCase();

          let rawSec = (
            normalized['section'] ||
            normalized['sec'] ||
            normalized['division'] ||
            ''
          ).toString().trim().toUpperCase();
          if (!rawSec || rawSec === 'NONE' || rawSec === 'NULL' || rawSec === 'UNDEFINED') {
            rawSec = defaultSection || 'A';
          }

          const rawYear = (
            normalized['year'] ||
            normalized['classyear'] ||
            normalized['yr'] ||
            defaultYear
          ).toString().trim().toUpperCase();
          let year = defaultYear || 3;
          if (rawYear === '1' || rawYear === 'I' || rawYear === 'FIRST') year = 1;
          else if (rawYear === '2' || rawYear === 'II' || rawYear === 'SECOND') year = 2;
          else if (rawYear === '3' || rawYear === 'III' || rawYear === 'THIRD') year = 3;
          else if (rawYear === '4' || rawYear === 'IV' || rawYear === 'FOURTH') year = 4;
          else if (!isNaN(Number(rawYear)) && Number(rawYear) > 0) year = Number(rawYear);

          const rawSem = (
            normalized['semester'] ||
            normalized['sem'] ||
            normalized['term'] ||
            1
          ).toString().trim().toUpperCase();
          let semester = 1;
          if (rawSem === '2' || rawSem === 'II' || rawSem === 'SECOND') semester = 2;
          else if (!isNaN(Number(rawSem)) && Number(rawSem) > 0) semester = Number(rawSem);

          if (!name || !rawHT) {
            errors.push(`Row ${idx + 2}: Missing required Name or Hall Ticket No`);
            return;
          }

          if (!isValidHallTicketNo(rawHT)) {
            errors.push(`Row ${idx + 2}: Invalid Hall Ticket "${rawHT}" (must be 9 or 10 alphanumeric characters starting with 2)`);
            return;
          }

          validList.push({
            name,
            hallTicketNo: rawHT,
            branch,
            section: rawSec,
            year,
            semester,
            status: 'approved'
          });
        });

        setParsedStudents(validList);
        setParseErrors(errors);
      } catch (err: any) {
        setBulkError(`Failed to parse file: ${err.message}`);
      }
    };
    reader.readAsArrayBuffer(uploadedFile);
  };

  const handleBulkSubmit = async () => {
    if (parsedStudents.length === 0) return;
    setBulkLoading(true);
    setBulkError(null);

    try {
      const result = await bulkInsertStudents(parsedStudents);
      setBulkSuccess({
        added: result.addedCount,
        duplicates: result.duplicateCount
      });

      if (result.addedCount > 0) {
        confetti({ particleCount: 100, spread: 80, origin: { y: 0.6 } });
      }

      setParsedStudents([]);
      setFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (err: any) {
      setBulkError(err.message || 'Bulk import failed');
    } finally {
      setBulkLoading(false);
    }
  };

  // Rearranged clean template — NO Email, NO Phone (students verify Gmail on first login)
  const handleDownloadTemplate = (format: 'xlsx' | 'csv') => {
    const sampleData = [
      {
        'Hall Ticket No': '24M61A6601',
        'Full Name': 'K. Rahul Kumar',
        'Branch': 'CSE',
        'Section': 'A',
        'Year': 3,
        'Semester': 1
      },
      {
        'Hall Ticket No': '24M61A6602',
        'Full Name': 'M. Sneha Reddy',
        'Branch': 'AI',
        'Section': 'A',
        'Year': 3,
        'Semester': 1
      },
      {
        'Hall Ticket No': '24M61A6603',
        'Full Name': 'P. Sai Teja',
        'Branch': 'DS',
        'Section': 'B',
        'Year': 3,
        'Semester': 1
      }
    ];

    const ws = XLSX.utils.json_to_sheet(sampleData);
    ws['!cols'] = [
      { wch: 16 }, // Hall Ticket No
      { wch: 24 }, // Full Name
      { wch: 10 }, // Branch
      { wch: 10 }, // Section
      { wch: 8 },  // Year
      { wch: 10 }, // Semester
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Students');

    if (format === 'xlsx') {
      XLSX.writeFile(wb, 'SBIT_Student_Import_Template.xlsx');
    } else {
      XLSX.writeFile(wb, 'SBIT_Student_Import_Template.csv');
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Insert & Import Students" maxWidth="2xl">
      <div className="space-y-5">
        {/* Tabs */}
        <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 dark:bg-surface-dim rounded-2xl text-xs font-bold font-heading">
          <button
            type="button"
            onClick={() => setActiveTab('single')}
            className={`min-h-[44px] py-2 rounded-xl flex items-center justify-center gap-2 transition ${
              activeTab === 'single'
                ? 'bg-white dark:bg-surface-card-dark text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <UserPlus className="w-4 h-4 text-accent" />
            <span>Single Entry</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('bulk')}
            className={`min-h-[44px] py-2 rounded-xl flex items-center justify-center gap-2 transition ${
              activeTab === 'bulk'
                ? 'bg-white dark:bg-surface-card-dark text-slate-900 dark:text-white shadow-xs'
                : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            <FileSpreadsheet className="w-4 h-4 text-accent" />
            <span>Excel / CSV Bulk</span>
          </button>
        </div>

        {/* ── TAB 1: SINGLE STUDENT FORM ── */}
        {activeTab === 'single' && (
          <form onSubmit={handleSingleSubmit} className="space-y-4">
            <div className="rounded-xl border border-accent/20 bg-accent-muted px-3.5 py-2.5 text-[11px] text-accent-dark dark:text-accent-light">
              Students do <strong>not</strong> need a Gmail here — they enter and verify their own Gmail with Google on first login.
            </div>

            {singleSuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 flex-shrink-0" />
                <span>{singleSuccess}</span>
              </div>
            )}

            {singleError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{singleError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Hall Ticket / Roll No *
                </label>
                <input
                  type="text"
                  value={singleForm.hallTicketNo}
                  onChange={(e) => handleHTChange(e.target.value)}
                  placeholder="24M61A6601"
                  required
                  maxLength={10}
                  className="input-premium min-h-[44px] uppercase font-mono"
                />
                <p className="text-[10px] text-slate-400 mt-1">9–10 characters starting with 2</p>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Student Full Name *
                </label>
                <input
                  type="text"
                  value={singleForm.name}
                  onChange={(e) => setSingleForm({ ...singleForm, name: e.target.value })}
                  placeholder="e.g. Rahul Kumar"
                  required
                  className="input-premium min-h-[44px]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Branch
                </label>
                <select
                  value={singleForm.branch}
                  onChange={(e) => setSingleForm({ ...singleForm, branch: e.target.value })}
                  className="input-premium min-h-[44px] text-xs font-semibold"
                >
                  <option value="CSE">CSE</option>
                  <option value="AI">AI</option>
                  <option value="DS">DS</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Section
                </label>
                <select
                  value={singleForm.section}
                  onChange={(e) => setSingleForm({ ...singleForm, section: e.target.value })}
                  className="input-premium min-h-[44px] text-xs font-semibold"
                >
                  <option value="A">Section A</option>
                  <option value="B">Section B</option>
                  <option value="C">Section C</option>
                  <option value="D">Section D</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Year
                </label>
                <select
                  value={singleForm.year}
                  onChange={(e) => setSingleForm({ ...singleForm, year: Number(e.target.value) })}
                  className="input-premium min-h-[44px] text-xs font-semibold"
                >
                  <option value={1}>1st Year</option>
                  <option value={2}>2nd Year</option>
                  <option value={3}>3rd Year</option>
                  <option value={4}>4th Year</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider mb-1 font-heading">
                  Semester
                </label>
                <select
                  value={singleForm.semester}
                  onChange={(e) => setSingleForm({ ...singleForm, semester: Number(e.target.value) })}
                  className="input-premium min-h-[44px] text-xs font-semibold"
                >
                  <option value={1}>Sem 1</option>
                  <option value={2}>Sem 2</option>
                </select>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 dark:bg-surface-dim border border-slate-200 dark:border-white/[0.08] flex items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-200">Immediate Approval</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Allow student to sign in right away</p>
              </div>
              <input
                type="checkbox"
                checked={singleForm.status === 'approved'}
                onChange={(e) => setSingleForm({ ...singleForm, status: e.target.checked ? 'approved' : 'pending' })}
                className="w-4 h-4 rounded"
              />
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={onClose}
                className="btn-outline min-h-[44px]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={singleLoading}
                className="btn-primary min-h-[44px] px-5 disabled:opacity-50"
              >
                {singleLoading ? 'Adding...' : 'Add Student'}
              </button>
            </div>
          </form>
        )}

        {/* ── TAB 2: EXCEL / CSV BULK IMPORT ── */}
        {activeTab === 'bulk' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-accent-muted border border-accent/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 font-heading">
                  <Sparkles className="w-3.5 h-3.5 text-accent" />
                  Excel & CSV Import Templates
                </p>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Columns: Hall Ticket No, Full Name, Branch, Section, Year, Semester. Gmail verification happens on first login.
                </p>
              </div>

              <div className="flex items-center gap-2 flex-shrink-0">
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('xlsx')}
                  className="btn-primary min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.XLSX</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadTemplate('csv')}
                  className="btn-outline min-h-[38px]"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>.CSV</span>
                </button>
              </div>
            </div>

            <div
              onClick={() => fileInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 dark:border-slate-700 hover:border-accent rounded-2xl p-6 text-center cursor-pointer bg-slate-50/50 dark:bg-surface-dim/40 transition-all group"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".xlsx, .xls, .csv"
                onChange={handleFileUpload}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-2xl bg-accent-muted text-accent flex items-center justify-center mx-auto mb-3 group-hover:scale-105 transition-transform">
                <Upload className="w-6 h-6" />
              </div>
              <p className="text-sm font-bold text-slate-800 dark:text-slate-200 font-heading">
                {file ? file.name : 'Click or drop Excel / CSV file here'}
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Supports .xlsx, .xls, and .csv
              </p>
            </div>

            {bulkSuccess && (
              <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-300 text-xs space-y-1">
                <div className="flex items-center gap-2 font-bold font-heading">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Bulk Import Completed!</span>
                </div>
                <p className="text-[11px]">
                  Added <strong>{bulkSuccess.added}</strong> new student(s). {bulkSuccess.duplicates > 0 && `(Updated ${bulkSuccess.duplicates} existing)`}
                </p>
              </div>
            )}

            {bulkError && (
              <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{bulkError}</span>
              </div>
            )}

            {parseErrors.length > 0 && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-300 text-xs space-y-1 max-h-32 overflow-y-auto">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 flex-shrink-0" />
                  <span>{parseErrors.length} row(s) had issues:</span>
                </p>
                <ul className="list-disc pl-5 text-[11px] space-y-0.5">
                  {parseErrors.slice(0, 5).map((err, i) => (
                    <li key={i}>{err}</li>
                  ))}
                  {parseErrors.length > 5 && <li>...and {parseErrors.length - 5} more</li>}
                </ul>
              </div>
            )}

            {parsedStudents.length > 0 && (
              <div className="space-y-3">
                <p className="text-xs font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider font-heading flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-accent" />
                  <span>Preview ({parsedStudents.length} Students Ready)</span>
                </p>

                <div className="border border-slate-200 dark:border-white/[0.08] rounded-xl overflow-x-auto max-h-48 overflow-y-auto">
                  <table className="w-full text-left text-xs min-w-[440px]">
                    <thead className="bg-slate-50 dark:bg-surface-dim text-slate-500 dark:text-slate-400 uppercase font-heading text-[10px]">
                      <tr>
                        <th className="px-3 py-2">Hall Ticket No</th>
                        <th className="px-3 py-2">Student Name</th>
                        <th className="px-3 py-2">Branch</th>
                        <th className="px-3 py-2">Section</th>
                        <th className="px-3 py-2">Year / Sem</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                      {parsedStudents.slice(0, 8).map((s, idx) => (
                        <tr key={idx}>
                          <td className="px-3 py-1.5 font-mono font-bold text-slate-900 dark:text-white">{s.hallTicketNo}</td>
                          <td className="px-3 py-1.5 font-semibold text-slate-800 dark:text-slate-200">{s.name}</td>
                          <td className="px-3 py-1.5 text-slate-500 font-bold">{s.branch}</td>
                          <td className="px-3 py-1.5 text-slate-500">Sec {s.section}</td>
                          <td className="px-3 py-1.5 text-slate-500 font-mono text-[11px]">Yr {s.year}, Sem {s.semester}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex items-center justify-end gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setParsedStudents([]);
                      setFile(null);
                    }}
                    className="btn-outline min-h-[40px]"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleBulkSubmit}
                    disabled={bulkLoading}
                    className="btn-primary min-h-[40px] px-5 disabled:opacity-50"
                  >
                    {bulkLoading ? 'Importing...' : `Import ${parsedStudents.length} Students`}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
};

export default InsertStudentModal;
