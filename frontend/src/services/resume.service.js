import api from './api';

export const resumeService = {
  async list() {
    const res = await api.get('/resumes');
    return res.data;
  },

  async upload(formData) {
    const res = await api.post('/resumes', formData, {
      headers: {
        'Content-Type': undefined
      }
    });
    return res.data;
  },

  async setPreferred(id) {
    const res = await api.post(`/resumes/${id}/set-preferred`);
    return res.data;
  },

  async delete(id) {
    const res = await api.delete(`/resumes/${id}`);
    return res.data;
  },

  getFileUrl(id) {
    return `/api/v1/resumes/${id}/file`;
  },

  /**
   * Fetches the exact uploaded file bytes with JWT Authorization header
   * and returns an object URL suitable for <iframe>, download, or new tab.
   */
  async fetchFileBlob(id, { download = false } = {}) {
    const res = await api.get(`/resumes/${id}/file`, {
      params: download ? { download: 1 } : undefined,
      responseType: 'blob'
    });
    const contentType = res.headers['content-type'] || res.data?.type || 'application/pdf';
    const blob = res.data instanceof Blob ? res.data : new Blob([res.data], { type: contentType });
    const url = URL.createObjectURL(blob);
    return { blob, url, contentType };
  },

  async downloadFile(resume) {
    const id = resume.id || resume._id;
    const { url } = await this.fetchFileBlob(id, { download: true });
    const a = document.createElement('a');
    a.href = url;
    a.download = resume.file_name || 'resume.pdf';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },

  async openFileInNewTab(resume) {
    const id = resume.id || resume._id;
    const { url } = await this.fetchFileBlob(id);
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    if (!win) {
      // Fallback download if popup blocked
      const a = document.createElement('a');
      a.href = url;
      a.download = resume.file_name || 'resume.pdf';
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
};
