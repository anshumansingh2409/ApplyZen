import React, { useState, useEffect } from 'react';
import { Check, Copy, ExternalLink, ShieldCheck, User, Mail, Phone, GraduationCap, Award, MapPin, FileText, Sparkles } from 'lucide-react';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const Linkedin = (props) => (
  <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect x="2" y="9" width="4" height="12" />
    <circle cx="4" cy="4" r="2" />
  </svg>
);

const Github = (props) => (
  <svg viewBox="0 0 24 24" width="24" height="24" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" strokeLinejoin="round" {...props}>
    <path d="M9 19c-5 1.5-5-2.5-7-3m14 6v-3.87a3.37 3.37 0 0 0-.94-2.61c3.14-.35 6.44-1.54 6.44-7A5.44 5.44 0 0 0 20 4.77 5.07 5.07 0 0 0 19.91 1S18.73.65 16 2.48a13.38 13.38 0 0 0-7 0C6.27.65 5.09 1 5.09 1A5.07 5.07 0 0 0 5 4.77a5.44 5.44 0 0 0-1.5 3.78c0 5.42 3.3 6.61 6.44 7A3.37 3.37 0 0 0 9 18.13V22" />
  </svg>
);

export default function CareerGroundTruthAutofill({ formUrl, opportunity }) {
  const { user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [copiedKey, setCopiedKey] = useState(null);
  const [allCopied, setAllCopied] = useState(false);

  useEffect(() => {
    const fetchProfile = async () => {
      try {
        const res = await api.get('/career-profile');
        setProfile(res.data);
      } catch (err) {
        console.error('Failed to load career profile for autofill helper:', err);
      } finally {
        setLoading(false);
      }
    };
    fetchProfile();
  }, [user?.id, user?.email]);

  const edu = profile?.education?.[0] || {};
  const rawFull = profile?.full_name || profile?.legal_name || [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() || '';
  const nameParts = rawFull.trim().split(/\s+/).filter(Boolean);
  const firstName = (profile?.first_name || '').trim() || (nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : nameParts[0] || '');
  const lastName = (profile?.last_name || '').trim() || (nameParts.length > 1 ? nameParts[nameParts.length - 1] : '');
  const fullName = [firstName, lastName].filter(Boolean).join(' ').trim() || rawFull;
  const email = user?.email || profile?.email || '';
  const collegeEmail = profile?.college_email || '';
  const phone = profile?.phone || '';
  const consentLabel = profile?.consent_enabled ? 'Yes' : 'No';
  const isSubmitted = Boolean(
    opportunity?.is_submitted ||
    ['SUBMITTED', 'APPLIED', 'UNDER_REVIEW', 'SHORTLISTED', 'ASSESSMENT', 'ADMIT_CARD', 'INTERVIEW', 'OFFER'].includes(
      String(opportunity?.status || '').toUpperCase()
    )
  );
  const college = edu.institution || edu.board_or_university || '';
  const degree = edu.degree_name || edu.degree || '';
  const major = edu.major || '';
  const gradYear = edu.graduation_year || edu.end_year || '';
  const cgpa = edu.cgpa !== null && edu.cgpa !== undefined ? `${edu.cgpa} CGPA` : '';
  const backlogs = edu.active_backlogs !== null && edu.active_backlogs !== undefined ? String(edu.active_backlogs) : '';
  const location = [profile?.city, profile?.state].filter(Boolean).join(', ');
  const linkedin = profile?.linkedin_url || '';
  const github = profile?.github_url || '';
  const resumeName = opportunity?.selected_resume_name || '';

  const baseFields = [
    { label: 'Full Name', value: fullName, icon: User },
    { label: 'First Name', value: firstName, icon: User },
    { label: 'Last Name', value: lastName, icon: User },
    { label: 'Email Address', value: email, icon: Mail },
    { label: 'College Email', value: collegeEmail, icon: Mail },
    { label: 'Contact / WhatsApp No.', value: phone, icon: Phone },
    { label: 'Consent', value: consentLabel, icon: ShieldCheck },
    { label: 'College / Institute', value: college, icon: GraduationCap },
    { label: 'Degree & Program', value: degree, icon: Award },
    { label: 'Major / Branch', value: major, icon: GraduationCap },
    { label: 'Graduation Batch', value: String(gradYear), icon: Award },
    { label: 'Current CGPA', value: cgpa, icon: Award },
    { label: 'Active Backlogs', value: backlogs, icon: ShieldCheck },
    { label: 'City / Location', value: location, icon: MapPin },
    { label: 'LinkedIn Profile', value: linkedin, icon: Linkedin },
    { label: 'GitHub Profile', value: github, icon: Github },
    { label: 'Resume Used', value: resumeName, icon: FileText }
  ];

  // If AI agent inspected company's specific form, display those authentic matched questions!
  const fields = (opportunity?.form_fields && opportunity.form_fields.length > 0)
    ? opportunity.form_fields.map((f) => {
        const key = (f.field_label || f.field_name || '').toLowerCase();
        let Icon = User;
        if (key.includes('mail')) Icon = Mail;
        else if (key.includes('phone') || key.includes('mobile') || key.includes('whatsapp') || key.includes('contact')) Icon = Phone;
        else if (key.includes('college') || key.includes('university') || key.includes('institute')) Icon = GraduationCap;
        else if (key.includes('degree') || key.includes('cgpa') || key.includes('score') || key.includes('batch') || key.includes('year')) Icon = Award;
        else if (key.includes('location') || key.includes('state') || key.includes('city')) Icon = MapPin;
        else if (key.includes('linkedin')) Icon = Linkedin;
        else if (key.includes('github') || key.includes('code')) Icon = Github;
        else if (key.includes('consent') || key.includes('agree') || key.includes('read')) Icon = ShieldCheck;
        else if (key.includes('reason') || key.includes('why')) Icon = Sparkles;
        return {
          label: f.field_label || f.field_name,
          value: f.value !== undefined && f.value !== null ? String(f.value) : '',
          icon: Icon
        };
      })
    : baseFields;

  const handleCopySingle = (label, val) => {
    if (!val) return;
    navigator.clipboard.writeText(val);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const handleCopyAll = () => {
    const formatted = fields.filter((f) => f.value && f.value.trim() !== '').map((f) => `${f.label}: ${f.value}`).join('\n');
    navigator.clipboard.writeText(formatted);
    setAllCopied(true);
    setTimeout(() => setAllCopied(false), 2500);
  };

  return (
    <div className="bg-white rounded-2xl border border-purple-200/90 shadow-sm overflow-hidden space-y-4 p-5 sm:p-6">
      {/* Header Strip */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-xl bg-purple-600 text-white flex items-center justify-center font-bold text-lg shadow-sm shrink-0">
            📝
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm sm:text-base font-bold text-gray-900">Career Profile • Form Auto-Fill</h3>
              {isSubmitted ? (
                <span className="px-2 py-0.5 rounded-full bg-emerald-600 text-white text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  <span>Submitted</span>
                </span>
              ) : (
                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold uppercase tracking-wider flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3 text-emerald-600" />
                  <span>Verified Career Profile</span>
                </span>
              )}
            </div>
            <p className="text-xs text-gray-500 mt-0.5">
              Verified fields from your Career Profile ready for instant Google Form registration.
            </p>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex items-center gap-2.5 shrink-0">
          <button
            onClick={handleCopyAll}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold transition-colors cursor-pointer"
            title="Copy all details to clipboard"
          >
            {allCopied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-gray-600" />}
            <span>{allCopied ? 'Copied All Fields!' : 'Copy All Fields'}</span>
          </button>

          {(opportunity?.prefilled_url || formUrl) && (
            <a
              href={opportunity?.prefilled_url || formUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-colors cursor-pointer shadow-xs"
              title={isSubmitted ? 'View submitted application link' : 'Opens form with Career Ground Truth pre-filled'}
            >
              <span>{isSubmitted ? 'Submitted ✓ • Open Form' : opportunity?.prefilled_url ? 'Open Pre-filled Form' : 'Open Form'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      </div>

      {/* Grid of Verified Ground Truth Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
        {fields.map((f, idx) => {
          const Icon = f.icon;
          const isCopied = copiedKey === f.label;
          const isEmpty = !f.value || f.value.trim() === '';
          return (
            <div
              key={idx}
              className={`p-3 rounded-xl border transition-all flex items-center justify-between gap-2 group ${
                isEmpty
                  ? 'bg-amber-50/40 border-amber-200/80'
                  : 'bg-gray-50/80 hover:bg-purple-50/40 border-gray-200/80'
              }`}
            >
              <div className="min-w-0 flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-white border border-gray-200 text-gray-600 flex items-center justify-center shrink-0">
                  <Icon className="w-3.5 h-3.5 text-purple-700" />
                </div>
                <div className="min-w-0">
                  <span className="text-[10px] text-gray-400 font-semibold block uppercase tracking-wider">{f.label}</span>
                  <span
                    className={`text-xs block truncate ${isEmpty ? 'italic font-normal text-amber-700' : 'font-bold text-gray-900'}`}
                    title={isEmpty ? 'Empty — fill manually' : f.value}
                  >
                    {isEmpty ? 'Empty — fill manually' : f.value}
                  </span>
                </div>
              </div>

              <button
                onClick={() => handleCopySingle(f.label, f.value)}
                disabled={isEmpty}
                className={`p-1.5 rounded-lg border transition-colors shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                  isCopied
                    ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                    : 'bg-white hover:bg-gray-100 text-gray-500 hover:text-gray-900 border-gray-200'
                }`}
                title={isEmpty ? 'Empty field' : `Copy ${f.label}`}
              >
                {isCopied ? <Check className="w-3 h-3 text-emerald-700" /> : <Copy className="w-3 h-3" />}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
