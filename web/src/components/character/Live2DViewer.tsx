import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, RotateCcw, Eye, EyeOff, ChevronDown, ChevronRight, Volume2, Square } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { API_BASE } from '@/lib/base-path';
import { BASE_URL, BASE_URL_LOCAL } from '@/lib/asset-constants';
import { useMasterTable } from '@/hooks/useMasterData';
import { useLocalizationStore } from '@/store/localization-store';
import { CharacterDetailVoiceMB } from '@/api/generated';
import { formatGameText } from '@/lib/game-text';

const CUBISM_CORE_URL = 'https://cubism.live2d.com/sdk-web/cubismcore/live2dcubismcore.min.js';
const PIXI_URL = 'https://cdn.jsdelivr.net/npm/pixi.js@6.5.2/dist/browser/pixi.min.js';
const PIXI_LIVE2D_URL = 'https://cdn.jsdelivr.net/npm/pixi-live2d-display@0.4.0/dist/cubism4.min.js';

interface LookParam {
    Name: string;
    Factor: number;
}

interface MotionCurve {
    Target: string;
    Id: string;
    Segments: number[];
}

interface Motion3Json {
    Meta?: { Duration?: number };
    Curves?: MotionCurve[];
}

interface LoopLayer {
    name: string;
    duration: number;
    time: number;
    curves: MotionCurve[];
    holdEnd?: boolean;
}

const PARALLEL_LOOP_RE = /^(EF_Idle|Loop\d*)(\.anim)*$/i;

interface TimelineAnimClip { s: number; d: number; t: number; o?: number; e?: number; }
interface TimelineEmotionClip {
    s: number; d: number; f: number; b: number;
    r?: number; l?: number; rl?: number; wf?: number; w?: number; wf2?: number; w2?: number;
}
interface TimelineEyeEmotionClip {
    s: number; d: number; b: number; r?: number; ec?: number; eg?: number;
}
interface TimelineLookEmotionClip {
    s: number; d: number; l: number; rl?: number; ud?: number; lr?: number;
}
interface TimelineVoiceClip { s: number; d: number; id: number; sync?: number; lang?: number; tt?: number; }
interface TimelineBlinkClip { s: number; d: number; t: number; }
interface TimelineMouthWeightClip { s: number; d: number; g: number; sm?: number; }
interface TimelineMouthOpeningClip { s: number; d: number; v: number; ib?: number; ob?: number; no?: number; }
interface TimelineMouthTargetClip { s: number; d: number; t: number; }
interface CharacterTimelineEntry {
    Animation?: TimelineAnimClip[];
    Emotion?: TimelineEmotionClip[];
    EyeEmotion?: TimelineEyeEmotionClip[];
    FaceEmotion?: TimelineEmotionClip[];
    LookEmotion?: TimelineLookEmotionClip[];
    Voice?: TimelineVoiceClip[];
    Blink?: TimelineBlinkClip[];
    MouthWeight?: TimelineMouthWeightClip[];
    MouthOpening?: TimelineMouthOpeningClip[];
    MouthOpenTarget?: TimelineMouthTargetClip[];
    SubBlink?: TimelineBlinkClip[];
    SubEyeEmotion?: TimelineEyeEmotionClip[];
    SubFaceEmotion?: TimelineEmotionClip[];
    SubLookEmotion?: TimelineLookEmotionClip[];
}
type CharacterTimelineMap = Record<string, CharacterTimelineEntry>;

const ANIMATION_TYPE_NAMES: Record<number, string> = {
    1000: 'Idle',
    4000: 'Talk_In',
    5000: 'Talk_Loop',
    6000: 'Talk_Out',
    7000: 'Memory_In',
    8000: 'Memory_Loop',
    9000: 'Memory_Out',
    10000: 'Skill',
    11000: 'Memory_Out_End',
    12000: 'Idle_Action',
    13000: 'Monologue_Loop',
};

const ANIMATION_NAME_TO_TYPE: Record<string, number> = Object.fromEntries(
    Object.entries(ANIMATION_TYPE_NAMES).map(([k, v]) => [v.toLowerCase(), Number(k)])
);

interface BlendEntryJson {
    _key: number;
    _blendDataList?: Array<{ _blendedAnimationType: number; _blendTime: number }>;
}

interface BlendAssetJson {
    _blendEntryList?: BlendEntryJson[];
}

const EMOTION_FLAG_NAMES: Array<[number, string]> = [
    [2, 'Face_Angry'],
    [4, 'Face_Glad'],
    [8, 'Face_Sad'],
    [16, 'Face_Smile'],
    [32, 'Face_Surprise'],
    [64, 'Face_Tears'],
    [128, 'Face_TearDrop'],
    [256, 'Face_Eye_Grin'],
    [512, 'Face_Blushing'],
    [524288, 'Face_Eye_Close'],
    [1048576, 'Face_Look_Up'],
    [2097152, 'Face_Look_Down'],
    [4194304, 'Face_Look_Right'],
    [8388608, 'Face_Look_Left'],
    [16777216, 'Face_Unique1'],
    [33554432, 'Face_Unique2'],
    [67108864, 'Face_Unique3'],
];

function evalMotionSegments(seg: number[], t: number): number {
    if (seg.length < 2) return 0;
    let t0 = seg[0];
    let v0 = seg[1];
    if (t <= t0) return v0;
    let i = 2;
    while (i < seg.length) {
        const type = seg[i++];
        if (type === 0) {
            const t1 = seg[i++];
            const v1 = seg[i++];
            if (t <= t1) {
                const u = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
                return v0 + (v1 - v0) * u;
            }
            t0 = t1;
            v0 = v1;
        } else if (type === 1) {
            const c1t = seg[i++];
            const c1v = seg[i++];
            const c2t = seg[i++];
            const c2v = seg[i++];
            const t1 = seg[i++];
            const v1 = seg[i++];
            if (t <= t1) {
                // Approximate cubic bezier parameter by time ratio / binary search
                let lo = 0;
                let hi = 1;
                for (let iter = 0; iter < 8; iter++) {
                    const u = (lo + hi) * 0.5;
                    const inv = 1 - u;
                    const xt = inv * inv * inv * t0 + 3 * inv * inv * u * c1t + 3 * inv * u * u * c2t + u * u * u * t1;
                    if (xt < t) lo = u;
                    else hi = u;
                }
                const u = (lo + hi) * 0.5;
                const inv = 1 - u;
                return inv * inv * inv * v0 + 3 * inv * inv * u * c1v + 3 * inv * u * u * c2v + u * u * u * v1;
            }
            t0 = t1;
            v0 = v1;
        } else if (type === 2 || type === 3) {
            const t1 = seg[i++];
            const v1 = seg[i++];
            if (t <= t1) return type === 2 ? v0 : v1;
            t0 = t1;
            v0 = v1;
        } else {
            break;
        }
    }
    return v0;
}

interface Live2DCoreModel {
    getParameterIndex: (id: string) => number;
    getParameterValueByIndex: (idx: number) => number;
    setParameterValueByIndex: (idx: number, val: number) => void;
    update: () => void;
}

interface Live2DInternalModel {
    width?: number;
    height?: number;
    coreModel: Live2DCoreModel;
    focusController?: { focus: (x: number, y: number, instant?: boolean) => void };
    motionManager?: {
        groups?: { idle?: string };
        stopAllMotions?: () => void;
        motionGroups?: Record<string, Array<{ getDuration?: () => number }>>;
    };
}

interface Live2DModelInstance {
    internalModel: Live2DInternalModel;
    scale: { x: number; y: number; set: (v: number) => void };
    anchor: { set: (x: number, y?: number) => void };
    x: number;
    y: number;
    motion: (group: string, index?: number, priority?: number) => Promise<boolean>;
    destroy: () => void;
}

interface PixiAppInstance {
    renderer: { width: number; height: number };
    ticker: { elapsedMS: number };
    stage: {
        addChild: (child: Live2DModelInstance) => void;
        removeChildren: () => void;
    };
    resize: () => void;
    destroy: (removeView?: boolean) => void;
}

interface PixiNamespace {
    Application: new (opts: {
        view: HTMLCanvasElement;
        autoStart: boolean;
        resizeTo: HTMLElement;
        transparent: boolean;
        antialias: boolean;
        backgroundAlpha?: number;
        resolution?: number;
        autoDensity?: boolean;
    }) => PixiAppInstance;
    live2d: {
        Live2DModel: {
            from: (url: string, opts?: { autoInteract?: boolean; idleMotionGroup?: string }) => Promise<Live2DModelInstance>;
        };
    };
}

let sdkLoadPromise: Promise<PixiNamespace> | null = null;

function loadScript(src: string): Promise<void> {
    return new Promise((resolve, reject) => {
        const existing = document.querySelector(`script[src="${src}"]`) as HTMLScriptElement | null;
        if (existing) {
            if (existing.dataset.loaded === '1') {
                resolve();
                return;
            }
            existing.addEventListener('load', () => resolve(), { once: true });
            existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
            return;
        }
        const script = document.createElement('script');
        script.src = src;
        script.async = true;
        script.crossOrigin = 'anonymous';
        script.onload = () => {
            script.dataset.loaded = '1';
            resolve();
        };
        script.onerror = () => reject(new Error(`Failed to load ${src}`));
        document.head.appendChild(script);
    });
}

function ensureLive2dSdk(): Promise<PixiNamespace> {
    if (sdkLoadPromise) return sdkLoadPromise;
    sdkLoadPromise = (async () => {
        await loadScript(CUBISM_CORE_URL);
        await loadScript(PIXI_URL);
        await loadScript(PIXI_LIVE2D_URL);
        const pixi = (window as unknown as { PIXI?: PixiNamespace }).PIXI;
        if (!pixi?.live2d?.Live2DModel) {
            throw new Error('Live2D runtime unavailable');
        }
        return pixi;
    })().catch((err) => {
        sdkLoadPromise = null;
        throw err;
    });
    return sdkLoadPromise;
}

function formatCharacterDir(characterId: number): string {
    return `CHR_${String(characterId).padStart(6, '0')}`;
}

export interface Live2DViewerProps {
    characterId: number;
    className?: string;
    compact?: boolean;
    onError?: (err: string) => void;
}

export function Live2DViewer({ characterId, className, compact = false, onError }: Live2DViewerProps) {
    const { t } = useLocalizationStore();
    const { data: voiceTable } = useMasterTable<CharacterDetailVoiceMB>('CharacterDetailVoiceTable');
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const modelRef = useRef<Live2DModelInstance | null>(null);
    const appRef = useRef<PixiAppInstance | null>(null);
    const baseScaleRef = useRef<number>(0.25);

    const motionCacheRef = useRef<Map<string, LoopLayer>>(new Map());
    const motionFilesRef = useRef<Record<string, string>>({});
    const blendMapRef = useRef<Map<string, number>>(new Map());
    const chrDirRef = useRef<string>('');
    const timelineMapRef = useRef<CharacterTimelineMap>({});
    const activeTimelineRef = useRef<{
        entry: CharacterTimelineEntry;
        time: number;
        totalDuration: number;
        voiceStart: number;
        voiceStarted: boolean;
        lastAnimType: number;
        lastEmotionKey: string;
        lastSubEmotionKey: string;
        lastBlinkKey: string;
        lastSubBlinkKey: string;
        wasBlinkStopped: boolean;
        wasSubBlinkStopped: boolean;
        emotionBlendWeight: number;
        emotionFadeOutTime: number;
        subEmotionBlendWeight: number;
        subEmotionFadeOutTime: number;
        activeEmotions: Array<{ name: string; weight: number; blendTime: number; elapsed: number }>;
        activeSubEmotions: Array<{ name: string; weight: number; blendTime: number; elapsed: number }>;
    } | null>(null);
    const audioRef = useRef<{
        ctx: AudioContext | null;
        analyser: AnalyserNode | null;
        el: HTMLAudioElement | null;
        data: Uint8Array<ArrayBuffer> | null;
        playing: boolean;
    }>({ ctx: null, analyser: null, el: null, data: null, playing: false });
    const lookStateRef = useRef({
        targetX: 0,
        targetY: 0,
        x: 0,
        y: 0,
        params: [] as LookParam[],
        mainLayer: null as LoopLayer | null,
        prevLayer: null as LoopLayer | null,
        blendDuration: 0,
        blendElapsed: 0,
        loopLayers: [] as LoopLayer[],
        emotionLayers: new Map<string, LoopLayer>(),
        subEmotionLayers: new Map<string, LoopLayer>(),
        activeEmotion: null as string | null,
        emotionWeight: 0,
        emotionTime: 0,
        subEmotionTime: 0,
        enableLook: true,
        enableBlink: true,
        damping: 0.15,
        mouthGain: 2.8,
        mouthOpen: 0,
        blinkState: 'wait' as 'wait' | 'closing' | 'opening',
        blinkWait: 2.5,
        blinkTimer: 0,
        blinkCount: 0,
        blinkValue: 1,
        subBlinkState: 'wait' as 'wait' | 'closing' | 'opening',
        subBlinkWait: 3.8,
        subBlinkTimer: 0,
        subBlinkCount: 0,
        subBlinkValue: 1,
    });

    const dragRef = useRef({ active: false, lastX: 0, lastY: 0, moved: false });
    const seqTokenRef = useRef(0);
    const idleGroupRef = useRef<string | null>(null);

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [motionGroups, setMotionGroups] = useState<string[]>([]);
    const [emotionGroups, setEmotionGroups] = useState<string[]>([]);
    const [activeMotion, setActiveMotion] = useState<string | null>(null);
    const [activeEmotion, setActiveEmotion] = useState<string | null>(null);
    const [hideControls, setHideControls] = useState(false);
    const [enableLook, setEnableLook] = useState(true);
    const [enableBlink, setEnableBlink] = useState(true);
    const [damping, setDamping] = useState(0.15);
    const [mouthGain, setMouthGain] = useState(2.8);
    const [motionsExpanded, setMotionsExpanded] = useState(true);
    const [voiceLang, setVoiceLang] = useState<'JP' | 'US'>('JP');
    const [playingVoiceId, setPlayingVoiceId] = useState<number | null>(null);
    const [loadingVoiceId, setLoadingVoiceId] = useState<number | null>(null);
    const [activeSubtitle, setActiveSubtitle] = useState<string | null>(null);
    const voiceReqRef = useRef(0);

    const characterVoices = useMemo(() => {
        return (voiceTable ?? [])
            .filter((v) => v.characterId === characterId)
            .sort((a, b) => a.sortOrder - b.sortOrder);
    }, [voiceTable, characterId]);

    const fitModel = useCallback(() => {
        const model = modelRef.current;
        const app = appRef.current;
        if (!model || !app) return;
        const w = app.renderer.width || 1;
        const h = app.renderer.height || 1;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const cssW = w / dpr;
        const cssH = h / dpr;
        const rawW = model.internalModel.width || 1000;
        const rawH = model.internalModel.height || 1000;
        const scale = Math.min((cssW * 0.96) / rawW, (cssH * 1.02) / rawH);
        baseScaleRef.current = scale;
        model.scale.set(scale);
        model.anchor.set(0.5, 0.5);
        model.x = cssW * 0.5;
        model.y = cssH * 0.52;
    }, []);

    const loadMotionLayer = useCallback(async (group: string): Promise<LoopLayer | null> => {
        const cached = motionCacheRef.current.get(group);
        if (cached) return { ...cached, time: 0 };
        const file = motionFilesRef.current[group];
        const chrDir = chrDirRef.current;
        if (!file || !chrDir) return null;
        try {
            const res = await fetch(`${API_BASE}/api/assets/live2d/${chrDir}/${file}`);
            if (!res.ok) return null;
            const mj = (await res.json()) as Motion3Json;
            const curves = (mj.Curves ?? []).filter((c) => c.Target === 'Parameter' && c.Segments?.length >= 2);
            const duration = mj.Meta?.Duration ?? 0;
            if (curves.length === 0 || duration <= 0) return null;
            const layer: LoopLayer = { name: group, duration, time: 0, curves };
            motionCacheRef.current.set(group, layer);
            return { ...layer, time: 0 };
        } catch {
            return null;
        }
    }, []);

    const applyLayer = useCallback((layer: LoopLayer, offsetSeconds = 0, holdEnd = false) => {
        layer.holdEnd = holdEnd;
        if (offsetSeconds > 0 && layer.duration > 0) {
            layer.time = offsetSeconds % layer.duration;
        }
        const st = lookStateRef.current;
        const prev = st.mainLayer;
        if (prev && prev.name !== layer.name) {
            const prevKey = prev.name.replace(/(\.anim)+$/, '').toLowerCase();
            const nextKey = layer.name.replace(/(\.anim)+$/, '').toLowerCase();
            const prevType = ANIMATION_NAME_TO_TYPE[prevKey];
            const nextType = ANIMATION_NAME_TO_TYPE[nextKey];
            const configured =
                prevType !== undefined && nextType !== undefined
                    ? blendMapRef.current.get(`${prevType}_${nextType}`)
                    : undefined;
            const dur = configured !== undefined ? configured : 0.25;
            if (dur > 0) {
                st.prevLayer = prev;
                st.blendDuration = dur;
                st.blendElapsed = 0;
            } else {
                st.prevLayer = null;
                st.blendDuration = 0;
                st.blendElapsed = 0;
            }
        } else {
            st.prevLayer = null;
            st.blendDuration = 0;
            st.blendElapsed = 0;
        }
        st.mainLayer = layer;
    }, []);

    const triggerMotion = useCallback(async (group: string, offsetSeconds = 0, holdEnd = false) => {
        const token = ++seqTokenRef.current;
        setActiveMotion(group);
        // Synchronous fast-path when cached (eliminates async microtask delay / replay flash)
        const cached = motionCacheRef.current.get(group);
        if (cached) {
            applyLayer({ ...cached, time: 0 }, offsetSeconds, holdEnd);
            return;
        }
        const layer = await loadMotionLayer(group);
        if (seqTokenRef.current !== token || !layer) return;
        applyLayer(layer, offsetSeconds, holdEnd);
    }, [applyLayer, loadMotionLayer]);

    const selectEmotion = useCallback((name: string | null) => {
        setActiveEmotion((prev) => {
            const next = name && prev === name ? null : name;
            lookStateRef.current.activeEmotion = next;
            if (!next) lookStateRef.current.emotionWeight = 0;
            lookStateRef.current.emotionTime = 0;
            return next;
        });
    }, []);

    useEffect(() => {
        lookStateRef.current.enableLook = enableLook;
    }, [enableLook]);

    useEffect(() => {
        lookStateRef.current.enableBlink = enableBlink;
    }, [enableBlink]);

    useEffect(() => {
        lookStateRef.current.damping = damping;
    }, [damping]);

    useEffect(() => {
        lookStateRef.current.mouthGain = mouthGain;
    }, [mouthGain]);

    const stopVoice = useCallback(() => {
        voiceReqRef.current++;
        const a = audioRef.current;
        if (a.el) {
            a.el.pause();
            a.el.currentTime = 0;
        }
        a.playing = false;
        activeTimelineRef.current = null;
        lookStateRef.current.mouthOpen = 0;
        setLoadingVoiceId(null);
        setPlayingVoiceId(null);
        setActiveSubtitle(null);
    }, []);

    const playVoice = useCallback(async (voice: CharacterDetailVoiceMB) => {
        const tid = voice.path?.timelineId ?? 1;
        const pad = String(characterId).padStart(6, '0');
        const tidPad = String(tid).padStart(3, '0');
        const tlKey = `Mypage_${tidPad}`;
        const tlEntry = timelineMapRef.current[tlKey];
        const url = `${BASE_URL}/Voice/${voiceLang}/Character/CHR_${pad}/Common/CV_${voiceLang}_${pad}_Mypage_${tidPad}.wav`;

        const a = audioRef.current;
        if (!a.ctx) {
            const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
            a.ctx = new Ctx();
            a.analyser = a.ctx.createAnalyser();
            a.analyser.fftSize = 256;
            a.data = new Uint8Array(a.analyser.frequencyBinCount);
        }
        if (a.ctx.state === 'suspended') {
            await a.ctx.resume();
        }
        stopVoice();
        const reqId = ++voiceReqRef.current;
        setLoadingVoiceId(voice.id);

        if (!a.el) {
            a.el = new Audio();
            a.el.crossOrigin = 'anonymous';
            const src = a.ctx.createMediaElementSource(a.el);
            src.connect(a.analyser!);
            a.analyser!.connect(a.ctx.destination);
            a.el.addEventListener('ended', () => {
                a.playing = false;
                lookStateRef.current.mouthOpen = 0;
                setPlayingVoiceId(null);
                setActiveSubtitle(null);
                if (!activeTimelineRef.current && idleGroupRef.current) {
                    void triggerMotion(idleGroupRef.current);
                }
            });
        }

        // Preload audio + all referenced timeline motions before starting playback
        const audioReady = new Promise<boolean>((resolve) => {
            const el = a.el!;
            const onReady = () => {
                el.removeEventListener('canplaythrough', onReady);
                el.removeEventListener('canplay', onReady);
                el.removeEventListener('error', onErr);
                resolve(true);
            };
            const onErr = () => {
                el.removeEventListener('canplaythrough', onReady);
                el.removeEventListener('canplay', onReady);
                el.removeEventListener('error', onErr);
                resolve(false);
            };
            el.addEventListener('canplaythrough', onReady, { once: true });
            el.addEventListener('canplay', onReady, { once: true });
            el.addEventListener('error', onErr, { once: true });
            el.src = url;
            el.load();
        });

        const motionKeysToPreload = new Set<string>();
        if (tlEntry?.Animation) {
            for (const clip of tlEntry.Animation) {
                const base = ANIMATION_TYPE_NAMES[clip.t];
                if (!base) continue;
                const matched = Object.keys(motionFilesRef.current).find(
                    (k) => k.replace(/(\.anim)+$/, '').toLowerCase() === base.toLowerCase()
                );
                if (matched && !motionCacheRef.current.has(matched)) {
                    motionKeysToPreload.add(matched);
                }
            }
        } else {
            const talkGroup = motionGroups.find((g) => /^Talk_Loop(\.anim)*$/i.test(g))
                ?? motionGroups.find((g) => /^Talk_In(\.anim)*$/i.test(g));
            if (talkGroup && !motionCacheRef.current.has(talkGroup)) {
                motionKeysToPreload.add(talkGroup);
            }
        }

        const [ok] = await Promise.all([
            audioReady,
            ...Array.from(motionKeysToPreload).map((k) => loadMotionLayer(k)),
        ]);

        if (voiceReqRef.current !== reqId) return;
        setLoadingVoiceId(null);
        if (!ok) {
            stopVoice();
            return;
        }

        setPlayingVoiceId(voice.id);
        setActiveSubtitle(voice.subtitleKey ? formatGameText(t(voice.subtitleKey)) : null);

        if (tlEntry) {
            const voiceStart = tlEntry.Voice?.[0]?.s ?? 0;
            const maxEnd = Math.max(
                ...(tlEntry.Animation ?? []).map((c) => c.s + c.d),
                ...(tlEntry.Emotion ?? []).map((c) => c.s + c.d),
                ...(tlEntry.Voice ?? []).map((c) => c.s + c.d),
                0
            );
            activeTimelineRef.current = {
                entry: tlEntry,
                time: 0,
                totalDuration: maxEnd,
                voiceStart,
                voiceStarted: false,
                lastAnimType: -1,
                lastEmotionKey: '',
                lastSubEmotionKey: '',
                lastBlinkKey: '',
                lastSubBlinkKey: '',
                wasBlinkStopped: false,
                wasSubBlinkStopped: false,
                emotionBlendWeight: 0,
                emotionFadeOutTime: 0.3,
                subEmotionBlendWeight: 0,
                subEmotionFadeOutTime: 0.3,
                activeEmotions: [],
                activeSubEmotions: [],
            };
            if (voiceStart <= 0.05) {
                activeTimelineRef.current.voiceStarted = true;
                a.playing = true;
                try {
                    await a.el.play();
                } catch {
                    stopVoice();
                }
            }
            return;
        }

        // Fallback when no timeline.json is available
        a.playing = true;
        const talkGroup = motionGroups.find((g) => /^Talk_Loop(\.anim)*$/i.test(g))
            ?? motionGroups.find((g) => /^Talk_In(\.anim)*$/i.test(g));
        if (talkGroup) {
            void triggerMotion(talkGroup);
        }

        try {
            await a.el.play();
        } catch {
            stopVoice();
        }
    }, [characterId, loadMotionLayer, motionGroups, stopVoice, t, triggerMotion, voiceLang]);

    useEffect(() => {
        let disposed = false;
        const container = containerRef.current;
        const canvas = canvasRef.current;
        if (!container || !canvas) return;

        const chrDir = formatCharacterDir(characterId);
        chrDirRef.current = chrDir;
        motionCacheRef.current.clear();
        motionFilesRef.current = {};
        blendMapRef.current.clear();
        timelineMapRef.current = {};
        activeTimelineRef.current = null;
        const modelUrl = `${API_BASE}/api/assets/live2d/${chrDir}/model3.json`;
        const lookUrl = `${BASE_URL}/Characters/${chrDir}/${chrDir}_look.json`;
        const blendUrl = `${BASE_URL}/Characters/${chrDir}/${chrDir}_blend.json`;
        const timelineUrl = `${BASE_URL}/Characters/${chrDir}/timeline.json?v=3`;

        setLoading(true);
        setError(null);
        setMotionGroups([]);
        setEmotionGroups([]);
        setActiveMotion(null);
        setActiveEmotion(null);
        lookStateRef.current.params = [];
        lookStateRef.current.mainLayer = null;
        lookStateRef.current.prevLayer = null;
        lookStateRef.current.blendDuration = 0;
        lookStateRef.current.blendElapsed = 0;
        lookStateRef.current.loopLayers = [];
        lookStateRef.current.emotionLayers.clear();
        lookStateRef.current.subEmotionLayers.clear();
        lookStateRef.current.activeEmotion = null;
        lookStateRef.current.emotionWeight = 0;
        lookStateRef.current.emotionTime = 0;
        lookStateRef.current.subEmotionTime = 0;

        const init = async () => {
            try {
                const pixi = await ensureLive2dSdk();
                if (disposed) return;

                const dpr = Math.min(window.devicePixelRatio || 1, 2);
                const app = new pixi.Application({
                    view: canvas,
                    autoStart: true,
                    resizeTo: container,
                    transparent: true,
                    backgroundAlpha: 0,
                    antialias: true,
                    resolution: dpr,
                    autoDensity: true,
                });
                appRef.current = app;

                // Fetch look parameters, timeline.json, and model3.json in parallel
                const lookPromise = fetch(lookUrl)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((data: { _lookParameters?: LookParam[] } | null) => {
                        if (data?._lookParameters && !disposed) {
                            lookStateRef.current.params = data._lookParameters;
                        }
                    })
                    .catch(() => {});

                const blendPromise = fetch(blendUrl)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((data: BlendAssetJson | null) => {
                        if (!data?._blendEntryList || disposed) return;
                        const map = new Map<string, number>();
                        for (const entry of data._blendEntryList) {
                            for (const bd of entry._blendDataList ?? []) {
                                map.set(`${entry._key}_${bd._blendedAnimationType}`, bd._blendTime);
                            }
                        }
                        blendMapRef.current = map;
                    })
                    .catch(() => {});

                const timelinePromise = fetch(timelineUrl)
                    .then((r) => (r.ok ? r.json() : null))
                    .then((data: CharacterTimelineMap | null) => {
                        if (data && !disposed) {
                            timelineMapRef.current = data;
                        }
                    })
                    .catch(() => {});

                const loopLayersPromise = fetch(modelUrl)
                    .then((r) => (r.ok ? r.json() : null))
                    .then(async (m3: { FileReferences?: { Motions?: Record<string, Array<{ File?: string }>> } } | null) => {
                        const motions = m3?.FileReferences?.Motions;
                        if (!motions || disposed) return;
                        const fileMap: Record<string, string> = {};
                        for (const [k, v] of Object.entries(motions)) {
                            if (v?.[0]?.File) fileMap[k] = v[0].File;
                        }
                        motionFilesRef.current = fileMap;
                        const loopKeys = Object.keys(motions).filter((k) => PARALLEL_LOOP_RE.test(k));
                        const layers = await Promise.all(
                            loopKeys.map(async (key): Promise<LoopLayer | null> => {
                                const file = motions[key]?.[0]?.File;
                                if (!file) return null;
                                try {
                                    const res = await fetch(`${API_BASE}/api/assets/live2d/${chrDir}/${file}`);
                                    if (!res.ok) return null;
                                    const mj = (await res.json()) as Motion3Json;
                                    const curves = (mj.Curves ?? []).filter((c) => c.Target === 'Parameter' && c.Segments?.length >= 2);
                                    if (curves.length === 0 || !mj.Meta?.Duration) return null;
                                    return { name: key, duration: mj.Meta.Duration, time: 0, curves };
                                } catch {
                                    return null;
                                }
                            })
                        );
                        if (!disposed) {
                            lookStateRef.current.loopLayers = layers.filter((x): x is LoopLayer => x !== null);
                        }

                        // Preload Face_* and TypeB_Face_* emotion full curves (supports dynamic TearDrop/Tears/Unique* clips)
                        const faceKeys = Object.keys(motions).filter((k) => k.startsWith('Face_') || k.startsWith('TypeB_Face_'));
                        const loadedFaces: string[] = [];
                        await Promise.all(
                            faceKeys.map(async (key) => {
                                const file = motions[key]?.[0]?.File;
                                if (!file) return;
                                try {
                                    const res = await fetch(`${API_BASE}/api/assets/live2d/${chrDir}/${file}`);
                                    if (!res.ok) return;
                                    const mj = (await res.json()) as Motion3Json;
                                    const curves = (mj.Curves ?? []).filter((c) => c.Target === 'Parameter' && c.Segments?.length >= 2);
                                    if (curves.length > 0 && !disposed) {
                                        const dur = mj.Meta?.Duration ?? 0;
                                        if (key.startsWith('TypeB_Face_')) {
                                            lookStateRef.current.subEmotionLayers.set(key, { name: key, duration: dur, time: 0, curves });
                                        } else {
                                            lookStateRef.current.emotionLayers.set(key, { name: key, duration: dur, time: 0, curves });
                                            loadedFaces.push(key);
                                        }
                                    }
                                } catch {
                                    // ignore
                                }
                            })
                        );
                        if (!disposed) {
                            setEmotionGroups(loadedFaces.sort());
                        }
                    })
                    .catch(() => {});

                const model = await pixi.live2d.Live2DModel.from(modelUrl, {
                    autoInteract: false,
                    idleMotionGroup: 'Idle.anim',
                });
                if (disposed) {
                    model.destroy();
                    app.destroy(false);
                    return;
                }

                await Promise.all([lookPromise, blendPromise, timelinePromise, loopLayersPromise]);
                modelRef.current = model;
                app.stage.addChild(model);
                fitModel();

                // Collect motion groups (exclude Face_* overlays and parallel EF_Idle / Loop* layers)
                const groups = Object.keys(model.internalModel.motionManager?.motionGroups ?? {});
                setMotionGroups(groups.filter((g) => !g.startsWith('Face_') && !PARALLEL_LOOP_RE.test(g)));
                const idleGroup = groups.find((g) => /^Idle\.anim(\.anim)?$/i.test(g)) ?? null;
                idleGroupRef.current = idleGroup;
                const mm = model.internalModel.motionManager;
                if (mm?.groups) mm.groups.idle = '';
                mm?.stopAllMotions?.();
                if (idleGroup) {
                    void triggerMotion(idleGroup);
                }

                // Install Ortega-style look tracking & auto-blink hook
                const internal = model.internalModel;
                const core = internal.coreModel;
                const origUpdate = core.update.bind(core);
                if (internal.focusController) {
                    internal.focusController.focus = () => {};
                }

                core.update = () => {
                    const dt = Math.min((app.ticker.elapsedMS || 16) / 1000, 0.05);
                    const st = lookStateRef.current;

                    // Snapshot pure base parameter values from main motion (feedback-free emotion blending)
                    const baseValues = new Map<string, number>();

                    // Main selected motion (pure stateless CrossFade; clamp one-shot clips during timeline playback so they never wrap-flash)
                    const advanceLayerTime = (layer: LoopLayer, delta: number) => {
                        if (layer.holdEnd) {
                            layer.time = Math.min(layer.time + delta, Math.max(0, layer.duration - 0.001));
                        } else {
                            layer.time = (layer.time + delta) % layer.duration;
                        }
                    };
                    if (st.mainLayer) {
                        advanceLayerTime(st.mainLayer, dt);
                        if (st.prevLayer && st.blendDuration > 0) {
                            advanceLayerTime(st.prevLayer, dt);
                            st.blendElapsed += dt;
                            const w = Math.min(1, st.blendElapsed / st.blendDuration);
                            const prevVals = new Map<string, number>();
                            for (const c of st.prevLayer.curves) {
                                prevVals.set(c.Id, evalMotionSegments(c.Segments, st.prevLayer.time));
                            }
                            const seen = new Set<string>();
                            for (const c of st.mainLayer.curves) {
                                const idx = core.getParameterIndex(c.Id);
                                if (idx < 0) continue;
                                seen.add(c.Id);
                                const nextVal = evalMotionSegments(c.Segments, st.mainLayer.time);
                                const prevVal = prevVals.get(c.Id);
                                const mixed = prevVal !== undefined ? prevVal * (1 - w) + nextVal * w : nextVal;
                                baseValues.set(c.Id, mixed);
                                core.setParameterValueByIndex(idx, mixed);
                            }
                            for (const [id, prevVal] of prevVals) {
                                if (seen.has(id)) continue;
                                const idx = core.getParameterIndex(id);
                                if (idx < 0) continue;
                                const mixed = prevVal * (1 - w);
                                baseValues.set(id, mixed);
                                core.setParameterValueByIndex(idx, mixed);
                            }
                            if (w >= 1) {
                                st.prevLayer = null;
                                st.blendDuration = 0;
                                st.blendElapsed = 0;
                            }
                        } else {
                            for (const c of st.mainLayer.curves) {
                                const idx = core.getParameterIndex(c.Id);
                                if (idx < 0) continue;
                                const val = evalMotionSegments(c.Segments, st.mainLayer.time);
                                baseValues.set(c.Id, val);
                                core.setParameterValueByIndex(idx, val);
                            }
                        }
                    }

                    // Voice timeline driver (animations + offsets + EmotionFlags + fade-out + Blink + MouthWeight)
                    const tl = activeTimelineRef.current;
                    let tlEmotionActive = false;
                    let tlBlinkStop = false;
                    let tlSubBlinkStop = false;
                    let tlEmotionHidesBlink = false;
                    let tlSubEmotionHidesBlink = false;
                    let tlBlinkLong = false;
                    let tlSubBlinkLong = false;
                    let tlMouthGain: number | null = null;
                    let tlMouthSmooth: number | null = null;
                    let tlMouthTarget = 0; // 0=TypeA, 1=TypeB, 100=Both
                    if (tl) {
                        const aud = audioRef.current;
                        if (tl.voiceStarted && aud.playing && aud.el && !aud.el.paused) {
                            tl.time = tl.voiceStart + aud.el.currentTime;
                        } else {
                            tl.time += dt;
                        }

                        if (!tl.voiceStarted && tl.time >= tl.voiceStart && aud.el) {
                            tl.voiceStarted = true;
                            aud.playing = true;
                            void aud.el.play().catch(() => {});
                        }

                        // Sync Animation track (including AnimationOffsetSeconds)
                        const animClip = tl.entry.Animation?.find((c) => tl.time >= c.s && tl.time < c.s + c.d);
                        if (animClip && animClip.t !== tl.lastAnimType) {
                            tl.lastAnimType = animClip.t;
                            const animBase = ANIMATION_TYPE_NAMES[animClip.t];
                            if (animBase) {
                                const matched = Object.keys(motionFilesRef.current).find(
                                    (k) => k.replace(/(\.anim)+$/, '').toLowerCase() === animBase.toLowerCase()
                                );
                                if (matched) {
                                    const shouldHold = !/(^Idle|_Loop)(\.anim)*$/i.test(matched);
                                    void triggerMotion(matched, animClip.o ?? 0, shouldHold);
                                }
                            }
                        }

                        // Helper to convert EyeEmotion / LookEmotion into normalized emotion clips with exact weights
                        const expandEyeClip = (c: TimelineEyeEmotionClip | undefined): TimelineEmotionClip[] => {
                            if (!c) return [];
                            const res: TimelineEmotionClip[] = [];
                            if (c.ec && c.ec > 0) res.push({ s: c.s, d: c.d, f: 524288, b: c.b, r: c.r, wf: 524288, w: c.ec });
                            if (c.eg && c.eg > 0) res.push({ s: c.s, d: c.d, f: 256, b: c.b, r: c.r, wf: 256, w: c.eg });
                            return res;
                        };
                        const expandLookClip = (c: TimelineLookEmotionClip | undefined): TimelineEmotionClip[] => {
                            if (!c) return [];
                            const res: TimelineEmotionClip[] = [];
                            if (c.ud && c.ud !== 0) {
                                const flag = c.ud > 0 ? 1048576 : 2097152; // Face_Look_Up | Face_Look_Down
                                res.push({ s: c.s, d: c.d, f: flag, b: c.l, l: c.l, r: c.rl, rl: c.rl, wf: flag, w: Math.abs(c.ud) });
                            }
                            if (c.lr && c.lr !== 0) {
                                const flag = c.lr > 0 ? 4194304 : 8388608; // Face_Look_Right | Face_Look_Left
                                res.push({ s: c.s, d: c.d, f: flag, b: c.l, l: c.l, r: c.rl, rl: c.rl, wf: flag, w: Math.abs(c.lr) });
                            }
                            return res;
                        };

                        // Merge TypeA emotion tracks (Emotion + EyeEmotion + FaceEmotion + LookEmotion)
                        const activeEmoClips: TimelineEmotionClip[] = [];
                        for (const tr of [tl.entry.Emotion, tl.entry.FaceEmotion]) {
                            const found = tr?.find((c) => tl.time >= c.s && tl.time < c.s + c.d && c.f > 0);
                            if (found) activeEmoClips.push(found);
                        }
                        activeEmoClips.push(...expandEyeClip(tl.entry.EyeEmotion?.find((c) => tl.time >= c.s && tl.time < c.s + c.d)));
                        activeEmoClips.push(...expandLookClip(tl.entry.LookEmotion?.find((c) => tl.time >= c.s && tl.time < c.s + c.d)));

                        let combinedFlags = 0;
                        let maxBlend = 0.3;
                        let maxReset = 0.3;
                        const weightByFlag = new Map<number, number>();
                        const blendByFlag = new Map<number, number>();
                        for (const ec of activeEmoClips) {
                            combinedFlags |= ec.f;
                            if (ec.b) maxBlend = Math.max(maxBlend, ec.b);
                            if (ec.r) maxReset = Math.max(maxReset, ec.r);
                            for (const [bit] of EMOTION_FLAG_NAMES) {
                                if ((ec.f & bit) === 0) continue;
                                const isLook = (bit & (128 | 1048576 | 2097152 | 4194304 | 8388608 | 134217728)) !== 0;
                                blendByFlag.set(bit, Math.max(isLook ? (ec.l ?? 0.15) : (ec.b ?? 0.3), 0.05));
                                if (ec.wf && (ec.wf & bit) !== 0 && ec.w !== undefined) {
                                    weightByFlag.set(bit, ec.w);
                                } else if (ec.wf2 && (ec.wf2 & bit) !== 0 && ec.w2 !== undefined) {
                                    weightByFlag.set(bit, ec.w2);
                                }
                            }
                        }

                        const emoClip = activeEmoClips.length > 0
                            ? { s: activeEmoClips[0].s, d: activeEmoClips[0].d, f: combinedFlags, b: maxBlend, r: maxReset }
                            : undefined;

                        if (emoClip && emoClip.f > 0) {
                            tlEmotionActive = true;
                            tlEmotionHidesBlink = (emoClip.f & (524288 | 256)) !== 0; // Face_Eye_Close | Face_Eye_Grin
                            const emoKey = `${emoClip.f}`;
                            if (emoKey !== tl.lastEmotionKey) {
                                tl.lastEmotionKey = emoKey;
                                tl.emotionBlendWeight = 0;
                                tl.emotionFadeOutTime = emoClip.r ?? 0.3;
                                st.emotionTime = 0;
                                const list: Array<{ name: string; weight: number; blendTime: number; elapsed: number }> = [];
                                for (const [bit, baseName] of EMOTION_FLAG_NAMES) {
                                    if ((emoClip.f & bit) === 0) continue;
                                    const found = Array.from(st.emotionLayers.keys()).find(
                                        (k) => k.replace(/(\.anim)+$/, '') === baseName
                                    );
                                    if (!found) continue;
                                    list.push({
                                        name: found,
                                        weight: weightByFlag.get(bit) ?? 1.0,
                                        blendTime: blendByFlag.get(bit) ?? 0.3,
                                        elapsed: 0,
                                    });
                                }
                                tl.activeEmotions = list;
                            }
                            const blendTime = Math.max(emoClip.b || 0.3, 0.05);
                            tl.emotionBlendWeight = Math.min(1, tl.emotionBlendWeight + dt / blendTime);
                        } else if (tl.activeEmotions.length > 0 && tl.emotionBlendWeight > 0) {
                            tlEmotionActive = true;
                            const fadeOut = Math.max(tl.emotionFadeOutTime || 0.3, 0.05);
                            tl.emotionBlendWeight = Math.max(0, tl.emotionBlendWeight - dt / fadeOut);
                            if (tl.emotionBlendWeight <= 0) {
                                tl.activeEmotions = [];
                                tl.lastEmotionKey = '';
                            }
                        }

                        if (tl.activeEmotions.length > 0 && tl.emotionBlendWeight > 0) {
                            st.emotionTime += dt;
                            for (const em of tl.activeEmotions) {
                                const layer = st.emotionLayers.get(em.name);
                                if (!layer) continue;
                                em.elapsed += dt;
                                const sampleT = layer.duration > 0 ? st.emotionTime % layer.duration : 0;
                                const inWeight = tl.emotionBlendWeight < 1 && emoClip && emoClip.f > 0
                                    ? Math.min(1, em.elapsed / em.blendTime)
                                    : tl.emotionBlendWeight;
                                const w = Math.max(0, Math.min(1, inWeight * em.weight));
                                for (const c of layer.curves) {
                                    const idx = core.getParameterIndex(c.Id);
                                    if (idx < 0) continue;
                                    const targetVal = evalMotionSegments(c.Segments, sampleT);
                                    const baseVal = baseValues.get(c.Id);
                                    if (baseVal !== undefined) {
                                        core.setParameterValueByIndex(idx, baseVal * (1 - w) + targetVal * w);
                                    } else {
                                        core.setParameterValueByIndex(idx, targetVal * w);
                                    }
                                }
                            }
                        }

                        // Merge TypeB sub-emotion tracks (SubEyeEmotion + SubFaceEmotion + SubLookEmotion) for twin characters
                        const activeSubEmoClips: TimelineEmotionClip[] = [];
                        const foundSubFace = tl.entry.SubFaceEmotion?.find((c) => tl.time >= c.s && tl.time < c.s + c.d && c.f > 0);
                        if (foundSubFace) activeSubEmoClips.push(foundSubFace);
                        activeSubEmoClips.push(...expandEyeClip(tl.entry.SubEyeEmotion?.find((c) => tl.time >= c.s && tl.time < c.s + c.d)));
                        activeSubEmoClips.push(...expandLookClip(tl.entry.SubLookEmotion?.find((c) => tl.time >= c.s && tl.time < c.s + c.d)));

                        let subCombinedFlags = 0;
                        let subMaxBlend = 0.3;
                        let subMaxReset = 0.3;
                        const subWeightByFlag = new Map<number, number>();
                        const subBlendByFlag = new Map<number, number>();
                        for (const ec of activeSubEmoClips) {
                            subCombinedFlags |= ec.f;
                            if (ec.b) subMaxBlend = Math.max(subMaxBlend, ec.b);
                            if (ec.r) subMaxReset = Math.max(subMaxReset, ec.r);
                            for (const [bit] of EMOTION_FLAG_NAMES) {
                                if ((ec.f & bit) === 0) continue;
                                const isLook = (bit & (128 | 1048576 | 2097152 | 4194304 | 8388608 | 134217728)) !== 0;
                                subBlendByFlag.set(bit, Math.max(isLook ? (ec.l ?? 0.15) : (ec.b ?? 0.3), 0.05));
                                if (ec.wf && (ec.wf & bit) !== 0 && ec.w !== undefined) {
                                    subWeightByFlag.set(bit, ec.w);
                                } else if (ec.wf2 && (ec.wf2 & bit) !== 0 && ec.w2 !== undefined) {
                                    subWeightByFlag.set(bit, ec.w2);
                                }
                            }
                        }

                        const subEmoClip = activeSubEmoClips.length > 0
                            ? { s: activeSubEmoClips[0].s, d: activeSubEmoClips[0].d, f: subCombinedFlags, b: subMaxBlend, r: subMaxReset }
                            : undefined;

                        if (subEmoClip && subEmoClip.f > 0 && st.subEmotionLayers.size > 0) {
                            tlSubEmotionHidesBlink = (subEmoClip.f & (524288 | 256)) !== 0; // Face_Eye_Close | Face_Eye_Grin
                            const subEmoKey = `${subEmoClip.f}`;
                            if (subEmoKey !== tl.lastSubEmotionKey) {
                                tl.lastSubEmotionKey = subEmoKey;
                                tl.subEmotionBlendWeight = 0;
                                tl.subEmotionFadeOutTime = subEmoClip.r ?? 0.3;
                                st.subEmotionTime = 0;
                                const list: Array<{ name: string; weight: number; blendTime: number; elapsed: number }> = [];
                                for (const [bit, baseName] of EMOTION_FLAG_NAMES) {
                                    if ((subEmoClip.f & bit) === 0) continue;
                                    const subBase = `TypeB_${baseName}`;
                                    const found = Array.from(st.subEmotionLayers.keys()).find(
                                        (k) => k.replace(/(\.anim)+$/, '') === subBase
                                    );
                                    if (!found) continue;
                                    list.push({
                                        name: found,
                                        weight: subWeightByFlag.get(bit) ?? 1.0,
                                        blendTime: subBlendByFlag.get(bit) ?? 0.3,
                                        elapsed: 0,
                                    });
                                }
                                tl.activeSubEmotions = list;
                            }
                            const blendTime = Math.max(subEmoClip.b || 0.3, 0.05);
                            tl.subEmotionBlendWeight = Math.min(1, tl.subEmotionBlendWeight + dt / blendTime);
                        } else if (tl.activeSubEmotions.length > 0 && tl.subEmotionBlendWeight > 0) {
                            const fadeOut = Math.max(tl.subEmotionFadeOutTime || 0.3, 0.05);
                            tl.subEmotionBlendWeight = Math.max(0, tl.subEmotionBlendWeight - dt / fadeOut);
                            if (tl.subEmotionBlendWeight <= 0) {
                                tl.activeSubEmotions = [];
                                tl.lastSubEmotionKey = '';
                            }
                        }

                        if (tl.activeSubEmotions.length > 0 && tl.subEmotionBlendWeight > 0) {
                            st.subEmotionTime += dt;
                            for (const em of tl.activeSubEmotions) {
                                const layer = st.subEmotionLayers.get(em.name);
                                if (!layer) continue;
                                em.elapsed += dt;
                                const sampleT = layer.duration > 0 ? st.subEmotionTime % layer.duration : 0;
                                const inWeight = tl.subEmotionBlendWeight < 1 && subEmoClip && subEmoClip.f > 0
                                    ? Math.min(1, em.elapsed / em.blendTime)
                                    : tl.subEmotionBlendWeight;
                                const w = Math.max(0, Math.min(1, inWeight * em.weight));
                                for (const c of layer.curves) {
                                    const idx = core.getParameterIndex(c.Id);
                                    if (idx < 0) continue;
                                    const targetVal = evalMotionSegments(c.Segments, sampleT);
                                    const baseVal = baseValues.get(c.Id);
                                    if (baseVal !== undefined) {
                                        core.setParameterValueByIndex(idx, baseVal * (1 - w) + targetVal * w);
                                    } else {
                                        core.setParameterValueByIndex(idx, targetVal * w);
                                    }
                                }
                            }
                        }

                        // Sync TypeA Blink track (CubismCustomBlinkAnimationController: ANY active clip pauses random auto-blink until exit)
                        const blinkClip = tl.entry.Blink?.find((c) => tl.time >= c.s && tl.time < c.s + c.d);
                        if (blinkClip) {
                            tlBlinkStop = true;
                            tl.wasBlinkStopped = true;
                            if (blinkClip.t !== 2) {
                                if (blinkClip.t === 1) tlBlinkLong = true;
                                const bk = `${blinkClip.s}_${blinkClip.t}`;
                                if (bk !== tl.lastBlinkKey) {
                                    tl.lastBlinkKey = bk;
                                    st.blinkState = 'closing';
                                    st.blinkTimer = 0;
                                }
                            }
                        } else if (tl.wasBlinkStopped) {
                            tl.wasBlinkStopped = false;
                            st.blinkTimer = 0;
                            st.blinkWait = 1 + Math.random() * 7;
                        }

                        // Sync TypeB SubBlink track independently for twin characters
                        const subBlinkClip = tl.entry.SubBlink?.find((c) => tl.time >= c.s && tl.time < c.s + c.d);
                        if (subBlinkClip) {
                            tlSubBlinkStop = true;
                            tl.wasSubBlinkStopped = true;
                            if (subBlinkClip.t !== 2) {
                                if (subBlinkClip.t === 1) tlSubBlinkLong = true;
                                const sbk = `${subBlinkClip.s}_${subBlinkClip.t}`;
                                if (sbk !== tl.lastSubBlinkKey) {
                                    tl.lastSubBlinkKey = sbk;
                                    st.subBlinkState = 'closing';
                                    st.subBlinkTimer = 0;
                                }
                            }
                        } else if (tl.wasSubBlinkStopped) {
                            tl.wasSubBlinkStopped = false;
                            st.subBlinkTimer = 0;
                            st.subBlinkWait = 1 + Math.random() * 7;
                        }

                        // Sync MouthWeight track (Gain & Smooth)
                        const mouthClip = tl.entry.MouthWeight?.find((c) => tl.time >= c.s && tl.time < c.s + c.d);
                        if (mouthClip) {
                            if (mouthClip.g > 0) tlMouthGain = mouthClip.g;
                            if (mouthClip.sm !== undefined && mouthClip.sm > 0) tlMouthSmooth = mouthClip.sm;
                        }

                        // Sync MouthOpenTarget track (0=TypeA, 1=TypeB, 100=Both for twin characters like CHR_000160)
                        const mouthTargetClip = tl.entry.MouthOpenTarget?.find((c) => tl.time >= c.s && tl.time < c.s + c.d);
                        if (mouthTargetClip) {
                            tlMouthTarget = mouthTargetClip.t;
                        }

                        if (tl.time >= tl.totalDuration && !aud.playing) {
                            activeTimelineRef.current = null;
                            if (st.activeEmotion) {
                                st.activeEmotion = null;
                                st.emotionWeight = 0;
                                setActiveEmotion(null);
                            }
                            if (idleGroupRef.current) void triggerMotion(idleGroupRef.current);
                        }
                    }

                    // TypeA Auto-blink / timeline-triggered blink (applied AFTER emotion overlay so eye-close transitions visibly blink)
                    const emotionHidesBlink =
                        tlEmotionHidesBlink ||
                        (!tlEmotionActive &&
                            st.activeEmotion != null &&
                            (st.activeEmotion.includes('Eye_Close') || st.activeEmotion.includes('Eye_Grin')));
                    if (!emotionHidesBlink) {
                        const closeDur = tlBlinkLong ? 0.14 : 0.07;
                        const openDur = tlBlinkLong ? 0.2 : 0.11;
                        if (st.blinkState === 'wait') {
                            if (st.enableBlink && !tlBlinkStop) {
                                st.blinkTimer += dt;
                                if (st.blinkTimer >= st.blinkWait) {
                                    st.blinkState = 'closing';
                                    st.blinkTimer = 0;
                                }
                            }
                        } else if (st.blinkState === 'closing') {
                            st.blinkTimer += dt;
                            st.blinkValue = Math.max(0, 1 - st.blinkTimer / closeDur);
                            if (st.blinkTimer >= closeDur) {
                                st.blinkState = 'opening';
                                st.blinkTimer = 0;
                            }
                        } else if (st.blinkState === 'opening') {
                            st.blinkTimer += dt;
                            st.blinkValue = Math.min(1, st.blinkTimer / openDur);
                            if (st.blinkTimer >= openDur) {
                                st.blinkValue = 1;
                                st.blinkCount++;
                                st.blinkState = 'wait';
                                st.blinkTimer = 0;
                                st.blinkWait = st.blinkCount % 3 === 0 ? 0.1 : 1 + Math.random() * 7;
                            }
                        }
                        const eyeL = core.getParameterIndex('ParamEyeLOpen');
                        if (eyeL >= 0) core.setParameterValueByIndex(eyeL, st.blinkValue);
                        const eyeR = core.getParameterIndex('ParamEyeROpen');
                        if (eyeR >= 0) core.setParameterValueByIndex(eyeR, st.blinkValue);
                    }

                    // TypeB Auto-blink / timeline-triggered SubBlink (independent timer for twin characters)
                    const eyeLB = core.getParameterIndex('TypeB_ParamEyeLOpen');
                    const eyeRB = core.getParameterIndex('TypeB_ParamEyeROpen');
                    if ((eyeLB >= 0 || eyeRB >= 0) && !tlSubEmotionHidesBlink) {
                        const closeDur = tlSubBlinkLong ? 0.14 : 0.07;
                        const openDur = tlSubBlinkLong ? 0.2 : 0.11;
                        if (st.subBlinkState === 'wait') {
                            if (st.enableBlink && !tlSubBlinkStop) {
                                st.subBlinkTimer += dt;
                                if (st.subBlinkTimer >= st.subBlinkWait) {
                                    st.subBlinkState = 'closing';
                                    st.subBlinkTimer = 0;
                                }
                            }
                        } else if (st.subBlinkState === 'closing') {
                            st.subBlinkTimer += dt;
                            st.subBlinkValue = Math.max(0, 1 - st.subBlinkTimer / closeDur);
                            if (st.subBlinkTimer >= closeDur) {
                                st.subBlinkState = 'opening';
                                st.subBlinkTimer = 0;
                            }
                        } else if (st.subBlinkState === 'opening') {
                            st.subBlinkTimer += dt;
                            st.subBlinkValue = Math.min(1, st.subBlinkTimer / openDur);
                            if (st.subBlinkTimer >= openDur) {
                                st.subBlinkValue = 1;
                                st.subBlinkCount++;
                                st.subBlinkState = 'wait';
                                st.subBlinkTimer = 0;
                                st.subBlinkWait = st.subBlinkCount % 3 === 0 ? 0.1 : 1 + Math.random() * 7;
                            }
                        }
                        if (eyeLB >= 0) core.setParameterValueByIndex(eyeLB, st.subBlinkValue);
                        if (eyeRB >= 0) core.setParameterValueByIndex(eyeRB, st.subBlinkValue);
                    }

                    // Emotion overlay (0.3s blend over baseValues, manual selection when no timeline emotion)
                    if (!tlEmotionActive && st.activeEmotion) {
                        const blendTime = st.activeEmotion.includes('Look_') ? 0.15 : 0.3;
                        st.emotionWeight = Math.min(1, st.emotionWeight + dt / blendTime);
                        st.emotionTime += dt;
                        const layer = st.emotionLayers.get(st.activeEmotion);
                        if (layer) {
                            const sampleT = layer.duration > 0 ? st.emotionTime % layer.duration : 0;
                            const w = st.emotionWeight;
                            for (const c of layer.curves) {
                                const idx = core.getParameterIndex(c.Id);
                                if (idx < 0) continue;
                                const targetVal = evalMotionSegments(c.Segments, sampleT);
                                const baseVal = baseValues.get(c.Id);
                                if (baseVal !== undefined) {
                                    core.setParameterValueByIndex(idx, baseVal * (1 - w) + targetVal * w);
                                } else {
                                    core.setParameterValueByIndex(idx, targetVal * w);
                                }
                            }
                        }
                    }

                    // LookAt damping
                    const k = 1 - Math.exp(-dt / Math.max(st.damping, 0.02));
                    const tx = st.enableLook ? st.targetX : 0;
                    const ty = st.enableLook ? st.targetY : 0;
                    st.x += (tx - st.x) * k;
                    st.y += (ty - st.y) * k;

                    for (const lp of st.params) {
                        const idx = core.getParameterIndex(lp.Name);
                        if (idx < 0) continue;
                        const isY = lp.Name.endsWith('Y');
                        const axis = Math.max(-1, Math.min(1, isY ? st.y : st.x));
                        const cur = core.getParameterValueByIndex(idx);
                        core.setParameterValueByIndex(idx, cur + axis * lp.Factor);
                    }

                    // Parallel EF_Idle & Loop* foreground/background effect layers
                    for (const layer of st.loopLayers) {
                        layer.time = (layer.time + dt) % layer.duration;
                        for (const c of layer.curves) {
                            const idx = core.getParameterIndex(c.Id);
                            if (idx < 0) continue;
                            core.setParameterValueByIndex(idx, evalMotionSegments(c.Segments, layer.time));
                        }
                    }

                    // Audio-driven lip sync (ParamMouthOpenY)
                    const aud = audioRef.current;
                    if (aud.playing && aud.analyser && aud.data) {
                        aud.analyser.getByteTimeDomainData(aud.data);
                        let sum = 0;
                        for (let i = 0; i < aud.data.length; i++) {
                            const v = (aud.data[i] - 128) / 128;
                            sum += v * v;
                        }
                        const rms = Math.sqrt(sum / aud.data.length);
                        // Scale slider value by timeline MouthWeight gain when present (baseline ~8.0)
                        const effectiveGain = tlMouthGain !== null ? st.mouthGain * (tlMouthGain / 8.0) : st.mouthGain;
                        const smoothSpeed = tlMouthSmooth !== null ? 18 / Math.max(tlMouthSmooth, 0.2) : 18;
                        const targetMouth = Math.min(1, rms * effectiveGain * 3.5);
                        st.mouthOpen += (targetMouth - st.mouthOpen) * Math.min(1, dt * smoothSpeed);
                        const mouthA = tlMouthTarget === 0 || tlMouthTarget === 100 ? st.mouthOpen : 0;
                        const mouthB = tlMouthTarget === 1 || tlMouthTarget === 100 ? st.mouthOpen : 0;
                        const mouthIdx = core.getParameterIndex('ParamMouthOpenY');
                        if (mouthIdx >= 0) core.setParameterValueByIndex(mouthIdx, mouthA);
                        const mouthIdxB = core.getParameterIndex('TypeB_ParamMouthOpenY');
                        if (mouthIdxB >= 0) core.setParameterValueByIndex(mouthIdxB, mouthB);
                    } else if (st.mouthOpen > 0.001) {
                        st.mouthOpen *= 0.82;
                        const mouthA = tlMouthTarget === 0 || tlMouthTarget === 100 ? st.mouthOpen : 0;
                        const mouthB = tlMouthTarget === 1 || tlMouthTarget === 100 ? st.mouthOpen : 0;
                        const mouthIdx = core.getParameterIndex('ParamMouthOpenY');
                        if (mouthIdx >= 0) core.setParameterValueByIndex(mouthIdx, mouthA);
                        const mouthIdxB = core.getParameterIndex('TypeB_ParamMouthOpenY');
                        if (mouthIdxB >= 0) core.setParameterValueByIndex(mouthIdxB, mouthB);
                    }

                    return origUpdate();
                };

                setLoading(false);
            } catch (e) {
                if (disposed) return;
                const msg = e instanceof Error ? e.message : 'Live2D load failed';
                setError(msg);
                setLoading(false);
                onError?.(msg);
            }
        };

        void init();

        const ro = new ResizeObserver(() => {
            appRef.current?.resize();
            fitModel();
        });
        ro.observe(container);

        return () => {
            disposed = true;
            seqTokenRef.current++;
            idleGroupRef.current = null;
            stopVoice();
            ro.disconnect();
            if (modelRef.current) {
                try {
                    modelRef.current.destroy();
                } catch {
                    // ignore
                }
                modelRef.current = null;
            }
            if (appRef.current) {
                try {
                    appRef.current.destroy(false);
                } catch {
                    // ignore
                }
                appRef.current = null;
            }
        };
    }, [characterId, fitModel, onError]);

    const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        const container = containerRef.current;
        if (!container) return;
        const rect = container.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(rect.width, 1)) * 2 - 1;
        const ny = -(((e.clientY - rect.top) / Math.max(rect.height, 1)) * 2 - 1);
        lookStateRef.current.targetX = Math.max(-1, Math.min(1, nx));
        lookStateRef.current.targetY = Math.max(-1, Math.min(1, ny));

        if (dragRef.current.active && modelRef.current) {
            const dx = e.clientX - dragRef.current.lastX;
            const dy = e.clientY - dragRef.current.lastY;
            if (Math.abs(dx) > 2 || Math.abs(dy) > 2) dragRef.current.moved = true;
            modelRef.current.x += dx;
            modelRef.current.y += dy;
            dragRef.current.lastX = e.clientX;
            dragRef.current.lastY = e.clientY;
        }
    };

    const handlePointerLeave = () => {
        lookStateRef.current.targetX = 0;
        lookStateRef.current.targetY = 0;
        dragRef.current.active = false;
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        dragRef.current = { active: true, lastX: e.clientX, lastY: e.clientY, moved: false };
    };

    const handlePointerUp = () => {
        const wasTap = dragRef.current.active && !dragRef.current.moved;
        dragRef.current.active = false;
        if (wasTap && !activeTimelineRef.current && !audioRef.current.playing && motionGroups.length > 0) {
            const pick = motionGroups.find((g) => /^Idle_Action(\.anim)+$/i.test(g))
                ?? motionGroups.find((g) => /^Talk_In(\.anim)+$/i.test(g))
                ?? motionGroups[0];
            void triggerMotion(pick);
        }
    };

    const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
        const model = modelRef.current;
        if (!model) return;
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.08 : 0.92;
        const minScale = baseScaleRef.current * 0.4;
        const maxScale = baseScaleRef.current * 4.0;
        const next = Math.max(minScale, Math.min(maxScale, model.scale.x * factor));
        model.scale.set(next);
    };

    return (
        <div
            className={cn(
                'relative flex flex-col overflow-hidden rounded-lg border border-stone-200/80 bg-[#faf7f2]',
                compact ? 'h-[320px] w-full' : 'h-[460px] w-full',
                className
            )}
            style={{
                backgroundImage: `url(${BASE_URL_LOCAL}/UI/Background/Background_Default.png)`,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
            }}
        >
            <div
                ref={containerRef}
                className="relative min-h-0 flex-1 select-none overflow-hidden"
                onPointerMove={handlePointerMove}
                onPointerLeave={handlePointerLeave}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onWheel={handleWheel}
            >
                <canvas ref={canvasRef} className="block h-full w-full cursor-grab active:cursor-grabbing" />

                {loading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-white/40 backdrop-blur-[1px]">
                        <Loader2 className="h-6 w-6 animate-spin text-stone-700" />
                        <span className="text-xs text-stone-600">Live2D...</span>
                    </div>
                )}

                {error && !loading && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-4 text-center">
                        <span className="text-xs text-stone-600">{error}</span>
                    </div>
                )}

                {!loading && !error && (
                    <div className="absolute right-3 top-3 flex gap-1.5 z-10">
                        {!hideControls && (
                            <Button
                                type="button"
                                size="icon"
                                variant="secondary"
                                className="h-8 w-8 bg-white/80 text-stone-700 hover:bg-white backdrop-blur border border-stone-300/60 shadow-sm"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    fitModel();
                                }}
                                title="自适应居中"
                            >
                                <RotateCcw className="h-4 w-4" />
                            </Button>
                        )}
                        <Button
                            type="button"
                            size="icon"
                            variant="secondary"
                            className="h-8 w-8 bg-white/80 text-stone-700 hover:bg-white backdrop-blur border border-stone-300/60 shadow-sm"
                            onClick={(e) => {
                                e.stopPropagation();
                                setHideControls((v) => !v);
                            }}
                            title={hideControls ? '显示控件' : '隐藏控件'}
                        >
                            {hideControls ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
                        </Button>
                    </div>
                )}

                {!loading && !error && !hideControls && (
                    <aside
                        className="absolute left-3 top-3 z-10 flex w-[264px] max-w-[82vw] max-h-[calc(100%-24px)] flex-col overflow-y-auto rounded-xl border border-stone-300/70 bg-white/82 p-3 text-xs text-stone-800 shadow-lg backdrop-blur-md"
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onWheel={(e) => e.stopPropagation()}
                    >
                        <div className="flex flex-wrap gap-1.5">
                            <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 px-2.5 text-xs bg-white/70"
                                onClick={() => fitModel()}
                            >
                                自适应居中
                            </Button>
                        </div>

                        <div className="mt-3 border-t border-stone-300/60 pt-2.5 space-y-2">
                            <div className="text-[11px] font-semibold text-stone-500">交互开关</div>
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    className="accent-stone-800 h-3.5 w-3.5"
                                    checked={enableLook}
                                    onChange={(e) => setEnableLook(e.target.checked)}
                                />
                                <span>视线/头部跟随</span>
                            </label>
                            <label className="flex items-center gap-2 cursor-pointer select-none">
                                <input
                                    type="checkbox"
                                    className="accent-stone-800 h-3.5 w-3.5"
                                    checked={enableBlink}
                                    onChange={(e) => setEnableBlink(e.target.checked)}
                                />
                                <span>自动眨眼 (1–8s)</span>
                            </label>
                            <div className="flex items-center gap-2 pt-0.5">
                                <span className="text-stone-600 shrink-0">跟随阻尼</span>
                                <input
                                    type="range"
                                    min={0.05}
                                    max={0.5}
                                    step={0.01}
                                    value={damping}
                                    onChange={(e) => setDamping(Number(e.target.value))}
                                    className="flex-1 accent-stone-800"
                                />
                                <span className="w-8 text-right tabular-nums text-stone-600">
                                    {damping.toFixed(2)}
                                </span>
                            </div>
                        </div>

                        {emotionGroups.length > 0 && (
                            <div className="mt-3 border-t border-stone-300/60 pt-2.5 space-y-2">
                                <div className="flex items-center justify-between">
                                    <span className="text-[11px] font-semibold text-stone-500">表情叠加 (0.3s 渐变)</span>
                                    <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        className="h-5 px-2 text-[10px] bg-white/70"
                                        onClick={() => selectEmotion(null)}
                                    >
                                        清除
                                    </Button>
                                </div>
                                <div className="flex flex-wrap gap-1">
                                    {emotionGroups.map((em) => (
                                        <Button
                                            key={em}
                                            type="button"
                                            size="sm"
                                            variant={activeEmotion === em ? 'default' : 'outline'}
                                            className="h-6 px-2 text-[11px]"
                                            onClick={() => selectEmotion(em)}
                                        >
                                            {em.replace(/^Face_/, '').replace(/(\.anim)+$/, '')}
                                        </Button>
                                    ))}
                                </div>
                            </div>
                        )}

                        {motionGroups.length > 0 && (
                            <div className="mt-3 border-t border-stone-300/60 pt-2.5">
                                <button
                                    type="button"
                                    className="flex w-full items-center gap-1 text-[11px] font-semibold text-stone-500 hover:text-stone-800"
                                    onClick={() => setMotionsExpanded((v) => !v)}
                                >
                                    {motionsExpanded ? (
                                        <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                        <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                    <span>动作列表 ({motionGroups.length})</span>
                                </button>
                                {motionsExpanded && (
                                    <div className="mt-2 flex flex-wrap gap-1">
                                        {motionGroups.map((group) => (
                                            <Button
                                                key={group}
                                                type="button"
                                                size="sm"
                                                variant={activeMotion === group ? 'default' : 'outline'}
                                                className="h-6 px-2 text-[11px]"
                                                onClick={() => {
                                                    void triggerMotion(group);
                                                }}
                                            >
                                                {group.replace(/(\.anim)+$/, '')}
                                            </Button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </aside>
                )}

                {!loading && !error && !hideControls && characterVoices.length > 0 && (
                    <aside
                        className="absolute right-3 top-14 z-10 flex w-[240px] max-w-[44vw] max-h-[calc(100%-68px)] flex-col overflow-y-auto rounded-xl border border-stone-300/70 bg-white/82 p-3 text-xs text-stone-800 shadow-lg backdrop-blur-md"
                        onPointerDown={(e) => e.stopPropagation()}
                        onPointerUp={(e) => e.stopPropagation()}
                        onWheel={(e) => e.stopPropagation()}
                    >
                        <div className="flex items-center justify-between gap-2">
                            <span className="flex items-center gap-1 text-[11px] font-semibold text-stone-500">
                                <Volume2 className="h-3.5 w-3.5" />
                                语音 ({characterVoices.length})
                            </span>
                            <div className="flex items-center gap-1">
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={voiceLang === 'JP' ? 'default' : 'outline'}
                                    className="h-5 px-1.5 text-[10px]"
                                    onClick={() => setVoiceLang('JP')}
                                >
                                    JP
                                </Button>
                                <Button
                                    type="button"
                                    size="sm"
                                    variant={voiceLang === 'US' ? 'default' : 'outline'}
                                    className="h-5 px-1.5 text-[10px]"
                                    onClick={() => setVoiceLang('US')}
                                >
                                    EN
                                </Button>
                                {playingVoiceId !== null && (
                                    <Button
                                        type="button"
                                        size="icon"
                                        variant="outline"
                                        className="h-5 w-5"
                                        onClick={stopVoice}
                                        title="停止"
                                    >
                                        <Square className="h-2.5 w-2.5" />
                                    </Button>
                                )}
                            </div>
                        </div>

                        <div className="mt-2 flex items-center gap-2 border-b border-stone-300/60 pb-2">
                            <span className="text-[11px] text-stone-600 shrink-0">口型增益</span>
                            <input
                                type="range"
                                min={0.5}
                                max={6}
                                step={0.1}
                                value={mouthGain}
                                onChange={(e) => setMouthGain(Number(e.target.value))}
                                className="flex-1 accent-stone-800"
                            />
                            <span className="w-6 text-right tabular-nums text-[11px] text-stone-600">
                                {mouthGain.toFixed(1)}
                            </span>
                        </div>

                        <div className="mt-2 flex flex-wrap gap-1">
                            {characterVoices.map((voice) => (
                                <Button
                                    key={voice.id}
                                    type="button"
                                    size="sm"
                                    variant={playingVoiceId === voice.id ? 'default' : 'outline'}
                                    disabled={loadingVoiceId === voice.id}
                                    className="h-6 gap-1 px-2 text-[11px]"
                                    onClick={() => {
                                        void playVoice(voice);
                                    }}
                                >
                                    {loadingVoiceId === voice.id && (
                                        <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
                                    )}
                                    <span>
                                        {voice.unlockedVoiceButtonTextKey
                                            ? formatGameText(t(voice.unlockedVoiceButtonTextKey))
                                            : `#${voice.path?.timelineId ?? voice.id}`}
                                    </span>
                                </Button>
                            ))}
                        </div>
                    </aside>
                )}

                {activeSubtitle && (
                    <div className="pointer-events-none absolute bottom-5 left-1/2 z-10 max-w-[68%] -translate-x-1/2 rounded-lg border border-stone-300/70 bg-white/85 px-4 py-2 text-center text-xs leading-relaxed text-stone-800 shadow-md backdrop-blur-md">
                        {activeSubtitle}
                    </div>
                )}
            </div>
        </div>
    );
}
