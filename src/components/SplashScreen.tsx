import { useEffect, useState } from 'react';

export function SplashScreen({
  orgName,
  emblemUrl,
  activePeriod = '2026-2027',
  onDone,
}: {
  orgName: string;
  emblemUrl: string;
  activePeriod?: string;
  onDone: () => void;
}) {
  const [exiting, setExiting] = useState(false);

  useEffect(() => {
    const t1 = setTimeout(() => setExiting(true), 1050);
    const t2 = setTimeout(() => onDone(), 1350);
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
      <div className="w-full max-w-sm bg-white border border-[#E4E2DC] rounded-2xl p-8 shadow-sm flex flex-col items-center text-center">
        <div className="relative p-1.5 rounded-2xl bg-[#FAF9F6] border border-[#E4E2DC]">
          <img
            src={emblemUrl}
            alt={orgName}
            referrerPolicy="no-referrer"
            className="w-20 h-20 rounded-xl object-cover bg-white"
          />
        </div>

        <span className="mt-4 inline-flex items-center px-2.5 py-0.5 rounded border border-[#E4E2DC] bg-[#F7F6F2] font-mono text-[11px] font-medium text-[#1E3A34]">
          Periode {activePeriod}
        </span>

        <h1 className="font-display text-xl font-bold text-[#182026] mt-3 tracking-tight">
          {orgName || 'Kumpulan Remaja'}
        </h1>
        <p className="text-xs text-[#5C6770] mt-1 leading-relaxed">
          RT 11 / RW 12 · Perumahan Taman Edelweiss
          <br />
          Desa Satria Jaya, Kabupaten Bekasi
        </p>

        <div className="w-full h-1.5 bg-[#EFECE5] rounded-full overflow-hidden mt-6">
          <div className="h-full bg-[#A91D22] rounded-full animate-[splashBar_1050ms_ease-out_forwards]" />
        </div>

        <div className="w-full mt-4 flex items-center justify-between text-[11px] text-[#5C6770]">
          <span>Menyiapkan portal organisasi...</span>
          <button
            type="button"
            onClick={onDone}
            className="font-semibold text-[#182026] hover:text-[#A91D22] cursor-pointer"
          >
            Lewati
          </button>
        </div>
      </div>

      <style>{`
        @keyframes splashBar {
          from { width: 14%; }
          to { width: 100%; }
        }
      `}</style>
    </div>
  );
}
