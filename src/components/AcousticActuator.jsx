import { AudioLines, Mic, Volume2, Waves } from "lucide-react";

const DIAL_TICKS = Array.from({ length: 48 }, (_, index) => index);

function formatDuration(totalSeconds) {
  const mins = String(Math.floor(totalSeconds / 60)).padStart(2, "0");
  const secs = String(totalSeconds % 60).padStart(2, "0");
  return `${mins}:${secs}`;
}

/**
 * Precision push-to-talk hardware actuator with graduated dial ring and live VU meter.
 */
export default function AcousticActuator({
  orbMode,
  isRecording,
  isSpeaking,
  isProcessing,
  isReplayPlaying,
  processingStage,
  audioLevel,
  meterLevels,
  recordingSeconds,
  isHindiToEnglish,
  ui,
  onPressStart,
  onPressEnd,
}) {
  const activeTickCount = isRecording
    ? Math.max(4, Math.round(audioLevel * 48))
    : isSpeaking
      ? 24
      : 0;

  const telemetryLabel = isRecording
    ? ui.telemetryRec
    : isSpeaking
      ? ui.telemetryOut
      : isProcessing
        ? processingStage === "stt"
          ? "01 · STT"
          : processingStage === "translate"
            ? "02 · TRANS"
            : processingStage === "tts"
              ? "03 · TTS"
              : "00 · WAV"
        : ui.telemetryIdle;

  return (
    <div className={`actuator-deck mode-${orbMode}`}>
      <div className="dial-assembly">
        {/* Graduated precision hardware scale */}
        <svg
          className="dial-scale"
          viewBox="0 0 240 240"
          aria-hidden="true"
        >
          <circle
            className="dial-track"
            cx="120"
            cy="120"
            r="104"
            fill="none"
          />
          {DIAL_TICKS.map((tick) => {
            const angle = (tick / 48) * 360 - 90;
            const isMajor = tick % 4 === 0;
            const innerR = isMajor ? 92 : 96;
            const outerR = 104;
            const rad = (angle * Math.PI) / 180;
            const x1 = 120 + innerR * Math.cos(rad);
            const y1 = 120 + innerR * Math.sin(rad);
            const x2 = 120 + outerR * Math.cos(rad);
            const y2 = 120 + outerR * Math.sin(rad);
            const isLit =
              isRecording && tick < activeTickCount;

            return (
              <line
                key={tick}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                className={`dial-tick ${isMajor ? "is-major" : ""} ${isLit ? "is-lit" : ""}`}
              />
            );
          })}

          {isProcessing && (
            <circle
              className="dial-scanner"
              cx="120"
              cy="120"
              r="86"
              fill="none"
            />
          )}
        </svg>

        {isRecording && (
          <div
            className="acoustic-ring"
            style={{
              transform: `scale(${1 + Math.min(0.18, audioLevel * 0.22)})`,
            }}
            aria-hidden="true"
          />
        )}

        {isSpeaking && <div className="output-pulse-ring" aria-hidden="true" />}

        <button
          type="button"
          className="voice-actuator"
          aria-label={
            isRecording
              ? isHindiToEnglish
                ? "रिकॉर्डिंग रोकने के लिए छोड़ें"
                : "Release to stop recording"
              : isHindiToEnglish
                ? "बोलने के लिए दबाकर रखें"
                : "Press and hold to speak"
          }
          aria-pressed={isRecording}
          disabled={isProcessing || isReplayPlaying}
          onPointerDown={(event) => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            onPressStart();
          }}
          onPointerUp={onPressEnd}
          onPointerCancel={onPressEnd}
          onKeyDown={(event) => {
            if (
              (event.key === " " || event.key === "Enter") &&
              !event.repeat
            ) {
              event.preventDefault();
              onPressStart();
            }
          }}
          onKeyUp={(event) => {
            if (event.key === " " || event.key === "Enter") {
              event.preventDefault();
              onPressEnd();
            }
          }}
        >
          <span className="actuator-bezel" aria-hidden="true" />
          <span className="actuator-led" aria-hidden="true" />
          <span className="actuator-icon" aria-hidden="true">
            {isRecording ? (
              <Mic size={30} strokeWidth={1.9} />
            ) : isSpeaking ? (
              <Volume2 size={30} strokeWidth={1.9} />
            ) : isProcessing ? (
              <Waves size={30} strokeWidth={1.9} />
            ) : (
              <AudioLines size={30} strokeWidth={1.9} />
            )}
          </span>
          <span className="actuator-micro-label" aria-hidden="true">
            {isRecording
              ? "LIVE"
              : isSpeaking
                ? "OUT"
                : isProcessing
                  ? "SYNC"
                  : "HOLD"}
          </span>
        </button>
      </div>

      {/* Live audio telemetry strip */}
      <div className="telemetry-strip" aria-hidden="true">
        <span className="telemetry-code">
          <span className="telemetry-dot" />
          {telemetryLabel}
        </span>

        <div className="vu-meter">
          {meterLevels.map((level, index) => (
            <span
              key={index}
              className={`vu-bar ${level > 0.52 ? "is-peak" : ""}`}
              style={{
                height: `${Math.max(14, Math.round(level * 100))}%`,
              }}
            />
          ))}
        </div>

        <span className="telemetry-time">
          {isRecording
            ? formatDuration(recordingSeconds)
            : isHindiToEnglish
              ? "HI→EN"
              : "EN→HI"}
        </span>
      </div>
    </div>
  );
}
