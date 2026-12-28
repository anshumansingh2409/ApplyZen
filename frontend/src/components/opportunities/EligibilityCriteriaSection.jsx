import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  ShieldCheck,
  GraduationCap,
  BookOpen,
  FileWarning,
  Users,
  Layers,
  MinusCircle,
} from 'lucide-react';

/**
 * Formats an education entry's actual score strictly from Career Profile ground truth.
 */
function formatActualScore(edu, fallbackPercentage = null) {
  if (edu) {
    if (edu.percentage !== null && edu.percentage !== undefined && edu.percentage !== '') {
      return { value: Number(edu.percentage), unit: '%', label: `${Number(edu.percentage)}%` };
    }
    if (edu.cgpa !== null && edu.cgpa !== undefined && edu.cgpa !== '') {
      return { value: Number(edu.cgpa), unit: 'CGPA', label: `${Number(edu.cgpa)} CGPA` };
    }
  }
  if (fallbackPercentage !== null && fallbackPercentage !== undefined && fallbackPercentage !== '') {
    return { value: Number(fallbackPercentage), unit: '%', label: `${Number(fallbackPercentage)}%` };
  }
  return null;
}

/**
 * Extracts a required percentage or CGPA near a keyword in the JD text.
 * Returns null if the JD does not specify a requirement for that level.
 */
function extractScoreNear(text, levelPattern) {
  if (!text) return null;
  const patterns = [
    new RegExp(`(?:${levelPattern})[^.\\n;]{0,50}?(\\d{2}(?:\\.\\d{1,2})?)\\s*%`, 'i'),
    new RegExp(`(\\d{2}(?:\\.\\d{1,2})?)\\s*%[^.\\n;]{0,40}?(?:${levelPattern})`, 'i'),
    new RegExp(`(?:${levelPattern})[^.\\n;]{0,50}?(\\d(?:\\.\\d{1,2})?)\\s*(?:cgpa|gpa|cpi)`, 'i'),
    new RegExp(`(\\d(?:\\.\\d{1,2})?)\\s*(?:cgpa|gpa|cpi)[^.\\n;]{0,40}?(?:${levelPattern})`, 'i'),
  ];
  for (let i = 0; i < patterns.length; i++) {
    const match = text.match(patterns[i]);
    if (match) {
      const num = parseFloat(match[1]);
      if (i < 2 && num >= 30 && num <= 100) {
        return { value: num, unit: '%', label: `${match[1]}%` };
      }
      if (i >= 2 && num >= 1 && num <= 10) {
        return { value: num, unit: 'CGPA', label: `${match[1]} CGPA` };
      }
    }
  }
  return null;
}

function compareScore(required, actual) {
  if (!required) return 'na';
  if (!actual) return 'missing';
  if (required.unit === actual.unit) {
    return actual.value >= required.value ? 'pass' : 'fail';
  }
  return 'review';
}

function extractGlobalPercentage(text) {
  if (!text) return null;
  const m = text.match(/(?:minimum|min\.?|at\s*least|throughout|aggregate|consistent|above|>=?)\s*(\d{2}(?:\.\d{1,2})?)\s*%/i)
    || text.match(/(\d{2}(?:\.\d{1,2})?)\s*%\s*(?:throughout|aggregate|and\s*above|or\s*above|minimum|in\s*(?:10th|12th|x|xii|ug|graduation))/i);
  if (m) {
    const num = parseFloat(m[1]);
    if (num >= 35 && num <= 100) return { value: num, unit: '%', label: `${m[1]}%` };
  }
  return null;
}

function evaluateBacklogs(text, educationList) {
  const activeValues = educationList
    .map((e) => e.active_backlogs)
    .filter((v) => v !== null && v !== undefined && v !== '');
  const totalValues = educationList
    .map((e) => e.total_backlogs)
    .filter((v) => v !== null && v !== undefined && v !== '');
  const hasProfileBacklogData = activeValues.length > 0 || totalValues.length > 0;
  const maxActive = activeValues.length > 0 ? Math.max(...activeValues.map(Number)) : null;

  let ruleText = 'Not specified in JD';
  let maxAllowed = null;

  if (/\b(?:no|zero|0)\s+(?:active|live|current|standing|pending)?\s*backlogs?\b/i.test(text)) {
    ruleText = 'No backlogs';
    maxAllowed = 0;
  } else if (/\b(?:no|zero|0)\s+history\s+of\s+(?:arrears|backlogs?)\b/i.test(text)) {
    ruleText = 'No history of backlogs';
    maxAllowed = 0;
  } else {
    const allowMatch = text.match(/(?:up\s*to|max(?:imum)?|at\s*most)\s*(\d+)\s*(?:active|live|current)?\s*backlogs?/i)
      || text.match(/(\d+)\s*(?:active|live)?\s*backlogs?\s*(?:allowed|permitted|acceptable)/i);
    if (allowMatch) {
      maxAllowed = parseInt(allowMatch[1], 10);
      ruleText = maxAllowed === 0 ? 'No backlogs' : `Up to ${maxAllowed} active backlog${maxAllowed === 1 ? '' : 's'} allowed`;
    } else if (/active\s*backlog|standing\s*arrear/i.test(text)) {
      ruleText = 'Mentioned in JD (review details)';
    }
  }

  let status = 'neutral';
  let detail = '';
  if (maxAllowed !== null && maxActive !== null) {
    if (maxActive <= maxAllowed) {
      status = 'pass';
      detail = maxActive === 0 ? 'Actual: 0 active backlogs' : `Actual: ${maxActive} active backlog${maxActive === 1 ? '' : 's'}`;
    } else {
      status = 'fail';
      detail = `Actual: ${maxActive} active backlog${maxActive === 1 ? '' : 's'}`;
    }
  } else if (maxAllowed === null && maxActive === 0 && hasProfileBacklogData) {
    status = 'pass';
    detail = 'Actual: 0 active backlogs';
  } else if (maxAllowed !== null && !hasProfileBacklogData) {
    status = 'review';
    detail = 'Add backlog status in Career Profile to verify';
  }

  return { ruleText, status, detail };
}

function evaluateCategories(text) {
  const matches = [];
  if (/\bfemale\s*(?:only|candidates?\s*only)\b|\bwomen\s*only\b/i.test(text)) {
    matches.push('Female candidates only');
  }
  if (/\bpwd\b|\bperson[s]?\s*with\s*disabilit/i.test(text)) {
    matches.push('PwD / Accessibility mentioned');
  }
  if (/\b(?:sc|st|obc|ews)\b/i.test(text)) {
    matches.push('Category criteria mentioned in JD');
  }
  if (/\ball\s*(?:student\s*)?categories\b|\bopen\s*to\s*all\b/i.test(text)) {
    return { text: 'Criteria satisfied', status: 'pass', note: 'Open to all student categories' };
  }
  if (matches.length > 0) {
    return { text: matches.join(' • '), status: 'review', note: 'Verify category eligibility in JD' };
  }
  return { text: 'Criteria satisfied', status: 'pass', note: 'No category restrictions specified in JD' };
}

function evaluateCourses(opportunity, text, educationList) {
  const reqDegrees = new Set(Array.isArray(opportunity?.degree_requirements) ? opportunity.degree_requirements.filter(Boolean) : []);
  const degreePatterns = [
    ['B.Tech', /\bb\.?\s*tech\b/i],
    ['B.E.', /\bb\.?\s*e\.(?!\w)/i],
    ['M.Tech', /\bm\.?\s*tech\b/i],
    ['MCA', /\bmca\b/i],
    ['BCA', /\bbca\b/i],
    ['B.Sc', /\bb\.?\s*sc\b/i],
    ['M.Sc', /\bm\.?\s*sc\b/i],
    ['MBA', /\bmba\b/i],
    ['BBA', /\bbba\b/i],
    ['Diploma', /\bdiploma\b/i],
    ['PhD', /\bph\.?\s*d\b/i],
  ];
  degreePatterns.forEach(([label, regex]) => {
    if (regex.test(text)) reqDegrees.add(label);
  });

  const requiredList = Array.from(reqDegrees);
  const userDegrees = educationList
    .map((e) => [e.degree_name, e.degree, e.major, e.stream].filter(Boolean).join(' '))
    .filter(Boolean);

  if (requiredList.length === 0) {
    return {
      text: 'Criteria satisfied',
      status: 'pass',
      note: 'No specific course restriction found in JD',
      requiredList: [],
    };
  }

  if (userDegrees.length === 0) {
    return {
      text: requiredList.join(', '),
      status: 'review',
      note: 'Add your degree details in Career Profile to verify match',
      requiredList,
    };
  }

  const normalizedUser = userDegrees.join(' ').toLowerCase().replace(/[^a-z0-9]/g, '');
  const matched = requiredList.some((deg) => {
    const cleanDeg = deg.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (!cleanDeg) return false;
    if (normalizedUser.includes(cleanDeg)) return true;
    if (cleanDeg === 'btech' && (normalizedUser.includes('bacheloroftech') || normalizedUser.includes('undergraduate'))) return true;
    if (cleanDeg === 'mtech' && (normalizedUser.includes('masteroftech') || normalizedUser.includes('postgraduate'))) return true;
    return false;
  });

  return {
    text: matched ? 'Criteria satisfied' : 'Review required',
    status: matched ? 'pass' : 'review',
    note: `Required: ${requiredList.join(', ')}`,
    requiredList,
  };
}

function extractOtherRestrictions(opportunity, text) {
  const items = [];
  if (opportunity?.graduation_year_required) {
    items.push(`Graduation Batch: ${opportunity.graduation_year_required}`);
  }
  const gapMatch = text.match(/(?:max(?:imum)?|up\s*to)\s*(\d+)\s*years?\s*(?:of\s*)?(?:education\s*|academic\s*|study\s*)?gap/i)
    || text.match(/no\s+(?:education|academic|study|year)\s*gap/i);
  if (gapMatch) items.push(gapMatch[0].trim());

  const bondMatch = text.match(/(?:service\s*agreement|bond)[^.\n;]{0,45}/i);
  if (bondMatch) items.push(bondMatch[0].trim());

  const offerMatch = text.match(/(?:no\s+active\s+offer|one\s+offer\s+policy|single\s+offer\s+policy|dream\s+offer)/i);
  if (offerMatch) items.push(offerMatch[0].trim());

  if (/\b(?:indian\s+citizen|authorized\s+to\s+work|work\s+authorization)\b/i.test(text)) {
    items.push('Work authorization / citizenship requirement mentioned');
  }
  if (/\bwilling(?:ness)?\s+to\s+relocate\b/i.test(text)) {
    items.push('Willingness to relocate required');
  }
  if (opportunity?.experience_required) {
    items.push(`Experience: ${opportunity.experience_required}`);
  }
  return Array.from(new Set(items));
}

function StatusBadge({ status }) {
  if (status === 'pass') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-[#05603a] border border-emerald-200 text-[10.5px] font-bold shrink-0">
        <CheckCircle2 className="w-3 h-3" />
        <span>Satisfied</span>
      </span>
    );
  }
  if (status === 'fail') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 border border-red-200 text-[10.5px] font-bold shrink-0">
        <XCircle className="w-3 h-3" />
        <span>Not Met</span>
      </span>
    );
  }
  if (status === 'review' || status === 'missing') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 text-[10.5px] font-bold shrink-0">
        <AlertCircle className="w-3 h-3" />
        <span>{status === 'missing' ? 'Add in Profile' : 'Verify'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 border border-gray-200 text-[10.5px] font-semibold shrink-0">
      <MinusCircle className="w-3 h-3" />
      <span>N/A</span>
    </span>
  );
}

export default function EligibilityCriteriaSection({ opportunity, userProfile }) {
  const jdText = [
    opportunity?.job_description || '',
    ...(Array.isArray(opportunity?.eligibility_reasons) ? opportunity.eligibility_reasons : []),
    opportunity?.assessment_details || '',
  ].join('\n');

  const educationList = Array.isArray(userProfile?.education) ? userProfile.education : [];
  const findEdu = (levels) => educationList.find((e) => levels.includes(e.degree));

  const edu10 = findEdu(['10th']);
  const edu12 = findEdu(['12th']);
  const eduDip = findEdu(['Diploma']);
  const eduUG = findEdu(['Undergraduate']);
  const eduPG = findEdu(['Postgraduate']);
  const eduITI = educationList.find((e) => /iti/i.test(`${e.degree} ${e.degree_name || ''}`));

  const globalPct = extractGlobalPercentage(jdText);

  const req10 = extractScoreNear(jdText, 'class\\s*x\\b|10th|\\bssc\\b|matric|high\\s*school') || globalPct;
  const req12 = extractScoreNear(jdText, 'class\\s*xii\\b|12th|\\bhsc\\b|intermediate|higher\\s*secondary|senior\\s*secondary') || globalPct;
  const reqITI = extractScoreNear(jdText, '\\biti\\b');
  const reqPG = extractScoreNear(jdText, '\\bpg\\b|post\\s*graduat|m\\.?\\s*tech|\\bmca\\b|m\\.?\\s*sc|\\bmba\\b');
  const reqUGFromProp = opportunity?.cgpa_required !== null && opportunity?.cgpa_required !== undefined
    ? { value: Number(opportunity.cgpa_required), unit: 'CGPA', label: `${opportunity.cgpa_required} CGPA` }
    : null;
  const reqUG = reqUGFromProp
    || extractScoreNear(jdText, '\\bug\\b|under\\s*graduat|graduation|b\\.?\\s*tech|b\\.?\\s*e\\.|aggregate|degree')
    || globalPct;
  const reqDip = extractScoreNear(jdText, 'diploma|polytechnic|\\bdip\\b');

  const academicRows = [
    { label: 'CLASS X', required: req10, actual: formatActualScore(edu10, userProfile?.tenth_percentage), applicableByDefault: true },
    { label: 'CLASS XII', required: req12, actual: formatActualScore(edu12, userProfile?.twelfth_percentage), applicableByDefault: true },
    { label: 'ITI', required: reqITI, actual: formatActualScore(eduITI), applicableByDefault: false },
    { label: 'PG', required: reqPG, actual: formatActualScore(eduPG), applicableByDefault: false },
    { label: 'UG', required: reqUG, actual: formatActualScore(eduUG), applicableByDefault: true },
    { label: 'DIP', required: reqDip, actual: formatActualScore(eduDip), applicableByDefault: false },
  ].map((row) => {
    const isApplicable = Boolean(row.required || (row.applicableByDefault && row.actual));
    if (!isApplicable && !row.required) {
      return { ...row, displayText: 'Not applicable', status: 'na' };
    }
    const status = compareScore(row.required, row.actual);
    const reqStr = row.required ? row.required.label : 'Not specified';
    const actStr = row.actual ? row.actual.label : 'Not added';
    return {
      ...row,
      displayText: row.required
        ? `Required: ${reqStr}, Actual: ${actStr}`
        : `Actual: ${actStr} (No cutoff in JD)`,
      status: row.required ? status : 'neutral',
    };
  });

  const backlogs = evaluateBacklogs(jdText, educationList);
  const categories = evaluateCategories(jdText);
  const courses = evaluateCourses(opportunity, jdText, educationList);
  const otherRestrictions = extractOtherRestrictions(opportunity, jdText);

  const overallStatus = opportunity?.eligibility_status || 'REVIEW_REQUIRED';
  const overallBadgeCls =
    overallStatus === 'ELIGIBLE'
      ? 'bg-emerald-50 text-[#05603a] border-emerald-200'
      : overallStatus === 'INELIGIBLE'
      ? 'bg-red-50 text-red-700 border-red-200'
      : 'bg-amber-50 text-amber-800 border-amber-200';

  return (
    <div className="space-y-6">
      {/* Top Status Banner */}
      <div className="flex items-center justify-between gap-3 flex-wrap pb-3 border-b border-gray-200">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-[#05603a]" />
          <h3 className="text-sm sm:text-base font-bold text-gray-900">Eligibility Breakdown</h3>
          <span className={`px-2.5 py-0.5 rounded-full text-[10.5px] font-bold border ${overallBadgeCls}`}>
            {overallStatus.replace(/_/g, ' ')}
          </span>
        </div>
        <Link
          to="/career-profile?tab=education"
          className="text-xs font-semibold text-[#05603a] hover:underline"
        >
          Update Education in Profile →
        </Link>
      </div>

      {/* Key Criteria Rows (Superset-style structured breakdown) */}
      <div className="divide-y divide-gray-100 rounded-xl border border-gray-200 bg-white overflow-hidden">
        {/* Backlogs */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
          <div className="sm:col-span-4 flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-600">
            <FileWarning className="w-4 h-4 text-gray-400 shrink-0" />
            <span>Backlogs :</span>
          </div>
          <div className="sm:col-span-8 flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs sm:text-sm font-bold text-gray-900">{backlogs.ruleText}</p>
              {backlogs.detail && <p className="text-[11px] text-gray-500 mt-0.5">{backlogs.detail}</p>}
            </div>
            {backlogs.status !== 'neutral' && <StatusBadge status={backlogs.status} />}
          </div>
        </div>

        {/* Allowed Student Categories */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
          <div className="sm:col-span-4 flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-600">
            <Users className="w-4 h-4 text-gray-400 shrink-0" />
            <span>Allowed Student Categories :</span>
          </div>
          <div className="sm:col-span-8 flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs sm:text-sm font-bold text-gray-900">{categories.text}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{categories.note}</p>
            </div>
            <StatusBadge status={categories.status} />
          </div>
        </div>

        {/* Course Eligibility */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
          <div className="sm:col-span-4 flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-600">
            <GraduationCap className="w-4 h-4 text-gray-400 shrink-0" />
            <span>Course Eligibility :</span>
          </div>
          <div className="sm:col-span-8 flex items-start justify-between gap-3 flex-wrap">
            <div>
              <p className="text-xs sm:text-sm font-bold text-gray-900">{courses.text}</p>
              <p className="text-[11px] text-gray-500 mt-0.5">{courses.note}</p>
            </div>
            <StatusBadge status={courses.status} />
          </div>
        </div>

        {/* Academic Eligibility */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 sm:gap-4 items-start">
          <div className="sm:col-span-4 flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-600">
            <BookOpen className="w-4 h-4 text-gray-400 shrink-0" />
            <span>Academic Eligibility :</span>
          </div>
          <div className="sm:col-span-8 space-y-2.5">
            {academicRows.map((row) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-gray-50/80 border border-gray-100"
              >
                <div className="min-w-0">
                  <span className="text-[11px] font-black tracking-wide text-gray-800 block">
                    {row.label}
                  </span>
                  <span
                    className={`text-xs font-medium mt-0.5 block ${
                      row.displayText === 'Not applicable' ? 'text-gray-400 italic' : 'text-gray-700'
                    }`}
                  >
                    {row.displayText}
                  </span>
                </div>
                <StatusBadge status={row.status} />
              </div>
            ))}
          </div>
        </div>

        {/* Other Restrictions */}
        <div className="p-4 grid grid-cols-1 sm:grid-cols-12 gap-2 sm:gap-4 items-start">
          <div className="sm:col-span-4 flex items-center gap-2 text-xs sm:text-sm font-semibold text-gray-600">
            <Layers className="w-4 h-4 text-gray-400 shrink-0" />
            <span>Other Restrictions :</span>
          </div>
          <div className="sm:col-span-8">
            {otherRestrictions.length > 0 ? (
              <ul className="space-y-1.5 text-xs sm:text-sm font-medium text-gray-800">
                {otherRestrictions.map((item, idx) => (
                  <li key={idx} className="flex items-start gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#05603a] mt-1.5 shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs sm:text-sm font-bold text-gray-900">None</p>
            )}
          </div>
        </div>
      </div>

      {/* Extracted AI Notes (if present on opportunity) */}
      {opportunity?.eligibility_reasons?.length > 0 && (
        <div className="p-4 rounded-xl bg-emerald-50/40 border border-emerald-200/70 space-y-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#05603a]">
            Extracted Notes from Email / JD
          </p>
          <ul className="space-y-1.5 text-xs text-gray-700">
            {opportunity.eligibility_reasons.map((reason, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                <span>{reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
