import React, { useState, useEffect } from 'react';
import {
  GraduationCap,
  Check,
  Trash2,
  AlertCircle,
  School,
  BookOpen,
  Award,
  Layers,
  Sparkles,
} from 'lucide-react';

const LEVELS = [
  { id: '10th', label: '10th (SSC)', shortLabel: '10th', subtitle: 'SSC / High School', icon: School },
  { id: '12th', label: '12th (HSC)', shortLabel: '12th', subtitle: 'HSC / Senior Sec', icon: BookOpen },
  { id: 'Diploma', label: 'Diploma', shortLabel: 'Diploma', subtitle: 'Polytechnic', icon: Award },
  { id: 'Undergraduate', label: 'Undergraduate (UG)', shortLabel: 'UG', subtitle: 'B.Tech / BCA / BSc', icon: GraduationCap },
  { id: 'Postgraduate', label: 'Postgraduate (PG)', shortLabel: 'PG', subtitle: 'M.Tech / MCA / MBA', icon: Layers },
  { id: 'PhD', label: 'PhD / Doctorate', shortLabel: 'PhD', subtitle: 'Doctorate', icon: Sparkles },
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

const emptyEntry = (degree) => ({
  degree,
  degree_name: '',
  institution: '',
  board_or_university: '',
  major: '',
  stream: '',
  medium: '',
  roll_number: '',
  status: '',
  thesis_title: '',
  notes: '',
  start_month: '',
  start_year: '',
  end_month: '',
  end_year: '',
  graduation_year: '',
  score_type: '',
  percentage: '',
  cgpa: '',
  active_backlogs: '',
  total_backlogs: '',
});

const toInputValue = (val) => (val === null || val === undefined ? '' : String(val));

const toDraftFromSaved = (saved, degree) => ({
  ...emptyEntry(degree),
  ...saved,
  degree,
  degree_name: toInputValue(saved?.degree_name),
  institution: toInputValue(saved?.institution),
  board_or_university: toInputValue(saved?.board_or_university),
  major: toInputValue(saved?.major),
  stream: toInputValue(saved?.stream),
  medium: toInputValue(saved?.medium),
  roll_number: toInputValue(saved?.roll_number),
  status: toInputValue(saved?.status),
  thesis_title: toInputValue(saved?.thesis_title),
  notes: toInputValue(saved?.notes),
  start_month: toInputValue(saved?.start_month),
  start_year: toInputValue(saved?.start_year),
  end_month: toInputValue(saved?.end_month),
  end_year: toInputValue(saved?.end_year ?? saved?.graduation_year),
  graduation_year: toInputValue(saved?.graduation_year ?? saved?.end_year),
  score_type: toInputValue(saved?.score_type),
  percentage: toInputValue(saved?.percentage),
  cgpa: toInputValue(saved?.cgpa),
  active_backlogs: toInputValue(saved?.active_backlogs),
  total_backlogs: toInputValue(saved?.total_backlogs),
});

const normalizeForSave = (draft) => {
  const numOrNull = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    return Number.isNaN(n) ? null : n;
  };
  const intOrNull = (v) => {
    if (v === '' || v === null || v === undefined) return null;
    const n = parseInt(v, 10);
    return Number.isNaN(n) ? null : n;
  };
  const endYr = intOrNull(draft.end_year);
  return {
    degree: draft.degree,
    degree_name: draft.degree_name.trim() || null,
    institution: draft.institution.trim(),
    board_or_university: draft.board_or_university.trim() || null,
    major: draft.major.trim(),
    stream: draft.stream.trim() || null,
    medium: draft.medium.trim() || null,
    roll_number: draft.roll_number.trim() || null,
    status: draft.status.trim() || null,
    thesis_title: draft.thesis_title.trim() || null,
    notes: draft.notes.trim() || null,
    start_month: draft.start_month || null,
    start_year: intOrNull(draft.start_year),
    end_month: draft.end_month || null,
    end_year: endYr,
    graduation_year: endYr,
    score_type: draft.score_type || null,
    percentage: draft.score_type === 'percentage' ? numOrNull(draft.percentage) : null,
    cgpa: draft.score_type === 'cgpa' ? numOrNull(draft.cgpa) : null,
    active_backlogs: intOrNull(draft.active_backlogs),
    total_backlogs: intOrNull(draft.total_backlogs),
  };
};

const hasMeaningfulContent = (draft) =>
  Boolean(
    draft.institution.trim() ||
    draft.board_or_university.trim() ||
    draft.major.trim() ||
    draft.stream.trim() ||
    draft.degree_name.trim() ||
    draft.roll_number.trim() ||
    draft.percentage !== '' ||
    draft.cgpa !== '' ||
    draft.start_year !== '' ||
    draft.end_year !== ''
  );

const INPUT_CLS =
  'w-full text-xs bg-white dark:bg-gray-900 p-2.5 rounded-lg border border-gray-200 dark:border-gray-700 text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-[#05603a]';
const LABEL_CLS = 'block text-xs font-semibold text-gray-700 dark:text-gray-300 mb-1';

export default function EducationSection({ profile, setProfile }) {
  const savedList = Array.isArray(profile?.education) ? profile.education : [];
  const [selectedLevel, setSelectedLevel] = useState(null);
  const [draft, setDraft] = useState(null);

  // Sync draft when user picks a level or profile loads initially
  useEffect(() => {
    if (!selectedLevel) return;
    const existing = savedList.find((e) => e.degree === selectedLevel);
    setDraft(existing ? toDraftFromSaved(existing, selectedLevel) : emptyEntry(selectedLevel));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedLevel]);

  const handleSelectLevel = (levelId) => {
    setSelectedLevel(levelId);
  };

  // Live-update ONLY this single qualification entry in profile.education (never append duplicates!)
  const updateField = (field, value) => {
    if (!draft) return;
    const nextDraft = { ...draft, [field]: value };
    if (field === 'score_type') {
      if (value === 'percentage') nextDraft.cgpa = '';
      if (value === 'cgpa') nextDraft.percentage = '';
    }
    setDraft(nextDraft);

    const others = savedList.filter((e) => e.degree !== nextDraft.degree);
    if (hasMeaningfulContent(nextDraft)) {
      setProfile((prev) => ({
        ...prev,
        education: [...others, normalizeForSave(nextDraft)],
      }));
    } else {
      setProfile((prev) => ({
        ...prev,
        education: others,
      }));
    }
  };

  const handleRemoveLevel = (levelId) => {
    setProfile((prev) => ({
      ...prev,
      education: (prev.education || []).filter((e) => e.degree !== levelId),
    }));
    if (selectedLevel === levelId) {
      setDraft(emptyEntry(levelId));
    }
  };

  const isSaved = (levelId) =>
    savedList.some((e) => e.degree === levelId && (e.institution?.trim() || e.board_or_university?.trim() || e.percentage !== null || e.cgpa !== null));

  const isSchool = selectedLevel === '10th' || selectedLevel === '12th';
  const isDiploma = selectedLevel === 'Diploma';
  const isDegree = selectedLevel === 'Undergraduate' || selectedLevel === 'Postgraduate';
  const isPhD = selectedLevel === 'PhD';

  const gapYear = profile?.gap_year || { has_gap: false, gap_years: '', reason: '' };

  return (
    <div className="space-y-6">
      {/* Main Education Card */}
      <div className="bg-white dark:bg-[#111827] p-5 sm:p-6 rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-2xs space-y-5">
        <div className="flex items-center justify-between gap-3 flex-wrap border-b border-gray-100 dark:border-gray-800 pb-3">
          <div className="flex items-center gap-2.5">
            <GraduationCap className="w-4 h-4 text-[#05603a]" />
            <h2 className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">
              Education & Academic Qualifications
            </h2>
          </div>
          <span className="text-[11px] font-medium text-gray-500">
            Select a qualification below to view or edit only that one
          </span>
        </div>

        {/* Single-Select Qualification Card Grid (NO stacking below!) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
          {LEVELS.map((lvl) => {
            const Icon = lvl.icon;
            const active = selectedLevel === lvl.id;
            const saved = isSaved(lvl.id);
            return (
              <button
                key={lvl.id}
                type="button"
                onClick={() => handleSelectLevel(lvl.id)}
                className={`relative group flex flex-col items-start gap-2.5 p-3.5 rounded-xl border text-left transition-all duration-150 cursor-pointer ${
                  active
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-[#05603a] ring-2 ring-emerald-500/20 shadow-xs'
                    : saved
                    ? 'bg-white dark:bg-gray-900 border-emerald-300/80 dark:border-emerald-800 hover:bg-emerald-50/50 hover:shadow-xs'
                    : 'bg-white dark:bg-gray-900/60 border-gray-200 dark:border-gray-700 hover:border-emerald-300 hover:bg-emerald-50/30 hover:shadow-xs'
                }`}
              >
                {saved && (
                  <span
                    className="absolute top-2.5 right-2.5 w-4 h-4 rounded-full bg-[#05603a] text-white flex items-center justify-center shadow-2xs"
                    title="Details saved"
                  >
                    <Check className="w-2.5 h-2.5 stroke-[3]" />
                  </span>
                )}
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    active
                      ? 'bg-[#05603a] text-white shadow-2xs'
                      : saved
                      ? 'bg-emerald-100 dark:bg-emerald-900/70 text-[#05603a] dark:text-emerald-300'
                      : 'bg-gray-100 dark:bg-gray-800 text-gray-500 dark:text-gray-400 group-hover:bg-emerald-100/70 group-hover:text-[#05603a]'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </div>
                <div className="min-w-0 w-full pr-1">
                  <div
                    className={`text-xs font-bold truncate ${
                      active ? 'text-[#05603a] dark:text-emerald-300' : 'text-gray-900 dark:text-gray-100'
                    }`}
                  >
                    {lvl.shortLabel}
                  </div>
                  <div className="text-[10px] font-medium text-gray-500 dark:text-gray-400 truncate mt-0.5">
                    {lvl.subtitle}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Active Qualification Form (ONLY the selected one is rendered!) */}
        {!selectedLevel || !draft ? (
          <div className="p-8 rounded-xl border border-dashed border-gray-200 dark:border-gray-700 bg-gray-50/50 dark:bg-gray-900/40 text-center space-y-1.5">
            <GraduationCap className="w-7 h-7 text-gray-300 mx-auto" />
            <p className="text-xs sm:text-sm font-semibold text-gray-700 dark:text-gray-300">
              Select a qualification above to enter details
            </p>
            <p className="text-[11px] text-gray-500">
              Only the selected qualification form will open — all fields stay empty until you fill them.
            </p>
          </div>
        ) : (
          <div className="p-5 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/60 dark:bg-gray-900/50 space-y-4">
            <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-gray-200/80 dark:border-gray-700">
              <div>
                <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">
                  {LEVELS.find((l) => l.id === selectedLevel)?.label} Details
                </h3>
                <p className="text-[11px] text-gray-500">
                  Changes apply only to {selectedLevel}. Click Save Profile to persist to database.
                </p>
              </div>
              {savedList.some((e) => e.degree === selectedLevel) && (
                <button
                  type="button"
                  onClick={() => handleRemoveLevel(selectedLevel)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-red-600 hover:bg-red-50 border border-red-200 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Remove</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 10th / 12th Fields */}
              {isSchool && (
                <>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>School Name</label>
                    <input
                      type="text"
                      value={draft.institution}
                      onChange={(e) => updateField('institution', e.target.value)}
                      placeholder="Enter school name"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Board</label>
                    <input
                      type="text"
                      value={draft.board_or_university}
                      onChange={(e) => updateField('board_or_university', e.target.value)}
                      placeholder="e.g. CBSE, ICSE, State Board"
                      className={INPUT_CLS}
                    />
                  </div>

                  {selectedLevel === '12th' && (
                    <div>
                      <label className={LABEL_CLS}>Stream</label>
                      <select
                        value={draft.stream}
                        onChange={(e) => updateField('stream', e.target.value)}
                        className={INPUT_CLS}
                      >
                        <option value="">Select stream</option>
                        <option value="Science (PCM)">Science (PCM)</option>
                        <option value="Science (PCB)">Science (PCB)</option>
                        <option value="Science (PCMB)">Science (PCMB)</option>
                        <option value="Commerce">Commerce</option>
                        <option value="Arts / Humanities">Arts / Humanities</option>
                        <option value="Vocational / Other">Vocational / Other</option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label className={LABEL_CLS}>Medium of Instruction</label>
                    <select
                      value={draft.medium}
                      onChange={(e) => updateField('medium', e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Select medium</option>
                      <option value="English">English</option>
                      <option value="Hindi">Hindi</option>
                      <option value="Regional / Other">Regional / Other</option>
                    </select>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Start Year</label>
                    <input
                      type="number"
                      min="1980"
                      max="2040"
                      value={draft.start_year}
                      onChange={(e) => updateField('start_year', e.target.value)}
                      placeholder="YYYY"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Passing Year</label>
                    <input
                      type="number"
                      min="1980"
                      max="2040"
                      value={draft.end_year}
                      onChange={(e) => updateField('end_year', e.target.value)}
                      placeholder="YYYY"
                      className={INPUT_CLS}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Score Type</label>
                    <select
                      value={draft.score_type}
                      onChange={(e) => updateField('score_type', e.target.value)}
                      className={INPUT_CLS}
                    >
                      <option value="">Select score type</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="cgpa">CGPA (out of 10)</option>
                    </select>
                  </div>

                  <div>
                    <label className={LABEL_CLS}>
                      {draft.score_type === 'cgpa' ? 'CGPA' : draft.score_type === 'percentage' ? 'Percentage (%)' : 'Score'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.score_type === 'cgpa' ? draft.cgpa : draft.percentage}
                      onChange={(e) => updateField(draft.score_type === 'cgpa' ? 'cgpa' : 'percentage', e.target.value)}
                      disabled={!draft.score_type}
                      placeholder={draft.score_type ? 'Enter score' : 'Select score type first'}
                      className={`${INPUT_CLS} disabled:opacity-60`}
                    />
                  </div>

                  <div>
                    <label className={LABEL_CLS}>Roll Number</label>
                    <input
                      type="text"
                      value={draft.roll_number}
                      onChange={(e) => updateField('roll_number', e.target.value)}
                      placeholder="Board roll number"
                      className={INPUT_CLS}
                    />
                  </div>
                </>
              )}

              {/* Diploma Fields */}
              {isDiploma && (
                <>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Polytechnic / Institute Name</label>
                    <input
                      type="text"
                      value={draft.institution}
                      onChange={(e) => updateField('institution', e.target.value)}
                      placeholder="Enter institute name"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Board / University</label>
                    <input
                      type="text"
                      value={draft.board_or_university}
                      onChange={(e) => updateField('board_or_university', e.target.value)}
                      placeholder="Enter board or university"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Branch / Specialization</label>
                    <input
                      type="text"
                      value={draft.major}
                      onChange={(e) => updateField('major', e.target.value)}
                      placeholder="e.g. Computer Science, Mechanical"
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Month</label>
                    <select value={draft.start_month} onChange={(e) => updateField('start_month', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select month</option>
                      {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Year</label>
                    <input type="number" min="1980" max="2040" value={draft.start_year} onChange={(e) => updateField('start_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Passing Month</label>
                    <select value={draft.end_month} onChange={(e) => updateField('end_month', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select month</option>
                      {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Passing Year</label>
                    <input type="number" min="1980" max="2040" value={draft.end_year} onChange={(e) => updateField('end_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Status</label>
                    <select value={draft.status} onChange={(e) => updateField('status', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select status</option>
                      <option value="Pursuing">Pursuing</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Score Type</label>
                    <select value={draft.score_type} onChange={(e) => updateField('score_type', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select score type</option>
                      <option value="percentage">Percentage (%)</option>
                      <option value="cgpa">CGPA</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>
                      {draft.score_type === 'cgpa' ? 'CGPA' : draft.score_type === 'percentage' ? 'Percentage (%)' : 'Score'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.score_type === 'cgpa' ? draft.cgpa : draft.percentage}
                      onChange={(e) => updateField(draft.score_type === 'cgpa' ? 'cgpa' : 'percentage', e.target.value)}
                      disabled={!draft.score_type}
                      placeholder={draft.score_type ? 'Enter score' : 'Select score type first'}
                      className={`${INPUT_CLS} disabled:opacity-60`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Active Backlogs</label>
                    <input type="number" min="0" value={draft.active_backlogs} onChange={(e) => updateField('active_backlogs', e.target.value)} placeholder="Enter count" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Total Backlogs</label>
                    <input type="number" min="0" value={draft.total_backlogs} onChange={(e) => updateField('total_backlogs', e.target.value)} placeholder="Enter count" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Enrollment / Roll Number</label>
                    <input type="text" value={draft.roll_number} onChange={(e) => updateField('roll_number', e.target.value)} placeholder="Enter roll number" className={INPUT_CLS} />
                  </div>
                </>
              )}

              {/* Undergraduate / Postgraduate Fields */}
              {isDegree && (
                <>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>College / University Name</label>
                    <input type="text" value={draft.institution} onChange={(e) => updateField('institution', e.target.value)} placeholder="Enter college or university name" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Degree Name</label>
                    <input
                      type="text"
                      value={draft.degree_name}
                      onChange={(e) => updateField('degree_name', e.target.value)}
                      placeholder={selectedLevel === 'Undergraduate' ? 'e.g. B.Tech, B.E., BCA, B.Sc' : 'e.g. M.Tech, MCA, M.Sc, MBA'}
                      className={INPUT_CLS}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Branch / Major / Specialization</label>
                    <input type="text" value={draft.major} onChange={(e) => updateField('major', e.target.value)} placeholder="e.g. Computer Science & Engineering" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Affiliated University</label>
                    <input type="text" value={draft.board_or_university} onChange={(e) => updateField('board_or_university', e.target.value)} placeholder="If different from college" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Status</label>
                    <select value={draft.status} onChange={(e) => updateField('status', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select status</option>
                      <option value="Pursuing">Pursuing</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Month</label>
                    <select value={draft.start_month} onChange={(e) => updateField('start_month', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select month</option>
                      {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Year</label>
                    <input type="number" min="1980" max="2040" value={draft.start_year} onChange={(e) => updateField('start_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Passing Month</label>
                    <select value={draft.end_month} onChange={(e) => updateField('end_month', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select month</option>
                      {MONTHS.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Passing Year</label>
                    <input type="number" min="1980" max="2040" value={draft.end_year} onChange={(e) => updateField('end_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Score Type</label>
                    <select value={draft.score_type} onChange={(e) => updateField('score_type', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select score type</option>
                      <option value="cgpa">CGPA</option>
                      <option value="percentage">Percentage (%)</option>
                    </select>
                  </div>
                  <div>
                    <label className={LABEL_CLS}>
                      {draft.score_type === 'cgpa' ? 'CGPA' : draft.score_type === 'percentage' ? 'Percentage (%)' : 'Score'}
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={draft.score_type === 'cgpa' ? draft.cgpa : draft.percentage}
                      onChange={(e) => updateField(draft.score_type === 'cgpa' ? 'cgpa' : 'percentage', e.target.value)}
                      disabled={!draft.score_type}
                      placeholder={draft.score_type ? 'Enter score' : 'Select score type first'}
                      className={`${INPUT_CLS} disabled:opacity-60`}
                    />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Active Backlogs</label>
                    <input type="number" min="0" value={draft.active_backlogs} onChange={(e) => updateField('active_backlogs', e.target.value)} placeholder="Enter count" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Total Backlogs</label>
                    <input type="number" min="0" value={draft.total_backlogs} onChange={(e) => updateField('total_backlogs', e.target.value)} placeholder="Enter count" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>University Roll / Enrollment No.</label>
                    <input type="text" value={draft.roll_number} onChange={(e) => updateField('roll_number', e.target.value)} placeholder="Enter roll number" className={INPUT_CLS} />
                  </div>
                </>
              )}

              {/* PhD Fields */}
              {isPhD && (
                <>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>University / Institute Name</label>
                    <input type="text" value={draft.institution} onChange={(e) => updateField('institution', e.target.value)} placeholder="Enter university name" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Status</label>
                    <select value={draft.status} onChange={(e) => updateField('status', e.target.value)} className={INPUT_CLS}>
                      <option value="">Select status</option>
                      <option value="Pursuing">Pursuing</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Research Area / Department</label>
                    <input type="text" value={draft.major} onChange={(e) => updateField('major', e.target.value)} placeholder="Enter research area" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Start Year</label>
                    <input type="number" min="1980" max="2040" value={draft.start_year} onChange={(e) => updateField('start_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div>
                    <label className={LABEL_CLS}>Expected / Completion Year</label>
                    <input type="number" min="1980" max="2040" value={draft.end_year} onChange={(e) => updateField('end_year', e.target.value)} placeholder="YYYY" className={INPUT_CLS} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={LABEL_CLS}>Thesis Title (Optional)</label>
                    <input type="text" value={draft.thesis_title} onChange={(e) => updateField('thesis_title', e.target.value)} placeholder="Enter thesis title" className={INPUT_CLS} />
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Optional Education Gap Year Card */}
      <div className="bg-white dark:bg-[#111827] p-5 sm:p-6 rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-2xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-gray-500" />
            <h3 className="text-sm font-bold text-gray-900 dark:text-gray-100">Education Gap Year</h3>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer text-xs font-semibold text-gray-700 dark:text-gray-300">
            <input
              type="checkbox"
              checked={Boolean(gapYear.has_gap)}
              onChange={(e) =>
                setProfile((prev) => ({
                  ...prev,
                  gap_year: {
                    ...(prev.gap_year || {}),
                    has_gap: e.target.checked,
                    gap_years: e.target.checked ? (prev.gap_year?.gap_years ?? '') : '',
                    reason: e.target.checked ? (prev.gap_year?.reason ?? '') : '',
                  },
                }))
              }
              className="rounded text-[#05603a] focus:ring-[#05603a] w-4 h-4"
            />
            <span>I have an education gap</span>
          </label>
        </div>

        {gapYear.has_gap && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
            <div>
              <label className={LABEL_CLS}>Gap Duration (Years)</label>
              <input
                type="number"
                step="0.5"
                min="0"
                value={gapYear.gap_years ?? ''}
                onChange={(e) =>
                  setProfile((prev) => ({
                    ...prev,
                    gap_year: { ...(prev.gap_year || {}), has_gap: true, gap_years: e.target.value },
                  }))
                }
                placeholder="e.g. 1"
                className={INPUT_CLS}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={LABEL_CLS}>Reason for Gap</label>
              <input
                type="text"
                value={gapYear.reason ?? ''}
                onChange={(e) =>
                  setProfile((prev) => ({
                    ...prev,
                    gap_year: { ...(prev.gap_year || {}), has_gap: true, reason: e.target.value },
                  }))
                }
                placeholder="Enter reason"
                className={INPUT_CLS}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
