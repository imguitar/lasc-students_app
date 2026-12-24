import { API_BASE } from '../api/axios';

/**
 * Build a direct session-authenticated download/preview URL that works natively on
 * iPhone/iPad (iOS Safari) and Android (Chrome) without fetch->Blob popup blockers.
 */
export const buildFileDownloadUrl = ({ key, url, filename, disposition = 'attachment' } = {}) => {
  const targetKey = key || url || '';
  if (!targetKey) return '';
  const params = new URLSearchParams();
  params.set('key', targetKey);
  if (filename) params.set('name', filename);
  params.set('disposition', disposition === 'inline' ? 'inline' : 'attachment');
  return `${API_BASE}/files/download?${params.toString()}`;
};
