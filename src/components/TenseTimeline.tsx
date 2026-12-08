import type { TimelineKind } from "../data/curriculum";

interface TenseTimelineProps {
  kind: TimelineKind;
  tenseName: string;
}

export function TenseTimeline({ kind, tenseName }: TenseTimelineProps) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="flex items-center justify-between text-xs text-slate-500 mb-2">
        <span>Ligne du temps · {tenseName}</span>
        <span>Passé — Présent — Futur</span>
      </div>
      <svg
        viewBox="0 0 600 96"
        className="w-full h-24 overflow-visible"
        role="img"
        aria-label={`Ligne du temps visuelle pour ${tenseName}`}
      >
        {/* Main horizontal axis */}
        <line x1="28" y1="54" x2="572" y2="54" stroke="#CBD5E1" strokeWidth="2" />
        <polygon points="572,49 582,54 572,59" fill="#94A3B8" />

        {/* Past / Now / Future ticks */}
        <line x1="130" y1="46" x2="130" y2="62" stroke="#94A3B8" strokeWidth="1.5" />
        <line x1="300" y1="38" x2="300" y2="70" stroke="#475569" strokeWidth="2" />
        <line x1="470" y1="46" x2="470" y2="62" stroke="#94A3B8" strokeWidth="1.5" />

        <text x="130" y="84" textAnchor="middle" className="fill-slate-500 text-[11px] font-medium">
          Passé
        </text>
        <text x="300" y="84" textAnchor="middle" className="fill-slate-900 text-[11px] font-semibold">
          Maintenant
        </text>
        <text x="470" y="84" textAnchor="middle" className="fill-slate-500 text-[11px] font-medium">
          Futur
        </text>

        {kind === "habit" && (
          <g>
            {[95, 165, 235, 300, 365, 435, 505].map((cx) => (
              <circle key={cx} cx={cx} cy="54" r="6" fill="#2563EB" />
            ))}
            <text x="300" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Répétition régulière &amp; faits permanents
            </text>
          </g>
        )}

        {kind === "now" && (
          <g>
            <rect x="250" y="42" width="100" height="24" rx="12" fill="#DBEAFE" stroke="#2563EB" strokeWidth="2" />
            <circle cx="300" cy="54" r="6" fill="#2563EB" />
            <text x="300" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Action en cours à l'instant même
            </text>
          </g>
        )}

        {kind === "past_done" && (
          <g>
            <circle cx="155" cy="54" r="8" fill="#2563EB" />
            <line x1="155" y1="30" x2="155" y2="43" stroke="#2563EB" strokeWidth="1.5" strokeDasharray="3 2" />
            <text x="155" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Action datée &amp; terminée
            </text>
          </g>
        )}

        {kind === "past_to_present" && (
          <g>
            <circle cx="145" cy="54" r="6" fill="#2563EB" />
            <line x1="151" y1="54" x2="292" y2="54" stroke="#2563EB" strokeWidth="4" />
            <circle cx="300" cy="54" r="7" fill="#059669" />
            <text x="225" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Commencé dans le passé → lien avec maintenant
            </text>
          </g>
        )}

        {kind === "past_ongoing" && (
          <g>
            <path d="M 105 54 Q 155 32 205 54" fill="none" stroke="#2563EB" strokeWidth="3.5" />
            <circle cx="170" cy="44" r="5" fill="#D97706" />
            <text x="165" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Action en cours + interruption soudaine
            </text>
          </g>
        )}

        {kind === "future_instant" && (
          <g>
            <circle cx="300" cy="54" r="6" fill="#059669" />
            <path d="M 306 54 Q 385 28 455 50" fill="none" stroke="#2563EB" strokeWidth="3" strokeDasharray="5 3" />
            <circle cx="460" cy="54" r="7" fill="#2563EB" />
            <text x="385" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Décision prise maintenant pour plus tard
            </text>
          </g>
        )}

        {kind === "future_plan" && (
          <g>
            <rect x="240" y="47" width="60" height="14" rx="7" fill="#DBEAFE" />
            <line x1="300" y1="54" x2="465" y2="54" stroke="#2563EB" strokeWidth="3.5" />
            <circle cx="470" cy="54" r="7" fill="#2563EB" />
            <text x="385" y="22" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Plan déjà décidé avant de parler
            </text>
          </g>
        )}

        {kind === "conditional" && (
          <g>
            <circle cx="240" cy="54" r="6" fill="#D97706" />
            <path d="M 246 54 L 330 34 L 460 34" fill="none" stroke="#2563EB" strokeWidth="2.5" />
            <path d="M 246 54 L 330 68 L 460 68" fill="none" stroke="#94A3B8" strokeWidth="2" strokeDasharray="4 3" />
            <circle cx="460" cy="34" r="6" fill="#2563EB" />
            <text x="360" y="20" textAnchor="middle" className="fill-blue-700 text-[11px] font-semibold">
              Si condition → Conséquence (réelle ou hypothétique)
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}
