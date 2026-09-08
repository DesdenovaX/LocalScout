import { getDataGeneration, isDataGenerationCurrent } from "../services/dataMaintenance";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ExpoSpeechRecognitionModule, useSpeechRecognitionEvent } from "expo-speech-recognition";
import { ExtractedShoppingItem, extractShoppingItems } from "../services/voiceExtraction";
import { requestSpeechPermission } from "../services/permissions";

type VoiceInputOptions = {
  extractShoppingItems?: boolean;
  alternateLanguages?: string[];
  silenceMs?: number;
  endGraceMs?: number;
  continuous?: boolean;
};

let activeVoiceSessionId: string | undefined;
let voiceSessionSequence = 0;
const DEFAULT_ALTERNATE_LANGUAGES = ["ar-EG", "en-US"];

export function useVoiceInput(
  onResult: (items: ExtractedShoppingItem[], transcript: string, isCurrent: () => boolean) => void | Promise<void>,
  options: VoiceInputOptions = {}
) {
  const extractItems = options.extractShoppingItems ?? true;
  const alternateLanguages = options.alternateLanguages ?? DEFAULT_ALTERNATE_LANGUAGES;
  const silenceMs = options.silenceMs ?? 2_000;
  const endGraceMs = options.endGraceMs ?? Math.max(silenceMs + 2_500, 6_000);
  const continuous = options.continuous ?? true;
  const [isRecording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState("");
  const [error, setError] = useState<string | undefined>();
  const silenceTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const restartTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const processing = useRef(false);
  const manuallyStopping = useRef(false);
  // Token that invalidates in-flight start()s across stop()/unmount so a
  // permission-prompt resolve cannot resurrect recognition afterwards
  // (audit P1).
  const startGeneration = useRef(0);
  const currentLanguage = useRef("ar-EG");
  const currentRecognitionLanguages = useRef<string[]>(DEFAULT_ALTERNATE_LANGUAGES);
  const accumulatedTranscript = useRef("");
  const currentSegment = useRef("");
  const sessionId = useRef("");
  const sessionDataGeneration = useRef(getDataGeneration());
  const latestTranscript = useRef("");
  const lastScheduledTranscript = useRef("");

  const isActiveSession = useCallback(
    () => activeVoiceSessionId === sessionId.current && isDataGenerationCurrent(sessionDataGeneration.current),
    []
  );

  const clearSilenceTimer = useCallback(() => {
    if (silenceTimer.current) {
      clearTimeout(silenceTimer.current);
      silenceTimer.current = undefined;
    }
  }, []);

  const clearRestartTimer = useCallback(() => {
    if (restartTimer.current) {
      clearTimeout(restartTimer.current);
      restartTimer.current = undefined;
    }
  }, []);

  const mergeTranscript = useCallback((prefix: string, segment: string) => {
    const cleanPrefix = prefix.trim();
    const cleanSegment = segment.trim();
    if (!cleanPrefix) {
      return cleanSegment;
    }
    if (!cleanSegment) {
      return cleanPrefix;
    }
    if (cleanPrefix.endsWith(cleanSegment)) {
      return cleanPrefix;
    }
    return `${cleanPrefix} ${cleanSegment}`.replace(/\s+/g, " ").trim();
  }, []);

  const startRecognition = useCallback(
    (language: string, recognitionLanguages: string[]) => {
      ExpoSpeechRecognitionModule.start({
        lang: language,
        interimResults: true,
        maxAlternatives: 1,
        continuous,
        requiresOnDeviceRecognition: false,
        addsPunctuation: true,
        contextualStrings: recognitionLanguages,
      });
    },
    [continuous]
  );

  const finishTranscript = useCallback(
    async (text: string) => {
      const clean = text.trim();
      if (!clean || processing.current || !isActiveSession()) {
        return;
      }
      const token = sessionId.current;
      const dataGeneration = sessionDataGeneration.current;
      const isCurrent = () => activeVoiceSessionId === token && sessionId.current === token && isDataGenerationCurrent(dataGeneration);
      processing.current = true;
      clearSilenceTimer();
      clearRestartTimer();
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        // Stopping can throw if the native recognizer already ended.
      }
      // Recording has ended even if AI extraction still needs a moment.
      setRecording(false);
      try {
        let extracted: ExtractedShoppingItem[] = [];
        if (extractItems) {
          try {
            extracted = await extractShoppingItems(clean);
          } catch {
            if (!isCurrent()) return;
            extracted = [{ serviceName: clean }];
            setError("extraction");
          }
        }
        if (isCurrent()) await onResult(extracted, clean, isCurrent);
      } catch {
        // A callback failure must not deliver the same item a second time.
        if (isCurrent()) setError("result");
      } finally {
        if (sessionId.current === token) {
          setRecording(false);
          processing.current = false;
          if (activeVoiceSessionId === token) activeVoiceSessionId = undefined;
        }
      }
    },
    [clearRestartTimer, clearSilenceTimer, extractItems, isActiveSession, onResult]
  );

  const scheduleFinish = useCallback(
    (text: string, delayMs = silenceMs) => {
      clearSilenceTimer();
      const clean = text.trim();
      if (!clean) {
        return;
      }
      silenceTimer.current = setTimeout(() => {
        void finishTranscript(clean);
      }, delayMs);
    },
    [clearSilenceTimer, finishTranscript, silenceMs]
  );

  const restartAfterNativeEnd = useCallback(() => {
    clearRestartTimer();
    restartTimer.current = setTimeout(() => {
      if (!isActiveSession() || processing.current || manuallyStopping.current) {
        return;
      }
      try {
        startRecognition(currentLanguage.current, currentRecognitionLanguages.current);
      } catch {
        scheduleFinish(latestTranscript.current, 250);
      }
    }, 250);
  }, [clearRestartTimer, isActiveSession, scheduleFinish, startRecognition]);

  useSpeechRecognitionEvent("result", async (event) => {
    if (!isActiveSession()) {
      return;
    }
    if (processing.current) {
      return;
    }
    const text = event.results[0]?.transcript ?? "";
    currentSegment.current = text;
    const combined = mergeTranscript(accumulatedTranscript.current, text);
    const previous = latestTranscript.current;
    latestTranscript.current = combined;
    setTranscript(combined);
    if (combined.trim() && combined !== previous) {
      lastScheduledTranscript.current = combined;
      scheduleFinish(combined);
      return;
    }
    if (combined.trim() && !silenceTimer.current) {
      lastScheduledTranscript.current = combined;
      scheduleFinish(combined, endGraceMs);
      return;
    }
    if (event.isFinal && combined.trim() && combined !== lastScheduledTranscript.current) {
      lastScheduledTranscript.current = combined;
      scheduleFinish(combined, Math.max(silenceMs, 3_000));
    }
  });

  useSpeechRecognitionEvent("error", (event) => {
    if (!isActiveSession()) {
      return;
    }
    setError(event.message);
    clearSilenceTimer();
    clearRestartTimer();
    setRecording(false);
    activeVoiceSessionId = undefined;
  });

  useSpeechRecognitionEvent("end", () => {
    if (!isActiveSession()) {
      return;
    }
    clearSilenceTimer();
    if (processing.current) return;
    if (manuallyStopping.current) {
      setRecording(false);
      activeVoiceSessionId = undefined;
      manuallyStopping.current = false;
      return;
    }
    if (latestTranscript.current.trim()) {
      accumulatedTranscript.current = latestTranscript.current;
      currentSegment.current = "";
      setRecording(true);
      scheduleFinish(latestTranscript.current, endGraceMs);
      restartAfterNativeEnd();
      return;
    }
    restartAfterNativeEnd();
  });

  const start = useCallback(
    async (language = "ar-EG") => {
      setError(undefined);
      setTranscript("");
      voiceSessionSequence += 1;
      const token = `voice-session-${voiceSessionSequence}`;
      sessionId.current = token;
      sessionDataGeneration.current = getDataGeneration();
      activeVoiceSessionId = token;
      startGeneration.current += 1;
      latestTranscript.current = "";
      lastScheduledTranscript.current = "";
      accumulatedTranscript.current = "";
      currentSegment.current = "";
      processing.current = false;
      manuallyStopping.current = false;
      clearSilenceTimer();
      clearRestartTimer();
      const generation = startGeneration.current;
      const permission = await requestSpeechPermission();
      if (
        startGeneration.current !== generation ||
        activeVoiceSessionId !== token ||
        !isDataGenerationCurrent(sessionDataGeneration.current)
      ) {
        // stop() or unmount happened while the permission prompt was open.
        return;
      }
      if (!permission.granted) {
        activeVoiceSessionId = undefined;
        setError("permission");
        return;
      }
      const recognitionLanguages = Array.from(new Set([language, ...alternateLanguages]));
      currentLanguage.current = language;
      currentRecognitionLanguages.current = recognitionLanguages;
      activeVoiceSessionId = sessionId.current;
      setRecording(true);
      try {
        startRecognition(language, recognitionLanguages);
      } catch (startError) {
        setError(startError instanceof Error ? startError.message : "start");
        setRecording(false);
        if (activeVoiceSessionId === sessionId.current) {
          activeVoiceSessionId = undefined;
        }
      }
    },
    [alternateLanguages, clearRestartTimer, clearSilenceTimer, startRecognition]
  );

  const stop = useCallback(() => {
    manuallyStopping.current = true;
    startGeneration.current += 1;
    clearSilenceTimer();
    clearRestartTimer();
    if (activeVoiceSessionId === sessionId.current) {
      try {
        ExpoSpeechRecognitionModule.stop();
      } catch {
        /* Already stopped. */
      }
    }
    setRecording(false);
    if (activeVoiceSessionId === sessionId.current) {
      activeVoiceSessionId = undefined;
    }
  }, [clearRestartTimer, clearSilenceTimer]);

  const toggle = useCallback(
    (language?: string) => {
      if (isRecording) {
        stop();
      } else {
        start(language);
      }
    },
    [isRecording, start, stop]
  );

  useEffect(
    () => () => {
      startGeneration.current += 1;
      clearSilenceTimer();
      clearRestartTimer();
      if (activeVoiceSessionId === sessionId.current) {
        activeVoiceSessionId = undefined;
        try {
          ExpoSpeechRecognitionModule.stop();
        } catch {
          // Already stopped — nothing to do.
        }
      }
    },
    [clearRestartTimer, clearSilenceTimer]
  );

  return useMemo(() => ({ isRecording, transcript, error, start, stop, toggle }), [error, isRecording, start, stop, toggle, transcript]);
}
