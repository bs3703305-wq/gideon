import React, { useEffect, useRef, useState } from 'react';
import {
  FilesetResolver,
  FaceLandmarker,
  HandLandmarker,
  PoseLandmarker,
} from '@mediapipe/tasks-vision';
import {
  Activity,
  Camera,
  CameraOff,
  Eye,
  Hand,
  Loader2,
  Scan,
  Sparkles,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { LanguageMode } from '../types';

interface CameraSignalLabProps {
  lang: LanguageMode;
  onCameraAction: (action: string, detail?: string) => void;
}

interface SignalSnapshot {
  handGesture: string;
  handsCount: number;
  headPose: string;
  attention: string;
  bodyPosture: string;
  engine: 'mediapipe' | 'motion-fallback' | 'idle';
}

function classifyHandGesture(
  landmarks: Array<{ x: number; y: number; z: number }>
): string {
  if (landmarks.length < 21) return 'Detected';
  const wrist = landmarks[0];
  const tipIds = [4, 8, 12, 16, 20];
  const pipIds = [3, 6, 10, 14, 18];

  const extended: boolean[] = [];
  // Thumb: compare x distance from wrist vs IP joint
  const thumbExt =
    Math.hypot(landmarks[4].x - landmarks[17].x, landmarks[4].y - landmarks[17].y) >
    Math.hypot(landmarks[3].x - landmarks[17].x, landmarks[3].y - landmarks[17].y) * 1.15;
  extended.push(thumbExt);

  for (let i = 1; i < 5; i++) {
    const tipDist = Math.hypot(
      landmarks[tipIds[i]].x - wrist.x,
      landmarks[tipIds[i]].y - wrist.y
    );
    const pipDist = Math.hypot(
      landmarks[pipIds[i]].x - wrist.x,
      landmarks[pipIds[i]].y - wrist.y
    );
    extended.push(tipDist > pipDist * 1.12);
  }

  const count = extended.filter(Boolean).length;
  if (count === 5) return 'Open Palm';
  if (count === 0) return 'Closed Fist';
  if (extended[0] && !extended[1] && !extended[2] && !extended[3] && !extended[4]) {
    return landmarks[4].y < landmarks[2].y ? 'Thumbs Up' : 'Thumbs Down';
  }
  if (!extended[0] && extended[1] && extended[2] && !extended[3] && !extended[4]) {
    return 'Peace / Victory';
  }
  if (!extended[0] && extended[1] && !extended[2] && !extended[3] && !extended[4]) {
    return 'Pointing';
  }
  return `${count} Fingers`;
}

export const CameraSignalLab: React.FC<CameraSignalLabProps> = ({
  lang,
  onCameraAction,
}) => {
  const [cameraActive, setCameraActive] = useState(false);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [touchlessControl, setTouchlessControl] = useState(true);
  const [autoAiScan, setAutoAiScan] = useState(false);
  const [aiAnalyzing, setAiAnalyzing] = useState(false);
  const [aiAnalysis, setAiAnalysis] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastTriggered, setLastTriggered] = useState<string>('None yet');

  const [signals, setSignals] = useState<SignalSnapshot>({
    handGesture: 'Standby',
    handsCount: 0,
    headPose: 'Standby',
    attention: 'Standby',
    bodyPosture: 'Standby',
    engine: 'idle',
  });

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const handRef = useRef<HandLandmarker | null>(null);
  const faceRef = useRef<FaceLandmarker | null>(null);
  const poseRef = useRef<PoseLandmarker | null>(null);

  const prevFrameRef = useRef<Uint8ClampedArray | null>(null);
  const touchlessRef = useRef(touchlessControl);
  const lastGestureTriggerRef = useRef<{ gesture: string; time: number }>({
    gesture: '',
    time: 0,
  });

  useEffect(() => {
    touchlessRef.current = touchlessControl;
  }, [touchlessControl]);

  const stopCamera = () => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    setCameraActive(false);
    setSignals({
      handGesture: 'Standby',
      handsCount: 0,
      headPose: 'Standby',
      attention: 'Standby',
      bodyPosture: 'Standby',
      engine: 'idle',
    });
  };

  useEffect(() => {
    return () => {
      stopCamera();
      handRef.current?.close();
      faceRef.current?.close();
      poseRef.current?.close();
    };
  }, []);

  const triggerGestureCommand = (gesture: string) => {
    if (!touchlessRef.current) return;
    const now = Date.now();
    if (
      lastGestureTriggerRef.current.gesture === gesture &&
      now - lastGestureTriggerRef.current.time < 3200
    ) {
      return;
    }
    if (now - lastGestureTriggerRef.current.time < 1800) return;

    if (gesture === 'Open Palm') {
      lastGestureTriggerRef.current = { gesture, time: now };
      setLastTriggered('Open Palm → Toggle Music / Play-Pause');
      onCameraAction('music_toggle', 'Camera Gesture: Open Palm');
    } else if (gesture === 'Peace / Victory') {
      lastGestureTriggerRef.current = { gesture, time: now };
      setLastTriggered('Peace / Victory → Next Track / Start Focus');
      onCameraAction('music_next', 'Camera Gesture: Peace Sign');
    } else if (gesture === 'Thumbs Up') {
      lastGestureTriggerRef.current = { gesture, time: now };
      setLastTriggered('Thumbs Up → Ping & Voice Acknowledge');
      onCameraAction('acknowledge', 'Camera Gesture: Thumbs Up');
    } else if (gesture === 'Closed Fist') {
      lastGestureTriggerRef.current = { gesture, time: now };
      setLastTriggered('Closed Fist → Toggle Night Shield Dimmer');
      onCameraAction('dimmer', 'Camera Gesture: Closed Fist');
    }
  };

  const loadLandmarkers = async () => {
    if (handRef.current && faceRef.current && poseRef.current) return true;
    setModelsLoading(true);
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
      );
      const [hand, face, pose] = await Promise.all([
        HandLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task',
          },
          runningMode: 'VIDEO',
          numHands: 2,
        }),
        FaceLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
          },
          runningMode: 'VIDEO',
          numFaces: 1,
        }),
        PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
          },
          runningMode: 'VIDEO',
          numPoses: 1,
        }),
      ]);
      handRef.current = hand;
      faceRef.current = face;
      poseRef.current = pose;
      return true;
    } catch {
      return false;
    } finally {
      setModelsLoading(false);
    }
  };

  const startCamera = async () => {
    setErrorMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 960 }, height: { ideal: 540 }, facingMode: 'user' },
      });
      streamRef.current = stream;
      setCameraActive(true);

      const mpLoaded = await loadLandmarkers();

      setTimeout(() => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (!video || !canvas) return;
        video.srcObject = stream;
        void video.play();

        let lastTs = -1;
        const offCanvas = document.createElement('canvas');
        offCanvas.width = 160;
        offCanvas.height = 90;
        const offCtx = offCanvas.getContext('2d');

        const renderLoop = () => {
          if (!videoRef.current || !canvasRef.current || !streamRef.current) return;
          const v = videoRef.current;
          const c = canvasRef.current;
          const ctx = c.getContext('2d');
          if (!ctx || v.readyState < 2) {
            rafRef.current = requestAnimationFrame(renderLoop);
            return;
          }

          if (c.width !== v.videoWidth || c.height !== v.videoHeight) {
            c.width = v.videoWidth || 640;
            c.height = v.videoHeight || 360;
          }

          ctx.save();
          ctx.scale(-1, 1);
          ctx.drawImage(v, -c.width, 0, c.width, c.height);
          ctx.restore();

          const nowMs = performance.now();
          if (mpLoaded && handRef.current && faceRef.current && poseRef.current && nowMs > lastTs) {
            lastTs = nowMs;
            try {
              const handRes = handRef.current.detectForVideo(v, nowMs);
              const faceRes = faceRef.current.detectForVideo(v, nowMs);
              const poseRes = poseRef.current.detectForVideo(v, nowMs);

              // Draw Pose Skeleton (33 points)
              let bodyPosture = 'No body in frame';
              if (poseRes.landmarks && poseRes.landmarks[0]) {
                const lm = poseRes.landmarks[0];
                const leftShoulder = lm[11];
                const rightShoulder = lm[12];
                const nose = lm[0];
                if (leftShoulder && rightShoulder && nose) {
                  const shoulderDiff = Math.abs(leftShoulder.y - rightShoulder.y);
                  const shoulderMidY = (leftShoulder.y + rightShoulder.y) / 2;
                  const headDrop = shoulderMidY - nose.y;
                  if (headDrop < 0.09) {
                    bodyPosture = 'Slouching / Head Low';
                  } else if (shoulderDiff > 0.06) {
                    bodyPosture = 'Tilted Shoulders';
                  } else {
                    bodyPosture = 'Upright & Balanced';
                  }
                }
                ctx.fillStyle = '#06B6D4';
                for (const pt of lm) {
                  ctx.beginPath();
                  ctx.arc((1 - pt.x) * c.width, pt.y * c.height, 3, 0, Math.PI * 2);
                  ctx.fill();
                }
              }

              // Draw Face / Head Landmarks
              let headPose = 'Not Detected';
              let attention = 'Away';
              if (faceRes.faceLandmarks && faceRes.faceLandmarks[0]) {
                const fl = faceRes.faceLandmarks[0];
                const noseTip = fl[1];
                const leftCheek = fl[234];
                const rightCheek = fl[454];
                const forehead = fl[10];
                const chin = fl[152];
                if (noseTip && leftCheek && rightCheek && forehead && chin) {
                  const yawRatio =
                    (noseTip.x - leftCheek.x) /
                    Math.max(0.01, rightCheek.x - leftCheek.x);
                  const pitchRatio =
                    (noseTip.y - forehead.y) / Math.max(0.01, chin.y - forehead.y);
                  if (yawRatio < 0.36) headPose = 'Turned Right';
                  else if (yawRatio > 0.64) headPose = 'Turned Left';
                  else if (pitchRatio > 0.62) headPose = 'Looking Down';
                  else if (pitchRatio < 0.38) headPose = 'Looking Up';
                  else headPose = 'Facing Forward';
                  attention =
                    headPose === 'Facing Forward' ? 'Focused' : 'Glancing Away';
                }
                ctx.fillStyle = 'rgba(245, 158, 11, 0.55)';
                for (let i = 0; i < fl.length; i += 8) {
                  ctx.fillRect(
                    (1 - fl[i].x) * c.width - 1,
                    fl[i].y * c.height - 1,
                    2,
                    2
                  );
                }
              }

              // Draw Hand Landmarks (21 points per hand)
              let handGesture = 'No Hand';
              const handsCount = handRes.landmarks?.length ?? 0;
              if (handsCount > 0) {
                handGesture = classifyHandGesture(handRes.landmarks[0]);
                triggerGestureCommand(handGesture);
                ctx.fillStyle = '#FBBF24';
                for (const handLm of handRes.landmarks) {
                  for (const pt of handLm) {
                    ctx.beginPath();
                    ctx.arc((1 - pt.x) * c.width, pt.y * c.height, 4, 0, Math.PI * 2);
                    ctx.fill();
                  }
                }
              }

              setSignals({
                handGesture,
                handsCount,
                headPose,
                attention,
                bodyPosture,
                engine: 'mediapipe',
              });
            } catch {
              // ignore single frame error
            }
          } else if (offCtx) {
            // Optical-flow / motion zone fallback when WASM models unavailable
            offCtx.drawImage(v, 0, 0, 160, 90);
            const frame = offCtx.getImageData(0, 0, 160, 90).data;
            if (prevFrameRef.current) {
              let leftMotion = 0;
              let rightMotion = 0;
              let headMotion = 0;
              for (let y = 0; y < 90; y++) {
                for (let x = 0; x < 160; x++) {
                  const idx = (y * 160 + x) * 4;
                  const diff = Math.abs(frame[idx] - prevFrameRef.current[idx]);
                  if (diff > 28) {
                    if (y < 32 && x > 50 && x < 110) headMotion++;
                    else if (x < 55) leftMotion++;
                    else if (x > 105) rightMotion++;
                  }
                }
              }
              const handSignal =
                leftMotion > 140 || rightMotion > 140
                  ? 'Hand Wave Detected'
                  : 'Steady';
              if (leftMotion > 260) triggerGestureCommand('Open Palm');
              setSignals({
                handGesture: handSignal,
                handsCount: leftMotion > 140 || rightMotion > 140 ? 1 : 0,
                headPose: headMotion > 90 ? 'Head Movement' : 'Centered',
                attention: 'Active Camera',
                bodyPosture: 'Motion Zone Tracking',
                engine: 'motion-fallback',
              });
            }
            prevFrameRef.current = new Uint8ClampedArray(frame);
          }

          rafRef.current = requestAnimationFrame(renderLoop);
        };

        rafRef.current = requestAnimationFrame(renderLoop);
      }, 60);
    } catch {
      setErrorMsg('Camera access was denied or no camera device was found.');
    }
  };

  const runDeepSignalAnalysis = async () => {
    if (!videoRef.current || !cameraActive || aiAnalyzing) return;
    setAiAnalyzing(true);
    setErrorMsg(null);
    try {
      const cap = document.createElement('canvas');
      cap.width = videoRef.current.videoWidth || 640;
      cap.height = videoRef.current.videoHeight || 360;
      const ctx = cap.getContext('2d');
      if (!ctx) throw new Error('Unable to capture frame.');
      ctx.drawImage(videoRef.current, 0, 0, cap.width, cap.height);
      const dataUrl = cap.toDataURL('image/jpeg', 0.85);
      const base64 = dataUrl.split(',')[1];

      const prompt =
        lang === 'si'
          ? 'මෙම කැමරා රූපයේ පුද්ගලයාගේ අත් සංඥා (hand signals), හිසේ පිහිටීම/අවධානය (head & gaze), සහ ශරීර ඉරියව්ව (body posture & signals) විශ්ලේෂණය කර සිංහලෙන් පැහැදිලි වාර්තාවක් දෙන්න.'
          : 'Analyze all human body signals visible in this frame: (1) Hand gestures/position, (2) Head pose, gaze, and facial attention cues, (3) Upper-body posture and ergonomic alignment, and (4) Recommended action or coaching.';

      const res = await fetch('/api/gemini/vision', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType: 'image/jpeg',
          prompt,
          lang,
        }),
      });
      const data = (await res.json()) as { text?: string; error?: string };
      if (!res.ok) throw new Error(data.error || 'Signal analysis failed.');
      setAiAnalysis(data.text || '');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to analyze camera frame.');
    } finally {
      setAiAnalyzing(false);
    }
  };

  useEffect(() => {
    if (!autoAiScan || !cameraActive) return;
    const id = setInterval(() => {
      void runDeepSignalAnalysis();
    }, 10000);
    return () => clearInterval(id);
  }, [autoAiScan, cameraActive, lang]);

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
      {/* Left: Live Camera Stage with Hand/Head/Body Landmark Canvas */}
      <section className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold text-slate-100">
              Camera Control & Human Signal Lab
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              Real-time Hand (21-pt), Head/Face, and Full-Body (33-pt) tracking + Gemini Vision signal analysis.
            </p>
          </div>
          <span className="font-mono text-xs text-amber-400">
            {signals.engine === 'mediapipe'
              ? '● Landmark Engine'
              : signals.engine === 'motion-fallback'
              ? '● Motion Zone Engine'
              : 'Standby'}
          </span>
        </div>

        <div className="relative aspect-video w-full overflow-hidden rounded-xl border border-slate-800 bg-[#07090E] flex items-center justify-center">
          <video ref={videoRef} playsInline muted className="hidden" />
          <canvas
            ref={canvasRef}
            className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          {!cameraActive && (
            <div className="text-center p-6">
              <Camera className="h-10 w-10 text-slate-600 mx-auto mb-3" />
              <p className="text-sm font-medium text-slate-300">
                Camera Signal Analyzer Offline
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-sm">
                Start your camera to track hand gestures, head orientation, posture, and control music or devices hands-free.
              </p>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {!cameraActive ? (
              <button
                type="button"
                onClick={startCamera}
                className="inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400"
              >
                <Camera className="h-4 w-4" />
                Start Camera Tracking
              </button>
            ) : (
              <button
                type="button"
                onClick={stopCamera}
                className="inline-flex items-center gap-2 rounded-lg bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-500"
              >
                <CameraOff className="h-4 w-4" />
                Stop Camera
              </button>
            )}

            <button
              type="button"
              onClick={runDeepSignalAnalysis}
              disabled={!cameraActive || aiAnalyzing}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-50"
            >
              {aiAnalyzing ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Sparkles className="h-3.5 w-3.5 text-amber-400" />
              )}
              Analyze Signals with Gemini
            </button>
          </div>

          <div className="flex items-center gap-4 text-xs text-slate-300">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={touchlessControl}
                onChange={(e) => setTouchlessControl(e.target.checked)}
                className="accent-amber-500"
              />
              <span>Gesture Control</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoAiScan}
                onChange={(e) => setAutoAiScan(e.target.checked)}
                className="accent-cyan-500"
              />
              <span>Auto Scan (10s)</span>
            </label>
          </div>
        </div>

        {modelsLoading && (
          <p className="text-xs text-amber-300 flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            Loading hand, face, and full-body landmark detectors...
          </p>
        )}

        {errorMsg && (
          <div className="rounded-lg border border-rose-500/40 bg-rose-950/30 px-3.5 py-2 text-xs text-rose-200">
            {errorMsg}
          </div>
        )}
      </section>

      {/* Right: Signal Telemetry Readout & Gesture Map */}
      <section className="lg:col-span-5 space-y-5">
        <div className="rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-4">
          <h3 className="text-lg font-semibold text-slate-100">
            Live Human Signal Telemetry
          </h3>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Hand className="h-3.5 w-3.5 text-amber-400" />
                <span>Hand Signal ({signals.handsCount})</span>
              </div>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-100">
                {signals.handGesture}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <Eye className="h-3.5 w-3.5 text-cyan-400" />
                <span>Head & Attention</span>
              </div>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-100">
                {signals.headPose} · {signals.attention}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 sm:col-span-2">
              <div className="flex items-center gap-2 text-xs text-slate-400">
                <UserCheck className="h-3.5 w-3.5 text-emerald-400" />
                <span>Full-Body Posture</span>
              </div>
              <p className="mt-1.5 font-mono text-sm font-semibold text-slate-100">
                {signals.bodyPosture}
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-medium text-amber-300">
              <Activity className="h-3.5 w-3.5" />
              <span>Last Touchless Action: {lastTriggered}</span>
            </div>
            <p className="text-[11px] leading-relaxed text-slate-400">
              Open Palm = Play/Pause Music · Peace Sign = Next Track · Thumbs Up = Voice/Device Ping · Closed Fist = Night Shield Dimmer
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0B0E17] p-6 space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Scan className="h-4 w-4 text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Gemini Full-Body & Gesture Report
              </h3>
            </div>
            {aiAnalysis && (
              <button
                type="button"
                onClick={() => onCameraAction('speak', aiAnalysis.slice(0, 500))}
                className="inline-flex items-center gap-1 text-xs text-amber-400 hover:underline"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Speak
              </button>
            )}
          </div>
          <div className="rounded-lg border border-slate-800 bg-[#07090E] p-3.5 min-h-[140px] max-h-64 overflow-y-auto text-xs leading-relaxed text-slate-300 whitespace-pre-wrap">
            {aiAnalysis ||
              'Click "Analyze Signals with Gemini" while camera is active to get a deep English or සිංහල breakdown of hand, head, and body posture cues.'}
          </div>
        </div>
      </section>
    </div>
  );
};
