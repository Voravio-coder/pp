import { useEffect, useState } from 'react';

export function SplashScreen({
  orgName,
  emblemUrl,
  onDone,
}: {
  orgName: string;
  emblemUrl: string;
  onDone: () => void;
}) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setExiting(true), 780);
    const t2 = setTimeout(() => onDone(), 1050);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [onDone]);

  return (
    <div
      className={`fixed inset-0 z-[100] bg-[#F7F6F2] flex flex-col items-center justify-center px-6 transition-opacity duration-300 ${
        exiting ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-xs flex flex-col items-center text-center">
        <img
          src={emblemUrl}
          alt={orgName}
          referrerPolicy="no-referrer"
          className="w-24 h-24 rounded-full object-cover border border-[#E4E2DC] shadow-sm bg-white"
        />
        <h1 className="font-display text-xl font-bold text-[#182026] mt-4 tracking-tight">
          {orgName || 'Kumpulan Remaja'}
        </h1>
        <p className="text-xs text-[#5C6770] mt-1">
          RT 11 / RW 12 · Taman Edelweiss, Satria Jaya, Kab. Bekasi
        </p>
        <div className="w-40 h-0.5 bg-[#E4E2DC] rounded-full overflow-hidden mt-5">
          <div className="h-full bg-[#A91D22] animate-[splashBar_800ms_ease-out_forwards]" />
        </div>
        <button
          type="button"
          onClick={onDone}
          className="mt-4 text-[11px] text-[#5C6770] hover:text-[#182026] cursor-pointer"
        >
          Lewati
        </button>
      </div>
      <style>{`
        @keyframes splashBar {
          from { width: 12%; }
          to { width: 100%; }
        }
      `}</style>
    </div>
  );
}
