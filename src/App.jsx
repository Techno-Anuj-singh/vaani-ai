import { useEffect, useRef, useState } from "react";
import {
  Check,
  Headphones,
  Languages,
  Mic,
  RotateCcw,
  ShieldCheck,
  Volume2,
} from "lucide-react";
import AcousticActuator from "./components/AcousticActuator";
import LanguageRouter from "./components/LanguageRouter";
import "./App.css";

const API_BASE = "https://vaani-ai-backend-tj8p.onrender.com";
const METER_BARS = 24;
const IDLE_METER = Array.from({ length: METER_BARS }, () => 0.14);

function closeMeterHandles(frameRef, contextRef) {
  if (frameRef.current) {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = null;
  }

  if (contextRef.current) {
    contextRef.current.close().catch(() => {});
    contextRef.current = null;
  }
}

function audioBufferToWav(buffer) {
  const channels = buffer.numberOfChannels;
  const sampleRate = buffer.sampleRate;
  const samples = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = samples * blockAlign;

  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  function writeString(offset, value) {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  }

  writeString(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, "data");
  view.setUint32(40, dataSize, true);

  let offset = 44;

  for (let i = 0; i < samples; i++) {
    for (let channel = 0; channel < channels; channel++) {
      let sample = buffer.getChannelData(channel)[i];
      sample = Math.max(-1, Math.min(1, sample));

      const pcm = sample < 0 ? sample * 0x8000 : sample * 0x7fff;

      view.setInt16(offset, pcm, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: "audio/wav" });
}

export default function App() {
  const [replayCount, setReplayCount] = useState(0);
  const [hasReplay, setHasReplay] = useState(false);
  const [isReplayPlaying, setIsReplayPlaying] = useState(false);

  const [isRecording, setIsRecording] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingStage, setProcessingStage] = useState(null);
  const [hasError, setHasError] = useState(false);
  const [direction, setDirection] = useState("hi-en");
  const [status, setStatus] = useState("बात करने के लिए तैयार");

  const [audioLevel, setAudioLevel] = useState(0);
  const [meterLevels, setMeterLevels] = useState(IDLE_METER);
  const [recordingSeconds, setRecordingSeconds] = useState(0);

  const replayAudioRef = useRef(null);
  const activeAudioRef = useRef(null);
  const orbPressActiveRef = useRef(false);
  const stopAfterStartRef = useRef(false);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);

  const meterContextRef = useRef(null);
  const meterFrameRef = useRef(null);

  function stopAudioMeter() {
    closeMeterHandles(meterFrameRef, meterContextRef);
    setAudioLevel(0);
    setMeterLevels(IDLE_METER);
  }

  function startAudioMeter(stream) {
    stopAudioMeter();

    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 64;
      analyser.smoothingTimeConstant = 0.72;
      source.connect(analyser);

      const bins = new Uint8Array(analyser.frequencyBinCount);
      meterContextRef.current = ctx;

      const sampleFrame = () => {
        analyser.getByteFrequencyData(bins);

        let sum = 0;
        const bars = [];
        const usableBins = Math.min(bins.length, METER_BARS);

        for (let i = 0; i < METER_BARS; i++) {
          const binIndex = Math.floor((i / METER_BARS) * usableBins);
          const norm = bins[binIndex] / 255;
          sum += norm;
          bars.push(Math.max(0.14, Math.min(1, norm * 1.25)));
        }

        const avg = sum / METER_BARS;
        setAudioLevel(Math.min(1, avg * 1.9));
        setMeterLevels(bars);

        meterFrameRef.current = requestAnimationFrame(sampleFrame);
      };

      meterFrameRef.current = requestAnimationFrame(sampleFrame);
    } catch {
      // Non-critical visual telemetry; recording continues undisturbed.
    }
  }

  useEffect(() => {
    return () => {
      closeMeterHandles(meterFrameRef, meterContextRef);
      if (activeAudioRef.current) {
        activeAudioRef.current.pause();
        activeAudioRef.current = null;
      }
      replayAudioRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isRecording) return;

    const startTime = Date.now();
    const timer = setInterval(() => {
      setRecordingSeconds(Math.floor((Date.now() - startTime) / 1000));
    }, 250);

    return () => clearInterval(timer);
  }, [isRecording]);

  const isHindiToEnglish = direction === "hi-en";
  const sourceLanguage = isHindiToEnglish ? "hi-IN" : "en-IN";
  const targetLanguage = isHindiToEnglish ? "en-IN" : "hi-IN";

  const isSpeaking =
    isReplayPlaying ||
    status.toLowerCase().includes("speaking") ||
    status.includes("सुनाया जा रहा है");

  const orbMode = isRecording
    ? "listening"
    : isSpeaking
      ? "speaking"
      : isProcessing
        ? "processing"
        : "idle";

  // Subtle harmonic meter motion during translation / TTS playback
  useEffect(() => {
    if (isRecording || (!isProcessing && !isSpeaking)) return;

    let step = 0;
    const interval = setInterval(() => {
      step += 0.35;
      const amplitude = isSpeaking ? 0.62 : 0.36;
      const base = isSpeaking ? 0.28 : 0.2;

      setMeterLevels(
        Array.from({ length: METER_BARS }, (_, i) => {
          const wave = Math.sin(step + i * 0.48) * 0.5 + 0.5;
          const envelope = Math.sin((i / (METER_BARS - 1)) * Math.PI);
          return Math.max(0.14, base + wave * amplitude * (0.45 + 0.55 * envelope));
        })
      );
    }, 75);

    return () => clearInterval(interval);
  }, [isRecording, isProcessing, isSpeaking]);

  const displayedMeterLevels =
    !isRecording && !isProcessing && !isSpeaking ? IDLE_METER : meterLevels;

  const ui = isHindiToEnglish
    ? {
        voiceTranslation: "आवाज़ अनुवाद",
        protocolBadge: "टेक्स्ट-मुक्त · सीधा ऑडियो",
        eyebrow: "01 — सीधा आवाज़ अनुवाद",
        titleFirst: "दो भाषाएँ।",
        titleSecond: "एक बातचीत।",
        intro: "अपनी भाषा में स्वाभाविक बोलें। आपकी बात दूसरी भाषा में स्पष्ट आवाज़ में सुनें।",
        live: "लाइव अनुवादक",
        secure: "आवाज़ पर आधारित अनुभव",
        sourceCaption: "आप बोलते हैं",
        targetCaption: "आप सुनते हैं",
        sourceName: "हिंदी",
        sourceDetail: "हिन्दी",
        targetName: "अंग्रेज़ी",
        targetDetail: "English · India",
        listening: "सुन रहा हूँ",
        speaking: "अनुवाद सुनिए",
        processing: "अनुवाद तैयार हो रहा है",
        ready: "बात शुरू करें",
        readyStatus: "बात करने के लिए तैयार",
        listeningStatus: "ध्यान से सुन रहा हूँ… रोकने के लिए छोड़ें",
        preparing: "आपकी आवाज़ तैयार की जा रही है…",
        unsupported: "इस ब्राउज़र में रिकॉर्डिंग उपलब्ध नहीं है।",
        noAudio: "आवाज़ रिकॉर्ड नहीं हुई। फिर से कोशिश करें।",
        recordingFailed: "रिकॉर्डिंग विफल हुई। फिर से कोशिश करें।",
        microphone: "कृपया ब्राउज़र में माइक्रोफ़ोन की अनुमति दें।",
        wait: "इसमें कुछ पल लग सकते हैं",
        holdHint: "बोलने के लिए डायल को दबाकर रखें (या Spacebar दबाएँ)",
        speakNaturally: "स्वाभाविक बोलें",
        speakDetail: "हिंदी में, अपने अंदाज़ में",
        translate: "सटीक अनुवाद",
        translateDetail: "पर्दे के पीछे त्वरित प्रोसेसिंग",
        hear: "अंग्रेज़ी सुनें",
        hearDetail: "स्पष्ट आवाज़ में अनुवाद",
        noText: "स्क्रीन पर कोई टेक्स्ट नहीं",
        audioTranslation: "आवाज़ में अनुवाद",
        privacy: "आपकी बातचीत पूरी तरह आवाज़ पर आधारित है। अनुवाद स्क्रीन पर नहीं दिखाए जाते।",
        footer: "उन बातचीतों के लिए जो मायने रखती हैं।",
        languages: "हिंदी ↔ अंग्रेज़ी",
        modeStandby: "तैयार",
        modeRec: "रिकॉर्डिंग",
        modeProc: "प्रोसेसिंग",
        modeOut: "ऑडियो आउटपुट",
        telemetryIdle: "स्टैंडबाय",
        telemetryRec: "माइक लाइव",
        telemetryOut: "आउटपुट",
        replayBtn: "अनुवाद दोबारा सुनें",
        replayPlaying: "फिर से सुनाया जा रहा है…",
        replayLeft: (n) => `${n} / 3 शेष`,
        replayEmpty: "अनुवाद के बाद उपलब्ध",
      }
    : {
        voiceTranslation: "Voice translation",
        protocolBadge: "AUDIO-FIRST · ZERO ON-SCREEN TEXT",
        eyebrow: "01 — LIVE INTERPRETER",
        titleFirst: "Two languages.",
        titleSecond: "One conversation.",
        intro: "Speak naturally in your language. Hear your words spoken back in another.",
        live: "LIVE TRANSLATOR",
        secure: "Voice-first experience",
        sourceCaption: "YOU SPEAK",
        targetCaption: "YOU HEAR",
        sourceName: "English",
        sourceDetail: "English · India",
        targetName: "Hindi",
        targetDetail: "हिन्दी",
        listening: "Listening",
        speaking: "Listen to your translation",
        processing: "Translating your words",
        ready: "Ready to converse",
        readyStatus: "Ready when you are",
        listeningStatus: "Listening carefully… release when finished",
        preparing: "Preparing your voice…",
        unsupported: "Recording is not supported in this browser.",
        noAudio: "No audio captured. Please try again.",
        recordingFailed: "Recording failed. Please try again.",
        microphone: "Please allow microphone access in your browser.",
        wait: "This usually takes a few moments",
        holdHint: "Press and hold the dial — or hold Spacebar — to speak",
        speakNaturally: "Speak naturally",
        speakDetail: "In English, at your own pace",
        translate: "We translate",
        translateDetail: "Processed silently behind the scenes",
        hear: "Hear Hindi",
        hearDetail: "Spoken aloud clearly",
        noText: "No text shown on screen",
        audioTranslation: "Audio translation",
        privacy: "Your conversation stays voice-first. Transcripts and translations never appear on screen.",
        footer: "Made for conversations that matter.",
        languages: "ENGLISH ↔ HINDI",
        modeStandby: "STANDBY",
        modeRec: "REC · LIVE",
        modeProc: "PROCESSING",
        modeOut: "AUDIO OUT",
        telemetryIdle: "STANDBY",
        telemetryRec: "MIC LIVE",
        telemetryOut: "PLAYBACK",
        replayBtn: "Replay translation",
        replayPlaying: "Playing again…",
        replayLeft: (n) => `${n} / 3 LEFT`,
        replayEmpty: "Available after translation",
      };

  async function playAudioBlob(blob) {
    const audioUrl = URL.createObjectURL(blob);
    const audio = new Audio(audioUrl);
    activeAudioRef.current = audio;

    setIsReplayPlaying(true);

    try {
      await new Promise((resolve, reject) => {
        audio.onended = resolve;
        audio.onerror = () =>
          reject(new Error("Unable to play the generated audio."));

        audio.play().catch(reject);
      });
    } finally {
      URL.revokeObjectURL(audioUrl);
      if (activeAudioRef.current === audio) {
        activeAudioRef.current = null;
      }
      setIsReplayPlaying(false);
    }
  }

  async function speakTranslation(text) {
    setProcessingStage("tts");

    const response = await fetch(`${API_BASE}/api/tts`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        text,
        language: targetLanguage,
      }),
    });

    if (!response.ok) {
      const error = await response.json().catch(() => ({}));
      throw new Error(
        error.error || "Could not generate translated speech."
      );
    }

    const audioBlob = await response.blob();

    // Save the generated audio for replay.
    replayAudioRef.current = audioBlob;
    setReplayCount(0);
    setHasReplay(true);

    setStatus(
      isHindiToEnglish
        ? "आपका अंग्रेज़ी अनुवाद सुनाया जा रहा है"
        : "Your Hindi translation is being spoken"
    );

    await playAudioBlob(audioBlob);
  }

  async function replayTranslation() {
    if (
      !replayAudioRef.current ||
      replayCount >= 3 ||
      isReplayPlaying ||
      isProcessing
    ) {
      return;
    }

    setHasError(false);
    setReplayCount((count) => count + 1);

    setStatus(
      isHindiToEnglish
        ? "अनुवाद दोबारा सुनाया जा रहा है"
        : "Playing your translation again"
    );

    try {
      await playAudioBlob(replayAudioRef.current);
      setStatus(
        isHindiToEnglish
          ? "हो गया! अब आप फिर से बात कर सकते हैं।"
          : "All done! Ready for another conversation."
      );
    } catch (error) {
      console.error("Replay error:", error);
      setHasError(true);
      setStatus(
        isHindiToEnglish
          ? "अनुवाद दोबारा चलाने में समस्या हुई।"
          : "Unable to replay the translation."
      );
    }
  }

  async function processRecording(recordedBlob) {
    setIsProcessing(true);
    setHasError(false);
    setProcessingStage("preparing");
    replayAudioRef.current = null;
    setHasReplay(false);
    setReplayCount(0);

    try {
      setStatus(ui.preparing);

      const audioContext = new AudioContext();
      let wavBlob;

      try {
        const audioData = await recordedBlob.arrayBuffer();
        const decodedAudio = await audioContext.decodeAudioData(audioData);
        wavBlob = audioBufferToWav(decodedAudio);
      } finally {
        await audioContext.close();
      }

      // Step 1: Recognize speech in the selected source language.
      setProcessingStage("stt");
      setStatus(
        isHindiToEnglish
          ? "आपकी हिंदी समझी जा रही है…"
          : "Understanding your English…"
      );

      const formData = new FormData();
      formData.append("audio", wavBlob, "recording.wav");
      formData.append("languageCode", sourceLanguage);

      const sttResponse = await fetch(`${API_BASE}/api/stt`, {
        method: "POST",
        body: formData,
      });

      const sttData = await sttResponse.json();

      if (!sttResponse.ok) {
        throw new Error(
          sttData.error ||
            (isHindiToEnglish
              ? "Speech recognition failed."
              : "आवाज़ पहचानने में समस्या हुई।")
        );
      }

      const recognizedText = sttData.transcript;

      if (!recognizedText || !recognizedText.trim()) {
        throw new Error(
          isHindiToEnglish
            ? "No speech was recognized. Please try again."
            : "आवाज़ समझ नहीं आई। कृपया फिर से कोशिश करें।"
        );
      }

      // Step 2: Translate in the selected direction.
      setProcessingStage("translate");
      setStatus(
        isHindiToEnglish
          ? "आपके संदेश का अंग्रेज़ी में अनुवाद हो रहा है…"
          : "Translating your message into Hindi…"
      );

      const translationResponse = await fetch(`${API_BASE}/api/translate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: recognizedText,
          sourceLanguage,
          targetLanguage,
        }),
      });

      const translationData = await translationResponse.json();

      if (!translationResponse.ok) {
        throw new Error(
          translationData.error ||
            (isHindiToEnglish ? "Translation failed." : "अनुवाद नहीं हो पाया।")
        );
      }

      const translatedText = translationData.translatedText;

      if (!translatedText || !translatedText.trim()) {
        throw new Error(
          isHindiToEnglish
            ? "No English translation was returned."
            : "हिंदी अनुवाद नहीं मिला।"
        );
      }

      // Step 3: Speak the translated result.
      await speakTranslation(translatedText);

      setStatus(
        isHindiToEnglish
          ? "हो गया! अब आप फिर से बात कर सकते हैं।"
          : "All done! Ready for another conversation."
      );
    } catch (error) {
      console.error("Voice translation error:", error);
      setHasError(true);

      setStatus(
        error.message ||
          (isHindiToEnglish
            ? "Something went wrong. Please try again."
            : "कुछ गड़बड़ हुई। कृपया फिर से कोशिश करें।")
      );
    } finally {
      setIsProcessing(false);
      setProcessingStage(null);
    }
  }

  async function startListening() {
    if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) {
      setHasError(true);
      setStatus(ui.unsupported);
      return;
    }

    setHasError(false);
    let stream;

    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      audioChunksRef.current = [];
      mediaRecorderRef.current = recorder;

      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) {
          audioChunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        stopAudioMeter();
        setIsRecording(false);
        stream.getTracks().forEach((track) => track.stop());

        const recordedBlob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });

        if (!recordedBlob.size) {
          setHasError(true);
          setStatus(ui.noAudio);
          return;
        }

        await processRecording(recordedBlob);
      };

      recorder.onerror = () => {
        stopAudioMeter();
        stream.getTracks().forEach((track) => track.stop());
        setIsRecording(false);
        setHasError(true);
        setStatus(ui.recordingFailed);
      };

      recorder.start();

      if (stopAfterStartRef.current || !orbPressActiveRef.current) {
        stopAfterStartRef.current = false;
        recorder.stop();
        return;
      }

      setRecordingSeconds(0);
      startAudioMeter(stream);
      setIsRecording(true);
      setStatus(ui.listeningStatus);
    } catch (error) {
      stopAudioMeter();
      if (stream) {
        stream.getTracks().forEach((track) => track.stop());
      }

      console.error("Microphone error:", error);
      setHasError(true);
      setStatus(ui.microphone);
    }
  }

  function stopListening() {
    const recorder = mediaRecorderRef.current;

    if (recorder && recorder.state !== "inactive") {
      setStatus(ui.preparing);
      recorder.stop();
    }
  }

  function handleOrbPressStart() {
    if (isProcessing || isRecording || isReplayPlaying) return;

    orbPressActiveRef.current = true;
    stopAfterStartRef.current = false;

    startListening();
  }

  function handleOrbPressEnd() {
    orbPressActiveRef.current = false;

    if (isRecording) {
      stopListening();
    } else {
      // Handles releasing before microphone permission resolves.
      stopAfterStartRef.current = true;
    }
  }

  function handleToggleDirection() {
    if (isRecording || isProcessing || isReplayPlaying) return;

    const nextDirection = direction === "hi-en" ? "en-hi" : "hi-en";
    setDirection(nextDirection);
    setHasError(false);
    setStatus(
      nextDirection === "hi-en" ? "बात करने के लिए तैयार" : "Ready when you are"
    );
  }

  const modeBadgeLabel = isRecording
    ? ui.modeRec
    : isSpeaking
      ? ui.modeOut
      : isProcessing
        ? ui.modeProc
        : ui.modeStandby;

  const replaysRemaining = Math.max(0, 3 - replayCount);

  return (
    <div className="vaani-page">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Vaani AI home">
          <svg
            className="brand-mark"
            width="36"
            height="36"
            viewBox="0 0 36 36"
            fill="none"
            aria-hidden="true"
          >
            <rect width="36" height="36" rx="7" fill="#20211F" />
            <rect x="9.5" y="13" width="2.5" height="10" rx="1.25" fill="#F5F4EF" />
            <rect x="14.75" y="8.5" width="2.5" height="19" rx="1.25" fill="#F5F4EF" />
            <rect x="20" y="11.5" width="2.5" height="13" rx="1.25" fill="#F5F4EF" />
            <circle cx="26.5" cy="18" r="2.25" fill="#FF6038" />
          </svg>
          <span className="brand-wordmark">
            <strong>
              vaani<span className="brand-dot">.</span>
            </strong>
            <small>VOICE-FIRST TRANSLATOR</small>
          </span>
        </a>

        <div className="topbar-meta">
          <span className="protocol-pill">
            <span className="protocol-led" aria-hidden="true" />
            {ui.protocolBadge}
          </span>
        </div>
      </header>

      <main className="console-grid" id="home">
        {/* Left column: Editorial context & signal path */}
        <section className="editorial-rail" aria-label="About Vaani">
          <div className="eyebrow">
            <span className="eyebrow-swatch" aria-hidden="true" />
            <span>{ui.eyebrow}</span>
          </div>

          <h1 className="hero-title">
            {ui.titleFirst}
            <br />
            <span className="hero-title-muted">{ui.titleSecond}</span>
          </h1>

          <p className="hero-intro">{ui.intro}</p>

          <ol className="signal-chain" aria-label="How translation works">
            <li className="signal-step">
              <span className="step-index">01</span>
              <div className="step-body">
                <strong>{ui.speakNaturally}</strong>
                <small>{ui.speakDetail}</small>
              </div>
              <Mic className="step-glyph" size={16} strokeWidth={1.8} />
            </li>

            <li className="signal-step">
              <span className="step-index">02</span>
              <div className="step-body">
                <strong>{ui.translate}</strong>
                <small>{ui.translateDetail}</small>
              </div>
              <Languages className="step-glyph" size={16} strokeWidth={1.8} />
            </li>

            <li className="signal-step">
              <span className="step-index">03</span>
              <div className="step-body">
                <strong>{ui.hear}</strong>
                <small>{ui.hearDetail}</small>
              </div>
              <Volume2 className="step-glyph" size={16} strokeWidth={1.8} />
            </li>
          </ol>

          <div className="privacy-ledger">
            <ShieldCheck size={16} strokeWidth={1.8} className="privacy-icon" />
            <p>{ui.privacy}</p>
          </div>
        </section>

        {/* Right column: Precision audio-translation instrument */}
        <section
          className="instrument-console"
          aria-label="Voice translator console"
        >
          <div className="console-header">
            <span className={`mode-badge mode-${orbMode}`}>
              <span className="mode-led" aria-hidden="true" />
              {modeBadgeLabel}
            </span>

            <span className="console-spec">
              <Check size={13} strokeWidth={2.2} />
              {ui.noText}
            </span>
          </div>

          <LanguageRouter
            isHindiToEnglish={isHindiToEnglish}
            isBusy={isRecording || isProcessing || isReplayPlaying}
            ui={ui}
            onToggleDirection={handleToggleDirection}
          />

          <AcousticActuator
            orbMode={orbMode}
            isRecording={isRecording}
            isSpeaking={isSpeaking}
            isProcessing={isProcessing}
            isReplayPlaying={isReplayPlaying}
            processingStage={processingStage}
            audioLevel={audioLevel}
            meterLevels={displayedMeterLevels}
            recordingSeconds={recordingSeconds}
            isHindiToEnglish={isHindiToEnglish}
            ui={ui}
            onPressStart={handleOrbPressStart}
            onPressEnd={handleOrbPressEnd}
          />

          <div className="status-readout" aria-live="polite">
            <h2 className="status-heading">
              {isRecording
                ? ui.listening
                : isSpeaking
                  ? ui.speaking
                  : isProcessing
                    ? ui.processing
                    : ui.ready}
            </h2>
            <p className={`status-message ${hasError ? "is-error" : ""}`}>
              {status}
            </p>
            <p className="hold-hint">
              {isRecording
                ? ui.listeningStatus
                : isProcessing
                  ? ui.wait
                  : ui.holdHint}
            </p>
          </div>

          <div className="replay-deck">
            <button
              type="button"
              className="replay-button"
              onClick={replayTranslation}
              disabled={
                !hasReplay ||
                replayCount >= 3 ||
                isProcessing ||
                isReplayPlaying
              }
            >
              {isReplayPlaying ? (
                <span className="button-spinner" aria-hidden="true" />
              ) : hasReplay ? (
                <RotateCcw size={16} strokeWidth={2} />
              ) : (
                <Headphones size={16} strokeWidth={2} />
              )}
              <span>{isReplayPlaying ? ui.replayPlaying : ui.replayBtn}</span>
            </button>

            <div className="replay-budget">
              <div className="replay-pips" aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <span
                    key={index}
                    className={`replay-pip ${
                      hasReplay && index < replaysRemaining ? "is-active" : ""
                    }`}
                  />
                ))}
              </div>
              <span className="replay-count-label">
                {hasReplay ? ui.replayLeft(replaysRemaining) : ui.replayEmpty}
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="site-footer">
        <span className="footer-brand">
          vaani by Anuj Singh<span>.</span>
        </span>
        <span className="footer-tagline">{ui.footer}</span>
        <span className="footer-langs">{ui.languages}</span>
      </footer>
    </div>
  );
}
