import React, { useState, useEffect } from 'react';
import {
  ExternalLink,
  Copy,
  Check,
  Zap,
  Sparkles,
  X,
  FileText,
  AlertCircle,
  RefreshCw,
  ShieldCheck,
  Lock
} from 'lucide-react';
import api from '../../services/api';

const splitFullName = (rawFull = '') => {
  const cleaned = String(rawFull || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { first: '', last: '', full: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) return { first: parts[0], last: '', full: parts[0] };
  return {
    first: parts.slice(0, -1).join(' '),
    last: parts[parts.length - 1],
    full: cleaned,
  };
};

const isDescriptiveQuestion = (field) => {
  if (!field) return false;
  if (field.field_type === 'textarea' || field.source === 'ai_generated' || field.source === 'ai_fallback') return true;
  const label = (field.field_label || field.field_name || '').toLowerCase();
  return [
    'reason for registering', 'reason to register', 'why are you registering',
    'why do you want', 'why you want', 'why are you interested', 'why should we',
    'motivation', 'statement of purpose', 'cover letter', 'expectations',
    'tell us about yourself', 'purpose of registering'
  ].some((k) => label.includes(k));
};

const resolveFallbackProfileValue = (field, userProfile) => {
  if (!field) return '';
  if (field.value !== undefined && field.value !== null && String(field.value).trim() !== '') {
    return String(field.value);
  }
  if (!userProfile) return '';

  const label = (field.field_label || field.field_name || '').toLowerCase();
  const edu = userProfile.education?.[0] || {};
  const split = splitFullName(
    userProfile.full_name || `${userProfile.first_name || ''} ${userProfile.last_name || ''}`.trim()
  );
  const firstName = (userProfile.first_name || '').trim() || split.first;
  const lastName = (userProfile.last_name || '').trim() || split.last;
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || split.full;

  if (label.includes('referral') || label.includes('refferal') || label.includes('class representative') || label.includes('cr (class') || label.includes('hod') || label.includes('tpo name')) {
    return '';
  }
  if (label.includes('first name') || label.includes('first_name') || label.includes('given name') || label.includes('fname')) {
    return firstName;
  }
  if (label.includes('last name') || label.includes('last_name') || label.includes('surname') || label.includes('family name') || label.includes('lname')) {
    return lastName;
  }
  if (label.includes('whatsapp') || label.includes('whats app') || label.includes('wa number') || label.includes('mobile') || label.includes('phone') || label.includes('contact')) {
    return userProfile.phone || '';
  }
  if (
    label.includes('college mail') || label.includes('college e-mail') || label.includes('college email') ||
    label.includes('student college') || label.includes('official mail') || label.includes('university mail') ||
    label.includes('institute mail') || label.includes('institutional email')
  ) {
    return (userProfile.college_email || '').trim();
  }
  if (label.includes('mail') || label.includes('email')) {
    return userProfile.email || '';
  }
  if (label === 'name' || label.includes('full name') || label.includes('candidate name') || label.includes('applicant name') || label.includes('enter name')) {
    return fullName;
  }
  if (label.includes('consent') || label.includes('have you read') || label.includes('read the desciption') || label.includes('read the description') || label.includes('do you agree') || label.includes('declaration')) {
    return userProfile.consent_enabled ? 'Yes' : 'No';
  }
  if (label.includes('college') || label.includes('university') || label.includes('institute')) {
    return edu.institution || edu.board_or_university || '';
  }
  if (label.includes('degree') || label.includes('course') || label.includes('qualification')) {
    return edu.degree_name || edu.degree || '';
  }
  if (label.includes('branch') || label.includes('department') || label.includes('major') || label.includes('stream')) {
    return edu.major || '';
  }
  if (label.includes('roll') || label.includes('student id')) {
    return userProfile.roll_number || edu.roll_number || '';
  }
  if (label.includes('batch') || label.includes('passing') || label.includes('graduation year')) {
    return String(edu.graduation_year || edu.end_year || '');
  }
  if (label.includes('cgpa') || label.includes('gpa')) {
    return edu.cgpa !== undefined && edu.cgpa !== null ? String(edu.cgpa) : '';
  }
  if (label.includes('10th') || label.includes('tenth')) {
    return userProfile.tenth_percentage ? `${userProfile.tenth_percentage}%` : '';
  }
  if (label.includes('12th') || label.includes('twelfth')) {
    return userProfile.twelfth_percentage ? `${userProfile.twelfth_percentage}%` : '';
  }
  if (label.includes('linkedin')) return userProfile.linkedin_url || '';
  if (label.includes('github')) return userProfile.github_url || '';
  return '';
};

export default function FormAutofillModal({
  isOpen,
  onClose,
  opportunity,
  userProfile,
  onOpportunityUpdated,
}) {
  const [copiedKey, setCopiedKey] = useState(null);
  const [scriptCopied, setScriptCopied] = useState(false);
  const [allCopied, setAllCopied] = useState(false);
  const [inspecting, setInspecting] = useState(false);
  const [inspectError, setInspectError] = useState('');
  const [generatingKey, setGeneratingKey] = useState(null);

  const [formFields, setFormFields] = useState([]);
  const [formTitle, setFormTitle] = useState('');
  const [formSource, setFormSource] = useState('');
  const [prefilledUrl, setPrefilledUrl] = useState('');

  const oppId = opportunity?.id || opportunity?._id;
  const company = opportunity?.company || 'Hiring Organization';
  const role = opportunity?.role || 'Software Engineer';
  const isSubmitted = Boolean(
    opportunity?.is_submitted ||
    ['SUBMITTED', 'APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'ADMIT_CARD', 'INTERVIEW', 'OFFER'].includes(
      String(opportunity?.status || '').toUpperCase()
    )
  );

  const runLiveInspection = async (forceRescan = false) => {
    if (!oppId) return;
    try {
      setInspecting(true);
      setInspectError('');
      const res = await api.post(`/opportunities/${oppId}/inspect-form`);
      const data = res.data || {};
      if (data.success) {
        const nextFields = (data.form_fields || []).map((f, idx) => ({
          ...f,
          _key: `${f.entry_id || f.field_name || 'field'}_${idx}`,
          value: resolveFallbackProfileValue(f, userProfile),
        }));
        setFormFields(nextFields);
        if (data.form_title) setFormTitle(data.form_title);
        if (data.form_source) setFormSource(data.form_source);
        if (data.prefilled_url) setPrefilledUrl(data.prefilled_url);
        if (onOpportunityUpdated) {
          onOpportunityUpdated(oppId, {
            form_fields: data.form_fields || [],
            form_title: data.form_title,
            form_source: data.form_source,
            prefilled_url: data.prefilled_url,
          });
        }
      } else if (forceRescan) {
        setInspectError(data.message || 'Could not inspect this link.');
      }
    } catch (err) {
      console.error('Failed to inspect form fields:', err);
      if (forceRescan) {
        setInspectError('Failed to inspect form link. Showing available fields.');
      }
    } finally {
      setInspecting(false);
    }
  };

  useEffect(() => {
    if (!isOpen || !opportunity) return;

    const existingFields = Array.isArray(opportunity.form_fields) ? opportunity.form_fields : [];
    const mappedExisting = existingFields.map((f, idx) => ({
      ...f,
      _key: `${f.entry_id || f.field_name || 'field'}_${idx}`,
      value: resolveFallbackProfileValue(f, userProfile),
    }));

    setFormFields(mappedExisting);
    setFormTitle(opportunity.form_title || `${company} Registration Form`);
    setFormSource(opportunity.form_source || '');
    setPrefilledUrl(opportunity.prefilled_url || opportunity.google_form_url || opportunity.application_url || '');
    setInspectError('');

    // Auto-inspect live link if form_source was not recorded, no fields are cached, or Typeform was previously missed as external_portal
    const hasLink = Boolean(opportunity.google_form_url || opportunity.prefilled_url || opportunity.application_url);
    const candidateLink = String(opportunity.prefilled_url || opportunity.google_form_url || opportunity.application_url || '').toLowerCase();
    const needsTypeformRescan = candidateLink.includes('typeform.com/to/') && opportunity.form_source !== 'live_typeform';
    if (hasLink && (!opportunity.form_source || existingFields.length === 0 || needsTypeformRescan)) {
      runLiveInspection(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, oppId]);

  const handleGenerateAiAnswer = async (field) => {
    if (!oppId || !field) return;
    setGeneratingKey(field._key);
    try {
      const res = await api.post(`/opportunities/${oppId}/generate-answer`, {
        question_label: field.field_label || field.field_name,
        help_text: field.help_text || '',
        max_chars: field.max_chars || null,
      });
      if (res.data?.answer) {
        setFormFields((prev) =>
          prev.map((f) =>
            f._key === field._key
              ? { ...f, value: res.data.answer, source: res.data.source || 'ai_generated', max_chars: res.data.max_chars ?? f.max_chars }
              : f
          )
        );
      }
    } catch (err) {
      console.error('AI answer generation failed:', err);
    } finally {
      setGeneratingKey(null);
    }
  };

  if (!isOpen || !opportunity) return null;

  const activeUrl = prefilledUrl || opportunity.prefilled_url || opportunity.google_form_url || opportunity.application_url;

  const handleFieldValueChange = (key, nextVal) => {
    setFormFields((prev) =>
      prev.map((f) => (f._key === key ? { ...f, value: nextVal } : f))
    );
  };

  const handleCopy = (key, text) => {
    if (!text) return;
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyAll = () => {
    const filled = formFields.filter((f) => String(f.value || '').trim() !== '');
    const textBlock = filled.map((f) => `${f.field_label || f.field_name}: ${f.value}`).join('\n');
    navigator.clipboard.writeText(textBlock);
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 2200);
  };

  const generateAutofillScript = () => {
    const entries = formFields
      .filter((f) => String(f.value || '').trim() !== '')
      .map((f) => ({
        label: (f.field_label || f.field_name || '').toLowerCase(),
        entryId: f.entry_id || '',
        value: String(f.value),
      }));

    return `javascript:(function(){
  const fields = ${JSON.stringify(entries)};
  let filledCount = 0;
  const inputs = document.querySelectorAll('input[type=text], input[type=email], input[type=tel], input[type=number], input[type=url], textarea, select');
  inputs.forEach(el => {
    const nameAttr = (el.getAttribute('name') || '').toLowerCase();
    const container = el.closest('div[role=listitem]') || el.closest('.freebirdFormviewerViewNumberedItemContainer') || el.closest('label') || el.parentElement;
    const txt = ((container ? container.innerText : '') + ' ' + (el.getAttribute('aria-label') || '') + ' ' + (el.placeholder || '')).toLowerCase();
    for (const item of fields) {
      const matched = (item.entryId && nameAttr === item.entryId.toLowerCase()) || (item.label && txt.includes(item.label));
      if (matched && !el.value) {
        el.value = item.value;
        el.dispatchEvent(new Event('input', { bubbles: true }));
        el.dispatchEvent(new Event('change', { bubbles: true }));
        filledCount++;
        break;
      }
    }
  });
  alert('ApplyZen Auto-Filled ' + filledCount + ' fields for this form!');
})();`;
  };

  const handleCopyScript = () => {
    navigator.clipboard.writeText(generateAutofillScript());
    setScriptCopied(true);
    setTimeout(() => setScriptCopied(false), 2500);
  };

  const isLiveScraped = formSource === 'live_google_form' || formSource === 'live_html_form' || formSource === 'live_typeform';
  const isClosedForm = formSource === 'form_closed';
  const isDirectLink = formSource === 'external_link';
  const isAuthRestricted = formSource === 'auth_restricted';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[92vh] flex flex-col overflow-hidden border border-gray-200">
        {/* Header */}
        <div className="px-5 py-4 border-b border-gray-100 bg-gradient-to-r from-purple-50 via-white to-emerald-50/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center shadow-md shadow-purple-200 shrink-0">
              <Zap className="w-5 h-5 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-base sm:text-lg font-black text-gray-900 tracking-tight truncate">
                  Form Auto-Fill Copilot
                </h2>
                {isLiveScraped && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase tracking-wider">
                    <ShieldCheck className="w-3 h-3" />
                    <span>Live Link ({formFields.length} Fields)</span>
                  </span>
                )}
                {isAuthRestricted && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-200 uppercase tracking-wider">
                    <Lock className="w-3 h-3" />
                    <span>Login Required ({formFields.length} Matched)</span>
                  </span>
                )}
                {!isLiveScraped && !isAuthRestricted && formFields.length > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-200 uppercase tracking-wider">
                    {formFields.length} Form Fields
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 font-medium truncate mt-0.5">
                {company} • {formTitle && formTitle !== `${company} Registration Form` ? formTitle : role}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Content Body */}
        <div className="p-4 sm:p-6 overflow-y-auto space-y-4 text-left">
          {/* Quick Action Top Bar: Open Form & Re-scan & 1-Click Script */}
          <div className="p-3.5 rounded-xl bg-purple-50/70 border border-purple-200/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 text-xs text-purple-950 font-medium min-w-0">
              <Sparkles className="w-4 h-4 text-purple-600 shrink-0" />
              <span className="truncate">
                {inspecting
                  ? 'Inspecting requested fields from this link...'
                  : 'Only fields asked in this specific link are shown below.'}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              <button
                type="button"
                onClick={() => runLiveInspection(true)}
                disabled={inspecting || !oppId}
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-gray-100 text-gray-700 border border-gray-200 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50"
                title="Re-scan form link for live questions"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${inspecting ? 'animate-spin text-purple-600' : ''}`} />
                <span>Re-scan</span>
              </button>
              {activeUrl && (
                <a
                  href={activeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-xs font-bold transition-all shadow-xs"
                >
                  <span>Open Form</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              {formFields.length > 0 && (
                <button
                  onClick={handleCopyScript}
                  className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-purple-100/60 text-purple-900 border border-purple-300 text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  title="Copies a 1-click script to fill this form's exact questions"
                >
                  {scriptCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                      <span className="text-emerald-700 font-semibold">Script Copied!</span>
                    </>
                  ) : (
                    <>
                      <Zap className="w-3.5 h-3.5 text-amber-500" />
                      <span>Copy 1-Click Script</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>

          {isSubmitted && (
            <div className="flex items-start gap-2.5 text-xs text-emerald-900 bg-emerald-50 p-3 rounded-xl border border-emerald-200">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <p className="font-bold">Application Submitted in ApplyZen ✓</p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Your reviewed details are saved below{opportunity.submitted_at ? ` (${new Date(opportunity.submitted_at).toLocaleString('en-IN')})` : ''}.
                  {activeUrl && activeUrl.includes('docs.google.com/forms')
                    ? ' Clicking "Open Form" opens your pre-filled Google Form link.'
                    : ' External portals (like Typeform) do not persist third-party submissions automatically — verify your final click on the portal if needed.'}
                </p>
              </div>
            </div>
          )}

          {inspectError && (
            <div className="flex items-start gap-2 text-xs text-amber-800 bg-amber-50 p-2.5 rounded-lg border border-amber-200">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{inspectError}</span>
            </div>
          )}

          {isAuthRestricted && (
            <div className="flex items-start gap-2 text-[11px] text-amber-900 bg-amber-50/70 p-2.5 rounded-lg border border-amber-200">
              <Lock className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
              <span>
                This Google Form restricts external access until you sign in with your college Google account in browser. Below are the fields matched specifically to this notice.
              </span>
            </div>
          )}

          {inspecting && formFields.length === 0 ? (
            <div className="py-10 text-center text-gray-500 space-y-2">
              <RefreshCw className="w-6 h-6 animate-spin text-purple-600 mx-auto" />
              <p className="text-xs font-semibold">Scanning registration link for exact questions...</p>
            </div>
          ) : isClosedForm ? (
            <div className="py-8 px-4 text-center rounded-xl bg-red-50/70 border border-red-200 space-y-2">
              <AlertCircle className="w-7 h-7 text-red-600 mx-auto" />
              <p className="text-sm font-bold text-red-900">Registration Form Closed</p>
              <p className="text-xs text-red-700">
                This form is currently not accepting responses.
              </p>
            </div>
          ) : isDirectLink || formFields.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-xl bg-gray-50 border border-gray-200 space-y-2">
              <AlertCircle className="w-7 h-7 text-gray-500 mx-auto" />
              <p className="text-sm font-bold text-gray-900">
                {isDirectLink ? 'Direct Join / Portal Link' : 'No Form Fields Detected'}
              </p>
              <p className="text-xs text-gray-600 max-w-md mx-auto">
                {isDirectLink
                  ? 'This link opens a WhatsApp group or meeting room rather than a registration form. Click "Open Form" above to open it directly.'
                  : 'This registration portal does not expose form questions publicly. Open the link directly or click "Re-scan" to retry.'}
              </p>
            </div>
          ) : (
            <div>
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <span className="text-xs font-bold text-gray-800 uppercase tracking-wider">
                  Questions Asked in This Form ({formFields.length})
                </span>
                <span className="text-[11px] text-gray-500">
                  Click copy or edit any value before pasting
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {formFields.map((f) => {
                  const hasValue = String(f.value || '').trim() !== '';
                  const isLong = isDescriptiveQuestion(f);
                  const charCount = String(f.value || '').length;
                  const maxChars = f.max_chars || null;
                  const overLimit = Boolean(maxChars && charCount > maxChars);
                  return (
                    <div
                      key={f._key}
                      className={`group p-2.5 rounded-xl border transition-all flex items-start justify-between gap-2 ${
                        isLong ? 'sm:col-span-2' : ''
                      } ${
                        hasValue
                          ? 'border-gray-200 bg-gray-50/50 hover:bg-emerald-50/40 hover:border-emerald-300'
                          : 'border-amber-200 bg-amber-50/30 hover:border-amber-300'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1 min-w-0">
                            <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider truncate" title={f.field_label || f.field_name}>
                              {f.field_label || f.field_name}
                            </span>
                            {f.required && <span className="text-red-500 text-[10px] font-bold">*</span>}
                            {f.source === 'resume_inferred' && (
                              <span className="px-1.5 py-0.5 rounded bg-purple-100 text-purple-700 text-[9px] font-bold uppercase">From Resume</span>
                            )}
                            {(f.source === 'ai_generated' || f.source === 'ai_fallback') && (
                              <span className="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-700 text-[9px] font-bold uppercase">AI Generated</span>
                            )}
                          </div>
                          {isLong && (
                            <button
                              type="button"
                              onClick={() => handleGenerateAiAnswer(f)}
                              disabled={generatingKey === f._key || !oppId}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-50 hover:bg-purple-100 text-purple-700 border border-purple-200 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                            >
                              <Sparkles className={`w-3 h-3 ${generatingKey === f._key ? 'animate-spin' : ''}`} />
                              <span>{generatingKey === f._key ? 'Generating...' : 'Generate AI'}</span>
                            </button>
                          )}
                        </div>
                        {isLong ? (
                          <textarea
                            rows={3}
                            maxLength={maxChars || undefined}
                            value={f.value || ''}
                            onChange={(e) => handleFieldValueChange(f._key, e.target.value)}
                            placeholder="Click 'Generate AI' or enter your answer manually"
                            className="w-full bg-transparent text-xs font-semibold text-gray-900 mt-1 focus:outline-hidden placeholder:text-gray-400 placeholder:font-normal resize-y"
                          />
                        ) : (
                          <input
                            type="text"
                            maxLength={maxChars || undefined}
                            value={f.value || ''}
                            onChange={(e) => handleFieldValueChange(f._key, e.target.value)}
                            placeholder={f.options?.length ? `Empty — options: ${f.options.slice(0, 3).join(', ')}` : 'Empty — fill manually'}
                            className="w-full bg-transparent text-xs font-semibold text-gray-900 mt-0.5 focus:outline-hidden placeholder:text-amber-700/70 placeholder:font-normal"
                          />
                        )}
                        {(maxChars || isLong) && (
                          <p className={`text-[10px] mt-0.5 tabular-nums ${overLimit ? 'text-red-600 font-bold' : 'text-gray-400'}`}>
                            {charCount}{maxChars ? ` / ${maxChars}` : ''} chars
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(f._key, f.value)}
                        disabled={!hasValue}
                        className="shrink-0 p-1.5 rounded-md text-gray-400 hover:text-emerald-700 transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                        title={hasValue ? 'Click to copy value' : 'No value to copy'}
                      >
                        {copiedKey === f._key ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-100 bg-gray-50/80 flex items-center justify-between gap-3">
          {formFields.length > 0 ? (
            <button
              onClick={handleCopyAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white border border-gray-300 hover:bg-gray-100 text-gray-800 text-xs font-bold transition-all shadow-2xs cursor-pointer"
            >
              {allCopied ? (
                <>
                  <Check className="w-4 h-4 text-emerald-600" />
                  <span className="text-emerald-700 font-bold">All Fields Copied!</span>
                </>
              ) : (
                <>
                  <FileText className="w-4 h-4 text-gray-600" />
                  <span>Copy All Information</span>
                </>
              )}
            </button>
          ) : (
            <div />
          )}

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-gray-900 hover:bg-gray-800 text-white text-xs font-bold transition-colors cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
