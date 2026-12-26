/**
 * Decoupled, pluggable File Storage Adapter for Mawj Live (amouaj).
 *
 * Intentionally separated from Supabase Storage so the project can connect
 * any external object storage in the future (Cloudflare R2, AWS S3,
 * Backblaze B2, Bunny Storage, Cloudinary, or a custom signed-upload API)
 * by changing environment variables only — with zero UI rewrites.
 *
 * Env configuration:
 *   VITE_STORAGE_PROVIDER   = "inline" (default) | "api"
 *   VITE_STORAGE_UPLOAD_URL = HTTPS upload endpoint when provider="api"
 */

export type StorageProviderKind = 'inline' | 'api';

export interface StoredFileResult {
  url: string;
  key: string;
  provider: StorageProviderKind;
}

export interface UploadImageOptions {
  folder?: string;
  maxWidth?: number;
  maxHeight?: number;
  maxSide?: number;
  quality?: number;
  maxBytes?: number;
}

export interface StorageAdapter {
  readonly kind: StorageProviderKind;
  uploadImage(file: File, options: UploadImageOptions, fallbackInline: () => Promise<string>): Promise<StoredFileResult>;
  deleteFile(key: string): Promise<void>;
}

function getConfiguredProvider(): StorageProviderKind {
  const raw = (import.meta.env.VITE_STORAGE_PROVIDER || 'inline').toLowerCase().trim();
  return raw === 'api' && import.meta.env.VITE_STORAGE_UPLOAD_URL ? 'api' : 'inline';
}

const inlineAdapter: StorageAdapter = {
  kind: 'inline',
  async uploadImage(_file, options, fallbackInline) {
    const url = await fallbackInline();
    return {
      url,
      key: `${options.folder || 'media'}/${Date.now()}`,
      provider: 'inline',
    };
  },
  async deleteFile() {
    // Inline data URLs live inside the database row and need no external deletion.
  },
};

const externalApiAdapter: StorageAdapter = {
  kind: 'api',
  async uploadImage(file, options, fallbackInline) {
    const endpoint = import.meta.env.VITE_STORAGE_UPLOAD_URL;
    if (!endpoint) {
      return inlineAdapter.uploadImage(file, options, fallbackInline);
    }

    const formData = new FormData();
    formData.append('file', file);
    if (options.folder) formData.append('folder', options.folder);

    const response = await fetch(endpoint, {
      method: 'POST',
      body: formData,
    });
    if (!response.ok) {
      throw new Error(`فشل رفع الملف إلى مزوّد التخزين الخارجي (${response.status}).`);
    }

    const data = (await response.json()) as { url?: string; key?: string };
    if (!data.url) {
      throw new Error('استجابة مزوّد التخزين الخارجي لا تحتوي على رابط الملف (url).');
    }

    return {
      url: data.url,
      key: data.key || `${options.folder || 'media'}/${file.name}`,
      provider: 'api',
    };
  },
  async deleteFile(key: string) {
    const endpoint = import.meta.env.VITE_STORAGE_UPLOAD_URL;
    if (!endpoint || !key) return;
    await fetch(`${endpoint}?key=${encodeURIComponent(key)}`, { method: 'DELETE' }).catch(() => {});
  },
};

export function getStorageAdapter(): StorageAdapter {
  return getConfiguredProvider() === 'api' ? externalApiAdapter : inlineAdapter;
}

export function getActiveStorageProviderName(): StorageProviderKind {
  return getConfiguredProvider();
}
