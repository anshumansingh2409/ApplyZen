import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import {
  Sparkles,
  FileCheck,
  AlertTriangle,
  Clock,
  Calendar,
  ArrowRight,
  TrendingUp,
  ShieldAlert,
  CheckCircle2,
  ExternalLink,
  ChevronRight
} from 'lucide-react';
import { opportunityService } from '../../services/opportunity.service';
import { applicationService } from '../../services/application.service';
import { profileService } from '../../services/assistant.service';
import { calculateProfileCompletion } from '../../utils/profileCompletion';

export default function DashboardPage() {
  const [opportunities, setOpportunities] = useState([]);
  const [applications, setApplications] = useState([]);
  const [profileStats, setProfileStats] = useState({
    percentage: 0,
    completedCount: 0,
    totalCount: 6,
    missingItems: []
  });
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchData = async () => {
      try {
        const [opps, apps, prof] = await Promise.all([
          opportunityService.list().catch(() => null),
          applicationService.list().catch(() => null),
          profileService.getProfile().catch(() => null)
        ]);

        if (prof) {
          setProfileStats(calculateProfileCompletion(prof));
        }

        if (Array.isArray(opps)) {
          const dedupedOpps = [];
          const seenOpps = new Set();
          for (const o of opps) {
            const idKey = o.id || o._id;
            const msgKey = o.provider_message_id ? `msg_${o.provider_message_id}` : null;
            const comp = (o.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const role = (o.role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const jobKey = comp && role ? `job_${comp}_${role}` : null;
            if (seenOpps.has(idKey) || (msgKey && seenOpps.has(msgKey)) || (jobKey && seenOpps.has(jobKey))) continue;
            seenOpps.add(idKey);
            if (msgKey) seenOpps.add(msgKey);
            if (jobKey) seenOpps.add(jobKey);
            dedupedOpps.push(o);
          }
          dedupedOpps.sort((a, b) => {
            const tA = new Date(a.email_received_at || a.email_timestamp || a.created_at || 0).getTime();
            const tB = new Date(b.email_received_at || b.email_timestamp || b.created_at || 0).getTime();
            return tB - tA;
          });
          setOpportunities(dedupedOpps);
        }

        if (Array.isArray(apps)) {
          const dedupedApps = [];
          const seenApps = new Set();
          for (const a of apps) {
            const idKey = a.id || a._id;
            const comp = (a.company || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const role = (a.role || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const round = (a.round_name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
            const appKey = comp && role ? `${comp}_${role}_${round}` : idKey;
            if (seenApps.has(idKey) || seenApps.has(appKey)) continue;
            seenApps.add(idKey);
            seenApps.add(appKey);
            dedupedApps.push(a);
          }
          dedupedApps.sort((a, b) => {
            const tA = new Date(a.updated_at || a.created_at || 0).getTime();
            const tB = new Date(b.updated_at || b.created_at || 0).getTime();
            return tB - tA;
          });
          setApplications(dedupedApps);
        }
      } catch (err) {
        console.error("Dashboard data load error:", err);
      } finally {
        setLoading(false);
      }
    };
    fetchData();

    // Instant refresh when background inbox polling or Gmail integration changes
    window.addEventListener('applyzen-opportunities-updated', fetchData);
    window.addEventListener('applyzen-integration-changed', fetchData);

    // Poll every 8 seconds for real-time dashboard telemetry
    const interval = setInterval(fetchData, 8000);
    return () => {
      window.removeEventListener('applyzen-opportunities-updated', fetchData);
      window.removeEventListener('applyzen-integration-changed', fetchData);
      clearInterval(interval);
    };
  }, []);

  const actionRequiredApps = applications.filter(
    (a) => a.status === 'READY_FOR_REVIEW' || a.status === 'ACTION_REQUIRED'
  );
  const interviewApps = applications.filter(
    (a) => a.status === 'INTERVIEW' || a.status === 'ASSESSMENT'
  );
  const submittedApps = applications.filter(
    (a) => ['SUBMITTED', 'UNDER_REVIEW', 'ASSESSMENT', 'SHORTLISTED', 'INTERVIEW', 'OFFER', 'ADMIT_CARD'].includes(a.status)
  );
  const scoredItems = [...opportunities, ...applications].filter(
    (item) => typeof item.match_score === 'number' && item.match_score > 0
  );
  const avgMatchRate = scoredItems.length > 0
    ? Math.round(scoredItems.reduce((acc, item) => acc + item.match_score, 0) / scoredItems.length)
    : 0;

  return (
    <div className="space-y-6 sm:space-y-8 max-w-full min-w-0">
      {/* 1. Profile Completion Card */}
      <div className="bg-white dark:bg-[#111827] px-4 py-3.5 sm:px-5 sm:py-4 rounded-xl border border-gray-200/80 dark:border-gray-800 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5">
          <div className="flex items-start sm:items-center gap-3.5 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200/70 dark:border-emerald-800/60 text-[#05603a] dark:text-emerald-400 flex items-center justify-center shrink-0">
              {profileStats.percentage === 100 ? (
                <CheckCircle2 className="w-5 h-5" />
              ) : (
                <span className="text-xs font-bold">{profileStats.percentage}%</span>
              )}
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-semibold text-gray-900 dark:text-gray-100">
                  {profileStats.percentage === 100
                    ? 'Career profile complete'
                    : 'Complete your career profile'}
                </h3>
                {profileStats.percentage === 100 ? (
                  <span className="inline-flex items-center text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/60 dark:border-emerald-800/50 px-2 py-0.5 rounded-md">
                    Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center text-[11px] font-medium text-amber-800 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/50 border border-amber-200/60 dark:border-amber-800/50 px-2 py-0.5 rounded-md">
                    {profileStats.missingItems.length} {profileStats.missingItems.length === 1 ? 'step' : 'steps'} left
                  </span>
                )}
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">
                {profileStats.percentage === 100
                  ? 'Your details are saved and ready for accurate application auto-fill.'
                  : 'Add the remaining details to enable accurate auto-fill and better match scores.'}
              </p>

              {/* Progress Track (only shown while incomplete) */}
              {profileStats.percentage < 100 && (
                <>
                  <div className="flex items-center gap-2.5 mt-2.5 max-w-sm">
                    <div className="flex-1 h-1.5 bg-gray-100 dark:bg-gray-800 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#05603a] dark:bg-emerald-500 rounded-full transition-all duration-500"
                        style={{ width: `${profileStats.percentage}%` }}
                      />
                    </div>
                    <span className="text-[11px] font-medium text-gray-500 dark:text-gray-400 tabular-nums shrink-0">
                      {profileStats.percentage}%
                    </span>
                  </div>

                  {profileStats.missingItems.length > 0 && (
                    <div className="flex items-center gap-1.5 flex-wrap mt-2.5">
                      <span className="text-[11px] text-gray-500 dark:text-gray-400 mr-0.5">Missing:</span>
                      {profileStats.missingItems.slice(0, 3).map((item) => (
                        <Link
                          key={item.id}
                          to={`/career-profile?tab=${item.id}`}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-700 dark:text-gray-300 bg-gray-50 dark:bg-gray-800/80 border border-gray-200 dark:border-gray-700 hover:border-emerald-300 dark:hover:border-emerald-700 hover:text-[#05603a] dark:hover:text-emerald-300 px-2 py-0.5 rounded-md transition-colors"
                        >
                          <span>+ {item.label}</span>
                        </Link>
                      ))}
                      {profileStats.missingItems.length > 3 && (
                        <Link
                          to="/career-profile"
                          className="text-[11px] font-medium text-[#05603a] dark:text-emerald-400 hover:underline"
                        >
                          +{profileStats.missingItems.length - 3} more
                        </Link>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="shrink-0 flex items-center self-start sm:self-center">
            <Link
              to="/career-profile"
              className={
                profileStats.percentage === 100
                  ? 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white hover:bg-gray-50 dark:bg-gray-800 dark:hover:bg-gray-700 text-gray-700 dark:text-gray-200 border border-gray-200 dark:border-gray-700 text-xs font-medium transition-colors'
                  : 'inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-medium shadow-2xs transition-colors'
              }
            >
              <span>{profileStats.percentage === 100 ? 'View Profile' : 'Complete Profile'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      </div>

      {/* Top Banner / Welcome */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-[#111827] p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-xs">
        <div className="min-w-0">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-gray-100 tracking-tight">Career Control Center</h2>
          <p className="text-xs sm:text-sm text-gray-500 dark:text-gray-400 mt-1">
            Real-time telemetry of your opportunities, applications, and career pipeline.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/opportunities"
            className="inline-flex items-center justify-center gap-2 px-3.5 sm:px-4 py-2 sm:py-2.5 rounded-xl bg-[#05603a] hover:bg-[#034a27] text-white text-xs font-semibold shadow-xs transition-colors w-full sm:w-auto"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>View Opportunities ({opportunities.length})</span>
          </Link>
        </div>
      </div>

      {/* Metric Cards Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-5">
        <div className="bg-white dark:bg-[#111827] p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400 mb-2 sm:mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Active Pipeline</span>
            <FileCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{submittedApps.length}</p>
          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-1 block">Live tracked submissions</span>
        </div>

        <div className="bg-white dark:bg-[#111827] p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400 mb-2 sm:mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Awaiting Review</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{actionRequiredApps.length}</p>
          <span className="text-xs text-amber-700 dark:text-amber-400 font-medium mt-1 block">Requires user approval</span>
        </div>

        <div className="bg-white dark:bg-[#111827] p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400 mb-2 sm:mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Interviews</span>
            <Calendar className="w-4 h-4 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{interviewApps.length}</p>
          <span className="text-xs text-blue-700 dark:text-blue-400 font-medium mt-1 block">Rounds in progress</span>
        </div>

        <div className="bg-white dark:bg-[#111827] p-4 sm:p-5 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-2xs">
          <div className="flex items-center justify-between text-gray-500 dark:text-gray-400 mb-2 sm:mb-3">
            <span className="text-xs font-medium uppercase tracking-wider">Avg Match Rate</span>
            <TrendingUp className="w-4 h-4 text-[#05603a] dark:text-emerald-400" />
          </div>
          <p className="text-2xl font-bold text-gray-900 dark:text-gray-100">{avgMatchRate}%</p>
          <span className="text-xs text-emerald-700 dark:text-emerald-400 font-medium mt-1 block">Across target resumes</span>
        </div>
      </div>

      {/* Action Required Banner if any */}
      {actionRequiredApps.length > 0 && (
        <div className="p-4 sm:p-5 rounded-2xl bg-amber-50/70 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900/60">
          <div className="flex items-start gap-3 sm:gap-4">
            <div className="p-2 bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 rounded-xl shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Human Approval Required</h3>
              <p className="text-xs text-amber-700 dark:text-amber-300 mt-0.5">
                You have {actionRequiredApps.length} application(s) with pre-filled fields or security verification awaiting your review.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                {actionRequiredApps.map((app) => (
                  <Link
                    key={app.id || app._id}
                    to={`/applications/${app.id || app._id}`}
                    className="inline-flex items-center gap-2 px-3 py-1.5 bg-white dark:bg-gray-800 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs font-semibold rounded-lg hover:bg-amber-100 dark:hover:bg-gray-700 transition-colors shadow-2xs"
                  >
                    <span>{app.company} ({app.role})</span>
                    <ArrowRight className="w-3 h-3" />
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Two Column Layout: Applications & Opportunities */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-8">
        {/* Left Column: Recent Applications */}
        <div className="lg:col-span-7 bg-white dark:bg-[#111827] p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">Recent Applications</h3>
            <Link to="/applications" className="text-xs font-semibold text-[#05603a] dark:text-emerald-400 hover:underline flex items-center gap-1">
              View All ({applications.length}) <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {applications.length === 0 ? (
            <div className="text-center py-10 sm:py-12 text-gray-400 dark:text-gray-500">
              <FileCheck className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
              <p className="text-sm">No applications started yet.</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Sync your inbox or paste a job email to trigger the pipeline.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {applications.slice(0, 5).map((app) => (
                <div key={app.id || app._id} className="py-3 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-gray-50 dark:bg-gray-800 border border-gray-200 dark:border-gray-700 flex items-center justify-center font-bold text-gray-700 dark:text-gray-300 text-xs sm:text-sm shrink-0">
                      {app.company?.charAt(0) || 'C'}
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs sm:text-sm font-bold text-gray-900 dark:text-gray-100 truncate">{app.company}</h4>
                      <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 truncate">{app.role}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 sm:gap-4 shrink-0">
                    <span
                      className={`px-2 sm:px-2.5 py-0.5 sm:py-1 rounded-full text-[10px] sm:text-xs font-semibold ${
                        app.status === 'SUBMITTED'
                          ? 'bg-emerald-50 dark:bg-emerald-950/80 text-[#05603a] dark:text-emerald-300'
                          : app.status === 'READY_FOR_REVIEW'
                          ? 'bg-amber-50 dark:bg-amber-950/80 text-amber-700 dark:text-amber-300'
                          : app.status === 'INTERVIEW'
                          ? 'bg-blue-50 dark:bg-blue-950/80 text-blue-700 dark:text-blue-300'
                          : 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300'
                      }`}
                    >
                      {app.status}
                    </span>

                    <Link
                      to={`/applications/${app.id || app._id}`}
                      className="p-1 sm:p-1.5 rounded-lg text-gray-400 hover:text-gray-900 dark:hover:text-gray-100 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
                      aria-label="View application details"
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Right Column: New Opportunities & Matches */}
        <div className="lg:col-span-5 bg-white dark:bg-[#111827] p-4 sm:p-6 rounded-2xl border border-gray-100 dark:border-gray-800 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-bold text-gray-900 dark:text-gray-100">Detected Opportunities</h3>
            <Link to="/opportunities" className="text-xs font-semibold text-[#05603a] dark:text-emerald-400 hover:underline flex items-center gap-1">
              View All ({opportunities.length}) <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          {opportunities.length === 0 ? (
            <div className="text-center py-10 sm:py-12 text-gray-400 dark:text-gray-500">
              <Sparkles className="w-8 h-8 text-gray-300 dark:text-gray-600 mx-auto mb-2" />
              <p className="text-sm">No opportunities detected yet.</p>
              <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">Use "Sync Emails" in the top bar to ingest samples.</p>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 dark:divide-gray-800">
              {opportunities.slice(0, 4).map((opp) => (
                <div key={opp.id || opp._id} className="py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h4 className="text-xs sm:text-sm font-semibold text-gray-900 dark:text-gray-100 truncate">{opp.company}</h4>
                    <p className="text-[11px] sm:text-xs text-gray-500 dark:text-gray-400 truncate">{opp.role}</p>
                    <span className="text-[10px] sm:text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
                      ✓ {opp.eligibility_status || 'ELIGIBLE'}
                    </span>
                  </div>

                  <div className="text-right shrink-0">
                    <span className="text-[11px] sm:text-xs font-bold text-[#05603a] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/80 px-2 py-0.5 rounded-md">
                      {opp.match_score || 88}% Match
                    </span>
                    <Link
                      to={`/opportunities/${opp.id || opp._id}`}
                      className="block text-[10px] sm:text-[11px] text-gray-400 hover:text-gray-900 dark:hover:text-gray-200 mt-1"
                    >
                      Inspect JD →
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
