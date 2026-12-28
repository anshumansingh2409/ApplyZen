import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, ArrowLeft } from 'lucide-react';

export default function PrivacyPolicyPage() {
  return (
    <div className="max-w-4xl mx-auto px-6 py-14 space-y-8 text-gray-800">
      <div className="space-y-3 border-b border-gray-200 pb-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#05603a] hover:underline"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>Back to Home</span>
        </Link>
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-7 h-7 text-[#05603a]" />
          <h1 className="text-3xl font-bold text-gray-900 tracking-tight">Privacy Policy</h1>
        </div>
        <p className="text-sm text-gray-500">
          Last updated: December 29, 2026 &bull; ApplyZen AI Career Operating System
        </p>
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">1. Overview</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          ApplyZen (&ldquo;we&rdquo;, &ldquo;our&rdquo;, or &ldquo;us&rdquo;) helps students and job seekers discover
          career opportunities from their connected email accounts, match resumes, prepare application forms from
          verified profile data, and track hiring workflows. This Privacy Policy explains how we collect, use, store,
          and protect your information when you use <strong>https://applyzen-aqmq.onrender.com</strong>.
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">2. Information We Collect</h2>
        <ul className="list-disc list-inside space-y-1.5 text-sm text-gray-600 leading-relaxed">
          <li><strong>Account Information:</strong> Name, email address, profile photo, and authentication tokens when you sign in with email/password, Google OAuth, or Microsoft OAuth.</li>
          <li><strong>Career Profile Data:</strong> Education, skills, projects, experience, phone/WhatsApp number, college email, portfolio links, resume files, and consent preferences that you explicitly save.</li>
          <li><strong>Email Data (Only When Connected):</strong> When you voluntarily connect Gmail or Outlook, ApplyZen accesses only career- and placement-related emails (such as job notices, online assessments, admit cards, interview invitations, offers, and rejections) to detect opportunities and update your application pipeline.</li>
          <li><strong>Application Records:</strong> Extracted form fields, matched resumes, draft answers, and submission status tracking linked to your account.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">3. Google API Services User Data Policy (Limited Use)</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          ApplyZen&apos;s use and transfer to any other app of information received from Google APIs adheres to the{' '}
          <a
            href="https://developers.google.com/terms/api-services-user-data-policy"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#05603a] font-semibold underline"
          >
            Google API Services User Data Policy
          </a>
          , including the Limited Use requirements. Specifically:
        </p>
        <ul className="list-disc list-inside space-y-1.5 text-sm text-gray-600 leading-relaxed">
          <li>We only access Google user data to provide and improve user-facing ApplyZen features you explicitly enable (sign-in and job opportunity/application tracking).</li>
          <li>We <strong>do not</strong> sell, rent, or trade your Google data or email contents to third parties.</li>
          <li>We <strong>do not</strong> use Google Workspace or Gmail data for advertising, profiling, or training generalized AI/ML models.</li>
          <li>Human access is prohibited except with your explicit consent, for security/abuse prevention, or to comply with applicable law.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">4. How We Use &amp; Store Your Data</h2>
        <ul className="list-disc list-inside space-y-1.5 text-sm text-gray-600 leading-relaxed">
          <li>Data is stored in encrypted cloud infrastructure (MongoDB Atlas over TLS and Redis Cloud) and strictly isolated per user account and connected email address.</li>
          <li>We use your verified Career Profile strictly for form matching and pre-filling with a zero-hallucination policy; missing fields are left empty for manual review.</li>
          <li>Optional AI answer generation (for descriptive questions such as &ldquo;Reason for Registering&rdquo;) sends only the question prompt and your relevant profile skills/education to the configured LLM provider.</li>
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">5. Data Retention, Disconnect &amp; Deletion</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          You can disconnect Gmail/Outlook integrations at any time from the <strong>Integrations</strong> page.
          You can also permanently delete your ApplyZen account and all associated data (profile, resumes,
          opportunities, applications, ingested emails, notifications, and OAuth connections) directly from{' '}
          <strong>Settings</strong> or by contacting us. You may also revoke ApplyZen&apos;s access at any time via{' '}
          <a
            href="https://myaccount.google.com/permissions"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#05603a] font-semibold underline"
          >
            Google Account Permissions
          </a>
          .
        </p>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-bold text-gray-900">6. Contact Us</h2>
        <p className="text-sm leading-relaxed text-gray-600">
          For privacy questions, data export requests, or deletion requests, please email us at{' '}
          <a href="mailto:anshumansingh2409@gmail.com" className="text-[#05603a] font-semibold underline">
            anshumansingh2409@gmail.com
          </a>
          .
        </p>
      </section>

      <div className="pt-6 border-t border-gray-200 flex items-center justify-between text-xs text-gray-500">
        <span>&copy; 2026 ApplyZen</span>
        <Link to="/terms" className="text-[#05603a] font-semibold hover:underline">
          Terms of Service &rarr;
        </Link>
      </div>
    </div>
  );
}
