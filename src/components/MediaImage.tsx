import { useState } from 'react';
import { Radio } from 'lucide-react';

interface MediaImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  fetchPriority?: 'high' | 'low' | 'auto';
  loading?: 'eager' | 'lazy';
}

export function MediaImage({
  src,
  alt,
  className = '',
  fallbackTitle,
  fetchPriority = 'auto',
  loading = 'eager',
}: MediaImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#1B1E2B] via-[#13151F] to-[#23131A] text-slate-300 ${className}`}
        role="img"
        aria-label={alt}
      >
        <Radio className="w-7 h-7 text-[#F43F5E]/80 mb-2" />
        {fallbackTitle && (
          <span className="text-xs font-medium text-slate-300 px-3 text-center truncate max-w-full">
            {fallbackTitle}
          </span>
        )}
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      fetchPriority={fetchPriority}
      loading={loading}
      decoding="async"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
