import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  ExternalLink,
  Star,
  AlertCircle,
  Loader2,
  FileText,
} from 'lucide-react';
import { resumeService } from '../../services/resume.service';

export default function ResumePdfModal({ resume, isOpen, onClose }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [contentType, setContentType] = useState('application/pdf');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const activeUrlRef = useRef(null);

  const resumeId = resume?.id || resume?._id;

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    if (isOpen) {
      window.addEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'hidden';
    }
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = 'unset';
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen || !resumeId) return undefined;

    let cancelled = false;
    setLoading(true);
    setError('');
    setBlobUrl(null);

    const loadExactPdf = async () => {
      try {
        const result = await resumeService.fetchFileBlob(resumeId);
        if (cancelled) {
          URL.revokeObjectURL(result.url);
          return;
        }
        if (activeUrlRef.current) {
          URL.revokeObjectURL(activeUrlRef.current);
        }
        activeUrlRef.current = result.url;
        setContentType(result.contentType || 'application/pdf');
        setBlobUrl(result.url);
      } catch (err) {
        if (cancelled) return;
        let msg = 'Could not load your uploaded PDF. Please try again.';
        try {
          if (err?.response?.data instanceof Blob) {
            const text = await err.response.data.text();
            const parsed = JSON.parse(text);
            msg = parsed?.message || parsed?.detail?.message || msg;
          } else {
            msg = err?.response?.data?.message || err?.response?.data?.detail || msg;
          }
        } catch {}
        setError(msg);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    loadExactPdf();

    return () => {
      cancelled = true;
      if (activeUrlRef.current) {
        URL.revokeObjectURL(activeUrlRef.current);
        activeUrlRef.current = null;
      }
    };
  }, [isOpen, resumeId]);

  if (!isOpen || !resume) return null;

  const isPdf =
    (contentType || '').toLowerCase().includes('pdf') ||
    (resume.file_name || '').toLowerCase().endsWith('.pdf');

  const handleDownload = async () => {
    try {
      if (blobUrl) {
        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = resume.file_name || 'resume.pdf';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        return;
      }
      await resumeService.downloadFile(resume);
    } catch (err) {
      setError('Failed to download the file. Please try again.');
    }
  };

  const handleOpenNewTab = async () => {
    if (blobUrl) {
      window.open(blobUrl, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      await resumeService.openFileInNewTab(resume);
    } catch {
      setError('Could not open file in a new tab.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-black/80 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-5xl h-[92vh] bg-[#1f2429] rounded-2xl shadow-2xl flex flex-col overflow-hidden border border-gray-700"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Toolbar */}
        <div className="h-14 bg-[#171b1f] border-b border-gray-700/80 px-4 flex items-center justify-between text-gray-200 shrink-0 gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-red-600 text-white flex items-center justify-center font-bold text-[11px] shrink-0">
              {isPdf ? 'PDF' : 'DOC'}
            </div>
            <div className="min-w-0">
              <h3 className="text-xs sm:text-sm font-semibold text-white truncate">
                {resume.title || resume.file_name}
              </h3>
              <div className="flex items-center gap-2 text-[10.5px] text-gray-400">
                <span className="truncate max-w-[200px] sm:max-w-sm">{resume.file_name}</span>
                <span>•</span>
                <span>{resume.version_label || 'v1.0'}</span>
                {resume.is_preferred && (
                  <span className="inline-flex items-center gap-0.5 text-amber-400 font-semibold">
                    <Star className="w-2.5 h-2.5 fill-current" />
                    Preferred
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!blobUrl && loading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#05603a] hover:bg-[#044f2f] text-white text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              title="Download original uploaded file"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>

            <button
              type="button"
              onClick={handleOpenNewTab}
              disabled={!blobUrl}
              className="p-2 rounded-lg hover:bg-gray-700 text-gray-300 hover:text-white transition-colors cursor-pointer disabled:opacity-40"
              title="Open original PDF in new tab"
            >
              <ExternalLink className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg hover:bg-red-600/90 text-gray-300 hover:text-white transition-colors cursor-pointer"
              title="Close (Esc)"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Exact Original File Viewer */}
        <div className="flex-1 bg-[#2b3036] flex items-center justify-center overflow-hidden">
          {loading ? (
            <div className="text-center text-gray-300 space-y-2.5 p-6">
              <Loader2 className="w-7 h-7 animate-spin mx-auto text-emerald-400" />
              <p className="text-xs font-medium">Loading your original PDF...</p>
            </div>
          ) : error ? (
            <div className="max-w-md mx-auto text-center bg-gray-900/90 border border-gray-700 rounded-2xl p-6 space-y-3 text-gray-200 m-4">
              <AlertCircle className="w-8 h-8 text-amber-400 mx-auto" />
              <h4 className="text-sm font-bold text-white">Original file unavailable</h4>
              <p className="text-xs text-gray-400 leading-relaxed">{error}</p>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-lg bg-gray-700 hover:bg-gray-600 text-xs font-semibold text-white cursor-pointer"
              >
                Close
              </button>
            </div>
          ) : blobUrl && isPdf ? (
            <iframe
              src={`${blobUrl}#view=FitH`}
              title={resume.file_name || 'Uploaded PDF'}
              className="w-full h-full border-0 bg-white"
            />
          ) : blobUrl ? (
            <div className="max-w-md mx-auto text-center bg-gray-900/90 border border-gray-700 rounded-2xl p-6 space-y-3 text-gray-200 m-4">
              <FileText className="w-8 h-8 text-emerald-400 mx-auto" />
              <h4 className="text-sm font-bold text-white">{resume.file_name}</h4>
              <p className="text-xs text-gray-400">
                Inline preview is only available for PDF files. Click below to download your exact uploaded file.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#05603a] hover:bg-[#044f2f] text-xs font-semibold text-white cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download original file</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
