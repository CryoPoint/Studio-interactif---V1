import { useState } from "react";
import { Volume2, Loader2 } from "lucide-react";
import type { TargetLang } from "../data/curriculum";
import { playTargetText } from "../utils/audio";

interface SpeakButtonProps {
  text: string;
  lang?: TargetLang;
  label?: string;
  voiceName?: string;
  style?: string;
  compact?: boolean;
  className?: string;
}

export function SpeakButton({
  text,
  lang = "en",
  label = "Écouter",
  voiceName,
  style,
  compact = false,
  className = "",
}: SpeakButtonProps) {
  const [loading, setLoading] = useState(false);

  const handlePlay = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await playTargetText(text, { lang, voiceName, style });
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handlePlay}
      disabled={loading}
      aria-label={`${label} : ${text}`}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:border-blue-300 hover:text-blue-700 hover:bg-blue-50/50 active:scale-[0.98] transition-all focus-visible:outline-2 focus-visible:outline-blue-600 whitespace-nowrap shrink-0 disabled:opacity-60 ${
        compact ? "px-2.5 py-1.5 text-xs font-medium min-h-[36px]" : "px-3.5 py-2 text-xs font-medium min-h-[40px]"
      } ${className}`}
    >
      {loading ? (
        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-600" />
      ) : (
        <Volume2 className="w-3.5 h-3.5 text-blue-600" />
      )}
      <span>{loading ? "Lecture..." : label}</span>
    </button>
  );
}
