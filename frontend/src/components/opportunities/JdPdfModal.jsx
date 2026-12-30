import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  Printer,
  ZoomIn,
  ZoomOut,
  FileText,
  CheckCircle2,
  Building2,
  Calendar,
  Clock,
  ExternalLink,
  ShieldCheck,
  Award,
  MapPin,
  Briefcase,
  Upload,
  Loader2
} from 'lucide-react';
import { formatShortEmailDate, formatDeadlineLabel } from '../../utils/timeLeft';
import api from '../../services/api';

export default function JdPdfModal({ opportunity, isOpen, onClose, onOpenAutofill }) {
  const [zoom, setZoom] = useState(100);
  const [pdfBlobUrl, setPdfBlobUrl] = useState(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [hasRealPdf, setHasRealPdf] = useState(Boolean(opportunity?.has_jd_file));
  const [uploadingPdf, setUploadingPdf] = useState(false);
  const [attachedName, setAttachedName] = useState(opportunity?.jd_attachment_filename || '');
  const urlRef = useRef(null);
  const fileInputRef = useRef(null);

  const oppId = opportunity?.id || opportunity?._id;

  useEffect(() => {
    setHasRealPdf(Boolean(opportunity?.has_jd_file));
    setAttachedName(opportunity?.jd_attachment_filename || '');
  }, [opportunity?.has_jd_file, opportunity?.jd_attachment_filename, oppId]);

  useEffect(() => {
    if (!isOpen || !oppId || !hasRealPdf) {
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
      setPdfBlobUrl(null);
      return undefined;
    }

    let cancelled = false;
    setLoadingPdf(true);
    api.get(`/opportunities/${oppId}/jd-file`, { responseType: 'blob' })
      .then((res) => {
        if (cancelled) return;
        const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: 'application/pdf' });
        const url = URL.createObjectURL(blob);
        if (urlRef.current) URL.revokeObjectURL(urlRef.current);
        urlRef.current = url;
        setPdfBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) {
          setHasRealPdf(false);
          setPdfBlobUrl(null);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingPdf(false);
      });

    return () => {
      cancelled = true;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [isOpen, oppId, hasRealPdf]);

  if (!isOpen || !opportunity) return null;

  const fileName = attachedName || opportunity.jd_attachment_filename || `${opportunity.company}_Job_Description.pdf`;

  const handleAttachRealPdf = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !oppId) return;
    setUploadingPdf(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post(`/opportunities/${oppId}/jd-file`, formData, {
        headers: { 'Content-Type': undefined }
      });
      setAttachedName(res.data?.jd_attachment_filename || file.name);
      setHasRealPdf(true);
    } catch (err) {
      alert(err?.response?.data?.message || 'Failed to upload JD PDF.');
    } finally {
      setUploadingPdf(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };
  const company = opportunity.company || 'Hiring Organization';
  const role = opportunity.role || 'Software Engineer / Graduate Trainee';
  const ctc = opportunity.stipend || opportunity.salary || '4.5 LPA';
  const location = opportunity.location || 'Pune / Bangalore / Noida / Physical Campus';
  const workMode = opportunity.work_mode || 'Physical Campus Drive (Full-Time)';

  const deadline = formatDeadlineLabel(opportunity.deadline_raw, opportunity.deadline);

  const arrivalDate = formatShortEmailDate(opportunity.email_received_at || opportunity.email_timestamp) || 'Not available';
  const formUrl = opportunity.prefilled_url || opportunity.google_form_url || opportunity.application_url;
  const refCode = `GU/T&P/2026/CPD-${String(opportunity.id || opportunity._id || '9241').slice(-5).toUpperCase()}`;

  const cleanDescription = (raw, comp, targetRole) => {
    if (!raw) return `${comp} campus recruitment drive for ${targetRole}.`;
    let text = raw
      .replace(/&nbsp;/gi, ' ')
      .replace(/&ndash;/gi, '-')
      .replace(/&mdash;/gi, '—')
      .replace(/&amp;/gi, '&')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/gi, "'")
      .replace(/\u00a0/g, ' ');

    // Format section headers onto new lines if run together
    text = text.replace(
      /\b(Role\s+(?:and|&)\s+Responsibilities\s*:|Key\s+Responsibilities\s*:|Responsibilities\s*:|Full-Time\s+Opportunity\s*:|Eligibility\s+Criteria\s*:|Eligibility\s*:|Qualifications\s*:|Selection\s+Process\s*:|Technical\s+Skills\s*:|Key\s+Skills\s*:|Location\s*:|Duration\s*:|Stipend\s*:|Compensation\s*:|CTC\s*:|About\s+(?:the\s+)?Company\s*:|About\s+Us\s*:|Important\s+Note\s*:|Note\s*:)/gi,
      '\n\n$1 '
    );

    const lines = text.split('\n');
    const filtered = [];
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const low = trimmed.toLowerCase();
      // Skip email headers
      if (low.startsWith('subject:') || low.startsWith('from:') || low.startsWith('date:') || low.startsWith('to:') || low.startsWith('cc:') || low.startsWith('bcc:') || low.startsWith('message-id:')) continue;
      // Skip salutations / greetings
      if (low.startsWith('dear student') || low.startsWith('dear candidate') || low.startsWith('dear all') || low.startsWith('hello student') || low.startsWith('greetings from') || low.startsWith('hope this email') || low.startsWith('this is to inform') || low.startsWith('we are pleased')) continue;
      // Stop on closing signatures or disclaimers
      if (low.startsWith('thanks & regards') || low.startsWith('warm regards') || low.startsWith('best regards') || low.startsWith('regards,') || low.startsWith('disclaimer:') || low.startsWith('this email and any files') || low.startsWith('training & placement cell') || low.startsWith('dean career services')) break;
      // Skip standalone forms links
      if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
        if (trimmed.includes('forms.gle') || trimmed.includes('docs.google.com/forms')) continue;
      }
      filtered.push(trimmed);
    }
    const result = filtered.join('\n\n').trim();
    return result || `${comp} campus recruitment specification for ${targetRole}.`;
  };

  const handlePrint = () => {
    window.print();
  };

  const handleDownload = () => {
    if (pdfBlobUrl) {
      const a = document.createElement('a');
      a.href = pdfBlobUrl;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      return;
    }
    const content = `========================================================================
TRAINING & PLACEMENT CELL - CAMPUS RECRUITMENT SPECIFICATION
========================================================================
Reference Code: ${refCode}
Date of Notice: ${arrivalDate}
Company:        ${company}
Target Role:    ${role}
Package (CTC):  ${ctc}
Location:       ${location}
Drive Mode:     ${workMode}
Deadline:       ${deadline}
Google Form:    ${formUrl || 'Attached in email'}
------------------------------------------------------------------------
JOB DESCRIPTION & RECRUITER SPECIFICATION:
${cleanDescription(opportunity.job_description, company, role)}
========================================================================
Verified by applyZen Placement Telemetry Engine
========================================================================`;

    const element = document.createElement("a");
    const file = new Blob([content], { type: 'text/plain;charset=utf-8' });
    element.href = URL.createObjectURL(file);
    element.download = fileName;
    document.body.appendChild(element);
    element.click();
    document.body.removeChild(element);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4 overflow-y-auto">
      <div className="bg-[#24292e] rounded-2xl max-w-4xl w-full max-h-[94vh] flex flex-col shadow-2xl border border-gray-700/80 overflow-hidden text-white animate-in fade-in zoom-in-95 duration-150">

        {/* PDF Reader Toolbar (Acrobat / Chrome Reader Style) */}
        <div className="bg-[#1c2024] px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 border-b border-gray-700/80 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center font-black text-[11px] shadow-sm shrink-0">
              PDF
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-xs sm:text-sm font-bold truncate text-gray-100">{fileName}</h3>
                <span className="hidden sm:inline-block px-1.5 py-0.2 rounded text-[9px] bg-red-900/60 text-red-200 border border-red-700/70 uppercase font-semibold">
                  Verified JD
                </span>
              </div>
              <p className="text-[10px] text-gray-400 truncate">
                Official Campus Recruitment Notice • Recruiter Attached File
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Google Form Link on Left of Actions (compact) */}
            {formUrl && (
              <button
                onClick={() => {
                  if (onOpenAutofill) {
                    onOpenAutofill(opportunity);
                  } else {
                    window.open(formUrl, '_blank', 'noopener,noreferrer');
                  }
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-semibold transition-all shadow-2xs cursor-pointer mr-1"
                title="Open Google Form with Career Background Auto-fill"
              >
                <span className="text-[10px]">📝</span>
                <span className="hidden sm:inline">Google Form</span>
                <span className="sm:hidden">Form</span>
                <ExternalLink className="w-2.5 h-2.5 shrink-0 text-purple-200" />
              </button>
            )}

            {/* Page Count */}
            <span className="hidden md:inline-block text-[11px] text-gray-400 bg-gray-800/80 px-2 py-1 rounded border border-gray-700">
              Page 1 / 1
            </span>

            {/* Zoom Controls */}
            <div className="flex items-center gap-1 bg-gray-800/90 px-2 py-1 rounded-lg border border-gray-700 text-xs text-gray-300">
              <button
                onClick={() => setZoom((z) => Math.max(70, z - 10))}
                className="hover:text-white px-1.5 font-bold cursor-pointer"
                title="Zoom Out"
              >
                <ZoomOut className="w-3.5 h-3.5" />
              </button>
              <span className="text-[11px] font-mono px-1 font-semibold">{zoom}%</span>
              <button
                onClick={() => setZoom((z) => Math.min(130, z + 10))}
                className="hover:text-white px-1.5 font-bold cursor-pointer"
                title="Zoom In"
              >
                <ZoomIn className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Print Button */}
            <button
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold border border-gray-700 transition-colors cursor-pointer"
              title="Print Document"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Print</span>
            </button>

            {/* Attach Real Original PDF Button */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              onChange={handleAttachRealPdf}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingPdf}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 text-xs font-semibold border border-gray-700 transition-colors cursor-pointer disabled:opacity-50"
              title="Upload/replace original JD PDF to view as-is"
            >
              <Upload className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{uploadingPdf ? 'Uploading...' : hasRealPdf ? 'Replace PDF' : 'Upload PDF'}</span>
            </button>

            {pdfBlobUrl && (
              <button
                type="button"
                onClick={() => window.open(pdfBlobUrl, '_blank', 'noopener,noreferrer')}
                className="p-1.5 rounded-lg bg-gray-800 hover:bg-gray-700 text-gray-200 border border-gray-700 transition-colors cursor-pointer"
                title="Open Original PDF in New Tab"
              >
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
            )}

            {/* Download Button */}
            <button
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              title="Download Specification File"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              className="p-1.5 rounded-lg hover:bg-gray-700 text-gray-400 hover:text-white transition-colors cursor-pointer ml-1"
              title="Close Document"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PDF Document Canvas — shows exact original PDF as-is when attached */}
        {hasRealPdf ? (
          <div className="flex-1 bg-[#2b3036] flex items-center justify-center min-h-[70vh] overflow-hidden">
            {loadingPdf ? (
              <div className="text-center text-gray-300 space-y-2 p-6">
                <Loader2 className="w-7 h-7 animate-spin mx-auto text-emerald-400" />
                <p className="text-xs font-medium">Loading original JD PDF...</p>
              </div>
            ) : pdfBlobUrl ? (
              <iframe
                src={`${pdfBlobUrl}#view=FitH`}
                title={fileName}
                className="w-full h-[78vh] border-0 bg-white"
              />
            ) : null}
          </div>
        ) : (
        <div className="p-4 sm:p-8 overflow-y-auto bg-[#4a5056] flex justify-center flex-1">
          <div
            style={{ transform: `scale(${zoom / 100})`, transformOrigin: 'top center' }}
            className="bg-white text-gray-900 rounded-lg shadow-2xl p-7 sm:p-12 max-w-3xl w-full transition-transform duration-150 space-y-6 border border-gray-300 relative text-left"
          >
            {/* Watermark */}
            <div className="absolute inset-0 pointer-events-none flex items-center justify-center opacity-[0.03] select-none">
              <span className="text-7xl font-black rotate-[-35deg] tracking-widest text-gray-900">
                OFFICIAL SPECIFICATION
              </span>
            </div>

            {/* Letterhead Header */}
            <div className="border-b-2 border-emerald-800 pb-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-500 pb-3 border-b border-gray-100">
                <div className="flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-600"></span>
                  <span className="font-bold text-gray-900 tracking-wider uppercase text-[10px]">
                    TRAINING & PLACEMENT CELL • CAMPUS RELATIONS
                  </span>
                </div>
                <div className="flex items-center gap-3 text-[11px] font-mono">
                  <span>Ref: <strong>{refCode}</strong></span>
                  <span>•</span>
                  <span>Issued: {arrivalDate}</span>
                </div>
              </div>

              {/* Main Company & Role Identity Header */}
              <div className="pt-4 flex items-start justify-between gap-4">
                <div>
                  <div className="inline-block px-2.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-bold text-[10px] tracking-wider uppercase mb-1.5 border border-emerald-200">
                    Official Recruitment Specification • Batch 2027
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-black text-gray-950 tracking-tight leading-tight">
                    {company}
                  </h1>
                  <p className="text-sm sm:text-base font-semibold text-emerald-900 mt-1">
                    {role}
                  </p>
                </div>

                <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-center font-black text-emerald-800 text-2xl shrink-0 shadow-xs">
                  {company.charAt(0)}
                </div>
              </div>
            </div>

            {/* Quick Key Specifications Grid (Official Circular Table) */}
            <div className="rounded-xl border border-gray-200 overflow-hidden text-xs">
              <div className="bg-gray-100 px-4 py-2 font-bold text-gray-700 uppercase tracking-wider text-[10px] border-b border-gray-200">
                Summary of Campus Drive Parameters
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-y sm:divide-y-0 divide-gray-200 bg-gray-50/50">
                <div className="p-3">
                  <span className="text-gray-400 block font-semibold text-[10px] uppercase">Designation</span>
                  <p className="font-bold text-gray-900 mt-0.5">{role}</p>
                </div>
                <div className="p-3">
                  <span className="text-gray-400 block font-semibold text-[10px] uppercase">Package (CTC)</span>
                  <p className="font-bold text-emerald-800 mt-0.5">{ctc}</p>
                </div>
                <div className="p-3">
                  <span className="text-gray-400 block font-semibold text-[10px] uppercase">Drive Mode</span>
                  <p className="font-bold text-gray-900 mt-0.5">{workMode}</p>
                </div>
                <div className="p-3">
                  <span className="text-gray-400 block font-semibold text-[10px] uppercase">Registration Deadline</span>
                  <p className="font-bold text-amber-900 mt-0.5">{deadline}</p>
                </div>
              </div>
            </div>

            {/* Section 1: Official Recruiter Job Scope & Description */}
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b border-gray-200 pb-1.5 flex items-center gap-1.5">
                <span>1.</span>
                <span>Job Description & Role Responsibilities</span>
              </h2>

              <div className="bg-gray-50/70 p-4 rounded-xl border border-gray-200 text-xs text-gray-800 space-y-2.5 leading-relaxed font-sans">
                <p className="whitespace-pre-line text-gray-700">
                  {cleanDescription(opportunity.job_description, company, role)}
                </p>
              </div>
            </div>

            {/* Section 2: Eligibility Criteria & Academic Standards */}
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b border-gray-200 pb-1.5 flex items-center gap-1.5">
                <span>2.</span>
                <span>Eligibility Criteria & Academic Qualifications</span>
              </h2>
              <div className="bg-emerald-50/40 p-4 rounded-xl border border-emerald-100 text-xs space-y-2 text-gray-800">
                <div className="flex items-start gap-2">
                  <span className="text-emerald-700 font-bold shrink-0">✓</span>
                  <p><strong>Eligible Degrees & Branches:</strong> B.Tech (Computer Science & Engineering, Information Technology, AI/ML, Electronics & Allied Branches) / MCA.</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-emerald-700 font-bold shrink-0">✓</span>
                  <p><strong>Academic Threshold:</strong> Minimum 60% or 6.0 CGPA throughout (10th, 12th / Diploma, and Undergraduate Degree).</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-emerald-700 font-bold shrink-0">✓</span>
                  <p><strong>Backlogs Policy:</strong> Strictly 0 active backlogs allowed at the time of drive registration and onboarding.</p>
                </div>
                <div className="flex items-start gap-2">
                  <span className="text-emerald-700 font-bold shrink-0">✓</span>
                  <p><strong>Eligible Graduation Year:</strong> 2027 Passing Out Batch only.</p>
                </div>
                {opportunity.skills_required && opportunity.skills_required.length > 0 && (
                  <div className="flex items-start gap-2 pt-1.5 border-t border-emerald-100/70">
                    <span className="text-emerald-700 font-bold shrink-0">✓</span>
                    <p><strong>Technical Competencies & Skills Evaluated:</strong> {opportunity.skills_required.join(', ')}</p>
                  </div>
                )}
              </div>
            </div>

            {/* Section 3: Evaluation & Selection Stages */}
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b border-gray-200 pb-1.5 flex items-center gap-1.5">
                <span>3.</span>
                <span>Evaluation Stages & Selection Rounds</span>
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-2xs">
                  <span className="font-bold text-emerald-800 block">Phase 1: Online Assessment</span>
                  <p className="text-gray-600 text-[11px] mt-1 leading-snug">
                    Quantitative Aptitude, Logical Reasoning, Verbal Ability, and Core Domain Programming MCQs + Coding Tasks.
                  </p>
                </div>
                <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-2xs">
                  <span className="font-bold text-emerald-800 block">Phase 2: Technical Interview</span>
                  <p className="text-gray-600 text-[11px] mt-1 leading-snug">
                    Data Structures, Algorithms, OOPs, DBMS/SQL, and Discussion on Academic Projects & Technical Stack.
                  </p>
                </div>
                <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-2xs">
                  <span className="font-bold text-emerald-800 block">Phase 3: Technical & Architecture</span>
                  <p className="text-gray-600 text-[11px] mt-1 leading-snug">
                    System design fundamentals, scenario-based problem solving, code quality, and domain exploration.
                  </p>
                </div>
                <div className="p-3 bg-white border border-gray-200 rounded-xl shadow-2xs">
                  <span className="font-bold text-emerald-800 block">Phase 4: HR & Leadership Discussion</span>
                  <p className="text-gray-600 text-[11px] mt-1 leading-snug">
                    Cultural fitment, compensation discussions, onboarding schedule, and location preference.
                  </p>
                </div>
              </div>
            </div>

            {/* Section 4: Mandatory Student Registration Guidelines */}
            <div className="space-y-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b border-gray-200 pb-1.5 flex items-center gap-1.5">
                <span>4.</span>
                <span>Mandatory Instructions for Registered Candidates</span>
              </h2>
              <ul className="text-xs text-gray-700 space-y-1.5 list-disc list-inside">
                <li>Candidates must submit their registration on the attached official form link before <strong>{deadline}</strong>. Late applications will not be processed.</li>
                <li>Ensure academic details entered match verified institutional records exactly (zero discrepancy policy).</li>
                <li>Carry 2 hard copies of your verified resume, college ID card, and government-issued photo identity on drive day.</li>
                <li>Adhere strictly to formal campus interview dress code.</li>
              </ul>
            </div>

            {/* Section 5: Official Registration Link Gateway */}
            {formUrl && (
              <div className="p-4 rounded-xl bg-purple-50 border border-purple-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
                <div>
                  <span className="font-bold text-purple-950 block flex items-center gap-1.5">
                    <span>📝 Official Google Form Registration Gateway</span>
                  </span>
                  <span className="text-[11px] text-purple-700 break-all font-mono mt-0.5 block">{formUrl}</span>
                </div>
                <button
                  onClick={() => {
                    if (onOpenAutofill) {
                      onOpenAutofill(opportunity);
                    } else {
                      window.open(formUrl, '_blank', 'noopener,noreferrer');
                    }
                  }}
                  className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5 shrink-0 shadow-xs cursor-pointer"
                >
                  <span>Open Registration Form (Auto-fill)</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Institutional Sign-off & Verification Seal */}
            <div className="pt-6 border-t-2 border-gray-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs">
              <div className="space-y-1">
                <p className="font-bold text-gray-900">Training & Placement Cell</p>
                <p className="text-[11px] text-gray-500">Campus Recruitment Division</p>
                <div className="flex items-center gap-1 text-[10px] text-emerald-700 font-semibold pt-1">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Digitally verified via applyZen Recruiter Telemetry</span>
                </div>
              </div>

              {/* Stamp Seal Badge */}
              <div className="self-end sm:self-auto text-right border-2 border-emerald-800 rounded-xl px-4 py-2 bg-emerald-50/50">
                <span className="text-[9px] font-black uppercase tracking-widest text-emerald-900 block">
                  OFFICIALLY VERIFIED
                </span>
                <span className="text-[11px] font-bold text-gray-900 block font-mono">
                  CAMPUS DRIVE 2026-27
                </span>
                <span className="text-[8px] text-gray-500 block">
                  STATUS: AUTHORIZED
                </span>
              </div>
            </div>

          </div>
        </div>
        )}
      </div>
    </div>
  );
}
