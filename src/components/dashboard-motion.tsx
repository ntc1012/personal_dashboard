'use client';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { RotateCcw, Copy, Play } from 'lucide-react';
import Modal from './modal';
import {
  easingOptions,
  easingDefaults,
  readMotionEasings,
  type MotionEasings,
  type EasingChoice,
  motionDefaults,
  motionLabels,
  motionRanges,
  motionStorageKey,
  readMotionTimings,
  type MotionKind,
  type MotionTimings,
} from '@/lib/theme/motion';

type Origin = { x: number; y: number };
type MotionContextValue = {
  reduced: boolean;
  openPanel: () => void;
  animate: (target: HTMLElement | null, kind: MotionKind, origin?: Origin) => () => void;
};
const MotionContext = createContext<MotionContextValue | null>(null);
export function useDashboardMotion() {
  const context = useContext(MotionContext);
  if (!context) throw new Error('Motion provider missing');
  return context;
}
export default function DashboardMotion({ children }: { children: ReactNode }) {
  const [timings, setTimings] = useState<MotionTimings>(motionDefaults),
    [easings, setEasings] = useState<MotionEasings>(easingDefaults),
    [reduced, setReduced] = useState(true),
    [open, setOpen] = useState(false),
    [copied, setCopied] = useState('');
  const current = useRef({ timings, easings, reduced }),
    animations = useRef(new Set<Animation>()),
    byTarget = useRef(new WeakMap<HTMLElement, Animation>());
  const preview = useRef<HTMLDivElement>(null),
    [previewKind, setPreviewKind] = useState<MotionKind>('enter');
  const currentPreview = useRef<() => void>(() => {});
  const openPanel = useCallback(() => setOpen(true), []);
  current.current = { timings, easings, reduced };
  function save(next: MotionTimings, nextEasings = easings) {
    const value = readMotionTimings(next);
    setTimings(value);
    setEasings(nextEasings);
    try {
      localStorage.setItem(motionStorageKey, JSON.stringify({ timings: value, easings: nextEasings }));
    } catch {
      /* Still applies this session. */
    }
  }
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(motionStorageKey) || 'null');
      setTimings(readMotionTimings(stored?.timings ?? stored));
      setEasings(readMotionEasings(stored?.easings));
    } catch {
      /* Use defaults. */
    }
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const change = () => {
      setReduced(query.matches);
      if (query.matches) for (const animation of animations.current) animation.cancel();
    };
    change();
    query.addEventListener('change', change);
    const active = animations.current;
    return () => {
      query.removeEventListener('change', change);
      for (const animation of active) animation.cancel();
    };
  }, []);
  useEffect(() => {
    const root = document.documentElement;
    for (const key of Object.keys(timings) as MotionKind[])
      root.style.setProperty('--t-' + key, `${reduced ? 120 : timings[key]}ms`);
    for (const key of Object.keys(easings) as MotionKind[])
      root.style.setProperty('--ease-' + key, easingOptions[easings[key]].value);
    root.style.setProperty('--motion-ease', easingOptions[easings.open].value);
    root.dataset.reducedMotion = String(reduced);
  }, [timings, easings, reduced]);
  const animate = useCallback((target: HTMLElement | null, kind: MotionKind, origin?: Origin) => {
    if (!target) return () => {};
    byTarget.current.get(target)?.cancel();
    if (current.current.reduced || typeof target.animate !== 'function') return () => {};
    const r = target.getBoundingClientRect(),
      x = origin ? Math.max(0, Math.min(r.width, origin.x - r.left)) : Math.min(80, r.width / 2),
      y = origin ? Math.max(0, Math.min(r.height, origin.y - r.top)) : Math.min(100, r.height / 2);
    const radius = Math.ceil(Math.hypot(r.width, r.height));
    const frames: Keyframe[] =
      kind === 'open' || kind === 'enter'
        ? [
            { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 0.4 },
            { clipPath: `circle(${radius}px at ${x}px ${y}px)`, opacity: 1 },
          ]
        : kind === 'tab'
          ? [
              {
                opacity: 0.3,
                transform: 'translateX(10px)',
                clipPath: 'polygon(0 0, 0 0, 0 100%, 0 100%)',
              },
              {
                opacity: 1,
                transform: 'translateX(0)',
                clipPath: 'polygon(0 0, 100% 0, 100% 100%, 0 100%)',
              },
            ]
          : [
              { opacity: 0, transform: 'translateX(-12px)' },
              { opacity: 1, transform: 'translateX(0)' },
            ];
    const extras: Animation[] = [];
    let layer: HTMLDivElement | undefined;
    const duration = current.current.timings[kind];
    const easing = easingOptions[current.current.easings[kind]].value;
    if (kind === 'open' || kind === 'enter') {
      layer = document.createElement('div');
      layer.setAttribute('aria-hidden', 'true');
      Object.assign(layer.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, height: `${r.height}px`, background: 'var(--accent, #81e7fa)', pointerEvents: 'none', zIndex: '40' });
      document.body.appendChild(layer);
      const sweep = layer.animate([
        { clipPath: `circle(0px at ${x}px ${y}px)`, opacity: 1 },
        { clipPath: `circle(${radius}px at ${x}px ${y}px)`, opacity: 0 },
      ], { duration, easing });
      extras.push(sweep);
      void sweep.finished.then(() => layer?.remove(), () => layer?.remove());
      const background = document.querySelector<HTMLElement>('.background-media');
      if (background) extras.push(background.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.06)' }], { duration, easing }));
      target.querySelectorAll<HTMLElement>('.hub-menu-item, .panel, .task-list > *').forEach((row, i) => {
        extras.push(row.animate([{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'translateY(0)' }], { duration: Math.min(250, duration), delay: duration * 0.25 + Math.min(i, 8) * 35, easing, fill: 'backwards' }));
      });
      extras.forEach((item) => {
        animations.current.add(item);
        void item.finished.then(() => animations.current.delete(item), () => animations.current.delete(item));
      });
    }
    const animation = target.animate(frames, {
      duration,
      delay: kind === 'open' || kind === 'enter' ? duration * 0.15 : 0,
      easing,
      fill: 'backwards',
    });
    byTarget.current.set(target, animation);
    animations.current.add(animation);
    void animation.finished.then(
      () => animations.current.delete(animation),
      () => animations.current.delete(animation),
    );
    return () => { animation.cancel(); extras.forEach((item) => item.cancel()); layer?.remove(); };
  }, []);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.key.toLowerCase() !== 't' ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        (e.target as HTMLElement).closest('input,textarea,select,[contenteditable]') ||
        document.querySelector('dialog[open]')
      )
        return;
      e.preventDefault();
      setOpen((value) => !value);
    }
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => () => currentPreview.current(), []);
  const contextValue = useMemo(
    () => ({ reduced, animate, openPanel }),
    [reduced, animate, openPanel],
  );
  return (
    <MotionContext.Provider value={contextValue}>
      {children}
      {open && (
        <Modal
          title="Chỉnh chuyển động"
          onClose={() => {
            currentPreview.current();
            setOpen(false);
            setCopied('');
          }}
        >
          <div className="motion-tuner">
            <p>Thời lượng áp dụng ngay cho menu, đổi tab và mở module. Lưu trên trình duyệt này.</p>
            {reduced && (
              <p role="status">
                Thiết bị đang bật giảm chuyển động: hiệu ứng quét và xoay được tắt.
              </p>
            )}
            {(Object.keys(motionDefaults) as MotionKind[]).map((key) => (
              <div className="motion-setting" key={key}>
              <label>
                <span>{motionLabels[key]}</span>
                <input
                  type="range"
                  min={motionRanges[key][0]}
                  max={motionRanges[key][1]}
                  step="10"
                  value={timings[key]}
                  onChange={(e) => save({ ...timings, [key]: Number(e.target.value) })}
                />
                <output>{timings[key]} ms</output>
              </label>
              <label className="motion-easing">Easing
                <select value={easings[key]} onChange={(e) => save(timings, { ...easings, [key]: e.target.value as EasingChoice })}>
                  {(Object.keys(easingOptions) as EasingChoice[]).map((choice) => <option key={choice} value={choice}>{easingOptions[choice].label}</option>)}
                </select>
              </label>
              </div>
            ))}
            <div className="motion-preview" aria-label="Xem thử chuyển động">
              <div ref={preview}>
                <span>J.A.R.V.I.S. / MOTION</span>
                <strong>{motionLabels[previewKind]}</strong>
                <p>Chọn một hiệu ứng để xem thử.</p>
              </div>
            </div>
            <div className="button-row">
              {(['open', 'enter', 'tab', 'exit'] as MotionKind[]).map((kind) => (
                <button
                  type="button"
                  className="button secondary small"
                  key={kind}
                  onClick={() => {
                    setPreviewKind(kind);
                    currentPreview.current = animate(preview.current, kind);
                  }}
                >
                  <Play size={14} />
                  {motionLabels[kind]}
                </button>
              ))}
            </div>
            <div className="button-row">
              <button
                type="button"
                className="button secondary"
                onClick={() => {
                  save({ ...motionDefaults }, { ...easingDefaults });
                  setCopied('Đã đặt lại mặc định.');
                }}
              >
                <RotateCcw size={16} />
                Đặt lại
              </button>
              <button
                type="button"
                className="button secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(JSON.stringify({ timings, easings }, null, 2));
                    setCopied('Đã sao chép thông số.');
                  } catch {
                    setCopied(
                      'Không truy cập được clipboard. Các thông số vẫn hiển thị trên bảng.',
                    );
                  }
                }}
              >
                <Copy size={16} />
                Sao chép thông số
              </button>
            </div>
            <p role="status">{copied}</p>
          </div>
        </Modal>
      )}
    </MotionContext.Provider>
  );
}
