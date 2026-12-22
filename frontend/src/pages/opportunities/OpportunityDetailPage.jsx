import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import {
  ArrowLeft,
  Calendar,
  Check,
  AlertCircle,
  FileText,
  ExternalLink,
  Sparkles,
  ArrowRight,
  Clock,
  Download,
  Eye,
  Trophy,
  XCircle,
  FileCheck,
  MapPin,
  Mail,
  ShieldCheck,
  Briefcase,
  CheckCircle2,
} from 'lucide-react';
import { opportunityService } from '../../services/opportunity.service';
import { applicationService } from '../../services/application.service';
import api from '../../services/api';
import JdPdfModal from '../../components/opportunities/JdPdfModal';
import CareerGroundTruthAutofill from '../../components/opportunities/CareerGroundTruthAutofill';
import FormAutofillModal from '../../components/opportunities/FormAutofillModal';
import {
  getTimeLeftInfo,
  useLiveNow,
  formatShortEmailDate,
  formatDeadlineLabel,
  getExactMailUrl,
} from '../../utils/timeLeft';

// Maps backend application/opportunity status to hiring stage progression index
const STAGE_RANK = {
  DETECTED: 0,
  ANALYZING_FORM: 0,
  READY_FOR_REVIEW: 0,
  AUTO_READY: 0,
  ACTION_REQUIRED: 0,
  SUBMITTED: 1,
  APPLIED: 1,
  UNDER_REVIEW: 1,
  SHORTLISTED: 2,
  ASSESSMENT: 3,
  ADMIT_CARD: 3,
  INTERVIEW: 4,
  OFFER: 5,
  REJECTED: -1,
};

function resolveEffectiveStatus(opportunity, application) {
  const appStatus = String(application?.status || '').toUpperCase();
  const oppStatus = String(opportunity?.status || '').toUpperCase();
  if (appStatus && appStatus in STAGE_RANK) return appStatus;
  if (oppStatus && oppStatus in STAGE_RANK) return oppStatus;
  return 'DETECTED';
}

function mapTimelineEventToStage(ev, idx, totalCount, effectiveStatus, opportunity, application) {
  const tag = String(ev?.status_tag || '').toUpperCase();
  const title = ev?.title || 'Update Received';
  const description = ev?.description || null;
  const tsFormatted = ev?.timestamp ? formatShortEmailDate(ev.timestamp) : null;
  const isLast = idx === totalCount - 1;
  const isOffer = tag === 'OFFER';
  const isRejected = tag === 'REJECTED';

  const admitDetails = application?.admit_card_details || null;
  const assessDetails = application?.assessment_details || null;
  const intDetails = application?.interview_details || null;

  // Determine real action link strictly from matching stage metadata (never cross-contaminate stages)
  let actionUrl = null;
  let actionLabel = null;
  if (tag === 'ADMIT_CARD') {
    actionUrl = admitDetails?.test_url || (effectiveStatus === 'ADMIT_CARD' ? application?.application_url : null);
    actionLabel = 'Open Admit Card / Test';
  } else if (tag === 'ASSESSMENT') {
    actionUrl = assessDetails?.test_url || (effectiveStatus === 'ASSESSMENT' ? application?.application_url : null);
    actionLabel = 'Launch Assessment';
  } else if (tag === 'INTERVIEW') {
    actionUrl = intDetails?.meeting_url || (effectiveStatus === 'INTERVIEW' ? application?.application_url || application?.google_form_url : null);
    actionLabel = 'Join / View Interview Link';
  }

  // Decide node visual state honestly
  const awaitingUserAction = isLast && ['READY_FOR_REVIEW', 'AUTO_READY', 'ACTION_REQUIRED'].includes(tag);
  const interviewUpcoming = isLast && tag === 'INTERVIEW' && !application?.is_attended;
  const assessmentPending = isLast && ['ASSESSMENT', 'ADMIT_CARD'].includes(tag);

  let state = 'completed';
  if (isRejected) state = 'rejected';
  else if (isOffer) state = 'completed';
  else if (awaitingUserAction || interviewUpcoming || assessmentPending) state = 'active';
  else state = 'completed';

  // Friendly concise titles per real stage tag
  let displayTitle = title;
  if (tag === 'DETECTED') displayTitle = 'Opportunity Detected';
  else if (tag === 'FORM_AUTO_FILLED') displayTitle = 'Form Analyzed & Pre-filled';
  else if (tag === 'READY_FOR_REVIEW') displayTitle = 'Application Ready for Review';
  else if (tag === 'AUTO_READY') displayTitle = 'Auto-Submit Scheduled';
  else if (tag === 'SUBMITTED' || tag === 'APPLIED') displayTitle = 'Application Submitted';
  else if (tag === 'UNDER_REVIEW') displayTitle = 'Under Review';
  else if (tag === 'SHORTLISTED') displayTitle = 'Shortlisted';

  return {
    id: ev?.provider_message_id || `${tag}_${idx}_${ev?.timestamp || ''}`,
    tag,
    title: displayTitle,
    state,
    isOffer,
    isRejected,
    subtitle: tsFormatted || (tag === 'DETECTED' ? 'From Gmail inbox' : null),
    description,
    actionUrl,
    actionLabel,
    showAcceptAction: isLast && (tag === 'READY_FOR_REVIEW' || tag === 'AUTO_READY'),
  };
}

function buildWorkflowStages(opportunity, application) {
  const status = resolveEffectiveStatus(opportunity, application);
  const rawTimeline = Array.isArray(application?.timeline) ? application.timeline : [];
  const isRejected = status === 'REJECTED';
  const isOffer = status === 'OFFER';

  // Deduplicate exact duplicate events and keep chronological order (oldest -> newest)
  const seen = new Set();
  const ordered = [];
  for (const ev of rawTimeline) {
    const key = ev?.provider_message_id
      ? `msg_${ev.provider_message_id}`
      : `${ev?.status_tag || ''}_${ev?.title || ''}_${ev?.timestamp || ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    ordered.push(ev);
  }
  ordered.sort((a, b) => {
    const tA = new Date(a?.timestamp || 0).getTime();
    const tB = new Date(b?.timestamp || 0).getTime();
    if (isNaN(tA) || isNaN(tB) || tA === tB) return 0;
    return tA - tB;
  });

  // If no application timeline exists yet, show ONLY the real initial detection step
  if (ordered.length === 0) {
    const detectedTs = opportunity?.email_received_at || opportunity?.email_timestamp || null;
    return {
      stages: [
        {
          id: 'initial_detected',
          tag: status,
          title:
            status === 'SUBMITTED' || status === 'APPLIED'
              ? 'Application Submitted'
              : status === 'READY_FOR_REVIEW'
              ? 'Application Ready for Review'
              : status === 'AUTO_READY'
              ? 'Auto-Submit Scheduled'
              : 'Opportunity Detected',
          state: ['SUBMITTED', 'APPLIED', 'OFFER'].includes(status)
            ? 'completed'
            : isRejected
            ? 'rejected'
            : 'active',
          isOffer,
          isRejected,
          subtitle: detectedTs ? formatShortEmailDate(detectedTs) : 'Synced from Gmail inbox',
          description:
            status === 'READY_FOR_REVIEW'
              ? 'Review your form details and click Accept & Submit when ready.'
              : null,
          showAcceptAction: status === 'READY_FOR_REVIEW' || status === 'AUTO_READY',
        },
      ],
      status,
      isRejected,
      isFinal: isOffer || isRejected,
    };
  }

  const stages = ordered.map((ev, idx) =>
    mapTimelineEventToStage(ev, idx, ordered.length, status, opportunity, application)
  );

  return {
    stages,
    status,
    isRejected,
    isFinal: isOffer || isRejected,
  };
}

function getStatusBannerConfig(status, opportunity, application) {
  switch (status) {
    case 'OFFER':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: Trophy,
        text: 'Congratulations! Offer received for this opportunity.',
      };
    case 'INTERVIEW':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: FileCheck,
        text: application?.is_attended
          ? `Interview round completed (${application?.round_name || 'Technical Round'})`
          : `Interview scheduled — ${application?.round_name || 'Technical / HR Round'}`,
      };
    case 'ADMIT_CARD':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: FileCheck,
        text: 'Admit Card / Hall Ticket issued — check Hiring Workflow below.',
      };
    case 'ASSESSMENT':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: FileCheck,
        text: 'Online assessment link received — ready to take test.',
      };
    case 'SHORTLISTED':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: CheckCircle2,
        text: 'You have been shortlisted for the next stage.',
      };
    case 'SUBMITTED':
    case 'APPLIED':
    case 'UNDER_REVIEW':
      return {
        tone: 'bg-emerald-50 border-emerald-200 text-emerald-900',
        icon: FileCheck,
        text: 'Your application has been submitted and is being tracked live.',
      };
    case 'READY_FOR_REVIEW':
      return {
        tone: 'bg-emerald-50/80 border-emerald-200 text-emerald-900',
        icon: FileText,
        text: 'Pre-filled form is ready for your review & submission.',
      };
    case 'AUTO_READY':
      return {
        tone: 'bg-amber-50 border-amber-200 text-amber-900',
        icon: Clock,
        text: 'Auto-Submit scheduled — will submit automatically before deadline.',
      };
    case 'REJECTED':
      return {
        tone: 'bg-red-50 border-red-200 text-red-900',
        icon: XCircle,
        text: 'This application process has concluded.',
      };
    default:
      return {
        tone: 'bg-emerald-50/70 border-emerald-200 text-emerald-900',
        icon: FileText,
        text: `Opportunity detected from ${opportunity?.connected_account || 'your connected inbox'}.`,
      };
  }
}

export default function OpportunityDetailPage() {
  const { id } = useParams();
  const nowMs = useLiveNow(1000);
  const [opportunity, setOpportunity] = useState(null);
  const [application, setApplication] = useState(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('workflow');
  const [showJdModal, setShowJdModal] = useState(false);
  const [showAutofillModal, setShowAutofillModal] = useState(false);
  const [userProfile, setUserProfile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const oppData = await opportunityService.get(id);
      setOpportunity(oppData);
      if (oppData?.application_id) {
        try {
          const appData = await applicationService.get(oppData.application_id);
          setApplication(appData);
        } catch {
          setApplication(null);
        }
      } else {
        setApplication(null);
      }
    } catch (err) {
      console.error('Failed to load opportunity:', err);
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    loadData(true);

    const fetchProfile = async () => {
      try {
        const res = await api.get('/career-profile');
        setUserProfile(res.data);
      } catch (err) {
        console.warn('Could not load user career profile for form autofill:', err);
      }
    };
    fetchProfile();

    // Live refresh when background Gmail sync updates pipeline (admit card / assessment / interview / offer)
    const onUpdated = () => loadData(false);
    window.addEventListener('applyzen-opportunities-updated', onUpdated);
    const interval = setInterval(() => loadData(false), 10000);
    return () => {
      window.removeEventListener('applyzen-opportunities-updated', onUpdated);
      clearInterval(interval);
    };
  }, [loadData]);

  const handleAcceptOpportunity = async () => {
    setSubmitting(true);
    try {
      await api.post(`/opportunities/${id}/accept`);
      window.dispatchEvent(new CustomEvent('applyzen-opportunities-updated'));
      await loadData(false);
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to submit application.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDownloadJd = () => {
    if (!opportunity) return;
    const fileName = opportunity.jd_attachment_filename || `${opportunity.company}_Job_Description.txt`;
    const content = [
      `${opportunity.company} — ${opportunity.role}`,
      `Location: ${opportunity.location || 'Not specified'}`,
      `Compensation: ${opportunity.stipend || opportunity.salary || 'Not specified'}`,
      `Deadline: ${formatDeadlineLabel(opportunity.deadline_raw, opportunity.deadline)}`,
      '',
      opportunity.job_description || '',
    ].join('\n');
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName.replace(/\.pdf$/i, '.txt');
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="text-center py-24 text-gray-400">
        <Sparkles className="w-8 h-8 animate-spin mx-auto text-[#05603a] mb-3" />
        <p className="text-sm font-medium text-gray-600">Loading opportunity details...</p>
      </div>
    );
  }

  if (!opportunity) {
    return (
      <div className="p-12 text-center bg-white rounded-2xl border border-gray-100 max-w-lg mx-auto shadow-xs">
        <AlertCircle className="w-10 h-10 text-amber-500 mx-auto mb-3" />
        <h3 className="text-base font-bold text-gray-900">Opportunity Not Found</h3>
        <p className="text-xs text-gray-500 mt-1">This opportunity record may have been removed or belongs to another Gmail account.</p>
        <Link to="/opportunities" className="text-[#05603a] font-bold text-xs mt-4 inline-flex items-center gap-1 hover:underline">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to Opportunities
        </Link>
      </div>
    );
  }

  const formUrl =
    opportunity.prefilled_url ||
    opportunity.google_form_url ||
    (opportunity.application_url && opportunity.application_url.includes('forms') ? opportunity.application_url : null);
  const jdFileName = opportunity.jd_attachment_filename || `${opportunity.company}_Job_Description.pdf`;
  const arrivalFormatted = formatShortEmailDate(opportunity.email_received_at || opportunity.email_timestamp) || 'Not available';
  const deadlineFormatted = formatDeadlineLabel(opportunity.deadline_raw, opportunity.deadline);
  const timeLeft = getTimeLeftInfo(opportunity.deadline, nowMs, opportunity.deadline_raw);
  const compensation = opportunity.stipend || opportunity.salary || null;

  const { stages, status: effectiveStatus, isFinal } = buildWorkflowStages(opportunity, application);
  const banner = getStatusBannerConfig(effectiveStatus, opportunity, application);
  const BannerIcon = banner.icon;
  const completedCount = stages.filter((s) => s.state === 'completed').length;

  const tabs = [
    { id: 'description', label: 'Job Description' },
    { id: 'workflow', label: 'Hiring Workflow' },
    { id: 'eligibility', label: 'Eligibility Criteria' },
    { id: 'documents', label: 'Documents and Form' },
    { id: 'additional', label: 'Additional Info' },
  ];

  return (
    <div className="max-w-5xl mx-auto pb-12 space-y-5">
      {/* Top Back Link */}
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <Link
          to="/opportunities"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-gray-900 transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Opportunities</span>
        </Link>

        <div className="flex items-center gap-2 flex-wrap">
          {!timeLeft.isMissing && (
            <span
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border tabular-nums ${
                timeLeft.isClosed
                  ? 'bg-red-50 text-red-700 border-red-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200'
              }`}
            >
              <Clock className="w-3 h-3 shrink-0" />
              <span>{timeLeft.label}</span>
            </span>
          )}
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full bg-emerald-50 text-[#05603a] border border-emerald-200">
            {opportunity.match_score || 88}% Match
          </span>
        </div>
      </div>

      {/* Main White Card Container (Superset-style clean detail layout) */}
      <div className="bg-white dark:bg-[#111827] rounded-2xl border border-gray-200/90 dark:border-gray-800 shadow-xs overflow-hidden">
        {/* 1. Header Block */}
        <div className="p-5 sm:p-7 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="flex items-start gap-4 min-w-0">
              <div className="w-14 h-14 rounded-full bg-white border border-gray-200 shadow-2xs flex items-center justify-center font-black text-[#05603a] text-xl shrink-0">
                {opportunity.company?.charAt(0)?.toUpperCase() || 'C'}
              </div>
              <div className="min-w-0 space-y-1">
                <h1 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight leading-snug">
                  {opportunity.role}
                </h1>
                <div className="flex items-center gap-2 flex-wrap text-sm">
                  <span className="font-semibold text-[#05603a] dark:text-emerald-400">
                    {opportunity.company}
                  </span>
                  <span className="text-gray-300">|</span>
                  <span className="text-gray-700 dark:text-gray-300 font-medium">
                    {opportunity.work_mode || 'Full Time'}
                  </span>
                  {compensation && (
                    <>
                      <span className="text-gray-300">|</span>
                      <span className="text-gray-700 dark:text-gray-300 font-medium">{compensation}</span>
                    </>
                  )}
                </div>
                <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 flex items-center gap-1.5 pt-0.5">
                  <MapPin className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span>{opportunity.location || 'Location not specified'}</span>
                </p>
              </div>
            </div>

            {/* Right Header Quick Actions */}
            <div className="flex items-center gap-2 shrink-0 flex-wrap">
              {formUrl && (
                <button
                  type="button"
                  onClick={() => {
                    window.open(formUrl, '_blank', 'noopener,noreferrer');
                    setShowAutofillModal(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#05603a] border border-emerald-200 text-xs font-semibold transition-colors cursor-pointer"
                >
                  <span>Open Form</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowJdModal(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold transition-colors cursor-pointer"
              >
                <Eye className="w-3.5 h-3.5" />
                <span>View JD</span>
              </button>
            </div>
          </div>

          {/* 2. Soft Green Status Banner (matches screenshot bar) */}
          <div className={`px-4 py-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${banner.tone}`}>
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-semibold">
              <BannerIcon className="w-4 h-4 shrink-0" />
              <span>{banner.text}</span>
            </div>

            <div className="flex items-center gap-3 shrink-0 flex-wrap">
              {(effectiveStatus === 'READY_FOR_REVIEW' || effectiveStatus === 'AUTO_READY') && (
                <button
                  type="button"
                  onClick={handleAcceptOpportunity}
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>{submitting ? 'Submitting...' : effectiveStatus === 'AUTO_READY' ? 'Submit Now' : 'Accept & Submit'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleDownloadJd}
                className="inline-flex items-center gap-1.5 text-xs font-bold hover:underline cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download</span>
              </button>
            </div>
          </div>
        </div>

        {/* 3. Horizontal Tabs Bar */}
        <div className="border-b border-gray-200 dark:border-gray-800 px-5 sm:px-7 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex items-center gap-6 sm:gap-8 min-w-max">
            {tabs.map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`py-3 text-xs sm:text-sm font-semibold border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                    isActive
                      ? 'border-[#05603a] text-[#05603a] dark:border-emerald-400 dark:text-emerald-400'
                      : 'border-transparent text-gray-500 hover:text-gray-800 dark:text-gray-400 dark:hover:text-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 4. Tab Content */}
        <div className="p-5 sm:p-8">
          {/* TAB: HIRING WORKFLOW (Green-Tick Vertical Stepper) */}
          {activeTab === 'workflow' && (
            <div className="space-y-6">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-xs text-gray-500">
                  Progress updates automatically as emails arrive in your connected Gmail inbox.
                </p>
                <span className="text-xs font-bold text-[#05603a] bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                  {stages.length} {stages.length === 1 ? 'stage' : 'stages'} recorded ({completedCount} done)
                </span>
              </div>

              {/* Vertical Stepper */}
              <div className="relative pl-1">
                {stages.map((stage, idx) => {
                  const isLast = idx === stages.length - 1;
                  const isCompleted = stage.state === 'completed';
                  const isActive = stage.state === 'active';
                  const isRejected = stage.state === 'rejected';
                  const isOffer = Boolean(stage.isOffer);

                  // Connector line color below this node
                  const nextState = !isLast ? stages[idx + 1].state : null;
                  const lineCompleted = isCompleted && (nextState === 'completed' || nextState === 'active');

                  return (
                    <div key={stage.id} className="relative flex gap-4 sm:gap-5">
                      {/* Left Column: Node + Vertical Line */}
                      <div className="flex flex-col items-center shrink-0">
                        {isOffer && isCompleted ? (
                          <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs z-10">
                            <Trophy className="w-4 h-4" />
                          </div>
                        ) : isOffer ? (
                          <div className="w-8 h-8 rounded-full bg-emerald-50 border-2 border-emerald-500 text-emerald-700 flex items-center justify-center z-10">
                            <Trophy className="w-4 h-4" />
                          </div>
                        ) : isCompleted ? (
                          <div className="w-8 h-8 rounded-full bg-emerald-600 text-white flex items-center justify-center shadow-xs z-10">
                            <Check className="w-4 h-4 stroke-[3]" />
                          </div>
                        ) : isRejected ? (
                          <div className="w-8 h-8 rounded-full bg-red-600 text-white flex items-center justify-center shadow-xs z-10">
                            <XCircle className="w-4 h-4" />
                          </div>
                        ) : isActive ? (
                          <div className="w-8 h-8 rounded-full bg-white border-2 border-emerald-600 flex items-center justify-center z-10 shadow-xs">
                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 animate-pulse" />
                          </div>
                        ) : (
                          <div className="w-8 h-8 rounded-full bg-gray-100 border-2 border-gray-300 flex items-center justify-center z-10">
                            <span className="w-2 h-2 rounded-full bg-gray-300" />
                          </div>
                        )}

                        {!isLast && (
                          <div
                            className={`w-0.5 flex-1 min-h-[44px] ${
                              lineCompleted ? 'bg-emerald-500' : 'bg-gray-200'
                            }`}
                          />
                        )}
                      </div>

                      {/* Right Column: Stage Info */}
                      <div className={`${isLast ? 'pb-1' : 'pb-7'} pt-0.5 min-w-0 flex-1`}>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4
                            className={`text-sm sm:text-base font-bold leading-tight ${
                              isOffer && isCompleted
                                ? 'text-emerald-700'
                                : isRejected
                                ? 'text-red-700'
                                : isCompleted || isActive
                                ? 'text-gray-900 dark:text-gray-100'
                                : 'text-gray-500'
                            }`}
                          >
                            {stage.title}
                          </h4>
                          {isCompleted && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                              Done
                            </span>
                          )}
                          {isActive && (
                            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                              Current
                            </span>
                          )}
                        </div>

                        {stage.subtitle && (
                          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
                            {stage.subtitle}
                          </p>
                        )}

                        {stage.description && (
                          <p className="text-xs text-gray-600 dark:text-gray-300 mt-1 leading-relaxed">
                            {stage.description}
                          </p>
                        )}

                        <div className="flex items-center gap-2 flex-wrap">
                          {stage.actionUrl && (
                            <a
                              href={stage.actionUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 mt-2 px-3 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-[#05603a] border border-emerald-200 text-xs font-semibold transition-colors"
                            >
                              <span>{stage.actionLabel}</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}

                          {stage.showAcceptAction && (
                            <button
                              type="button"
                              onClick={handleAcceptOpportunity}
                              disabled={submitting}
                              className="inline-flex items-center gap-1.5 mt-2 px-3 py-1.5 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-bold transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Check className="w-3.5 h-3.5" />
                              <span>{submitting ? 'Submitting...' : effectiveStatus === 'AUTO_READY' ? 'Submit Now' : 'Accept & Submit'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {!isFinal && (
                <div className="p-3 rounded-xl bg-gray-50 dark:bg-gray-900/50 border border-dashed border-gray-200 dark:border-gray-800 text-xs text-gray-500 dark:text-gray-400 flex items-center gap-2">
                  <Clock className="w-3.5 h-3.5 text-gray-400 shrink-0" />
                  <span>
                    Next step will appear here automatically as soon as a new update email arrives for <strong className="text-gray-700 dark:text-gray-200">{opportunity.company}</strong>.
                  </span>
                </div>
              )}

              {/* Pipeline Link + Real Email Updates Log */}
              {application?._id && (
                <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3 flex-wrap">
                  <span className="text-xs text-gray-500">
                    Tracked in Application Pipeline ({application.timeline?.length || 0} recorded events)
                  </span>
                  <Link
                    to={`/applications/${application._id}`}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[#05603a] hover:underline"
                  >
                    <span>Open Full Application Record</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}
            </div>
          )}

          {/* TAB: JOB DESCRIPTION */}
          {activeTab === 'description' && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Role</span>
                  <p className="font-bold text-gray-900">{opportunity.role}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Compensation</span>
                  <p className="font-bold text-emerald-800">{compensation || 'Not specified'}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Location</span>
                  <p className="font-bold text-gray-900">{opportunity.location || 'Not specified'}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100 space-y-1">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Deadline</span>
                  <p className="font-bold text-amber-900">{deadlineFormatted}</p>
                </div>
              </div>

              <div className="p-4 sm:p-5 rounded-xl bg-gray-50/70 border border-gray-200 text-xs sm:text-sm text-gray-800 leading-relaxed whitespace-pre-line">
                {opportunity.job_description || 'No detailed description extracted from this email.'}
              </div>

              {(opportunity.matching_skills?.length > 0 || opportunity.skills_required?.length > 0) && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-gray-400">Skills Mentioned</h4>
                  <div className="flex flex-wrap gap-1.5">
                    {(opportunity.matching_skills?.length ? opportunity.matching_skills : opportunity.skills_required).map((s, idx) => (
                      <span key={idx} className="text-xs px-2.5 py-1 bg-emerald-50 text-emerald-800 rounded-lg font-medium border border-emerald-100">
                        ✓ {s}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="p-4 rounded-xl bg-red-50/60 border border-red-200/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-red-600 text-white flex items-center justify-center font-black text-xs shrink-0">
                    PDF
                  </div>
                  <div>
                    <p className="text-xs font-bold text-gray-900">{jdFileName}</p>
                    <p className="text-[11px] text-gray-600">View formatted job description or download a copy</p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowJdModal(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <Eye className="w-3.5 h-3.5" />
                    <span>View JD</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadJd}
                    className="p-1.5 rounded-lg bg-white hover:bg-red-50 text-red-600 border border-red-200 cursor-pointer"
                    title="Download JD"
                  >
                    <Download className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* TAB: ELIGIBILITY CRITERIA */}
          {activeTab === 'eligibility' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-600" />
                <h3 className="text-sm sm:text-base font-bold text-gray-900">
                  {opportunity.eligibility_status || 'REVIEW_REQUIRED'}
                </h3>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Minimum CGPA</span>
                  <p className="font-bold text-gray-900 mt-0.5">{opportunity.cgpa_required ?? 'Not specified in email'}</p>
                </div>
                <div className="p-3.5 rounded-xl bg-gray-50 border border-gray-100">
                  <span className="text-gray-400 font-semibold uppercase text-[10px] block">Graduation Batch</span>
                  <p className="font-bold text-gray-900 mt-0.5">{opportunity.graduation_year_required ?? 'Not specified in email'}</p>
                </div>
              </div>

              {opportunity.eligibility_reasons?.length > 0 ? (
                <ul className="space-y-2 text-xs sm:text-sm text-gray-700 pt-2">
                  {opportunity.eligibility_reasons.map((reason, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-xs text-gray-500">No explicit eligibility restrictions were extracted from the email.</p>
              )}
            </div>
          )}

          {/* TAB: DOCUMENTS AND FORM */}
          {activeTab === 'documents' && (
            <div className="space-y-6">
              <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 flex items-center justify-between gap-3 flex-wrap">
                <div className="flex items-center gap-3 min-w-0">
                  <FileText className="w-5 h-5 text-[#05603a] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs sm:text-sm font-bold text-gray-900 truncate">
                      {opportunity.selected_resume_name || 'Career Profile Resume'}
                    </p>
                    <p className="text-[11px] text-gray-500">Matched resume for this opportunity</p>
                  </div>
                </div>
                <Link
                  to="/resumes"
                  className="text-xs font-bold text-[#05603a] hover:underline"
                >
                  Manage Resumes →
                </Link>
              </div>

              <CareerGroundTruthAutofill formUrl={formUrl} opportunity={opportunity} />
            </div>
          )}

          {/* TAB: ADDITIONAL INFO */}
          {activeTab === 'additional' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="p-4 rounded-xl bg-emerald-50/60 border border-emerald-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Mail Arrival Time</span>
                <span className="font-bold text-emerald-900 flex items-center gap-1.5 mt-1 text-sm">
                  <Clock className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>{arrivalFormatted}</span>
                </span>
              </div>

              <div className="p-4 rounded-xl bg-amber-50/60 border border-amber-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Registration Deadline</span>
                <span className="font-bold text-amber-950 flex items-center gap-1.5 mt-1 text-sm">
                  <Calendar className="w-4 h-4 text-amber-600 shrink-0" />
                  <span>{deadlineFormatted}</span>
                </span>
              </div>

              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Original Email</span>
                {opportunity.source_email ? (
                  <a
                    href={getExactMailUrl(opportunity)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-semibold text-[#05603a] hover:underline inline-flex items-center gap-1.5 mt-1 break-all"
                    title={`Open this exact email in ${opportunity.provider === 'outlook' ? 'Outlook' : 'Gmail'}`}
                  >
                    <Mail className="w-3.5 h-3.5 shrink-0" />
                    <span>{opportunity.source_email}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ) : (
                  <span className="font-semibold text-gray-800 block mt-1">Not available</span>
                )}
              </div>

              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Connected Mailbox</span>
                <span className="font-semibold text-gray-800 block mt-1 truncate">
                  {opportunity.connected_account || 'Not connected'}
                </span>
              </div>

              {opportunity.email_subject && (
                <div className="p-4 rounded-xl bg-gray-50 border border-gray-100 sm:col-span-2">
                  <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Email Subject</span>
                  <span className="font-semibold text-gray-800 block mt-1">
                    {opportunity.email_subject}
                  </span>
                </div>
              )}

              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">Employment Mode</span>
                <span className="font-semibold text-gray-800 inline-flex items-center gap-1.5 mt-1">
                  <Briefcase className="w-3.5 h-3.5 text-gray-400" />
                  <span>{opportunity.work_mode || 'Full Time'}</span>
                </span>
              </div>

              <div className="p-4 rounded-xl bg-gray-50 border border-gray-100">
                <span className="text-gray-400 block font-semibold text-[10px] uppercase tracking-wider">AI Match Score</span>
                <span className="font-bold text-[#05603a] block mt-1 text-sm">
                  {opportunity.match_score || 88}%
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* JD PDF Viewer Modal */}
      <JdPdfModal
        opportunity={opportunity}
        isOpen={showJdModal}
        onClose={() => setShowJdModal(false)}
        onOpenAutofill={() => {
          setShowJdModal(false);
          if (formUrl) {
            window.open(formUrl, '_blank', 'noopener,noreferrer');
          }
          setShowAutofillModal(true);
        }}
      />

      {/* Form Auto-fill Copilot Modal */}
      <FormAutofillModal
        isOpen={showAutofillModal}
        onClose={() => setShowAutofillModal(false)}
        opportunity={opportunity}
        userProfile={userProfile}
        onOpportunityUpdated={(_, patch) => {
          setOpportunity((prev) => (prev ? { ...prev, ...patch } : prev));
        }}
      />
    </div>
  );
}
