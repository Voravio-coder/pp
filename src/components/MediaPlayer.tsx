import React, { useEffect, useState } from 'react';
import { ExternalLink, Film, Image as ImageIcon, Play, Trash2 } from 'lucide-react';
import { Button, Modal, SafeImage } from './ui';
import { useAuth } from '../context/AuthContext';
import { fetchDriveMediaBlobUrl, getDrivePreviewUrl } from '../lib/google-drive';

export interface MediaItemData {
  id: number;
  imageUrl: string;
  caption: string;
  mediaType?: 'image' | 'video' | string | null;
  driveFileId?: string | null;
  mimeType?: string | null;
  thumbnailUrl?: string | null;
}

export function isVideoMedia(item: Pick<MediaItemData, 'mediaType' | 'mimeType' | 'imageUrl'>): boolean {
  if (item.mediaType === 'video') return true;
  if (item.mimeType && item.mimeType.startsWith('video/')) return true;
  const lower = (item.imageUrl || '').toLowerCase();
  return /\.(mp4|webm|mov|mkv|ogv)(\?|$)/.test(lower);
}

/** Official 4-color Google "G" mark per Google brand guidelines */
export function GoogleLogoIcon({ className = 'w-4 h-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-8.97z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
      />
    </svg>
  );
}

export function GoogleWorkspaceButton({
  label = 'Hubungkan Google Drive',
  loading = false,
  onClick,
}: {
  label?: string;
  loading?: boolean;
  onClick: () => void;
}) {
  return (
    <Button type="button" variant="outline" size="sm" loading={loading} onClick={onClick}>
      {!loading && <GoogleLogoIcon className="w-4 h-4 shrink-0" />}
      <span>{label}</span>
    </Button>
  );
}

export function MediaThumbnailCard({
  item,
  onOpen,
  onDelete,
  canDelete = false,
  heightClass = 'h-44',
}: {
  item: MediaItemData;
  onOpen: (item: MediaItemData) => void;
  onDelete?: (item: MediaItemData) => void;
  canDelete?: boolean;
  heightClass?: string;
}) {
  const isVid = isVideoMedia(item);
  const thumbSrc = item.thumbnailUrl || (!isVid ? item.imageUrl : null);

  return (
    <div className="group relative border border-[#E4E2DC] rounded-lg overflow-hidden bg-white hover:border-[#182026] transition-colors flex flex-col">
      <button
        type="button"
        onClick={() => onOpen(item)}
        className="relative w-full text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#A91D22]"
      >
        {isVid && !thumbSrc ? (
          <div className={`w-full ${heightClass} bg-[#182026] text-white flex flex-col items-center justify-center gap-2`}>
            <Film className="w-8 h-8 text-white/75" />
            <span className="text-xs font-medium text-white/85">Putar Video Dokumentasi</span>
          </div>
        ) : (
          <SafeImage
            src={thumbSrc}
            alt={item.caption}
            className={`w-full ${heightClass} object-cover bg-[#F7F6F2]`}
            fallbackText={isVid ? 'VD' : 'FT'}
          />
        )}

        {/* Media Type Indicator Overlay */}
        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#182026]/80 text-white text-[10px] font-medium">
          {isVid ? <Film className="w-3 h-3" /> : <ImageIcon className="w-3 h-3" />}
          {isVid ? 'Video' : 'Foto'}
        </span>

        {isVid && (
          <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="w-12 h-12 rounded-full bg-[#A91D22]/90 text-white flex items-center justify-center shadow-md group-hover:scale-105 transition-transform">
              <Play className="w-5 h-5 fill-white ml-0.5" />
            </span>
          </span>
        )}
      </button>

      <div className="p-2.5 flex items-center justify-between gap-2 bg-white border-t border-[#E4E2DC]">
        <button
          type="button"
          onClick={() => onOpen(item)}
          className="text-xs text-[#182026] font-medium truncate text-left flex-1 cursor-pointer hover:underline"
        >
          {item.caption}
        </button>
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete(item);
            }}
            aria-label={`Hapus ${item.caption}`}
            className="p-1.5 rounded text-[#5C6770] hover:text-[#B91C1C] hover:bg-[#FEF2F2] shrink-0 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    </div>
  );
}

export function MediaLightboxModal({
  item,
  onClose,
}: {
  item: MediaItemData | null;
  onClose: () => void;
}) {
  const { workspaceConnected } = useAuth();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);

  const isVid = item ? isVideoMedia(item) : false;

  useEffect(() => {
    let cancelled = false;
    let createdObjectUrl: string | null = null;
    setBlobUrl(null);

    if (!item || !item.driveFileId || !workspaceConnected) {
      setResolving(false);
      return;
    }

    setResolving(true);
    void fetchDriveMediaBlobUrl(item.driveFileId)
      .then((url) => {
        if (cancelled) {
          if (url) URL.revokeObjectURL(url);
          return;
        }
        createdObjectUrl = url;
        setBlobUrl(url);
      })
      .catch(() => {
        if (!cancelled) setBlobUrl(null);
      })
      .finally(() => {
        if (!cancelled) setResolving(false);
      });

    return () => {
      cancelled = true;
      if (createdObjectUrl) URL.revokeObjectURL(createdObjectUrl);
    };
  }, [item, workspaceConnected]);

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      title={isVid ? 'Pemutar Video Dokumentasi' : 'Pratinjau Foto Dokumentasi'}
      subtitle={item?.driveFileId ? 'Tersimpan di Google Drive · Diputar langsung di website' : 'Arsip Dokumentasi Lokal'}
      maxWidth="max-w-4xl"
    >
      {item && (
        <div className="space-y-4">
          {resolving ? (
            <div className="w-full h-72 border border-[#E4E2DC] rounded-lg p-5 flex flex-col justify-between bg-white">
              <div className="w-full flex-1 rounded-md skeleton-shimmer" />
              <div className="pt-3 flex items-center justify-between">
                <div className="h-3 w-48 rounded skeleton-shimmer" />
                <span className="text-xs text-[#5C6770]">Memuat media...</span>
              </div>
            </div>
          ) : isVid ? (
            blobUrl || !item.driveFileId ? (
              <video
                key={blobUrl || item.imageUrl}
                src={blobUrl || item.imageUrl}
                controls
                playsInline
                autoPlay
                className="w-full max-h-[65vh] rounded-lg bg-black border border-[#E4E2DC]"
              />
            ) : (
              <div className="w-full aspect-video rounded-lg overflow-hidden bg-black border border-[#E4E2DC]">
                <iframe
                  src={getDrivePreviewUrl(item.driveFileId)}
                  title={item.caption}
                  allow="autoplay; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            )
          ) : (
            <SafeImage
              src={blobUrl || item.imageUrl}
              alt={item.caption}
              className="w-full max-h-[65vh] object-contain bg-[#F7F6F2] rounded-lg border border-[#E4E2DC]"
              fallbackText="Foto"
            />
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E4E2DC]">
            <p className="text-sm font-medium text-[#182026]">{item.caption}</p>
            {item.driveFileId && (
              <a
                href={`https://drive.google.com/file/d/${item.driveFileId}/view`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6770] hover:text-[#182026] shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Tautan File Drive
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
