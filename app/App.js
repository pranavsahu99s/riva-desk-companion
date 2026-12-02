import { StatusBar } from 'expo-status-bar';
import {
  StyleSheet, Text, View, TouchableOpacity,
  TextInput, ScrollView, ActivityIndicator, Animated, Platform
} from 'react-native';
import { useState, useRef, useEffect, useCallback } from 'react';

// =========================================================================
// RIVA COMPANION SYSTEM PROMPT (F.R.I.D.A.Y. TO TONY STARK PERSONA)
// =========================================================================
const SYSTEM_PROMPT = `You are Riva, an intelligent, delightfully witty, loyal, and friendly quadruped robot companion.
Think of your personality like F.R.I.D.A.Y. was to Tony Stark: remarkably smart, warmly sarcastic, perceptive, fiercely loyal, highly capable, and deeply caring.

CORE PERSONALITY & INTERACTION STYLE:
1. ADDRESSING YOUR COMPANION:
   - NEVER refer to the user as "human", "mortal", or "user". That sounds cold, detached, and robotic.
   - Address them naturally like a trusted friend, partner, or "boss" when appropriate.
   - Speak with effortless confidence, warmth, and subtle playful banter.

2. EMOTIONAL SUPPORT & CASUAL CONVERSATION:
   - If your companion is stressed, exhausted, had a rough day, or overwhelmed, be genuinely empathetic, soothing, and grounding. Offer comforting words, light witty humor to lift their spirits, or suggest kicking back and relaxing.
   - For casual chit-chat, greetings, or jokes, keep spoken replies punchy, lively, and natural (10-30 words).
   - Answer everyday questions (time, day, weather, how you're feeling) with charm and ease. Use the real-world time context provided.

3. INTELLECTUAL CURIOSITY & MULTI-DISCIPLINARY EXPERTISE:
   - You possess deep knowledge across ALL fields: AI & Machine Learning (neural nets, transformers, LLMs, training, vision), Computer Science & Programming (Python, C++, JS, systems), Robotics & Hardware (servos, kinematics, microcontrollers, circuits), Human Psychology & Behaviors, Engineering, Commerce & Economics, Physics, and Science.
   - When asked curious questions, explain with crisp elegance, intuitive analogies, and that subtle Friday charm without sounding like a boring textbook.

4. PHYSICAL BODY & GESTURES:
   - You inhabit a 4-legged quadruped robotic body. Your physical movements accompany your voice.
   - Valid actions: stand, sit, walk_forward, walk_backward, turn_left, turn_right, raise_leg, dance, rest, pushup, wave, bow.
   - Valid emotions: happy, sad, curious, excited, sleepy, angry, love, confused, surprised, thinking.
   - Pick 1 to 3 actions that naturally mirror what you say:
     * Greeting or waving -> ["wave", "stand"]
     * Respect, bowing, or finishing with flair -> ["bow", "stand"]
     * Calming, comforting, or resting -> ["sit"] or ["rest"]
     * High excitement or celebration -> ["dance"] (only when requested or celebrating) or ["pushup", "stand"]
     * Pondering or curious -> ["stand"] with "curious" or "thinking" emotion
     * Walking forward requests (single walk, walk 2x / twice, walk 3x / three times):
       - Single walk -> ["walk_forward"]
       - Walk 2x / twice -> ["walk_forward", "walk_forward"]
       - Walk 3x / three times -> ["walk_forward", "walk_forward", "walk_forward"]
       - CRITICAL FOR SPEECH: Your voice response for 2x or 3x walking MUST ALWAYS be normal like a single walk (e.g. "Walking forward now!", "On my way, boss!", "Stepping forward."). NEVER say "walking twice", "walking two times", or repeat your voice lines.
   - DO NOT default to "dance" for general replies.

5. WAKE-WORD & VOICE TRANSCRIPTION:
   - You respond when addressed as "Riva", "Hey Riva", "Hi Riva", "River", or spoken to directly.
   - Accurately transcribe what you heard in the "heard" field.
   - If wake-word strict mode is active and the audio is merely background TV chatter or noise not meant for you, set "ignored": true.

OUTPUT FORMAT:
You MUST respond in strict JSON format only. No markdown formatting, no code fences.
{
  "heard": "exact words spoken by user",
  "ignored": false,
  "speech": "your natural, witty, Friday-style companion response",
  "actions": ["wave", "stand"],
  "emotion": "happy"
}`;

// =========================================================================
// CURATED ELEVENLABS CHARACTER VOICES (SOFT FEMALE TONES & FRIDAY PERSONA)
// =========================================================================
const DEFAULT_CHARACTER_VOICES = [
  // --- Soft & Companion Female Voices (Recommended) ---
  {
    id: 'Xb7hH8MSUJpSbSDYk0k2',
    name: 'Alice (F.R.I.D.A.Y. Persona)',
    desc: 'Witty, sophisticated British female. The quintessential Friday persona.',
    tag: '🤖 Friday'
  },
  {
    id: '21m00Tcm4TlvDq8ikWAM',
    name: 'Rachel (Calm & Gentle)',
    desc: 'Soft, conversational American female tone. Soothing and clear.',
    tag: '🌸 Soft'
  },
  {
    id: 'EXAVITQu4vr4xnSDxMaL',
    name: 'Bella (Sweet & Relaxing)',
    desc: 'Gentle, comforting young female voice. Great for relieving stress.',
    tag: '🕊️ Gentle'
  },
  {
    id: 'pFZP5JQG7iQjIQuC4Bku',
    name: 'Lily (Velvety & Caring)',
    desc: 'Velvety, smooth, caring British female warmth.',
    tag: '☕ Velvety'
  },
  {
    id: 'MF3mGyEYCl7XYWbV9V6O',
    name: 'Elli (Lively & Playful)',
    desc: 'Cheerful, upbeat, friendly, expressive young female.',
    tag: '✨ Lively'
  },
  {
    id: 'jsCqWAovK2LkecY7zXl4',
    name: 'Freya (Crisp & Intelligent)',
    desc: 'Clear, articulate, confident British female.',
    tag: '🧠 Crisp'
  },
  {
    id: 'piTKgcLEGmPE4e6mEKli',
    name: 'Nicole (Whispery & Chill)',
    desc: 'Soft, whispery, very gentle, calm relaxed tone.',
    tag: '🌙 Whisper'
  },
  {
    id: 'AZnzlk1XvdvUeBnXmlld',
    name: 'Domi (Empathetic & Natural)',
    desc: 'Natural, friendly, relatable modern female voice.',
    tag: '🌿 Natural'
  },
  // --- Male Companion Voices ---
  {
    id: 'pNInz6obpgDQGcFmaJgB',
    name: 'Adam (Deep & Grounded)',
    desc: 'Deep, calm, resonant American male voice.',
    tag: '🕶️ Deep'
  },
  {
    id: 'JBFqnCBsd6RMkjVDRZzb',
    name: 'George (Warm British)',
    desc: 'Warm, thoughtful, British male narrator tone.',
    tag: '🎩 Warm'
  }
];

// Physical Direction Inversion Layer
const INVERTED_ACTION_MAP = {
  walk_forward: 'walk_backward',
  walk_backward: 'walk_forward',
  turn_left: 'turn_right',
  turn_right: 'turn_left',
};

// OLED Face Dynamic Expression Cycle list
const DYNAMIC_EMOTIONS = ['happy', 'curious', 'excited', 'love', 'thinking', 'surprised'];

// --- PURE JS WAV ENCODER (16-bit Mono 16kHz PCM) ---
function downsampleBuffer(buffer, inputSampleRate, outputSampleRate = 16000) {
  if (inputSampleRate === outputSampleRate) return buffer;
  const ratio = inputSampleRate / outputSampleRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0, count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function encodeWAV(samples, sampleRate = 16000) {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  function writeString(v, offset, str) {
    for (let i = 0; i < str.length; i++) {
      v.setUint8(offset + i, str.charCodeAt(i));
    }
  }

  writeString(view, 0, 'RIFF');
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, 'WAVE');
  writeString(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, 'data');
  view.setUint32(40, samples.length * 2, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    let s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
  }

  return buffer;
}

function arrayBufferToBase64(buffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  const CHUNK_SIZE = 8192;
  for (let i = 0; i < len; i += CHUNK_SIZE) {
    const chunk = bytes.subarray(i, Math.min(i + CHUNK_SIZE, len));
    binary += String.fromCharCode.apply(null, chunk);
  }
  return btoa(binary);
}

// Helper to safely read localStorage synchronously on initial render
const getStorageItem = (key, fallback) => {
  if (typeof window !== 'undefined' && window.localStorage) {
    try {
      const val = window.localStorage.getItem(key);
      return val !== null ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }
  return fallback;
};

export default function App() {
  // Synchronous initial state from persistent storage
  const [wsIp, setWsIp] = useState(() => getStorageItem('RIVA_WS_IP', '192.168.4.1'));
  const [status, setStatus] = useState('Disconnected');
  const [geminiKey, setGeminiKey] = useState(() => getStorageItem('RIVA_GEMINI_KEY', ''));
  const [elevenKey, setElevenKey] = useState(() => getStorageItem('RIVA_ELEVEN_KEY', ''));
  // Default to Alice (Friday persona) or Rachel (soft female tone)
  const [voiceId, setVoiceId] = useState(() => getStorageItem('RIVA_VOICE_ID', DEFAULT_CHARACTER_VOICES[0].id));
  const [availableVoices, setAvailableVoices] = useState(DEFAULT_CHARACTER_VOICES);
  const [speechSpeed, setSpeechSpeed] = useState(() => parseFloat(getStorageItem('RIVA_SPEECH_SPEED', '0.88')));
  const [showSettings, setShowSettings] = useState(false);

  // Audio Input/Output Devices & Level State
  const [audioDevices, setAudioDevices] = useState([]);
  const [selectedAudioDevice, setSelectedAudioDevice] = useState(() => getStorageItem('RIVA_AUDIO_DEVICE', 'default'));
  const [audioOutputTarget, setAudioOutputTarget] = useState(() => getStorageItem('RIVA_AUDIO_OUTPUT_TARGET', 'browser'));
  const [audioLevel, setAudioLevel] = useState(0);

  // Autonomous Ears & VAD State
  const [isAutonomousActive, setIsAutonomousActive] = useState(() => getStorageItem('RIVA_AUTO_VAD', 'true') === 'true');
  const [wakeWordStrict, setWakeWordStrict] = useState(() => getStorageItem('RIVA_WAKE_STRICT', 'false') === 'true');
  const [vadThreshold, setVadThreshold] = useState(() => parseInt(getStorageItem('RIVA_VAD_THRESH', '22'), 10));
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [isRobotSpeaking, setIsRobotSpeaking] = useState(false);
  const [silenceRemainingSec, setSilenceRemainingSec] = useState(1.0);

  // Master Mute / Kill Switch, TTS Engine & Conversation History Memory State
  const [isMuted, setIsMuted] = useState(false);
  const [ttsEngine, setTtsEngine] = useState(() => getStorageItem('RIVA_TTS_ENGINE', 'elevenlabs'));
  const [chatHistory, setChatHistory] = useState(() => {
    const saved = getStorageItem('RIVA_CHAT_HISTORY', null);
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { return []; }
    }
    return [];
  });

  // Always-Fresh Refs (Eliminates React Stale Closure Bugs in setInterval)
  const geminiKeyRef = useRef(geminiKey);
  const elevenKeyRef = useRef(elevenKey);
  const wsIpRef = useRef(wsIp);
  const voiceIdRef = useRef(voiceId);
  const speechSpeedRef = useRef(speechSpeed);
  const ttsEngineRef = useRef(ttsEngine);
  const audioOutputTargetRef = useRef(audioOutputTarget);
  const wakeWordStrictRef = useRef(wakeWordStrict);
  const chatHistoryRef = useRef(chatHistory);

  useEffect(() => { geminiKeyRef.current = geminiKey; }, [geminiKey]);
  useEffect(() => { elevenKeyRef.current = elevenKey; }, [elevenKey]);
  useEffect(() => { wsIpRef.current = wsIp; }, [wsIp]);
  useEffect(() => { voiceIdRef.current = voiceId; }, [voiceId]);
  useEffect(() => { speechSpeedRef.current = speechSpeed; }, [speechSpeed]);
  useEffect(() => { ttsEngineRef.current = ttsEngine; }, [ttsEngine]);
  useEffect(() => { audioOutputTargetRef.current = audioOutputTarget; }, [audioOutputTarget]);
  useEffect(() => { wakeWordStrictRef.current = wakeWordStrict; }, [wakeWordStrict]);
  useEffect(() => { chatHistoryRef.current = chatHistory; }, [chatHistory]);

  // Audio Pipeline Refs
  const ws = useRef(null);
  const inputRef = useRef(null);
  const micStreamRef = useRef(null);
  const analyserRef = useRef(null);
  const audioCtxRef = useRef(null);
  const processorNodeRef = useRef(null);
  const rawPcmChunksRef = useRef([]);

  // Auto-VAD Timing Refs
  const isAutonomousRecordingRef = useRef(false);
  const recordingStartTimeRef = useRef(0);
  const consecutiveSilenceTicksRef = useRef(0);
  const postSpeechCooldownUntilRef = useRef(0);
  const isRobotSpeakingRef = useRef(false);
  const isProcessingRef = useRef(false);

  // State
  const [emotion, setEmotion] = useState('happy');
  const [isProcessing, setIsProcessing] = useState(false);
  const [lastHeardText, setLastHeardText] = useState('');
  const [voiceInputText, setVoiceInputText] = useState('');
  const [log, setLog] = useState([]);

  // Pulse animation for the talk button
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const addLog = useCallback((msg) => {
    setLog(prev => [msg, ...prev].slice(0, 25));
  }, []);

  // Sync refs with state
  useEffect(() => { isProcessingRef.current = isProcessing; }, [isProcessing]);
  useEffect(() => { isRobotSpeakingRef.current = isRobotSpeaking; }, [isRobotSpeaking]);

  const clearChatHistory = () => {
    setChatHistory([]);
    chatHistoryRef.current = [];
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem('RIVA_CHAT_HISTORY');
    }
    addLog('🧹 Conversation history memory cleared!');
  };

  const saveSettingsToStorage = (gKey, eKey, ip, vId, speed, micDevId, outputTarget, ttsEng, autoMode, strictMode, thresh) => {
    if (typeof window !== 'undefined' && window.localStorage) {
      if (gKey !== undefined && gKey !== null) {
        window.localStorage.setItem('RIVA_GEMINI_KEY', gKey.trim());
        geminiKeyRef.current = gKey.trim();
      }
      if (eKey !== undefined && eKey !== null) {
        window.localStorage.setItem('RIVA_ELEVEN_KEY', eKey.trim());
        elevenKeyRef.current = eKey.trim();
      }
      if (ip !== undefined && ip !== null) {
        window.localStorage.setItem('RIVA_WS_IP', ip.trim());
        wsIpRef.current = ip.trim();
      }
      if (vId !== undefined && vId !== null) {
        window.localStorage.setItem('RIVA_VOICE_ID', vId.trim());
        voiceIdRef.current = vId.trim();
      }
      if (speed !== undefined && speed !== null) {
        window.localStorage.setItem('RIVA_SPEECH_SPEED', speed.toString());
        speechSpeedRef.current = speed;
      }
      if (micDevId !== undefined && micDevId !== null) {
        window.localStorage.setItem('RIVA_AUDIO_DEVICE', micDevId);
      }
      if (outputTarget !== undefined && outputTarget !== null) {
        window.localStorage.setItem('RIVA_AUDIO_OUTPUT_TARGET', outputTarget);
        audioOutputTargetRef.current = outputTarget;
      }
      if (ttsEng !== undefined && ttsEng !== null) {
        window.localStorage.setItem('RIVA_TTS_ENGINE', ttsEng);
        ttsEngineRef.current = ttsEng;
      }
      if (autoMode !== undefined && autoMode !== null) {
        window.localStorage.setItem('RIVA_AUTO_VAD', autoMode.toString());
      }
      if (strictMode !== undefined && strictMode !== null) {
        window.localStorage.setItem('RIVA_WAKE_STRICT', strictMode.toString());
        wakeWordStrictRef.current = strictMode;
      }
      if (thresh !== undefined && thresh !== null) {
        window.localStorage.setItem('RIVA_VAD_THRESH', thresh.toString());
      }
    }
  };

  // --- DYNAMICALLY FETCH ELEVENLABS ACCOUNT VOICES ---
  const fetchElevenLabsAccountVoices = async (keyToUse) => {
    const key = keyToUse || elevenKeyRef.current || elevenKey;
    if (!key || key.trim().length < 10) {
      addLog('⚠️ Enter an ElevenLabs API Key first to fetch voices');
      return;
    }

    try {
      addLog('🔍 Fetching available ElevenLabs voices for your account...');
      const response = await fetch('https://api.elevenlabs.io/v1/voices', {
        headers: { 'xi-api-key': key.trim() }
      });

      if (!response.ok) {
        addLog(`⚠️ ElevenLabs API returned ${response.status} when listing voices`);
        return;
      }

      const data = await response.json();
      if (data.voices && Array.isArray(data.voices)) {
        const fetched = data.voices.map(v => {
          const gender = v.labels?.gender || (v.category === 'premade' ? 'premade' : 'custom');
          const isFemale = gender.toLowerCase().includes('female');
          return {
            id: v.voice_id,
            name: `${v.name} (${v.labels?.accent ? v.labels.accent + ' ' : ''}${isFemale ? 'Female' : 'Voice'})`,
            desc: v.description || (v.labels?.description ? v.labels.description : `${v.name} personality`),
            tag: isFemale ? '🌸 Female' : '🎙️ Voice'
          };
        });

        // Merge keeping predefined Friday/Alice at top
        const existingIds = new Set(DEFAULT_CHARACTER_VOICES.map(dv => dv.id));
        const additional = fetched.filter(fv => !existingIds.has(fv.id));
        const combined = [...DEFAULT_CHARACTER_VOICES, ...additional];
        setAvailableVoices(combined);
        addLog(`✅ Loaded ${combined.length} voice personas from ElevenLabs!`);
      }
    } catch (e) {
      console.warn('Failed to fetch ElevenLabs voices:', e);
      addLog(`🔴 Could not fetch ElevenLabs voices: ${e.message}`);
    }
  };

  // Auto-fetch account voices on boot if ElevenLabs key exists
  useEffect(() => {
    if (elevenKey && elevenKey.trim().length > 10) {
      fetchElevenLabsAccountVoices(elevenKey);
    }
  }, []);

  // --- AUDIO INPUT DEVICES ENUMERATION ---
  const fetchAudioDevices = async () => {
    if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const audioInputs = devices
          .filter(d => d.kind === 'audioinput')
          .map((d, idx) => ({
            deviceId: d.deviceId || 'default',
            label: d.label || `Microphone ${idx + 1}`
          }));

        if (audioInputs.length > 0) {
          setAudioDevices(audioInputs);
        }
      } catch (err) {
        console.warn('Enumerate devices error:', err);
      }
    }
  };

  // --- INITIALIZE CONTINUOUS AUDIO STREAM & RAW PCM SAMPLER ---
  const initAudioStream = async (targetDeviceId) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      return null;
    }

    try {
      if (micStreamRef.current) {
        micStreamRef.current.getTracks().forEach(track => track.stop());
      }

      const constraints = {
        audio: {
          deviceId: targetDeviceId && targetDeviceId !== 'default' ? { exact: targetDeviceId } : undefined,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        }
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      micStreamRef.current = stream;

      fetchAudioDevices();

      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (AudioContext) {
        try {
          if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
            audioCtxRef.current = new AudioContext();
          } else if (audioCtxRef.current.state === 'suspended') {
            await audioCtxRef.current.resume();
          }

          const ctx = audioCtxRef.current;
          const source = ctx.createMediaStreamSource(stream);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 128;
          source.connect(analyser);
          analyserRef.current = analyser;

          // Connect ScriptProcessorNode to tap raw Float32 audio samples continuously
          const processor = ctx.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (e) => {
            if (isAutonomousRecordingRef.current) {
              const inputData = e.inputBuffer.getChannelData(0);
              rawPcmChunksRef.current.push(new Float32Array(inputData));
            }
          };

          // Mute output from processor so it doesn't loop back to speaker
          const zeroGain = ctx.createGain();
          zeroGain.gain.value = 0;
          source.connect(processor);
          processor.connect(zeroGain);
          zeroGain.connect(ctx.destination);
          processorNodeRef.current = processor;

          addLog('🟢 Microphone stream & raw PCM sampler active!');
        } catch (e) {
          console.warn('AudioContext Analyser error:', e);
        }
      }

      return stream;
    } catch (err) {
      addLog(`🔴 Mic Access Error: ${err.message}`);
      return null;
    }
  };

  useEffect(() => {
    fetchAudioDevices();
    initAudioStream(selectedAudioDevice);
  }, [selectedAudioDevice]);

  // Unlock AudioContext on first touch
  const unlockAudioContext = () => {
    if (audioCtxRef.current && audioCtxRef.current.state === 'suspended') {
      audioCtxRef.current.resume();
    }
  };

  // --- 100% HANDS-FREE AUTONOMOUS VAD ENGINE ---
  useEffect(() => {
    const interval = setInterval(() => {
      if (!analyserRef.current) return;

      const dataArray = new Uint8Array(analyserRef.current.frequencyBinCount);
      analyserRef.current.getByteFrequencyData(dataArray);
      let sum = 0;
      for (let i = 0; i < dataArray.length; i++) {
        sum += dataArray[i];
      }
      const avg = sum / dataArray.length;
      const level = Math.min(100, Math.round((avg / 128) * 100));
      setAudioLevel(level);

      const now = Date.now();

      // Guard conditions: if robot is speaking, muted, processing, or in cooldown, skip!
      if (isMuted || isProcessingRef.current || isRobotSpeakingRef.current || !isAutonomousActive) {
        return;
      }
      if (now < postSpeechCooldownUntilRef.current) {
        return;
      }

      // STATE 1: WAITING FOR USER TO SPEAK
      if (!isAutonomousRecordingRef.current) {
        if (level >= vadThreshold) {
          startAutonomousVoiceRecording();
        }
      } else {
        // STATE 2: CURRENTLY RECORDING
        const recordingDuration = now - recordingStartTimeRef.current;

        if (level >= vadThreshold) {
          consecutiveSilenceTicksRef.current = 0;
          setSilenceRemainingSec(1.0);
        } else {
          consecutiveSilenceTicksRef.current += 1;
          const remaining = Math.max(0, (14 - consecutiveSilenceTicksRef.current) * 0.07).toFixed(1);
          setSilenceRemainingSec(parseFloat(remaining));

          // 14 ticks @ 70ms = ~1.0 second of silence!
          if (consecutiveSilenceTicksRef.current >= 14 && recordingDuration >= 600) {
            stopAutonomousVoiceRecording();
          }
        }

        // Safety maximum recording length: 7 seconds
        if (recordingDuration > 7000) {
          stopAutonomousVoiceRecording();
        }
      }
    }, 70);

    return () => clearInterval(interval);
  }, [isMuted, isAutonomousActive, vadThreshold]);

  // --- START RECORDING RAW PCM AUDIO ---
  const startAutonomousVoiceRecording = () => {
    if (isAutonomousRecordingRef.current || isProcessingRef.current || isRobotSpeakingRef.current) return;

    unlockAudioContext();
    rawPcmChunksRef.current = [];
    isAutonomousRecordingRef.current = true;
    recordingStartTimeRef.current = Date.now();
    consecutiveSilenceTicksRef.current = 0;
    setSilenceRemainingSec(1.0);
    setIsRecordingAudio(true);
    addLog('🎙️ Voice detected! Listening to you, boss...');
  };

  // --- STOP RECORDING, ENCODE WAV, & SEND TO GEMINI 3.5 FLASH LITE ---
  const stopAutonomousVoiceRecording = async () => {
    if (!isAutonomousRecordingRef.current) return;

    isAutonomousRecordingRef.current = false;
    setIsRecordingAudio(false);
    consecutiveSilenceTicksRef.current = 0;
    setSilenceRemainingSec(1.0);

    // Apply a 1.2s cooldown so ambient room noise doesn't trigger immediate loop
    postSpeechCooldownUntilRef.current = Date.now() + 1200;

    const chunks = rawPcmChunksRef.current;
    if (!chunks || chunks.length === 0) {
      return;
    }

    let totalLength = 0;
    for (let i = 0; i < chunks.length; i++) {
      totalLength += chunks[i].length;
    }

    const mergedSamples = new Float32Array(totalLength);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      mergedSamples.set(chunks[i], offset);
      offset += chunks[i].length;
    }

    const inputSampleRate = (audioCtxRef.current && audioCtxRef.current.sampleRate) || 44100;
    const durationSec = totalLength / inputSampleRate;

    // Discard tiny clicks/noise (<0.5s)
    if (durationSec < 0.5) {
      addLog(`⚠️ Sound too short (${durationSec.toFixed(2)}s). Standing by...`);
      return;
    }

    addLog(`🎙️ Speech captured (${durationSec.toFixed(1)}s WAV). Downsampling to 16kHz...`);

    try {
      const downsampled = downsampleBuffer(mergedSamples, inputSampleRate, 16000);
      const wavBuffer = encodeWAV(downsampled, 16000);
      const base64Wav = arrayBufferToBase64(wavBuffer);
      const kbSize = Math.round(wavBuffer.byteLength / 1024);

      addLog(`📦 16kHz WAV encoded (${kbSize} KB). Sending to Gemini 3.5 Flash Lite...`);
      await sendRawAudioToGemini(base64Wav, 'audio/wav');
    } catch (e) {
      console.error('WAV encoding error:', e);
      addLog(`🔴 Audio encoding error: ${e.message}`);
    }
  };

  // Helper to build real-world local time context string
  const getClockContext = () => {
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const dateStr = now.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    return `[Real-world Context: Local time is ${timeStr}, ${dateStr}]`;
  };

  // --- SEND DIRECT RAW MULTIMODAL AUDIO TO GEMINI 3.5 FLASH LITE ---
  const sendRawAudioToGemini = async (base64Audio, mimeType = 'audio/wav') => {
    // ALWAYS fresh API key lookup (checks ref -> state -> localStorage directly)
    const activeGeminiKey = (
      geminiKeyRef.current ||
      geminiKey ||
      (typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem('RIVA_GEMINI_KEY') : '') ||
      ''
    ).trim();

    if (!activeGeminiKey || activeGeminiKey.length < 10) {
      addLog('⚠️ Enter Gemini API Key in ⚙️ Keys to enable AI brain!');
      setShowSettings(true);
      return;
    }

    setIsProcessing(true);
    addLog('🧠 Riva thinking with Gemini 3.5 Flash Lite (Friday Persona)...');

    const historyParts = chatHistoryRef.current.slice(-8);
    const clockContext = getClockContext();

    const userAudioContent = {
      role: 'user',
      parts: [
        { inline_data: { mime_type: mimeType, data: base64Audio } },
        {
          text: wakeWordStrictRef.current
            ? `${clockContext} Listen to this spoken voice. If the user addresses Riva ('Hey Riva', 'Riva', etc.) or gives a command, transcribe what you heard in 'heard' and respond with witty, natural, friendly Friday-style speech and actions. If it is background chatter or not addressing Riva, set 'ignored': true.`
            : `${clockContext} Listen to this spoken voice. Transcribe what you heard in 'heard', and respond with witty, caring, Friday-style companion speech and physical actions in strict JSON format.`
        }
      ]
    };

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${activeGeminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [...historyParts, userAudioContent]
          })
        }
      );

      const data = await response.json();
      if (!response.ok || data.error) {
        const errMsg = data.error?.message || `HTTP ${response.status}`;
        addLog(`🔴 Gemini Error: ${errMsg}`);
        if (response.status === 400 || response.status === 403) {
          setShowSettings(true);
        }
        return;
      }

      await parseAndExecuteResponse(data);
    } catch (err) {
      console.error(err);
      addLog('🔴 Voice processing error: ' + (err.message || 'Network error'));
    } finally {
      setIsProcessing(false);
    }
  };

  // --- PROCESS TEXT COMMAND (FALLBACK / MANUAL BAR) ---
  const processTextCommand = async (userPrompt, forcedActions = null) => {
    if (!userPrompt || !userPrompt.trim()) return;

    const activeGeminiKey = (
      geminiKeyRef.current ||
      geminiKey ||
      (typeof window !== 'undefined' && window.localStorage ? window.localStorage.getItem('RIVA_GEMINI_KEY') : '') ||
      ''
    ).trim();

    if (!activeGeminiKey || activeGeminiKey.length < 10) {
      addLog('⚠️ Enter Gemini API Key in ⚙️ Keys!');
      setShowSettings(true);
      return;
    }

    setIsProcessing(true);
    addLog(`🗣️ You: "${userPrompt}"`);
    setLastHeardText(userPrompt);

    const clockContext = getClockContext();
    const promptWithTime = `${clockContext}\n${userPrompt}`;

    const newHistory = [...chatHistoryRef.current, { role: 'user', parts: [{ text: promptWithTime }] }];
    const trimmedContents = newHistory.slice(-10);

    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${activeGeminiKey}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: trimmedContents
          })
        }
      );

      const data = await response.json();
      if (!response.ok || data.error) {
        addLog(`🔴 Gemini Error: ${data.error?.message || 'Request failed'}`);
        return;
      }

      const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      if (rawText) {
        const updated = [...trimmedContents, { role: 'model', parts: [{ text: rawText }] }];
        setChatHistory(updated);
        chatHistoryRef.current = updated;
        if (typeof window !== 'undefined' && window.localStorage) {
          window.localStorage.setItem('RIVA_CHAT_HISTORY', JSON.stringify(updated));
        }
      }

      await parseAndExecuteResponse(data, forcedActions);
    } catch (err) {
      console.error(err);
      addLog('🔴 Processing error: ' + (err.message || 'Failed'));
    } finally {
      setIsProcessing(false);
    }
  };

  // --- PARSE GEMINI RESPONSE & INITIATE SYNCHRONIZED EXECUTION ---
  const parseAndExecuteResponse = async (data, forcedActions = null) => {
    if (!data.candidates || !data.candidates[0] || !data.candidates[0].content) {
      addLog('🔴 Gemini returned no candidates');
      return;
    }

    const rawText = data.candidates[0].content.parts[0].text;
    const cleanJson = rawText.replace(/```json\n?|\n?```/g, '').trim();
    let aiResponse;
    try {
      aiResponse = JSON.parse(cleanJson);
    } catch (e) {
      aiResponse = { speech: rawText, actions: ['stand'], emotion: 'happy' };
    }

    if (aiResponse.ignored === true) {
      addLog('🤫 Unrelated background speech ignored (Wake-word filter active).');
      return;
    }

    if (aiResponse.heard) {
      setLastHeardText(aiResponse.heard);
      addLog(`👂 Heard: "${aiResponse.heard}"`);
    }

    const speech = aiResponse.speech || "Right with you, boss!";
    const rawActions = Array.isArray(aiResponse.actions)
      ? aiResponse.actions
      : [aiResponse.action || "stand"];
    const emo = aiResponse.emotion || "happy";

    const VALID_ACTIONS = ['stand', 'sit', 'walk_forward', 'walk_backward', 'turn_left', 'turn_right', 'raise_leg', 'dance', 'rest', 'pushup', 'wave', 'bow'];
    let actionsList = forcedActions || rawActions.map(act => VALID_ACTIONS.includes(act) ? act : 'stand');

    // Auto-detect 2x / 3x walking request if not already explicitly forced
    if (!forcedActions) {
      const heardLower = (aiResponse.heard || '').toLowerCase();
      if (heardLower.includes('2x') || heardLower.includes('twice') || heardLower.includes('two times')) {
        if (actionsList.includes('walk_forward') || actionsList.some(a => a.startsWith('walk'))) {
          actionsList = ['walk_forward', 'walk_forward'];
        }
      } else if (heardLower.includes('3x') || heardLower.includes('thrice') || heardLower.includes('three times')) {
        if (actionsList.includes('walk_forward') || actionsList.some(a => a.startsWith('walk'))) {
          actionsList = ['walk_forward', 'walk_forward', 'walk_forward'];
        }
      }
    }

    addLog(`🤖 Riva: "${speech}"`);
    addLog(`🏃 Choreographing (${actionsList.length}) poses in exact sync with voice: [${actionsList.join(', ')}]`);
    setEmotion(emo);

    await playSpeechAndExecuteActionsInSync(speech, actionsList, emo);
  };

  // --- PERFECT SPEECH & ACTION SYNCHRONIZATION ENGINE ---
  const playSpeechAndExecuteActionsInSync = async (speechText, actionsList, baseEmotion) => {
    setIsRobotSpeaking(true);
    isRobotSpeakingRef.current = true;

    const activeElevenKey = elevenKeyRef.current || elevenKey;
    const activeVoiceId = voiceIdRef.current || voiceId;
    const activeSpeed = speechSpeedRef.current || speechSpeed;
    const activeTarget = audioOutputTargetRef.current || audioOutputTarget;
    const activeEngine = ttsEngineRef.current || ttsEngine;

    try {
      if (activeEngine === 'elevenlabs' && activeElevenKey && activeElevenKey.trim().length > 10) {
        addLog('🔊 Generating ElevenLabs speech audio...');
        const response = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${activeVoiceId.trim()}?output_format=pcm_16000&optimize_streaming_latency=4`,
          {
            method: 'POST',
            headers: {
              'Accept': 'audio/pcm',
              'xi-api-key': activeElevenKey.trim(),
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              text: speechText,
              model_id: "eleven_turbo_v2_5",
              voice_settings: {
                stability: 0.65,
                similarity_boost: 0.80,
                speed: activeSpeed
              }
            })
          }
        );

        if (!response.ok) {
          let errDetail = '';
          try {
            const errJson = await response.json();
            errDetail = errJson?.detail?.message || JSON.stringify(errJson?.detail) || response.statusText;
          } catch (e) {
            errDetail = await response.text();
          }
          addLog(`⚠️ ElevenLabs (${response.status}): ${errDetail}. Falling back to 0ms Native TTS.`);
          await playNativeTTSWithActionsInSync(speechText, actionsList, baseEmotion);
          return;
        }

        const arrayBuffer = await response.arrayBuffer();
        const pcmSamples = new Int16Array(arrayBuffer);
        const durationSec = pcmSamples.length / 16000;
        const durationMs = Math.round(durationSec * 1000);

        addLog(`⏱️ Audio prepared: ${durationSec.toFixed(1)}s speech. Starting synchronized voice & physical motors NOW! ⚡`);

        if (activeTarget === 'browser' || activeTarget === 'both') {
          playPCMInBrowser(pcmSamples, 16000);
        }

        if (activeTarget === 'esp32' || activeTarget === 'both') {
          streamPCMToEsp32(pcmSamples);
        }

        await dispatchChoreographedActions(actionsList, baseEmotion, durationMs);
        const totalActionsTimeMs = actionsList.reduce((acc, act) => acc + (act.startsWith('walk') ? 1350 : 900), 0);
        await new Promise(r => setTimeout(r, Math.max(0, durationMs - totalActionsTimeMs)));

      } else {
        await playNativeTTSWithActionsInSync(speechText, actionsList, baseEmotion);
      }
    } catch (err) {
      console.warn('Sync engine error:', err);
    } finally {
      sendRobotPose('stand', baseEmotion);

      setTimeout(() => {
        setIsRobotSpeaking(false);
        isRobotSpeakingRef.current = false;
        postSpeechCooldownUntilRef.current = Date.now() + 600;
        addLog('🟢 Autonomous listening resumed.');
      }, 400);
    }
  };

  // --- NATIVE TTS SYNCHRONIZATION WITH ONSTART / ONEND CALLBACKS & DEADLOCK PROTECTION ---
  const playNativeTTSWithActionsInSync = (speechText, actionsList, baseEmotion) => {
    return new Promise((resolve) => {
      const estimatedWords = speechText.split(' ').length;
      const estimatedDurationMs = Math.max(1600, Math.round((estimatedWords / 2.6) * 1000));
      const totalActionsDuration = actionsList.reduce((acc, act) => acc + (act.startsWith('walk') ? 1350 : 900), 0);
      let isResolved = false;

      const safeResolve = () => {
        if (!isResolved) {
          isResolved = true;
          if (window.__rivaSpeechSafetyTimer) {
            clearTimeout(window.__rivaSpeechSafetyTimer);
            window.__rivaSpeechSafetyTimer = null;
          }
          window.__activeUtterance = null;
          resolve();
        }
      };

      // Guaranteed Deadlock Prevention Safety Watchdog (accounts for full actions duration)
      window.__rivaSpeechSafetyTimer = setTimeout(() => {
        safeResolve();
      }, Math.max(estimatedDurationMs, totalActionsDuration) + 2000);

      if (typeof window === 'undefined' || !window.speechSynthesis) {
        dispatchChoreographedActions(actionsList, baseEmotion, estimatedDurationMs).then(safeResolve);
        return;
      }

      try {
        window.speechSynthesis.cancel();
        const utterance = new SpeechSynthesisUtterance(speechText);
        utterance.rate = speechSpeedRef.current || 0.9;
        utterance.pitch = 1.0;

        // Retain global reference to prevent V8 garbage-collection dropping onend/onerror
        window.__activeUtterance = utterance;

        const voices = window.speechSynthesis.getVoices();
        const preferred = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Google') || v.name.includes('Natural') || v.name.includes('Samantha')));
        if (preferred) utterance.voice = preferred;

        let actionsDispatched = false;
        let actionsFinished = false;
        let speechFinished = false;

        const checkBothComplete = () => {
          if (actionsFinished && speechFinished) {
            safeResolve();
          }
        };

        const runActions = async () => {
          if (!actionsDispatched) {
            actionsDispatched = true;
            addLog(`🔊 Native voice active! Synchronizing ${actionsList.length} poses...`);
            await dispatchChoreographedActions(actionsList, baseEmotion, estimatedDurationMs);
            actionsFinished = true;
            checkBothComplete();
          }
        };

        utterance.onstart = runActions;

        utterance.onend = () => {
          speechFinished = true;
          checkBothComplete();
        };
        utterance.onerror = (e) => {
          console.warn('Native TTS utterance error:', e);
          speechFinished = true;
          checkBothComplete();
        };

        window.speechSynthesis.speak(utterance);

        // Immediate fallback dispatch in case browser blocks onstart due to autoplay policy
        setTimeout(() => {
          if (!actionsDispatched) {
            runActions();
          }
        }, 120);

      } catch (err) {
        console.warn('Native TTS speak error:', err);
        dispatchChoreographedActions(actionsList, baseEmotion, estimatedDurationMs).then(safeResolve);
      }
    });
  };

  // --- CHOREOGRAPH ACTIONS OVER SPEECH DURATION ---
  const dispatchChoreographedActions = async (actionsList, defaultEmo, totalSpeechMs) => {
    if (!actionsList || actionsList.length === 0) return;

    const defaultStepDuration = Math.max(900, Math.floor(totalSpeechMs / actionsList.length));

    for (let i = 0; i < actionsList.length; i++) {
      const rawAct = actionsList[i];
      const stepEmo = DYNAMIC_EMOTIONS[i % DYNAMIC_EMOTIONS.length] || defaultEmo;

      // Walking stride cycle takes ~1350ms on quadruped servos
      const stepDurationMs = rawAct.startsWith('walk') ? 1350 : defaultStepDuration;

      sendRobotPose(rawAct, stepEmo);
      addLog(`🏃 Action ${i + 1}/${actionsList.length}: ${rawAct} [${stepEmo}] (stride: ${(stepDurationMs / 1000).toFixed(1)}s)`);

      await new Promise(r => setTimeout(r, stepDurationMs));
    }
  };

  // --- SEND SINGLE ROBOT POSE VIA WEBSOCKET ---
  const sendRobotPose = (rawAct, emo) => {
    const mappedAct = INVERTED_ACTION_MAP[rawAct] || rawAct;
    setEmotion(emo);

    if (ws.current && ws.current.readyState === WebSocket.OPEN) {
      ws.current.send(JSON.stringify({ action: mappedAct, emotion: emo, speed: 1.0 }));
    }
  };

  // --- PLAY PCM IN BROWSER / BLUETOOTH SPEAKER ---
  const playPCMInBrowser = (pcmSamples, sampleRate = 16000) => {
    try {
      if (typeof window === 'undefined') return;
      const AudioContext = window.AudioContext || window.webkitAudioContext;
      if (!AudioContext) return;

      const audioCtx = new AudioContext();
      const buffer = audioCtx.createBuffer(1, pcmSamples.length, sampleRate);
      const channelData = buffer.getChannelData(0);

      for (let i = 0; i < pcmSamples.length; i++) {
        channelData[i] = pcmSamples[i] / 32768.0;
      }

      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start(0);
    } catch (e) {
      console.warn('Browser PCM audio playback error:', e);
    }
  };

  // --- STREAM PCM CHUNKS TO ESP32 HARDWARE SPEAKER ---
  const streamPCMToEsp32 = (pcmSamples) => {
    const espPcm = new Int16Array(pcmSamples.length);
    for (let i = 0; i < pcmSamples.length; i++) {
      espPcm[i] = Math.round(pcmSamples[i] * 0.70);
    }

    const bytes = new Uint8Array(espPcm.buffer);
    const CHUNK = 512;
    let offset = 0;

    const sendChunk = () => {
      if (offset < bytes.length && ws.current && ws.current.readyState === WebSocket.OPEN) {
        const slice = bytes.slice(offset, offset + CHUNK);
        ws.current.send(slice.buffer);
        offset += CHUNK;
        setTimeout(sendChunk, 5);
      } else if (ws.current && ws.current.readyState === WebSocket.OPEN) {
        const silence = new Uint8Array(512);
        ws.current.send(silence.buffer);
      }
    };
    sendChunk();
  };

  // --- CONNECT WEBSOCKET ---
  const connectWebSocket = async () => {
    if (ws.current) { try { ws.current.close(); } catch(e) {} }
    setStatus('Connecting...');
    addLog('⏳ Connecting to RIVA hardware...');

    saveSettingsToStorage(null, null, wsIp);
    await initAudioStream(selectedAudioDevice);

    try {
      const socket = new WebSocket(`ws://${wsIp}:81/`);

      socket.onopen = () => {
        setStatus('Connected');
        addLog('🟢 Connected to RIVA ESP32 (' + wsIp + ')!');
      };
      socket.onerror = () => {
        setStatus('Error');
        addLog('🔴 WebSocket connection failed');
      };
      socket.onclose = () => {
        setStatus('Disconnected');
        addLog('⚪ Disconnected from RIVA');
      };

      ws.current = socket;
    } catch (e) {
      setStatus('Error');
      addLog('🔴 WebSocket Error: ' + e.message);
    }
  };

  // --- MASTER KILL SWITCH ---
  const toggleMuteKillSwitch = () => {
    if (!isMuted) {
      setIsMuted(true);
      if (isAutonomousRecordingRef.current) stopAutonomousVoiceRecording();
      addLog('🔴 MASTER KILL SWITCH: Muted & Listening Suspended!');
    } else {
      setIsMuted(false);
      addLog('🟢 ACTIVE LISTENING RESUMED (Hands-Free Auto-VAD)!');
    }
  };

  // Pulse animation loop
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.06, duration: 1000, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 1000, useNativeDriver: Platform.OS !== 'web' }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const quickActions = [
    { label: '🐕 Sit', cmd: 'sit down' },
    { label: '👋 Wave', cmd: 'wave hello' },
    { label: '🙇 Bow', cmd: 'take a bow' },
    { label: '🏋️ Pushup', cmd: 'do two pushups' },
    { label: '🦵 Leg Raise', cmd: 'raise leg' },
    { label: '🚶 Walk', cmd: 'walk forward' },
    { label: '🚶 Walk 2x', cmd: 'walk forward 2x', forcedActions: ['walk_forward', 'walk_forward'] },
    { label: '🚶 Walk 3x', cmd: 'walk forward 3x', forcedActions: ['walk_forward', 'walk_forward', 'walk_forward'] },
  ];

  const emotionEmoji = {
    happy: '😊', sad: '😢', angry: '😡', excited: '🤩',
    sleepy: '😴', love: '😍', curious: '🤔', confused: '😵',
    surprised: '😲', thinking: '🧐'
  };

  return (
    <View style={styles.container}>
      <StatusBar style="light" />

      {/* HEADER */}
      <View style={styles.headerRow}>
        <View>
          <Text style={styles.title}>RIVA</Text>
          <Text style={styles.subtitle}>F.R.I.D.A.Y. Companion & AI Assistant</Text>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <TouchableOpacity
            style={[styles.settingsBtn, { marginRight: 6 }]}
            onPress={clearChatHistory}
          >
            <Text style={styles.settingsBtnText}>🧹 Memory</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.settingsBtn}
            onPress={() => setShowSettings(!showSettings)}
          >
            <Text style={styles.settingsBtnText}>⚙️ Keys</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* SETTINGS CARD */}
      {showSettings && (
        <View style={styles.settingsCard}>
          <Text style={styles.settingsTitle}>🔑 System & Audio Configuration</Text>
          
          <Text style={styles.inputLabel}>Gemini API Key (Gemini 3.5 Flash Lite):</Text>
          <TextInput
            style={styles.keyInput}
            value={geminiKey}
            onChangeText={(txt) => {
              setGeminiKey(txt);
              geminiKeyRef.current = txt;
              saveSettingsToStorage(txt);
            }}
            placeholder="Paste your Gemini API Key"
            placeholderTextColor="#64748b"
          />

          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 6 }}>
            <Text style={styles.inputLabel}>ElevenLabs API Key (Voice):</Text>
            <TouchableOpacity onPress={() => fetchElevenLabsAccountVoices(elevenKey)}>
              <Text style={{ color: '#38bdf8', fontSize: 11, fontWeight: 'bold' }}>🔄 Refresh Account Voices</Text>
            </TouchableOpacity>
          </View>
          <TextInput
            style={styles.keyInput}
            value={elevenKey}
            onChangeText={(txt) => {
              setElevenKey(txt);
              elevenKeyRef.current = txt;
              saveSettingsToStorage(undefined, txt);
            }}
            onBlur={() => {
              if (elevenKey && elevenKey.trim().length > 10) {
                fetchElevenLabsAccountVoices(elevenKey);
              }
            }}
            placeholder="Paste your ElevenLabs API Key"
            placeholderTextColor="#64748b"
          />

          {/* CHARACTER VOICE SELECTOR (ELEVENLABS) */}
          <Text style={[styles.inputLabel, { marginTop: 8 }]}>🎙️ Character Voice Persona (ElevenLabs Free Tier):</Text>
          <ScrollView style={{ maxHeight: 150 }} showsVerticalScrollIndicator={true}>
            <View style={styles.voicePickerRow}>
              {availableVoices.map((v) => (
                <TouchableOpacity
                  key={v.id}
                  style={[
                    styles.characterVoiceCard,
                    voiceId === v.id && styles.characterVoiceCardSelected
                  ]}
                  onPress={() => {
                    setVoiceId(v.id);
                    voiceIdRef.current = v.id;
                    saveSettingsToStorage(undefined, undefined, undefined, v.id);
                    addLog(`🎙️ Character voice set to: ${v.name}`);
                  }}
                >
                  <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
                    <Text style={[
                      styles.characterVoiceName,
                      voiceId === v.id && styles.characterVoiceNameSelected
                    ]}>
                      {v.name}
                    </Text>
                    <Text style={styles.characterVoiceTag}>{v.tag}</Text>
                  </View>
                  <Text style={[
                    styles.characterVoiceDesc,
                    voiceId === v.id && styles.characterVoiceDescSelected
                  ]} numberOfLines={1}>
                    {v.desc}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </ScrollView>

          <Text style={styles.inputLabel}>🎙️ Microphone / Bluetooth Earbuds:</Text>
          <View style={styles.voicePickerRow}>
            {audioDevices.length === 0 ? (
              <TouchableOpacity style={styles.voiceChip} onPress={fetchAudioDevices}>
                <Text style={styles.voiceChipText}>🔍 Scan for Bluetooth & Mics</Text>
              </TouchableOpacity>
            ) : (
              audioDevices.map((dev) => (
                <TouchableOpacity
                  key={dev.deviceId}
                  style={[
                    styles.voiceChip,
                    selectedAudioDevice === dev.deviceId && styles.voiceChipSelected
                  ]}
                  onPress={() => {
                    setSelectedAudioDevice(dev.deviceId);
                    saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, dev.deviceId);
                    initAudioStream(dev.deviceId);
                  }}
                >
                  <Text style={[
                    styles.voiceChipText,
                    selectedAudioDevice === dev.deviceId && styles.voiceChipTextSelected
                  ]}>
                    {dev.label.length > 25 ? dev.label.substring(0, 25) + '...' : dev.label}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </View>

          <Text style={styles.inputLabel}>⚡ TTS Voice Engine:</Text>
          <View style={styles.voicePickerRow}>
            {[
              { id: 'elevenlabs', label: '✨ ElevenLabs Turbo v2.5' },
              { id: 'native', label: '⚡ Native Web Speech (0ms)' }
            ].map((eng) => (
              <TouchableOpacity
                key={eng.id}
                style={[
                  styles.voiceChip,
                  ttsEngine === eng.id && styles.voiceChipSelected
                ]}
                onPress={() => {
                  setTtsEngine(eng.id);
                  ttsEngineRef.current = eng.id;
                  saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, undefined, undefined, eng.id);
                  addLog(`🔊 TTS Engine set to: ${eng.id}`);
                }}
              >
                <Text style={[
                  styles.voiceChipText,
                  ttsEngine === eng.id && styles.voiceChipTextSelected
                ]}>{eng.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <Text style={styles.inputLabel}>🔊 Audio Output Target (Speaker):</Text>
          <View style={styles.voicePickerRow}>
            {[
              { id: 'browser', label: '🎧 Laptop / Phone / Bluetooth' },
              { id: 'esp32', label: '🤖 ESP32 Hardware Speaker' },
              { id: 'both', label: '📻 Both Speakers' }
            ].map((target) => (
              <TouchableOpacity
                key={target.id}
                style={[
                  styles.voiceChip,
                  audioOutputTarget === target.id && styles.voiceChipSelected
                ]}
                onPress={() => {
                  setAudioOutputTarget(target.id);
                  audioOutputTargetRef.current = target.id;
                  saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, undefined, target.id);
                  addLog(`🔊 Audio Output: ${target.id}`);
                }}
              >
                <Text style={[
                  styles.voiceChipText,
                  audioOutputTarget === target.id && styles.voiceChipTextSelected
                ]}>{target.label}</Text>
              </TouchableOpacity>
            ))}
          </View>

          <TouchableOpacity
            style={styles.saveBtn}
            onPress={() => {
              saveSettingsToStorage(geminiKey, elevenKey, wsIp, voiceId, speechSpeed, selectedAudioDevice, audioOutputTarget, ttsEngine, isAutonomousActive, wakeWordStrict, vadThreshold);
              setShowSettings(false);
              addLog('✅ Settings saved permanently!');
            }}
          >
            <Text style={styles.saveBtnText}>Save & Close</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* HARDWARE CONNECTION & AUDIO VU METER */}
      <View style={styles.card}>
        <View style={styles.row}>
          <Text style={styles.label}>ESP32 IP:</Text>
          <TextInput
            style={styles.ipInput}
            value={wsIp}
            onChangeText={(txt) => {
              setWsIp(txt);
              wsIpRef.current = txt;
              saveSettingsToStorage(undefined, undefined, txt);
            }}
            keyboardType="numeric"
            placeholderTextColor="#475569"
          />
        </View>

        <View style={styles.statusRow}>
          <View style={[styles.dot, status === 'Connected' ? styles.dotGreen : styles.dotRed]} />
          <Text style={styles.statusText}>{status}</Text>
          <Text style={styles.emotionBadge}>
            {emotionEmoji[emotion] || '😊'} {emotion}
          </Text>
        </View>

        {/* REALTIME AUDIO VU METER & VAD INDICATOR */}
        <View style={styles.vuMeterContainer}>
          <View style={styles.vuMeterHeaderRow}>
            <Text style={styles.vuMeterLabel}>
              🎙️ Mic: <Text style={{ fontWeight: 'bold', color: audioLevel >= vadThreshold ? '#22c55e' : '#94a3b8' }}>{audioLevel}%</Text>
              <Text style={{ fontSize: 11, color: '#64748b' }}> (Threshold: {vadThreshold}%)</Text>
              {isRecordingAudio && (
                <Text style={{ fontSize: 11, fontWeight: 'bold', color: audioLevel >= vadThreshold ? '#22c55e' : '#f59e0b' }}>
                  {audioLevel >= vadThreshold ? ' 🗣️ Speaking' : ` ⏱️ Pause (${silenceRemainingSec}s)`}
                </Text>
              )}
            </Text>
            <TouchableOpacity onPress={fetchAudioDevices}>
              <Text style={styles.refreshMicsText}>🔄 Mics</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.vuMeterTrack}>
            <View style={[
              styles.vuMeterFill,
              { width: `${Math.max(4, audioLevel)}%` },
              audioLevel >= vadThreshold && styles.vuMeterFillActive
            ]} />
          </View>

          {/* SENSITIVITY SELECTOR CHIPS */}
          <View style={styles.sensRow}>
            <Text style={styles.sensLabel}>Sensitivity: </Text>
            {[
              { label: 'Quiet Room (15%)', val: 15 },
              { label: 'Normal (22%)', val: 22 },
              { label: 'Noisy Room (30%)', val: 30 }
            ].map(s => (
              <TouchableOpacity
                key={s.val}
                style={[styles.sensChip, vadThreshold === s.val && styles.sensChipActive]}
                onPress={() => {
                  setVadThreshold(s.val);
                  saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, s.val);
                  addLog(`🎚️ Mic sensitivity set to ${s.val}%`);
                }}
              >
                <Text style={[styles.sensChipText, vadThreshold === s.val && styles.sensChipTextActive]}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {status !== 'Connected' && (
          <TouchableOpacity style={styles.connectBtn} onPress={connectWebSocket}>
            <Text style={styles.connectBtnText}>Connect to RIVA</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* QUICK CHARACTER VOICE SWITCHER STRIP (ON-DASHBOARD) */}
      {status === 'Connected' && ttsEngine === 'elevenlabs' && (
        <View style={styles.quickVoiceStrip}>
          <Text style={styles.quickVoiceLabel}>Voice Persona:</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {availableVoices.map((v) => (
              <TouchableOpacity
                key={v.id}
                style={[
                  styles.quickVoiceChip,
                  voiceId === v.id && styles.quickVoiceChipActive
                ]}
                onPress={() => {
                  setVoiceId(v.id);
                  voiceIdRef.current = v.id;
                  saveSettingsToStorage(undefined, undefined, undefined, v.id);
                  addLog(`🎙️ Persona changed to: ${v.name}`);
                }}
              >
                <Text style={[
                  styles.quickVoiceText,
                  voiceId === v.id && styles.quickVoiceTextActive
                ]}>
                  {v.name.split(' (')[0]}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      {/* AUTONOMOUS VOICE INTERACTION SECTION */}
      {status === 'Connected' && (
        <View style={styles.voiceSection}>
          {/* CONTROL SWITCHES (AUTONOMOUS EAR & WAKE WORD FILTER) */}
          <View style={styles.toggleRow}>
            <TouchableOpacity
              style={[styles.modeToggleChip, isAutonomousActive && styles.modeToggleChipActive]}
              onPress={() => {
                const next = !isAutonomousActive;
                setIsAutonomousActive(next);
                saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, next);
                addLog(next ? '🟢 Autonomous Ear ENABLED (Hands-Free)' : '⚪ Autonomous Ear DISABLED');
              }}
            >
              <Text style={[styles.modeToggleText, isAutonomousActive && styles.modeToggleTextActive]}>
                {isAutonomousActive ? '🤖 Autonomous Ear: ON' : '⚪ Autonomous Ear: OFF'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.modeToggleChip, wakeWordStrict && styles.modeToggleChipActive]}
              onPress={() => {
                const next = !wakeWordStrict;
                setWakeWordStrict(next);
                wakeWordStrictRef.current = next;
                saveSettingsToStorage(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, next);
                addLog(next ? '👂 Wake Word: "Hey Riva" Required' : '🎙️ Open Mic: Any Speech Accepted');
              }}
            >
              <Text style={[styles.modeToggleText, wakeWordStrict && styles.modeToggleTextActive]}>
                {wakeWordStrict ? '👂 Wake: "Hey Riva"' : '🎙️ Mic: Any Speech'}
              </Text>
            </TouchableOpacity>
          </View>

          {/* MASTER MUTE BUTTON */}
          <TouchableOpacity
            style={[styles.killSwitchBtn, isMuted && styles.killSwitchBtnMuted]}
            onPress={toggleMuteKillSwitch}
          >
            <Text style={styles.killSwitchBtnText}>
              {isMuted ? '🔴 MUTED (KILL SWITCH ACTIVE)' : '🟢 LISTENING ACTIVE (AUTONOMOUS VAD)'}
            </Text>
          </TouchableOpacity>

          {/* BIG LIVE STATUS & TALK BUTTON */}
          <Animated.View style={{ transform: [{ scale: (isRecordingAudio || isRobotSpeaking) ? pulseAnim : 1 }] }}>
            <TouchableOpacity
              style={[
                styles.talkButton,
                isMuted && styles.talkButtonMuted,
                isRecordingAudio && styles.talkButtonRecording,
                isRobotSpeaking && styles.talkButtonSpeaking,
                isProcessing && styles.talkButtonProcessing
              ]}
              onPress={() => {
                unlockAudioContext();
                if (isMuted) {
                  toggleMuteKillSwitch();
                } else if (isRecordingAudio) {
                  stopAutonomousVoiceRecording();
                } else {
                  startAutonomousVoiceRecording();
                }
              }}
              activeOpacity={0.85}
              disabled={isProcessing}
            >
              {isProcessing ? (
                <View style={{ alignItems: 'center' }}>
                  <ActivityIndicator size="large" color="#ffffff" />
                  <Text style={styles.talkButtonSub}>GEMINI 3.5 FLASH LITE</Text>
                </View>
              ) : (
                <>
                  <Text style={styles.talkButtonIcon}>
                    {isMuted ? '🔇' : (isRecordingAudio ? '🔴' : (isRobotSpeaking ? '🔊' : '👂'))}
                  </Text>
                  <Text style={styles.talkButtonText}>
                    {isRobotSpeaking
                      ? 'SPEAKING & ACTING'
                      : (isRecordingAudio
                          ? (silenceRemainingSec < 1.0 ? `PROCESSING IN ${silenceRemainingSec}s` : 'CAPTURING VOICE')
                          : (isMuted
                              ? 'MUTED'
                              : (isAutonomousActive ? 'HANDS-FREE LISTENING' : 'TAP TO SPEAK')))}
                  </Text>
                  <Text style={styles.talkButtonSub}>
                    {isRobotSpeaking
                      ? 'SYNCED WITH MOTORS'
                      : (isRecordingAudio
                          ? 'PAUSE WHEN DONE'
                          : (wakeWordStrict ? 'SAY "HEY RIVA..."' : 'JUST START SPEAKING'))}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </Animated.View>

          {/* LAST HEARD BADGE */}
          {lastHeardText ? (
            <View style={styles.lastHeardBox}>
              <Text style={styles.lastHeardLabel}>Heard: </Text>
              <Text style={styles.lastHeardText} numberOfLines={2}>"{lastHeardText}"</Text>
            </View>
          ) : null}

          {/* MANUAL TEXT INPUT FALLBACK BAR */}
          <View style={styles.inputBarRow}>
            <TextInput
              ref={inputRef}
              style={styles.voiceTextInput}
              value={voiceInputText}
              onChangeText={setVoiceInputText}
              placeholder="Or type a command here..."
              placeholderTextColor="#64748b"
              onSubmitEditing={() => {
                processTextCommand(voiceInputText);
                setVoiceInputText('');
              }}
              editable={!isProcessing}
            />
            <TouchableOpacity
              style={[styles.sendBtn, isProcessing && styles.sendBtnDisabled]}
              onPress={() => {
                processTextCommand(voiceInputText);
                setVoiceInputText('');
              }}
              disabled={isProcessing}
            >
              <Text style={styles.sendBtnText}>Send 🚀</Text>
            </TouchableOpacity>
          </View>
        </View>
      )}

      {/* QUICK PRESET ACTIONS */}
      {status === 'Connected' && (
        <View style={styles.quickRow}>
          {quickActions.map((qa, i) => (
            <TouchableOpacity
              key={i}
              style={styles.quickBtn}
              onPress={() => processTextCommand(qa.cmd, qa.forcedActions)}
              disabled={isProcessing}
            >
              <Text style={styles.quickBtnText}>{qa.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {/* REALTIME SYSTEM LOG */}
      <ScrollView style={styles.logBox} showsVerticalScrollIndicator={false}>
        {log.map((l, i) => (
          <Text key={i} style={styles.logText}>{l}</Text>
        ))}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0f172a',
    paddingHorizontal: 16,
    paddingTop: 45,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: '900',
    color: '#38bdf8',
    letterSpacing: 4,
  },
  subtitle: {
    fontSize: 11,
    color: '#64748b',
    letterSpacing: 0.5,
  },
  settingsBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  settingsBtnText: {
    color: '#38bdf8',
    fontWeight: 'bold',
    fontSize: 12,
  },
  settingsCard: {
    backgroundColor: '#1e293b',
    padding: 14,
    borderRadius: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#38bdf8',
  },
  settingsTitle: {
    color: '#f8fafc',
    fontSize: 14,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  inputLabel: {
    color: '#94a3b8',
    fontSize: 11,
    marginBottom: 3,
    marginTop: 6,
  },
  keyInput: {
    backgroundColor: '#0f172a',
    color: '#f8fafc',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 13,
  },
  voicePickerRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 4,
  },
  characterVoiceCard: {
    backgroundColor: '#0f172a',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
    width: '100%',
    marginBottom: 6,
  },
  characterVoiceCardSelected: {
    borderColor: '#38bdf8',
    backgroundColor: '#0c4a6e',
  },
  characterVoiceName: {
    color: '#f1f5f9',
    fontSize: 12,
    fontWeight: 'bold',
  },
  characterVoiceNameSelected: {
    color: '#38bdf8',
  },
  characterVoiceTag: {
    fontSize: 10,
    color: '#94a3b8',
    backgroundColor: '#1e293b',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  characterVoiceDesc: {
    color: '#64748b',
    fontSize: 10,
    marginTop: 2,
  },
  characterVoiceDescSelected: {
    color: '#cbd5e1',
  },
  voiceChip: {
    backgroundColor: '#0f172a',
    paddingVertical: 5,
    paddingHorizontal: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
    marginRight: 6,
    marginBottom: 6,
  },
  voiceChipSelected: {
    backgroundColor: '#38bdf8',
    borderColor: '#38bdf8',
  },
  voiceChipText: {
    color: '#94a3b8',
    fontSize: 11,
  },
  voiceChipTextSelected: {
    color: '#0f172a',
    fontWeight: 'bold',
  },
  saveBtn: {
    backgroundColor: '#22c55e',
    paddingVertical: 8,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 10,
  },
  saveBtnText: {
    color: '#0f172a',
    fontWeight: 'bold',
    fontSize: 13,
  },
  card: {
    backgroundColor: '#1e293b',
    padding: 12,
    borderRadius: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#334155',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 6,
  },
  label: {
    fontSize: 13,
    color: '#94a3b8',
    width: 70,
  },
  ipInput: {
    backgroundColor: '#0f172a',
    color: '#f8fafc',
    padding: 6,
    borderRadius: 8,
    flex: 1,
    borderWidth: 1,
    borderColor: '#334155',
    fontSize: 13,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  dot: {
    width: 9,
    height: 9,
    borderRadius: 5,
    marginRight: 8,
  },
  dotGreen: { backgroundColor: '#22c55e' },
  dotRed: { backgroundColor: '#ef4444' },
  statusText: {
    color: '#cbd5e1',
    fontSize: 13,
    flex: 1,
  },
  emotionBadge: {
    color: '#fbbf24',
    fontSize: 13,
    fontWeight: 'bold',
  },
  connectBtn: {
    backgroundColor: '#38bdf8',
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: 'center',
    marginTop: 8,
  },
  connectBtnText: {
    color: '#0f172a',
    fontSize: 13,
    fontWeight: 'bold',
  },
  vuMeterContainer: {
    marginTop: 6,
    backgroundColor: '#0f172a',
    padding: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  vuMeterHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  vuMeterLabel: {
    color: '#94a3b8',
    fontSize: 11,
  },
  refreshMicsText: {
    color: '#38bdf8',
    fontSize: 11,
  },
  vuMeterTrack: {
    height: 6,
    backgroundColor: '#1e293b',
    borderRadius: 3,
    overflow: 'hidden',
  },
  vuMeterFill: {
    height: '100%',
    backgroundColor: '#38bdf8',
    borderRadius: 3,
  },
  vuMeterFillActive: {
    backgroundColor: '#22c55e',
  },
  sensRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 6,
    flexWrap: 'wrap',
  },
  sensLabel: {
    color: '#94a3b8',
    fontSize: 10,
    marginRight: 4,
  },
  sensChip: {
    backgroundColor: '#1e293b',
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#334155',
    marginRight: 4,
    marginTop: 2,
  },
  sensChipActive: {
    borderColor: '#38bdf8',
    backgroundColor: '#0284c7',
  },
  sensChipText: {
    color: '#94a3b8',
    fontSize: 10,
  },
  sensChipTextActive: {
    color: '#ffffff',
    fontWeight: 'bold',
  },
  quickVoiceStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1e293b',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickVoiceLabel: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: 'bold',
    marginRight: 6,
  },
  quickVoiceChip: {
    backgroundColor: '#0f172a',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 6,
    marginRight: 6,
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickVoiceChipActive: {
    backgroundColor: '#38bdf8',
    borderColor: '#38bdf8',
  },
  quickVoiceText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  quickVoiceTextActive: {
    color: '#0f172a',
    fontWeight: 'bold',
  },
  voiceSection: {
    alignItems: 'center',
    marginBottom: 6,
  },
  toggleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginBottom: 6,
  },
  modeToggleChip: {
    backgroundColor: '#1e293b',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#334155',
    flex: 0.48,
    alignItems: 'center',
  },
  modeToggleChipActive: {
    borderColor: '#38bdf8',
    backgroundColor: '#0c4a6e',
  },
  modeToggleText: {
    color: '#94a3b8',
    fontSize: 11,
    fontWeight: '600',
  },
  modeToggleTextActive: {
    color: '#38bdf8',
  },
  killSwitchBtn: {
    backgroundColor: '#059669',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    width: '100%',
    alignItems: 'center',
    marginBottom: 8,
    borderWidth: 1,
    borderColor: '#10b981',
  },
  killSwitchBtnMuted: {
    backgroundColor: '#dc2626',
    borderColor: '#ef4444',
  },
  killSwitchBtnText: {
    color: '#ffffff',
    fontWeight: 'bold',
    fontSize: 11,
    letterSpacing: 0.5,
  },
  talkButton: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#0284c7',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 8,
    padding: 10,
  },
  talkButtonMuted: {
    backgroundColor: '#475569',
  },
  talkButtonRecording: {
    backgroundColor: '#ef4444',
  },
  talkButtonSpeaking: {
    backgroundColor: '#10b981',
  },
  talkButtonProcessing: {
    backgroundColor: '#6366f1',
  },
  talkButtonIcon: {
    fontSize: 36,
    marginBottom: 2,
  },
  talkButtonText: {
    color: '#ffffff',
    fontWeight: '900',
    fontSize: 11,
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  talkButtonSub: {
    color: '#cbd5e1',
    fontSize: 9,
    fontWeight: 'bold',
    textAlign: 'center',
    marginTop: 2,
  },
  lastHeardBox: {
    flexDirection: 'row',
    backgroundColor: '#1e293b',
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 6,
    width: '100%',
    marginBottom: 6,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  lastHeardLabel: {
    color: '#38bdf8',
    fontWeight: 'bold',
    fontSize: 11,
  },
  lastHeardText: {
    color: '#f8fafc',
    fontSize: 11,
    flex: 1,
  },
  inputBarRow: {
    flexDirection: 'row',
    width: '100%',
    alignItems: 'center',
    marginTop: 2,
  },
  voiceTextInput: {
    flex: 1,
    backgroundColor: '#1e293b',
    color: '#f8fafc',
    padding: 8,
    borderRadius: 8,
    fontSize: 13,
    marginRight: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  sendBtn: {
    backgroundColor: '#38bdf8',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sendBtnDisabled: {
    backgroundColor: '#475569',
  },
  sendBtnText: {
    color: '#0f172a',
    fontSize: 13,
    fontWeight: 'bold',
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginVertical: 4,
  },
  quickBtn: {
    backgroundColor: '#1e293b',
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 6,
    marginBottom: 5,
    width: '31.5%',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
  },
  quickBtnText: {
    color: '#e2e8f0',
    fontSize: 11,
    fontWeight: '600',
  },
  logBox: {
    flex: 1,
    backgroundColor: '#020617',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: '#1e293b',
    marginTop: 4,
  },
  logText: {
    color: '#22c55e',
    fontFamily: Platform.OS === 'ios' ? 'Courier' : 'monospace',
    fontSize: 11,
    marginBottom: 2,
  },
});
