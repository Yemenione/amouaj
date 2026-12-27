/**
 * Decoupled File Storage Adapter for Mawj Live (amouaj).
 *
 * Default flow in production:
 *   1. Compress image client-side via `fallbackInline()`.
 *   2. Upload compressed data URL to `/api/upload` (Vercel Blob CDN).
 *   3. Return fast global HTTPS CDN URL (falls back cleanly to inline base64
 *      if `/api/upload` is unavailable locally).
 */

export type StorageProviderKind = 'inline' | 'api' | 'vercel-blob';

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
  uploadImage(
    file: File,
    options: UploadImageOptions,
    fallbackInline: () => Promise<string>,
  ): Promise<StoredFileResult>;
  deleteFile(key: string): Promise<void>;
}

const blobApiAdapter: StorageAdapter = {
  kind: 'vercel-blob',
  async uploadImage(_file, options, fallbackInline) {
    const dataUrl = await fallbackInline();
    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          dataUrl,
          folder: options.folder || 'media',
        }),
      });
      if (res.ok) {
        const data = (await res.json()) as { url?: string; key?: string };
        if (data.url && /^https?:\/\//i.test(data.url)) {
          return {
            url: data.url,
            key: data.key || `${options.folder || 'media'}/${Date.now()}`,
            provider: 'vercel-blob',
          };
        }
      }
    } catch {
      // Graceful fallback to inline data URL when offline or running local Vite without /api
    }
    return {
      url: dataUrl,
      key: `${options.folder || 'media'}/${Date.now()}`,
      provider: 'inline',
    };
  },
  async deleteFile() {
    // Public CDN blobs are cheap and immutable; explicit cleanup handled server-side if needed.
  },
};

export function getStorageAdapter(): StorageAdapter {
  return blobApiAdapter;
}

export function getActiveStorageProviderName(): StorageProviderKind {
  return 'vercel-blob';
}
