import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  User,
  GraduationCap,
  Code,
  Briefcase,
  Layers,
  Shield,
  Save,
  CheckCircle2,
  Plus,
  Trash2,
  Sparkles,
  MapPin,
  Globe,
  Languages,
  DollarSign,
  Building,
  Camera,
  Upload,
  Check,
  Pencil,
  ExternalLink,
  ShieldCheck,
  Link2
} from 'lucide-react';
import { profileService } from '../../services/assistant.service';
import { useAuth } from '../../context/AuthContext';
import { calculateProfileCompletion } from '../../utils/profileCompletion';
import EducationSection from '../../components/career-profile/EducationSection';

const TABS = [
  { id: 'personal', label: 'Basic Details', icon: User },
  { id: 'education', label: 'Education Details', icon: GraduationCap },
  { id: 'experience', label: 'Internship & Work Ex', icon: Briefcase },
  { id: 'skills', label: 'Skills & Languages', icon: Code },
  { id: 'projects', label: 'Projects', icon: Layers },
  { id: 'portfolios', label: 'Links & Portfolios', icon: Globe },
  { id: 'work_auth', label: 'Work Auth & Pay', icon: DollarSign },
  { id: 'eeo', label: 'EEO & Disclosures', icon: Shield },
  { id: 'policies', label: 'AI Policies', icon: Sparkles },
];

const COUNTRY_CODES = [
  { code: '+91', label: '+91 (India)' },
  { code: '+1', label: '+1 (USA / Canada)' },
  { code: '+44', label: '+44 (UK)' },
  { code: '+61', label: '+61 (Australia)' },
  { code: '+49', label: '+49 (Germany)' },
  { code: '+65', label: '+65 (Singapore)' },
  { code: '+971', label: '+971 (UAE)' },
  { code: '+33', label: '+33 (France)' },
  { code: '+81', label: '+81 (Japan)' },
  { code: '+41', label: '+41 (Switzerland)' },
  { code: '+31', label: '+31 (Netherlands)' },
  { code: '+353', label: '+353 (Ireland)' },
  { code: '+966', label: '+966 (Saudi Arabia)' },
  { code: '+880', label: '+880 (Bangladesh)' },
  { code: '+977', label: '+977 (Nepal)' },
];

const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
];

// Smart name split: surname (last word) -> last_name, everything before -> first_name
const splitFullName = (rawFull = '') => {
  const cleaned = String(rawFull || '').trim().replace(/\s+/g, ' ');
  if (!cleaned) return { first_name: '', last_name: '', full_name: '' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) {
    return { first_name: parts[0], last_name: '', full_name: parts[0] };
  }
  return {
    first_name: parts.slice(0, -1).join(' '),
    last_name: parts[parts.length - 1],
    full_name: cleaned,
  };
};

export default function CareerProfilePage() {
  const { user, updateUser } = useAuth();
  const avatarDirtyRef = useRef(false);
  const lastSavedRef = useRef(null);
  const [searchParams] = useSearchParams();
  const initialTab = searchParams.get('tab') || 'personal';
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [activeTab, setActiveTab] = useState(initialTab);
  const [isEditingBasic, setIsEditingBasic] = useState(false);
  const [newSkill, setNewSkill] = useState({ name: '', category: 'Technical', level: 'Intermediate' });
  const [newLanguage, setNewLanguage] = useState({ name: '', proficiency: 'Fluent' });

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam && TABS.some((t) => t.id === tabParam)) {
      setActiveTab(tabParam);
    }
  }, [searchParams]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setProfile(null);
    lastSavedRef.current = null;
    avatarDirtyRef.current = false;

    const fetchProfile = async () => {
      try {
        const data = (await profileService.getProfile()) || {};
        if (cancelled) return;
        const isFresherUser = Boolean(data.is_fresher);
        const sanitized = {
          ...data,
          avatar_url: data.avatar_url || '',
          college_email: data.college_email || '',
          consent_enabled: Boolean(data.consent_enabled),
          preferred_domain: data.preferred_domain || '',
          preferred_language: data.preferred_language || '',
          referral_name: data.referral_name || '',
          referral_code: data.referral_code || '',
          full_name: data.full_name || '',
          first_name: data.first_name || '',
          last_name: data.last_name || '',
          legal_name: data.legal_name || '',
          dob: data.dob || '',
          gender: data.gender || '',
          nationality: data.nationality || '',
          phone_country_code: data.phone_country_code || '',
          phone: data.phone ? data.phone.replace(/^\+\d+\s*/, '') : '',
          alt_phone_country_code: data.alt_phone_country_code || '',
          alt_phone: data.alt_phone ? data.alt_phone.replace(/^\+\d+\s*/, '') : '',

          // Current Address
          street_address: data.street_address || '',
          city: data.city || '',
          state: data.state || '',
          postal_code: data.postal_code || '',
          country: data.country || '',

          // Permanent Address
          same_as_permanent: Boolean(data.same_as_permanent),
          permanent_street_address: data.permanent_street_address || '',
          permanent_city: data.permanent_city || '',
          permanent_state: data.permanent_state || '',
          permanent_postal_code: data.permanent_postal_code || '',
          permanent_country: data.permanent_country || '',

          is_fresher: isFresherUser,
          work_authorization: {
            authorized_in_target_country: data.work_authorization?.authorized_in_target_country ?? null,
            requires_sponsorship: Boolean(data.work_authorization?.requires_sponsorship),
            visa_status: data.work_authorization?.visa_status || '',
            notice_period_days: data.work_authorization?.notice_period_days ?? null,
            serving_notice: Boolean(data.work_authorization?.serving_notice),
            last_working_day: data.work_authorization?.last_working_day || '',
            current_ctc: data.work_authorization?.current_ctc || '',
            expected_ctc: data.work_authorization?.expected_ctc || '',
            currency: data.work_authorization?.currency || ''
          },
          eeo_disclosures: {
            gender: data.eeo_disclosures?.gender || '',
            veteran_status: data.eeo_disclosures?.veteran_status || '',
            disability_status: data.eeo_disclosures?.disability_status || '',
            ethnicity: data.eeo_disclosures?.ethnicity || ''
          },
          languages: Array.isArray(data.languages) ? data.languages : [],
          education: Array.isArray(data.education)
            ? data.education.map((edu) => ({
                ...edu,
                degree: edu.degree || '',
                degree_name: edu.degree_name || '',
                institution: edu.institution || '',
                board_or_university: edu.board_or_university || '',
                major: edu.major || '',
                stream: edu.stream || '',
                medium: edu.medium || '',
                roll_number: edu.roll_number || '',
                status: edu.status || '',
                thesis_title: edu.thesis_title || '',
                notes: edu.notes || '',
                start_month: edu.start_month || '',
                start_year: edu.start_year ?? null,
                end_month: edu.end_month || '',
                end_year: edu.end_year ?? edu.graduation_year ?? null,
                graduation_year: edu.graduation_year ?? edu.end_year ?? null,
                score_type: edu.score_type || '',
                cgpa: edu.cgpa ?? null,
                percentage: edu.percentage ?? null,
                active_backlogs: edu.active_backlogs ?? null,
                total_backlogs: edu.total_backlogs ?? null,
              }))
            : [],
          experience: Array.isArray(data.experience) ? data.experience : [],
          projects: Array.isArray(data.projects) ? data.projects : [],
          certifications: Array.isArray(data.certifications) ? data.certifications : [],
          skills: Array.isArray(data.skills) ? data.skills : [],
          linkedin_url: data.linkedin_url || '',
          github_url: data.github_url || '',
          portfolio_url: data.portfolio_url || '',
          leetcode_url: data.leetcode_url || '',
          bio: data.bio || '',
          gap_year: {
            has_gap: Boolean(data.gap_year?.has_gap),
            gap_years: data.gap_year?.gap_years ?? null,
            reason: data.gap_year?.reason || ''
          },
          preferences: {
            desired_roles: Array.isArray(data.preferences?.desired_roles) ? data.preferences.desired_roles : [],
            preferred_locations: Array.isArray(data.preferences?.preferred_locations) ? data.preferences.preferred_locations : [],
            work_modes: Array.isArray(data.preferences?.work_modes) ? data.preferences.work_modes : [],
            will_relocate: data.preferences?.will_relocate ?? null,
            minimum_expected_salary: data.preferences?.minimum_expected_salary ?? null,
            work_authorization: data.preferences?.work_authorization || '',
            notice_period_days: data.preferences?.notice_period_days ?? null
          },
          automation_policy: {
            application_mode: data.automation_policy?.application_mode || '',
            salary_policy: data.automation_policy?.salary_policy || '',
            relocation_policy: data.automation_policy?.relocation_policy || '',
            legal_declaration_policy: data.automation_policy?.legal_declaration_policy || ''
          }
        };
        lastSavedRef.current = data || {};
        setProfile(sanitized);
        if (sanitized.avatar_url && sanitized.avatar_url !== user?.avatar_url) {
          updateUser({ avatar_url: sanitized.avatar_url });
        }
        window.dispatchEvent(new CustomEvent('applyzen-profile-updated', { detail: sanitized }));
      } catch (err) {
        if (!cancelled) console.error('Error fetching career profile:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchProfile();
    return () => {
      cancelled = true;
    };
  }, [user?.id, user?.email]);

  // Validation function for each tab (Only for tab header tick marks)
  const getTabStatus = (tabId) => {
    if (!profile) return false;
    switch (tabId) {
      case 'personal':
        return Boolean(
          profile.first_name?.trim() &&
          profile.phone?.trim() &&
          profile.city?.trim() &&
          profile.country?.trim() &&
          profile.postal_code?.trim()
        );
      case 'work_auth':
        return Boolean(
          profile.work_authorization?.visa_status &&
          (profile.work_authorization?.expected_ctc?.trim() || profile.work_authorization?.current_ctc?.trim()) &&
          profile.work_authorization?.notice_period_days !== undefined
        );
      case 'experience':
        return Boolean(
          profile.is_fresher ||
          (profile.experience && profile.experience.length > 0 && profile.experience[0]?.company?.trim() && profile.experience[0]?.role?.trim())
        );
      case 'projects':
        return Boolean(
          profile.projects &&
          profile.projects.length > 0 &&
          profile.projects[0]?.title?.trim() &&
          profile.projects[0]?.description?.trim()
        );
      case 'education':
        return Boolean(
          profile.education &&
          profile.education.length >= 1 &&
          profile.education.some((e) => e.institution?.trim())
        );
      case 'skills':
        return Boolean(
          profile.skills &&
          profile.skills.length >= 3 &&
          profile.languages &&
          profile.languages.length >= 1 &&
          profile.languages[0]?.name?.trim()
        );
      case 'portfolios':
        return Boolean(
          profile.linkedin_url?.trim() &&
          (profile.github_url?.trim() || profile.portfolio_url?.trim())
        );
      case 'eeo':
        return Boolean(
          profile.eeo_disclosures?.veteran_status &&
          profile.eeo_disclosures?.disability_status &&
          profile.eeo_disclosures?.ethnicity
        );
      case 'policies':
        return Boolean(
          profile.automation_policy?.application_mode &&
          profile.automation_policy?.salary_policy
        );
      default:
        return false;
    }
  };

  const compressImageToDataUrl = (file, maxSize = 256, quality = 0.8) =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read image'));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => resolve(reader.result);
        img.onload = () => {
          const canvas = document.createElement('canvas');
          let { width, height } = img;
          const scale = Math.min(1, maxSize / Math.max(width, height));
          width = Math.max(1, Math.round(width * scale));
          height = Math.max(1, Math.round(height * scale));
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL('image/jpeg', quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      // Compress to crisp 192x192 JPEG (~6-12 KB) so profile loads/saves stay instant
      const compressed = await compressImageToDataUrl(file, 192, 0.72);
      avatarDirtyRef.current = true;
      setProfile((prev) => ({ ...prev, avatar_url: compressed }));
      // Immediately update header avatar & persist ONLY the tiny avatar payload
      updateUser({ avatar_url: compressed });
      await profileService.updateProfile({ avatar_url: compressed });
      if (lastSavedRef.current) lastSavedRef.current.avatar_url = compressed;
      avatarDirtyRef.current = false;
      setNotice('Profile photo updated!');
      setTimeout(() => setNotice(''), 2500);
    } catch (err) {
      console.error('Avatar upload error:', err);
      setNotice('Could not upload photo. Please try a different image.');
    }
  };

  const handleRemoveAvatar = async () => {
    avatarDirtyRef.current = true;
    setProfile((prev) => ({ ...prev, avatar_url: '' }));
    updateUser({ avatar_url: null });
    try {
      await profileService.updateProfile({ avatar_url: '' });
      if (lastSavedRef.current) lastSavedRef.current.avatar_url = '';
      avatarDirtyRef.current = false;
      setNotice('Profile photo removed.');
      setTimeout(() => setNotice(''), 2500);
    } catch (err) {
      console.error('Avatar remove error:', err);
    }
  };

  const handleConsentSet = async (nextVal) => {
    const boolVal = Boolean(nextVal);
    if (Boolean(profile?.consent_enabled) === boolVal) return;
    setProfile((prev) => ({ ...prev, consent_enabled: boolVal }));
    try {
      await profileService.updateProfile({ consent_enabled: boolVal });
      if (lastSavedRef.current) lastSavedRef.current.consent_enabled = boolVal;
      setNotice(boolVal ? 'Consent set to Yes.' : 'Consent set to No.');
      setTimeout(() => setNotice(''), 2500);
    } catch (err) {
      console.error('Consent update error:', err);
      setProfile((prev) => ({ ...prev, consent_enabled: !boolVal }));
      setNotice('Failed to update consent. Please try again.');
    }
  };

  const handleCurrentAddressChange = (field, value) => {
    setProfile((prev) => {
      const updated = { ...prev, [field]: value };
      if (prev.same_as_permanent) {
        if (field === 'street_address') updated.permanent_street_address = value;
        if (field === 'city') updated.permanent_city = value;
        if (field === 'state') updated.permanent_state = value;
        if (field === 'postal_code') updated.permanent_postal_code = value;
        if (field === 'country') updated.permanent_country = value;
      }
      return updated;
    });
  };

  const handleSameAsPermanentToggle = (checked) => {
    setProfile((prev) => ({
      ...prev,
      same_as_permanent: checked,
      permanent_street_address: checked ? prev.street_address : prev.permanent_street_address,
      permanent_city: checked ? prev.city : prev.permanent_city,
      permanent_state: checked ? prev.state : prev.permanent_state,
      permanent_postal_code: checked ? prev.postal_code : prev.permanent_postal_code,
      permanent_country: checked ? prev.country : prev.permanent_country
    }));
  };

  const handleSave = async (e) => {
    if (e) e.preventDefault();
    setSaving(true);
    setNotice('');
    try {
      // Filter out empty experience items if fresher mode is active
      const cleanedExperience = profile.is_fresher
        ? (profile.experience || []).filter(
            (exp) => (exp.company && exp.company.trim()) || (exp.role && exp.role.trim())
          )
        : (profile.experience || []);

      const rawGap = profile.gap_year || {};
      const cleanedGap = {
        has_gap: Boolean(rawGap.has_gap),
        gap_years:
          rawGap.gap_years === '' || rawGap.gap_years === null || rawGap.gap_years === undefined
            ? null
            : Number(rawGap.gap_years),
        reason: rawGap.reason || ''
      };

      const combinedName = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim();
      const fullPayload = {
        ...profile,
        full_name: combinedName || profile.full_name || '',
        is_fresher: Boolean(profile.is_fresher),
        experience: cleanedExperience,
        gap_year: cleanedGap
      };
      // Skip re-sending base64 avatar unless user actually changed it
      if (!avatarDirtyRef.current) {
        delete fullPayload.avatar_url;
      }

      // Send only fields that changed compared to last saved server state
      const SKIP_KEYS = new Set(['_id', 'id', 'user_id', 'created_at', 'updated_at']);
      const prevSaved = lastSavedRef.current;
      const diffPayload = {};
      if (prevSaved && typeof prevSaved === 'object') {
        Object.keys(fullPayload).forEach((key) => {
          if (SKIP_KEYS.has(key)) return;
          if (JSON.stringify(fullPayload[key]) !== JSON.stringify(prevSaved[key])) {
            diffPayload[key] = fullPayload[key];
          }
        });
      } else {
        Object.keys(fullPayload).forEach((key) => {
          if (!SKIP_KEYS.has(key)) diffPayload[key] = fullPayload[key];
        });
      }

      if (Object.keys(diffPayload).length === 0) {
        setNotice('Profile is already up to date!');
        setTimeout(() => setNotice(''), 2500);
        return;
      }

      const wasAvatarDirty = avatarDirtyRef.current;
      const updated = await profileService.updateProfile(diffPayload);
      avatarDirtyRef.current = false;
      lastSavedRef.current = { ...(lastSavedRef.current || {}), ...diffPayload };

      // Keep top-right header avatar & AuthContext synced only when changed
      const computedFullName =
        updated?.full_name?.trim() ||
        [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim();
      const userPatch = {};
      if (wasAvatarDirty) userPatch.avatar_url = diffPayload.avatar_url || null;
      if (computedFullName && computedFullName !== (user?.full_name || '').trim()) {
        userPatch.full_name = computedFullName;
      }
      if (Object.keys(userPatch).length > 0) updateUser(userPatch);

      const nextProfile = {
        ...profile,
        ...diffPayload,
        ...updated,
        avatar_url: wasAvatarDirty ? (updated?.avatar_url ?? diffPayload.avatar_url ?? '') : (profile?.avatar_url ?? ''),
        is_fresher: updated?.is_fresher !== undefined ? Boolean(updated.is_fresher) : Boolean(fullPayload.is_fresher),
        experience: updated?.experience !== undefined ? updated.experience : cleanedExperience
      };
      setProfile(nextProfile);
      window.dispatchEvent(new CustomEvent('applyzen-profile-updated', { detail: nextProfile }));
      setNotice('Profile updated successfully!');
      setTimeout(() => setNotice(''), 3000);
    } catch (err) {
      console.error(err);
      setNotice('Failed to update profile. Please verify required fields.');
    } finally {
      setSaving(false);
    }
  };

  const completionStats = calculateProfileCompletion(profile);
  const savedProfileName =
    [profile?.first_name, profile?.last_name].filter(Boolean).join(' ').trim() ||
    profile?.full_name?.trim() ||
    '';
  const displayName = savedProfileName || 'Not added yet';
  const sidebarDisplayName = savedProfileName || 'Complete your profile';
  const avatarInitial = (savedProfileName || user?.email || 'U').charAt(0).toUpperCase();
  const displayEmail = user?.email || profile?.email || '';
  const latestCollege = (() => {
    if (!Array.isArray(profile?.education) || profile.education.length === 0) return 'Not added yet';
    const ug = profile.education.find((e) => ['Undergraduate', 'Postgraduate', 'B.Tech', 'MCA'].includes(e.degree) && e.institution?.trim());
    const anyEdu = profile.education.find((e) => e.institution?.trim());
    return (ug || anyEdu)?.institution || 'Not added yet';
  })();
  const formattedDob = (() => {
    if (!profile?.dob) return 'Not added yet';
    try {
      const d = new Date(profile.dob);
      if (isNaN(d.getTime())) return profile.dob;
      return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'long', year: 'numeric' });
    } catch {
      return profile.dob;
    }
  })();
  const formattedPhone = profile?.phone
    ? [profile.phone_country_code, profile.phone].filter(Boolean).join(' ')
    : 'Not added yet';
  const formattedCurrentAddress = [
    profile?.street_address,
    profile?.city,
    profile?.state,
    profile?.postal_code,
    profile?.country,
  ].filter(Boolean).join(', ') || 'Not added yet';
  const normalizeExternalUrl = (raw) => {
    const trimmed = (raw || '').trim();
    if (!trimmed || trimmed.toLowerCase().includes('applicant')) return '';
    return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  };
  const quickLinks = [
    { id: 'linkedin', label: 'LinkedIn', url: normalizeExternalUrl(profile?.linkedin_url) },
    { id: 'github', label: 'GitHub', url: normalizeExternalUrl(profile?.github_url) },
    { id: 'portfolio', label: 'Portfolio', url: normalizeExternalUrl(profile?.portfolio_url) },
    { id: 'leetcode', label: 'LeetCode', url: normalizeExternalUrl(profile?.leetcode_url) },
  ];
  const addedLinksCount = quickLinks.filter((l) => Boolean(l.url)).length;
  const activeTabMeta = TABS.find((t) => t.id === activeTab) || TABS[0];

  if (loading) {
    return (
      <div className="text-center py-20 text-gray-400">
        <Sparkles className="w-8 h-8 animate-spin mx-auto text-[#05603a] mb-2" />
        <p className="text-xs font-semibold text-gray-600">Loading profile...</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto pb-16">
      <div className="bg-white dark:bg-[#111827] rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-xs overflow-hidden flex flex-col lg:flex-row min-h-[75vh]">
        {/* LEFT SIDEBAR: Avatar + Identity + Verification Pill + Vertical Section Nav */}
        <aside className="lg:w-64 xl:w-72 shrink-0 border-b lg:border-b-0 lg:border-r border-gray-200/90 dark:border-gray-800 bg-white dark:bg-[#111827] flex flex-col">
          <div className="p-5 sm:p-6 flex flex-col items-center text-center border-b border-gray-100 dark:border-gray-800">
            <div className="relative group">
              <div className="w-20 h-20 rounded-full bg-emerald-50 border-2 border-gray-200 dark:border-gray-700 overflow-hidden flex items-center justify-center text-[#05603a] font-bold text-2xl shadow-xs">
                {profile?.avatar_url ? (
                  <img src={profile.avatar_url} alt={sidebarDisplayName} className="w-full h-full object-cover" />
                ) : (
                  <span>{avatarInitial}</span>
                )}
              </div>
              <label
                className="absolute bottom-0 right-0 w-7 h-7 rounded-full bg-[#05603a] hover:bg-[#034a27] text-white flex items-center justify-center shadow-sm cursor-pointer border-2 border-white transition-colors"
                title="Change profile photo"
              >
                <Camera className="w-3.5 h-3.5" />
                <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </label>
            </div>

            <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 mt-3 truncate max-w-full">
              {sidebarDisplayName}
            </h2>
            <p className="text-[11px] text-gray-500 dark:text-gray-400 mt-0.5 truncate max-w-full">
              {profile?.roll_number ? `ID: ${profile.roll_number}` : displayEmail || 'ApplyZen Candidate'}
            </p>

            {/* Quick Profile Links under Avatar */}
            <div className="w-full mt-4 space-y-2">
              <div className="flex items-center justify-center gap-2">
                {quickLinks.map((item) => {
                  const iconEl =
                    item.id === 'linkedin' ? (
                      <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M19 3A2 2 0 0 1 21 5v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.88 8.56a1.68 1.68 0 0 0 1.68-1.68c0-.93-.75-1.69-1.68-1.69a1.69 1.69 0 0 0-1.69 1.69c0 .93.76 1.68 1.69 1.68m1.39 9.94v-8.37H5.5v8.37h2.77z" />
                      </svg>
                    ) : item.id === 'github' ? (
                      <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M12 2A10 10 0 0 0 2 12c0 4.42 2.87 8.17 6.84 9.5.5.08.66-.23.66-.5v-1.69c-2.77.6-3.36-1.34-3.36-1.34-.46-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.87 1.52 2.34 1.07 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.55-1.11-4.55-4.92 0-1.11.38-2 1.03-2.71-.1-.25-.45-1.29.1-2.64 0 0 .84-.27 2.75 1.02.79-.22 1.65-.33 2.5-.33.85 0 1.71.11 2.5.33 1.91-1.29 2.75-1.02 2.75-1.02.55 1.35.2 2.39.1 2.64.65.71 1.03 1.6 1.03 2.71 0 3.82-2.34 4.66-4.57 4.91.36.31.69.92.69 1.85V21c0 .27.16.59.67.5C19.14 20.16 22 16.42 22 12A10 10 0 0 0 12 2z" />
                      </svg>
                    ) : item.id === 'portfolio' ? (
                      <Globe className="w-3.5 h-3.5" />
                    ) : (
                      <Code className="w-3.5 h-3.5" />
                    );

                  if (item.url) {
                    return (
                      <a
                        key={item.id}
                        href={item.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={`Open ${item.label}`}
                        className="w-8 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/80 dark:border-emerald-800/70 text-[#05603a] dark:text-emerald-300 hover:bg-[#05603a] hover:text-white hover:border-[#05603a] flex items-center justify-center transition-colors shadow-2xs"
                      >
                        {iconEl}
                      </a>
                    );
                  }

                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setActiveTab('portfolios');
                        setIsEditingBasic(false);
                      }}
                      title={`Add ${item.label} link`}
                      className="w-8 h-8 rounded-lg bg-gray-50 dark:bg-gray-800/70 border border-dashed border-gray-300 dark:border-gray-600 text-gray-400 hover:text-[#05603a] hover:border-[#05603a] hover:bg-emerald-50/60 flex items-center justify-center transition-colors cursor-pointer"
                    >
                      {iconEl}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('portfolios');
                  setIsEditingBasic(false);
                }}
                className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-800/50 hover:bg-emerald-50 hover:border-emerald-200 text-gray-700 dark:text-gray-300 hover:text-[#05603a] text-[11px] font-semibold transition-colors cursor-pointer"
              >
                {addedLinksCount < quickLinks.length ? (
                  <>
                    <Plus className="w-3 h-3" />
                    <span>{addedLinksCount === 0 ? 'Add profile links' : 'Add more links'}</span>
                  </>
                ) : (
                  <>
                    <Link2 className="w-3 h-3" />
                    <span>Manage links</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Vertical Navigation (horizontal scrollable on mobile) */}
          <nav className="p-2.5 sm:p-3 flex lg:flex-col gap-1 overflow-x-auto lg:overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {TABS.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              const isComplete = getTabStatus(tab.id);

              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    if (tab.id !== 'personal') setIsEditingBasic(false);
                  }}
                  className={`flex items-center justify-between gap-2.5 px-3.5 py-2.5 rounded-lg text-xs sm:text-[13px] font-medium transition-all whitespace-nowrap cursor-pointer text-left shrink-0 lg:w-full ${
                    isActive
                      ? 'bg-emerald-50 dark:bg-emerald-950/70 text-[#05603a] dark:text-emerald-300 font-bold'
                      : 'text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800/60 hover:text-gray-900'
                  }`}
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-[#05603a] dark:text-emerald-400' : 'text-gray-400'}`} />
                    <span className="truncate">{tab.label}</span>
                  </span>
                  {isComplete && (
                    <span
                      className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-emerald-100 dark:bg-emerald-900 text-[#05603a] dark:text-emerald-300 shrink-0"
                      title="Section completed"
                    >
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </aside>

        {/* RIGHT MAIN CONTENT PANEL */}
        <div className="flex-1 min-w-0 p-5 sm:p-8 lg:p-10 space-y-6">
          {/* Section Title + Save Button */}
          <div className="flex items-center justify-between gap-4 flex-wrap">
            <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">
              {activeTabMeta.label}
            </h1>

            <div className="flex items-center gap-2">
              {activeTab === 'personal' && (
                <button
                  type="button"
                  onClick={() => setIsEditingBasic((v) => !v)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:bg-gray-50 text-gray-700 dark:text-gray-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                  <span>{isEditingBasic ? 'View Summary' : 'Edit Details'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold shadow-2xs transition-colors cursor-pointer disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Saving...' : 'Save Profile'}</span>
              </button>
            </div>
          </div>

          {notice && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>{notice}</span>
              </div>
              <button onClick={() => setNotice('')} className="text-emerald-700 hover:text-emerald-900 font-bold text-sm cursor-pointer">✕</button>
            </div>
          )}

          {/* Profile Completion Card (exact Superset-style bar card) */}
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900/50 p-5 space-y-2.5 shadow-2xs">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-bold text-gray-900 dark:text-gray-100">Profile completion</span>
              <span className="text-base font-extrabold text-gray-900 dark:text-gray-100 tabular-nums">
                {completionStats.percentage}%
              </span>
            </div>
            <div className="w-full h-2 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-[#05603a] rounded-full transition-all duration-500"
                style={{ width: `${completionStats.percentage}%` }}
              />
            </div>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {completionStats.percentage === 100
                ? 'Your profile is complete.'
                : `Complete ${completionStats.missingItems.map((m) => m.label).slice(0, 2).join(', ')} to reach 100%.`}
            </p>
          </div>

          {/* Main Tab Content */}
          <form onSubmit={handleSave} className="space-y-6">

            {/* 1. BASIC DETAILS (Clean Summary View matching screenshot + full Edit toggle) */}
            {activeTab === 'personal' && !isEditingBasic && (
              <div className="space-y-8">
                {/* About Section */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2.5">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                      <span>About</span>
                      <ShieldCheck className="w-4 h-4 text-[#05603a]" />
                    </h2>
                    <button
                      type="button"
                      onClick={() => setIsEditingBasic(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>Edit</span>
                    </button>
                  </div>

                  <div className="space-y-3.5 text-sm">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Full Name :</span>
                      <div className="sm:col-span-8 flex items-center gap-2 flex-wrap">
                        <span className={savedProfileName ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}>{displayName}</span>
                        {savedProfileName && (
                          <span className="inline-flex items-center gap-1 text-xs font-medium text-[#05603a]">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>Verified Ground Truth</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">First Name :</span>
                      <span className={`sm:col-span-8 ${profile?.first_name?.trim() ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}`}>
                        {profile?.first_name?.trim() || splitFullName(savedProfileName).first_name || 'Not added yet'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Last Name :</span>
                      <span className={`sm:col-span-8 ${profile?.last_name?.trim() ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}`}>
                        {profile?.last_name?.trim() || splitFullName(savedProfileName).last_name || 'Not added yet'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Preferred Domain / Program :</span>
                      <div className="sm:col-span-8 flex items-center gap-2 flex-wrap">
                        <span className={`font-semibold ${profile?.preferred_domain?.trim() ? 'text-gray-900 dark:text-gray-100' : 'text-emerald-700 dark:text-emerald-400'}`}>
                          {profile?.preferred_domain?.trim() || 'Auto-selected from your matched resume'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsEditingBasic(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{profile?.preferred_domain?.trim() ? 'Edit' : 'Customize'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Date of Birth :</span>
                      <span className="sm:col-span-8 font-semibold text-gray-900 dark:text-gray-100">{formattedDob}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Gender :</span>
                      <span className={`sm:col-span-8 ${profile?.gender ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}`}>{profile?.gender || 'Not added yet'}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Current/Latest College :</span>
                      <div className="sm:col-span-8 flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{latestCollege}</span>
                        <button
                          type="button"
                          onClick={() => setActiveTab('education')}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Update college</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-center">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Nationality :</span>
                      <span className={`sm:col-span-8 ${profile?.nationality ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}`}>{profile?.nationality || 'Not added yet'}</span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-1 sm:gap-4 items-start pt-1">
                      <span className="sm:col-span-4 text-gray-500 dark:text-gray-400 font-medium">Bio / Summary :</span>
                      <div className="sm:col-span-8 flex flex-col items-start gap-1.5">
                        <p className={`text-sm leading-relaxed ${profile?.bio?.trim() ? 'font-medium text-gray-800 dark:text-gray-200' : 'text-gray-400 italic'}`}>
                          {profile?.bio?.trim() || 'Not added yet'}
                        </p>
                        <button
                          type="button"
                          onClick={() => setIsEditingBasic(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{profile?.bio?.trim() ? 'Edit bio' : 'Add bio'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* LinkedIn Section */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-3 gap-3 flex-wrap">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">LinkedIn</h2>
                    {profile?.linkedin_url && !profile.linkedin_url.includes('applicant') ? (
                      <div className="flex items-center gap-2">
                        <a
                          href={profile.linkedin_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors"
                        >
                          <span>View LinkedIn</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                        <button
                          type="button"
                          onClick={() => setActiveTab('portfolios')}
                          className="px-3 py-2 rounded-lg border border-gray-200 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                        >
                          Edit
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setActiveTab('portfolios')}
                        className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors cursor-pointer"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Connect LinkedIn</span>
                      </button>
                    )}
                  </div>
                  <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400">
                    {profile?.linkedin_url && !profile.linkedin_url.includes('applicant')
                      ? profile.linkedin_url
                      : 'Add your LinkedIn profile URL so ApplyZen can auto-fill it accurately in job applications.'}
                  </p>
                </section>

                {/* Contact Details Section */}
                <section className="space-y-4">
                  <div className="border-b border-gray-200 dark:border-gray-800 pb-2.5">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">Contact Details</h2>
                  </div>

                  <div className="space-y-4 text-sm">
                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Phone Number</span>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{formattedPhone}</span>
                        {profile?.phone && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                        <button
                          type="button"
                          onClick={() => setIsEditingBasic(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>

                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Primary Email Address</span>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{displayEmail || 'Not available'}</span>
                        {displayEmail && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                      </div>
                    </div>

                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">College Email Address</span>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className={`font-semibold ${profile?.college_email?.trim() ? 'text-gray-900 dark:text-gray-100' : 'text-gray-400 italic font-normal'}`}>
                          {profile?.college_email?.trim() || 'Not added yet'}
                        </span>
                        {profile?.college_email?.trim() && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                        <button
                          type="button"
                          onClick={() => setIsEditingBasic(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>{profile?.college_email?.trim() ? 'Edit' : 'Add'}</span>
                        </button>
                      </div>
                    </div>

                    {profile?.alt_phone && (
                      <div>
                        <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Alternate Phone Number</span>
                        <span className="font-semibold text-gray-900 dark:text-gray-100 mt-0.5 block">
                          {profile.alt_phone_country_code || '+91'} {profile.alt_phone}
                        </span>
                      </div>
                    )}

                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Current Address</span>
                      <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                        <span className="font-semibold text-gray-900 dark:text-gray-100">{formattedCurrentAddress}</span>
                        <button
                          type="button"
                          onClick={() => setIsEditingBasic(true)}
                          className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                        >
                          <Pencil className="w-3 h-3" />
                          <span>Edit</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </section>

                {/* Consent Section (clear Yes / No selector) */}
                <section className="space-y-3">
                  <div className="border-b border-gray-200 dark:border-gray-800 pb-2.5">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">Consent</h2>
                  </div>
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl border border-gray-200 dark:border-gray-700 bg-gray-50/70 dark:bg-gray-900/50">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-gray-900 dark:text-gray-100 flex items-center gap-2">
                        <span>Data &amp; Application Consent</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            profile?.consent_enabled
                              ? 'bg-emerald-100 text-[#05603a]'
                              : 'bg-gray-200 text-gray-600'
                          }`}
                        >
                          {profile?.consent_enabled ? 'YES' : 'NO'}
                        </span>
                      </p>
                      <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                        Used automatically wherever forms ask for consent, declaration, or &ldquo;Have you read the description?&rdquo; (Yes / No).
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-1 shrink-0 self-start sm:self-center">
                      <button
                        type="button"
                        onClick={() => handleConsentSet(true)}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          profile?.consent_enabled
                            ? 'bg-[#05603a] text-white shadow-2xs'
                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => handleConsentSet(false)}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          !profile?.consent_enabled
                            ? 'bg-gray-800 text-white shadow-2xs'
                            : 'text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700'
                        }`}
                      >
                        No
                      </button>
                    </div>
                  </div>
                </section>

                {/* Referral Section */}
                <section className="space-y-3">
                  <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-800 pb-2.5">
                    <h2 className="text-base font-bold text-gray-900 dark:text-gray-100">Referral (Optional)</h2>
                    <button
                      type="button"
                      onClick={() => setIsEditingBasic(true)}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#05603a] hover:underline cursor-pointer"
                    >
                      <Pencil className="w-3 h-3" />
                      <span>{profile?.referral_name?.trim() || profile?.referral_code?.trim() ? 'Edit' : 'Add'}</span>
                    </button>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Referral Name / Source</span>
                      <span className={`mt-0.5 block ${profile?.referral_name?.trim() ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic text-xs'}`}>
                        {profile?.referral_name?.trim() || 'Not added yet'}
                      </span>
                    </div>
                    <div>
                      <span className="text-xs text-gray-500 dark:text-gray-400 font-medium block">Referral / Promo Code</span>
                      <span className={`mt-0.5 block ${profile?.referral_code?.trim() ? 'font-semibold text-gray-900 dark:text-gray-100' : 'text-gray-400 italic text-xs'}`}>
                        {profile?.referral_code?.trim() || 'Not added yet'}
                      </span>
                    </div>
                  </div>
                </section>
              </div>
            )}

            {/* 1b. BASIC DETAILS (FULL EDITABLE FORM) */}
            {activeTab === 'personal' && isEditingBasic && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-5">
              {/* Header without internal tick mark badge */}
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <User className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Personal & Contact Coordinates</h2>
                </div>
              </div>

              {/* Profile Photo Upload - Centered on Mobile */}
              <div className="flex flex-col sm:flex-row items-center text-center sm:text-left gap-4 p-4 rounded-xl bg-gray-50/70 border border-gray-200/60">
                <div className="relative w-20 h-20 rounded-full bg-emerald-100 border-2 border-emerald-500 overflow-hidden shrink-0 flex items-center justify-center text-emerald-800 font-bold text-xl shadow-xs mx-auto sm:mx-0">
                  {profile?.avatar_url ? (
                    <img src={profile.avatar_url} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <span>{profile?.first_name ? profile.first_name.charAt(0).toUpperCase() : 'U'}</span>
                  )}
                </div>

                <div className="space-y-1.5 flex-1 min-w-0">
                  <h3 className="text-xs font-bold text-gray-900">Profile Photo</h3>
                  <p className="text-[11px] text-gray-500 max-w-sm mx-auto sm:mx-0">
                    PNG, JPG, or GIF up to 5MB. Used for identity verification and company profile previews.
                  </p>
                  <div className="flex items-center justify-center sm:justify-start gap-2 pt-1">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#05603a] text-white text-xs font-semibold hover:bg-[#034a27] cursor-pointer transition-colors shadow-2xs">
                      <Camera className="w-3.5 h-3.5" />
                      <span>{profile?.avatar_url ? 'Change Photo' : 'Upload Photo'}</span>
                      <input type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
                    </label>
                    {profile?.avatar_url && (
                      <button
                        type="button"
                        onClick={handleRemoveAvatar}
                        className="px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-semibold text-gray-600 hover:text-red-600 hover:border-red-200 transition-colors cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Basic Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Full Name (auto-splits into First &amp; Last Name)</label>
                  <input
                    type="text"
                    placeholder="e.g. Anshuman Kumar Singh"
                    value={profile?.full_name || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      const split = splitFullName(val);
                      setProfile((prev) => ({
                        ...prev,
                        full_name: val,
                        first_name: split.first_name,
                        last_name: split.last_name,
                      }));
                    }}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    Last word (surname) goes into Last Name; everything before it goes into First Name.
                  </p>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">First Name *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Anshuman"
                    value={profile?.first_name || ''}
                    onChange={(e) => {
                      const fn = e.target.value;
                      setProfile((prev) => ({
                        ...prev,
                        first_name: fn,
                        full_name: [fn.trim(), (prev?.last_name || '').trim()].filter(Boolean).join(' '),
                      }));
                    }}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Last Name (Surname)</label>
                  <input
                    type="text"
                    placeholder="e.g. Singh"
                    value={profile?.last_name || ''}
                    onChange={(e) => {
                      const ln = e.target.value;
                      setProfile((prev) => ({
                        ...prev,
                        last_name: ln,
                        full_name: [(prev?.first_name || '').trim(), ln.trim()].filter(Boolean).join(' '),
                      }));
                    }}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Full Legal Name</label>
                  <input
                    type="text"
                    placeholder="As on Government ID"
                    value={profile?.legal_name || ''}
                    onChange={(e) => setProfile({ ...profile, legal_name: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                {/* Primary Phone with Country Code Dropdown */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Primary Phone / WhatsApp No. *</label>
                  <div className="flex rounded-lg border border-gray-200 bg-gray-50/70 overflow-hidden focus-within:bg-white focus-within:border-[#05603a]">
                    <select
                      value={profile?.phone_country_code || ''}
                      onChange={(e) => setProfile({ ...profile, phone_country_code: e.target.value })}
                      title={COUNTRY_CODES.find((item) => item.code === profile?.phone_country_code)?.label || 'Country code'}
                      className="w-[70px] shrink-0 text-xs bg-transparent border-r border-gray-200 px-2 py-2.5 text-gray-800 font-semibold focus:outline-none cursor-pointer"
                    >
                      <option value="">Code</option>
                      {COUNTRY_CODES.map((item) => (
                        <option key={item.code} value={item.code} title={item.label}>{item.code}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      required
                      placeholder="9876543210"
                      value={profile?.phone || ''}
                      onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                      className="flex-1 min-w-0 text-xs bg-transparent px-3 py-2.5 focus:outline-none font-medium"
                    />
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">Automatically used wherever forms ask for WhatsApp Number.</p>
                </div>

                {/* Alternate Phone with Country Code Dropdown */}
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Alternate Contact No.</label>
                  <div className="flex rounded-lg border border-gray-200 bg-gray-50/70 overflow-hidden focus-within:bg-white focus-within:border-[#05603a]">
                    <select
                      value={profile?.alt_phone_country_code || ''}
                      onChange={(e) => setProfile({ ...profile, alt_phone_country_code: e.target.value })}
                      title={COUNTRY_CODES.find((item) => item.code === profile?.alt_phone_country_code)?.label || 'Country code'}
                      className="w-[70px] shrink-0 text-xs bg-transparent border-r border-gray-200 px-2 py-2.5 text-gray-800 font-semibold focus:outline-none cursor-pointer"
                    >
                      <option value="">Code</option>
                      {COUNTRY_CODES.map((item) => (
                        <option key={item.code} value={item.code} title={item.label}>{item.code}</option>
                      ))}
                    </select>
                    <input
                      type="text"
                      placeholder="9123456780"
                      value={profile?.alt_phone || ''}
                      onChange={(e) => setProfile({ ...profile, alt_phone: e.target.value })}
                      className="flex-1 min-w-0 text-xs bg-transparent px-3 py-2.5 focus:outline-none font-medium"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Date of Birth</label>
                  <input
                    type="date"
                    value={profile?.dob || ''}
                    onChange={(e) => setProfile({ ...profile, dob: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Gender</label>
                  <select
                    value={profile?.gender || ''}
                    onChange={(e) => setProfile({ ...profile, gender: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  >
                    <option value="">Select gender</option>
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Non-Binary">Non-Binary</option>
                    <option value="Prefer not to say">Prefer not to say</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Nationality *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Indian"
                    value={profile?.nationality || ''}
                    onChange={(e) => setProfile({ ...profile, nationality: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">College Email Address</label>
                  <input
                    type="email"
                    placeholder="e.g. yourname@college.edu"
                    value={profile?.college_email || ''}
                    onChange={(e) => setProfile({ ...profile, college_email: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Preferred Domain / Program (Optional Override)</label>
                  <input
                    type="text"
                    placeholder="Leave blank to auto-select from your matched resume (e.g. Full Stack Web Development, AI/ML)"
                    value={profile?.preferred_domain || ''}
                    onChange={(e) => setProfile({ ...profile, preferred_domain: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    When blank, ApplyZen automatically picks the best matching domain/program from your resume.
                  </p>
                </div>

                <div className="sm:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Referral Name / Source (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. Senior name, Employee, or CR"
                      value={profile?.referral_name || ''}
                      onChange={(e) => setProfile({ ...profile, referral_name: e.target.value })}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Referral / Promo Code (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. APPLY2026"
                      value={profile?.referral_code || ''}
                      onChange={(e) => setProfile({ ...profile, referral_code: e.target.value })}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>
                </div>

                <div className="sm:col-span-3">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Bio / Professional Summary</label>
                  <textarea
                    rows={3}
                    placeholder="Write a short summary about your background, skills, and career goals..."
                    value={profile?.bio || ''}
                    onChange={(e) => setProfile({ ...profile, bio: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div className="sm:col-span-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-3.5 rounded-xl border border-gray-200 bg-gray-50/70">
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-gray-900 flex items-center gap-2">
                        <span>Consent (Data &amp; Application Auto-fill)</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            profile?.consent_enabled
                              ? 'bg-emerald-100 text-[#05603a]'
                              : 'bg-gray-200 text-gray-600'
                          }`}
                        >
                          {profile?.consent_enabled ? 'YES' : 'NO'}
                        </span>
                      </p>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        Select Yes or No to auto-answer consent/declaration questions in forms.
                      </p>
                    </div>
                    <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1 shrink-0 self-start sm:self-center">
                      <button
                        type="button"
                        onClick={() => setProfile((prev) => ({ ...prev, consent_enabled: true }))}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          profile?.consent_enabled
                            ? 'bg-[#05603a] text-white shadow-2xs'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        Yes
                      </button>
                      <button
                        type="button"
                        onClick={() => setProfile((prev) => ({ ...prev, consent_enabled: false }))}
                        className={`px-4 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                          !profile?.consent_enabled
                            ? 'bg-gray-800 text-white shadow-2xs'
                            : 'text-gray-600 hover:bg-gray-100'
                        }`}
                      >
                        No
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* CURRENT ADDRESS */}
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <h3 className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-[#05603a]" />
                  <span>Current Residential Address</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-3">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Street Address / House No.</label>
                    <input
                      type="text"
                      placeholder="e.g. Flat 402, Green Glen Layout, Bellandur"
                      value={profile?.street_address || ''}
                      onChange={(e) => handleCurrentAddressChange('street_address', e.target.value)}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">City *</label>
                    <input
                      type="text"
                      required
                      placeholder="Bengaluru"
                      value={profile?.city || ''}
                      onChange={(e) => handleCurrentAddressChange('city', e.target.value)}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">State</label>
                    <input
                      type="text"
                      placeholder="Karnataka"
                      value={profile?.state || ''}
                      onChange={(e) => handleCurrentAddressChange('state', e.target.value)}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-gray-700 mb-1">PIN / Postal Code *</label>
                    <input
                      type="text"
                      required
                      placeholder="560103"
                      value={profile?.postal_code || ''}
                      onChange={(e) => handleCurrentAddressChange('postal_code', e.target.value)}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-semibold text-gray-700 mb-1">Country *</label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. India"
                      value={profile?.country || ''}
                      onChange={(e) => handleCurrentAddressChange('country', e.target.value)}
                      className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                    />
                  </div>
                </div>
              </div>

              {/* PERMANENT ADDRESS WITH 'SAME AS CURRENT' FEATURE */}
              <div className="pt-4 border-t border-gray-100 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-bold text-gray-900 flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-blue-600" />
                    <span>Permanent Address</span>
                  </h3>

                  <label className="flex items-center gap-2 cursor-pointer bg-emerald-50 px-3 py-1.5 rounded-lg border border-emerald-200">
                    <input
                      type="checkbox"
                      checked={profile?.same_as_permanent || false}
                      onChange={(e) => handleSameAsPermanentToggle(e.target.checked)}
                      className="rounded text-[#05603a] focus:ring-[#05603a] w-4 h-4"
                    />
                    <span className="text-xs font-bold text-emerald-900">Same as current address</span>
                  </label>
                </div>

                {profile?.same_as_permanent ? (
                  <div className="p-3 bg-gray-50 rounded-xl border border-dashed border-gray-200 text-center">
                    <p className="text-xs text-gray-600 font-medium">
                      ✓ Permanent address is automatically matched with current address. No need to fill again.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 animate-in fade-in">
                    <div className="sm:col-span-3">
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Permanent Street Address</label>
                      <input
                        type="text"
                        placeholder="Permanent Street / House No."
                        value={profile?.permanent_street_address || ''}
                        onChange={(e) => setProfile({ ...profile, permanent_street_address: e.target.value })}
                        className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Permanent City</label>
                      <input
                        type="text"
                        placeholder="City"
                        value={profile?.permanent_city || ''}
                        onChange={(e) => setProfile({ ...profile, permanent_city: e.target.value })}
                        className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Permanent State</label>
                      <input
                        type="text"
                        placeholder="State"
                        value={profile?.permanent_state || ''}
                        onChange={(e) => setProfile({ ...profile, permanent_state: e.target.value })}
                        className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Permanent PIN / Postal Code</label>
                      <input
                        type="text"
                        placeholder="PIN Code"
                        value={profile?.permanent_postal_code || ''}
                        onChange={(e) => setProfile({ ...profile, permanent_postal_code: e.target.value })}
                        className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                      />
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Permanent Country</label>
                      <input
                        type="text"
                        placeholder="e.g. India"
                        value={profile?.permanent_country || ''}
                        onChange={(e) => setProfile({ ...profile, permanent_country: e.target.value })}
                        className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* 2. WORK AUTH & PAY */}
        {activeTab === 'work_auth' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-5">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <DollarSign className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Work Authorization & Compensation</h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Visa / Citizenship Status *</label>
                  <select
                    value={profile?.work_authorization?.visa_status || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      work_authorization: { ...profile.work_authorization, visa_status: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select visa / citizenship status</option>
                    <option value="Citizen / Permanent Resident">Citizen / Permanent Resident (India / Local)</option>
                    <option value="F-1 OPT / STEM OPT">F-1 Student Visa (OPT / STEM OPT)</option>
                    <option value="H-1B Visa">H-1B Specialty Occupation</option>
                    <option value="EU Blue Card">EU Blue Card</option>
                    <option value="Other / Not Applicable">Other / Not Applicable</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Notice Period *</label>
                  <select
                    value={profile?.work_authorization?.notice_period_days ?? ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      work_authorization: {
                        ...profile.work_authorization,
                        notice_period_days: e.target.value === '' ? null : parseInt(e.target.value, 10)
                      }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select notice period</option>
                    <option value={0}>Immediate Joiner (0 days)</option>
                    <option value={15}>15 Days or less</option>
                    <option value={30}>1 Month (30 Days)</option>
                    <option value={60}>2 Months (60 Days)</option>
                    <option value={90}>3 Months (90 Days)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Current Annual CTC</label>
                  <input
                    type="text"
                    placeholder="e.g. ₹12,00,000 or 12 LPA"
                    value={profile?.work_authorization?.current_ctc || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      work_authorization: { ...profile.work_authorization, current_ctc: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Expected Annual CTC *</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. ₹18,00,000 or 18 LPA"
                    value={profile?.work_authorization?.expected_ctc || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      work_authorization: { ...profile.work_authorization, expected_ctc: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 font-bold text-emerald-800"
                  />
                </div>

                <div className="sm:col-span-2 flex items-center gap-6 pt-1">
                  <label className="flex items-center gap-2 text-xs font-medium text-gray-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={profile?.work_authorization?.requires_sponsorship || false}
                      onChange={(e) => setProfile({
                        ...profile,
                        work_authorization: { ...profile.work_authorization, requires_sponsorship: e.target.checked }
                      })}
                      className="rounded text-[#05603a]"
                    />
                    <span>Will require Visa Sponsorship now or in future</span>
                  </label>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 3. WORK EXPERIENCE */}
        {activeTab === 'experience' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Briefcase className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Work Experience & Internships</h2>
                </div>
              </div>

              {/* Fresher Mode Toggle */}
              <div
                className={`p-4 rounded-xl flex items-center justify-between border transition-all ${
                  profile?.is_fresher
                    ? 'bg-emerald-50/70 border-emerald-300 ring-1 ring-emerald-200'
                    : 'bg-gray-50/80 border-gray-200/70'
                }`}
              >
                <div className="space-y-0.5 pr-4">
                  <span className="text-xs font-bold text-gray-900 block">
                    I am a fresher / entry-level candidate
                  </span>
                  <span className="text-[11px] text-gray-500 block">
                    No corporate experience required. You can leave work experience blank or add optional internships.
                  </span>
                </div>
                <label className="relative inline-flex items-center cursor-pointer shrink-0">
                  <input
                    type="checkbox"
                    checked={Boolean(profile?.is_fresher)}
                    onChange={(e) => {
                      const isChecked = e.target.checked;
                      setProfile({
                        ...profile,
                        is_fresher: isChecked
                      });
                    }}
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-gray-200 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#05603a]"></div>
                </label>
              </div>

              {profile?.is_fresher && (
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-[#05603a] flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>Fresher Mode Active: Prior experience is not required. Save profile to confirm.</span>
                  </div>
                  {(profile?.experience || []).length > 0 && (
                    <button
                      type="button"
                      onClick={() => setProfile({ ...profile, experience: [] })}
                      className="text-[11px] font-bold text-red-600 hover:text-red-700 underline cursor-pointer text-left sm:text-right shrink-0"
                    >
                      Clear Experience Entries
                    </button>
                  )}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const currentExp = profile?.experience || [];
                    setProfile({
                      ...profile,
                      experience: [
                        ...currentExp,
                        {
                          company: '',
                          role: '',
                          employment_type: '',
                          location: '',
                          start_date: '',
                          end_date: '',
                          description: ''
                        }
                      ]
                    });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-[#05603a] text-xs font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Experience</span>
                </button>
              </div>

              {profile?.is_fresher && (profile?.experience || []).length === 0 && (
                <div className="text-center py-8 px-4 bg-gray-50/50 rounded-xl border border-dashed border-gray-200">
                  <Briefcase className="w-8 h-8 text-emerald-600/50 mx-auto mb-2" />
                  <p className="text-xs font-bold text-gray-700">No Corporate Experience Needed</p>
                  <p className="text-[11px] text-gray-500 mt-1 max-w-sm mx-auto">
                    As an entry-level candidate, you don't need to add experience. Any campus projects, leadership roles, or internships can be added if desired.
                  </p>
                </div>
              )}

              <div className="space-y-4">
                {(profile?.experience || []).map((exp, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-gray-50/80 border border-gray-200/80 space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-200/60 pb-2">
                      <span className="text-xs font-bold text-gray-700">#{idx + 1} {exp.role || 'Role'} at {exp.company || 'Company'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = profile.experience.filter((_, i) => i !== idx);
                          setProfile({ ...profile, experience: updated });
                        }}
                        className="text-xs text-red-600 hover:text-red-800 font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Company {profile?.is_fresher ? '(Optional)' : '*'}
                        </label>
                        <input
                          type="text"
                          required={!profile?.is_fresher}
                          placeholder="e.g. Google"
                          value={exp.company || ''}
                          onChange={(e) => {
                            const updated = [...profile.experience];
                            updated[idx].company = e.target.value;
                            setProfile({ ...profile, experience: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                          Job Title {profile?.is_fresher ? '(Optional)' : '*'}
                        </label>
                        <input
                          type="text"
                          required={!profile?.is_fresher}
                          placeholder="Software Engineer"
                          value={exp.role || ''}
                          onChange={(e) => {
                            const updated = [...profile.experience];
                            updated[idx].role = e.target.value;
                            setProfile({ ...profile, experience: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Employment Type</label>
                        <select
                          value={exp.employment_type || 'Full-time'}
                          onChange={(e) => {
                            const updated = [...profile.experience];
                            updated[idx].employment_type = e.target.value;
                            setProfile({ ...profile, experience: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        >
                          <option value="Full-time">Full-time</option>
                          <option value="Internship">Internship</option>
                          <option value="Contract">Contract</option>
                        </select>
                      </div>

                      <div className="sm:col-span-3">
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Description / Key Responsibilities</label>
                        <textarea
                          rows={2}
                          placeholder="Describe responsibilities and impact..."
                          value={exp.description || ''}
                          onChange={(e) => {
                            const updated = [...profile.experience];
                            updated[idx].description = e.target.value;
                            setProfile({ ...profile, experience: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 4. PROJECTS SECTION */}
        {activeTab === 'projects' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Layers className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Key Technical Projects</h2>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const currentProj = profile?.projects || [];
                    setProfile({
                      ...profile,
                      projects: [
                        ...currentProj,
                        {
                          title: '',
                          description: '',
                          technologies: [],
                          github_url: '',
                          live_url: ''
                        }
                      ]
                    });
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-50 text-[#05603a] text-xs font-bold hover:bg-emerald-100 transition-colors"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Project</span>
                </button>
              </div>

              <div className="space-y-4">
                {(profile?.projects || []).map((proj, idx) => (
                  <div key={idx} className="p-4 rounded-xl bg-gray-50/80 border border-gray-200/80 space-y-3">
                    <div className="flex items-center justify-between border-b border-gray-200/60 pb-2">
                      <span className="text-xs font-bold text-gray-800">#{idx + 1} {proj.title || 'Untitled Project'}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const updated = profile.projects.filter((_, i) => i !== idx);
                          setProfile({ ...profile, projects: updated });
                        }}
                        className="text-xs text-red-600 hover:text-red-800 font-semibold cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Project Title *</label>
                        <input
                          type="text"
                          required
                          placeholder="e.g. Distributed Task Scheduler"
                          value={proj.title || ''}
                          onChange={(e) => {
                            const updated = [...profile.projects];
                            updated[idx].title = e.target.value;
                            setProfile({ ...profile, projects: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Tech Stack (comma separated)</label>
                        <input
                          type="text"
                          placeholder="e.g. Python, FastAPI, Docker, Redis"
                          value={Array.isArray(proj.technologies) ? proj.technologies.join(', ') : (proj.technologies || '')}
                          onChange={(e) => {
                            const updated = [...profile.projects];
                            updated[idx].technologies = e.target.value.split(',').map((s) => s.trim()).filter(Boolean);
                            setProfile({ ...profile, projects: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">GitHub / Code Repo URL</label>
                        <input
                          type="url"
                          placeholder="https://github.com/username/project"
                          value={proj.github_url || ''}
                          onChange={(e) => {
                            const updated = [...profile.projects];
                            updated[idx].github_url = e.target.value;
                            setProfile({ ...profile, projects: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Live Demo / Deployed Link</label>
                        <input
                          type="url"
                          placeholder="https://project-demo.com"
                          value={proj.live_url || ''}
                          onChange={(e) => {
                            const updated = [...profile.projects];
                            updated[idx].live_url = e.target.value;
                            setProfile({ ...profile, projects: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[11px] font-semibold text-gray-600 mb-1">Project Description & Highlights *</label>
                        <textarea
                          rows={2}
                          required
                          placeholder="Explain what the project does, key technical architecture, and impact..."
                          value={proj.description || ''}
                          onChange={(e) => {
                            const updated = [...profile.projects];
                            updated[idx].description = e.target.value;
                            setProfile({ ...profile, projects: updated });
                          }}
                          className="w-full text-xs bg-white p-2 rounded-lg border border-gray-200"
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* 5. EDUCATION & GAPS (Single-selected qualification, clean empty defaults) */}
        {activeTab === 'education' && (
          <EducationSection profile={profile} setProfile={setProfile} />
        )}

        {/* 6. SKILLS & LANGUAGES */}
        {activeTab === 'skills' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Code className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Technical Skills & Languages</h2>
                </div>
              </div>

              {/* Add Skill */}
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Add skill (e.g. Docker, TypeScript, AWS)..."
                  value={newSkill.name}
                  onChange={(e) => setNewSkill({ ...newSkill, name: e.target.value })}
                  className="flex-1 text-xs bg-gray-50 p-2 rounded-lg border border-gray-200"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newSkill.name.trim()) return;
                    setProfile({
                      ...profile,
                      skills: [...(profile.skills || []), { ...newSkill }]
                    });
                    setNewSkill({ name: '', category: 'Technical', level: 'Intermediate' });
                  }}
                  className="px-3.5 py-2 bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  Add
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {(profile?.skills || []).map((sk, idx) => (
                  <span
                    key={idx}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-[#05603a] text-xs font-bold border border-emerald-200"
                  >
                    <span>{sk.name}</span>
                    <button
                      type="button"
                      onClick={() => {
                        const updated = profile.skills.filter((_, i) => i !== idx);
                        setProfile({ ...profile, skills: updated });
                      }}
                      className="text-emerald-700 hover:text-red-600 font-bold ml-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  </span>
                ))}
              </div>
            </div>

            {/* Preferred Languages Card */}
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-2.5">
                  <Languages className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Preferred Languages</h2>
                </div>
                {profile?.preferred_language && (
                  <span className="px-2.5 py-0.5 rounded-full bg-emerald-50 text-[#05603a] border border-emerald-200 text-[11px] font-bold">
                    Preferred: {profile.preferred_language}
                  </span>
                )}
              </div>

              {/* Preferred Language Selector */}
              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">Primary Preferred Language</label>
                <select
                  value={profile?.preferred_language || ''}
                  onChange={(e) => setProfile({ ...profile, preferred_language: e.target.value })}
                  className="w-full sm:w-72 text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                >
                  <option value="">Select preferred language</option>
                  {Array.from(
                    new Set([
                      ...(profile?.languages || []).map((l) => (typeof l === 'string' ? l : l?.name)).filter(Boolean),
                      'English',
                      'Hindi',
                      ...(profile?.preferred_language ? [profile.preferred_language] : []),
                    ])
                  ).map((langName) => (
                    <option key={langName} value={langName}>{langName}</option>
                  ))}
                </select>
              </div>

              {/* Add Language Row */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <input
                  type="text"
                  placeholder="Add language (e.g. English, Hindi, Spanish, German)..."
                  value={newLanguage.name}
                  onChange={(e) => setNewLanguage({ ...newLanguage, name: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      const clean = newLanguage.name.trim();
                      if (!clean) return;
                      const exists = (profile?.languages || []).some((l) => (l?.name || '').toLowerCase() === clean.toLowerCase());
                      if (exists) return;
                      setProfile({
                        ...profile,
                        languages: [...(profile.languages || []), { name: clean, proficiency: newLanguage.proficiency }],
                        preferred_language: profile?.preferred_language || clean,
                      });
                      setNewLanguage({ name: '', proficiency: 'Fluent' });
                    }
                  }}
                  className="flex-1 text-xs bg-gray-50 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                />
                <select
                  value={newLanguage.proficiency}
                  onChange={(e) => setNewLanguage({ ...newLanguage, proficiency: e.target.value })}
                  className="sm:w-36 text-xs bg-gray-50 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                >
                  <option value="Native">Native</option>
                  <option value="Fluent">Fluent</option>
                  <option value="Professional">Professional</option>
                  <option value="Intermediate">Intermediate</option>
                  <option value="Basic">Basic</option>
                </select>
                <button
                  type="button"
                  onClick={() => {
                    const clean = newLanguage.name.trim();
                    if (!clean) return;
                    const exists = (profile?.languages || []).some((l) => (l?.name || '').toLowerCase() === clean.toLowerCase());
                    if (exists) return;
                    setProfile({
                      ...profile,
                      languages: [...(profile.languages || []), { name: clean, proficiency: newLanguage.proficiency }],
                      preferred_language: profile?.preferred_language || clean,
                    });
                    setNewLanguage({ name: '', proficiency: 'Fluent' });
                  }}
                  className="inline-flex items-center justify-center gap-1 px-4 py-2.5 bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold rounded-lg cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>

              {/* Saved Language Pills */}
              <div className="flex flex-wrap gap-2 pt-1">
                {(profile?.languages || []).length === 0 ? (
                  <p className="text-xs text-gray-400 italic">No languages added yet.</p>
                ) : (
                  (profile?.languages || []).map((lang, idx) => {
                    const langName = typeof lang === 'string' ? lang : lang?.name;
                    const prof = typeof lang === 'string' ? '' : lang?.proficiency;
                    const isPreferred = profile?.preferred_language && profile.preferred_language.toLowerCase() === (langName || '').toLowerCase();
                    return (
                      <span
                        key={`${langName}-${idx}`}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                          isPreferred
                            ? 'bg-[#05603a] text-white border-[#05603a]'
                            : 'bg-emerald-50 text-[#05603a] border-emerald-200'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setProfile({ ...profile, preferred_language: langName })}
                          title={isPreferred ? 'Primary preferred language' : 'Click to set as preferred language'}
                          className="cursor-pointer"
                        >
                          <span>{langName}</span>
                          {prof && <span className={`ml-1 font-normal ${isPreferred ? 'text-emerald-100' : 'text-emerald-700/80'}`}>• {prof}</span>}
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const updated = profile.languages.filter((_, i) => i !== idx);
                            setProfile({
                              ...profile,
                              languages: updated,
                              preferred_language: isPreferred ? (updated[0]?.name || '') : profile.preferred_language,
                            });
                          }}
                          className={`font-bold ml-1 cursor-pointer ${isPreferred ? 'text-emerald-100 hover:text-white' : 'text-emerald-700 hover:text-red-600'}`}
                          title="Remove language"
                        >
                          ✕
                        </button>
                      </span>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        )}

        {/* 7. LINKS & PORTFOLIOS */}
        {activeTab === 'portfolios' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Globe className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Links & Online Footprint</h2>
                </div>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">LinkedIn Profile *</label>
                  <input
                    type="url"
                    required
                    placeholder="https://linkedin.com/in/username"
                    value={profile?.linkedin_url || ''}
                    onChange={(e) => setProfile({ ...profile, linkedin_url: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">GitHub Profile *</label>
                  <input
                    type="url"
                    required
                    placeholder="https://github.com/username"
                    value={profile?.github_url || ''}
                    onChange={(e) => setProfile({ ...profile, github_url: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Portfolio / Website</label>
                  <input
                    type="url"
                    placeholder="https://yourname.dev"
                    value={profile?.portfolio_url || ''}
                    onChange={(e) => setProfile({ ...profile, portfolio_url: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">LeetCode / Coding Profile</label>
                  <input
                    type="url"
                    placeholder="https://leetcode.com/username"
                    value={profile?.leetcode_url || ''}
                    onChange={(e) => setProfile({ ...profile, leetcode_url: e.target.value })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200 focus:bg-white focus:outline-none focus:border-[#05603a]"
                  />
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 8. EEO & DISCLOSURES */}
        {activeTab === 'eeo' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">Equal Opportunity Disclosures (EEO)</h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Veteran Status</label>
                  <select
                    value={profile?.eeo_disclosures?.veteran_status || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      eeo_disclosures: { ...profile.eeo_disclosures, veteran_status: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select veteran status</option>
                    <option value="I am not a protected veteran">I am not a protected veteran</option>
                    <option value="I identify as a protected veteran">I identify as a protected veteran</option>
                    <option value="I choose not to disclose">I choose not to disclose</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Disability Status</label>
                  <select
                    value={profile?.eeo_disclosures?.disability_status || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      eeo_disclosures: { ...profile.eeo_disclosures, disability_status: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select disability status</option>
                    <option value="No, I do not have a disability">No, I do not have a disability</option>
                    <option value="Yes, I have a disability">Yes, I have a disability</option>
                    <option value="I choose not to answer">I choose not to answer</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Ethnicity / Race</label>
                  <select
                    value={profile?.eeo_disclosures?.ethnicity || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      eeo_disclosures: { ...profile.eeo_disclosures, ethnicity: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select ethnicity / race</option>
                    <option value="Asian">Asian (including Indian subcontinent)</option>
                    <option value="White">White</option>
                    <option value="Black or African American">Black or African American</option>
                    <option value="Decline to self-identify">Decline to self-identify</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 9. AI POLICIES */}
        {activeTab === 'policies' && (
          <div className="space-y-5">
            <div className="bg-white p-6 rounded-2xl border border-gray-100 shadow-2xs space-y-4">
              <div className="border-b border-gray-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <Sparkles className="w-4 h-4 text-[#05603a]" />
                  <h2 className="text-sm font-bold text-gray-900">AI Safety & Approval Policies</h2>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Workflow Mode</label>
                  <select
                    value={profile?.automation_policy?.application_mode || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      automation_policy: { ...profile.automation_policy, application_mode: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select workflow mode</option>
                    <option value="APPROVAL_MODE">Manual Approval Mode (Pause for review)</option>
                    <option value="AUTOMATIC_MODE">Automatic Mode (Submit automatically)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-gray-700 mb-1">Salary Disclosure Policy</label>
                  <select
                    value={profile?.automation_policy?.salary_policy || ''}
                    onChange={(e) => setProfile({
                      ...profile,
                      automation_policy: { ...profile.automation_policy, salary_policy: e.target.value }
                    })}
                    className="w-full text-xs bg-gray-50/70 p-2.5 rounded-lg border border-gray-200"
                  >
                    <option value="">Select salary policy</option>
                    <option value="ASK_USER">Ask User (Never disclose automatically)</option>
                    <option value="ALLOW">Allow (Use expected CTC from profile)</option>
                    <option value="BLOCK">Block (Leave blank / Negotiable)</option>
                  </select>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Footer Navigation */}
        <div className="flex items-center justify-between pt-2">
          {activeTab !== 'personal' ? (
            <button
              type="button"
              onClick={() => {
                const currIdx = TABS.findIndex((t) => t.id === activeTab);
                if (currIdx > 0) setActiveTab(TABS[currIdx - 1].id);
              }}
              className="px-4 py-2 text-xs font-semibold text-gray-600 hover:text-gray-900 cursor-pointer"
            >
              ← Previous Section
            </button>
          ) : <div />}

          <div className="flex items-center gap-2">
            {activeTab !== 'policies' && (
              <button
                type="button"
                onClick={() => {
                  const currIdx = TABS.findIndex((t) => t.id === activeTab);
                  if (currIdx < TABS.length - 1) setActiveTab(TABS[currIdx + 1].id);
                }}
                className="px-4 py-2 text-xs font-bold text-[#05603a] hover:bg-emerald-50 rounded-lg cursor-pointer"
              >
                Next Section →
              </button>
            )}

            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 rounded-xl bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Save Profile'}
            </button>
            </div>
          </div>
        </form>
        </div>
      </div>
    </div>
  );
}
