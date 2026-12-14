import { ArrowLeftRight, Volume2 } from "lucide-react";

/**
 * Tactile language input/output routing panel with mechanical swap control.
 */
export default function LanguageRouter({
  isHindiToEnglish,
  isBusy,
  ui,
  onToggleDirection,
}) {
  return (
    <div className="language-router" role="group" aria-label={ui.languages}>
      <div className="route-bay route-source">
        <span className="route-caption">{ui.sourceCaption}</span>
        <div className="route-identity">
          <span className="route-glyph route-glyph-source" aria-hidden="true">
            {isHindiToEnglish ? "अ" : "A"}
          </span>
          <div className="route-meta">
            <strong>{ui.sourceName}</strong>
            <small>
              {ui.sourceDetail} · <code>{isHindiToEnglish ? "HI-IN" : "EN-IN"}</code>
            </small>
          </div>
        </div>
      </div>

      <div className="route-swap-slot">
        <button
          type="button"
          className={`direction-swap-btn ${!isHindiToEnglish ? "is-swapped" : ""}`}
          onClick={onToggleDirection}
          disabled={isBusy}
          aria-label={
            isHindiToEnglish
              ? "Switch translation direction to English to Hindi"
              : "अनुवाद की दिशा हिंदी से अंग्रेज़ी में बदलें"
          }
          title={
            isHindiToEnglish
              ? "Hindi ↔ English (Click to swap)"
              : "English ↔ Hindi (बदलने के लिए क्लिक करें)"
          }
        >
          <ArrowLeftRight size={16} strokeWidth={2} className="swap-icon" />
        </button>
      </div>

      <div className="route-bay route-target">
        <span className="route-caption">{ui.targetCaption}</span>
        <div className="route-identity">
          <span className="route-glyph route-glyph-target" aria-hidden="true">
            <Volume2 size={18} strokeWidth={2} />
          </span>
          <div className="route-meta">
            <strong>{ui.targetName}</strong>
            <small>
              {ui.targetDetail} · <code>{isHindiToEnglish ? "EN-IN" : "HI-IN"}</code>
            </small>
          </div>
        </div>
      </div>
    </div>
  );
}
