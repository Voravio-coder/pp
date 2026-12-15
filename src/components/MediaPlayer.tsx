import React from 'react';
import { ExternalLink, Film, Image as ImageIcon, Play, Trash2 } from 'lucide-react';
import { Modal, SafeImage } from './ui';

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
  const isVid = item ? isVideoMedia(item) : false;

  return (
    <Modal
      open={Boolean(item)}
      onClose={onClose}
      title={isVid ? 'Pemutar Video Dokumentasi' : 'Pratinjau Foto Dokumentasi'}
      subtitle="Arsip Dokumentasi Organisasi"
      maxWidth="max-w-4xl"
    >
      {item && (
        <div className="space-y-4">
          {isVid ? (
            item.driveFileId ? (
              <div className="w-full aspect-video rounded-lg overflow-hidden bg-black border border-[#E4E2DC]">
                <iframe
                  src={`https://drive.google.com/file/d/${encodeURIComponent(item.driveFileId)}/preview`}
                  title={item.caption}
                  allow="autoplay; fullscreen"
                  allowFullScreen
                  className="w-full h-full border-0"
                />
              </div>
            ) : (
              <video
                key={item.imageUrl}
                src={item.imageUrl}
                controls
                playsInline
                autoPlay
                className="w-full max-h-[65vh] rounded-lg bg-black border border-[#E4E2DC]"
              />
            )
          ) : (
            <SafeImage
              src={item.imageUrl}
              alt={item.caption}
              className="w-full max-h-[65vh] object-contain bg-[#F7F6F2] rounded-lg border border-[#E4E2DC]"
              fallbackText="Foto"
            />
          )}

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-2 border-t border-[#E4E2DC]">
            <p className="text-sm font-medium text-[#182026]">{item.caption}</p>
            {item.driveFileId && (
              <a
                href={`https://drive.google.com/file/d/${encodeURIComponent(item.driveFileId)}/view`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5C6770] hover:text-[#182026] shrink-0"
              >
                <ExternalLink className="w-3.5 h-3.5" />
                Buka Tautan
              </a>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
