import React, { useEffect, useRef, useState } from 'react';
import { Minus, Plus, X } from 'lucide-react';

type View = { s: number; x: number; y: number };
const MIN = 1;
const MAX = 6;
const clampS = (s: number) => Math.min(MAX, Math.max(MIN, s));

// Full-screen photo viewer: pinch / wheel / double-tap to zoom, drag to pan.
export function ZoomViewer({ src, alt, onClose }: { src: string; alt: string; onClose: () => void }) {
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const stage = useRef<HTMLDivElement | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ dist: number; mid: { x: number; y: number }; start: View } | null>(null);
  const lastTap = useRef(0);
  const moved = useRef(false);

  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
    window.addEventListener('keydown', key, true);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', key, true); document.body.style.overflow = overflow; };
  }, [onClose]);

  // point relative to stage centre
  function local(clientX: number, clientY: number) {
    const r = stage.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  }
  function zoomAt(v: View, s: number, p: { x: number; y: number }): View {
    const ns = clampS(s);
    if (ns === 1) return { s: 1, x: 0, y: 0 };
    const k = ns / v.s;
    return { s: ns, x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k };
  }

  useEffect(() => {
    const el = stage.current!;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e.clientX, e.clientY);
      setView(v => zoomAt(v, v.s * Math.exp(-e.deltaY * 0.002), p));
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, []);

  function down(e: React.PointerEvent) {
    (e.target as Element).setPointerCapture?.(e.pointerId);
    pointers.current.set(e.pointerId, local(e.clientX, e.clientY));
    moved.current = false;
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      gesture.current = { dist: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, start: view };
    }
  }
  function move(e: React.PointerEvent) {
    const prev = pointers.current.get(e.pointerId);
    if (!prev) return;
    const p = local(e.clientX, e.clientY);
    pointers.current.set(e.pointerId, p);
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > 2) moved.current = true;
    if (pointers.current.size >= 2 && gesture.current) {
      const [a, b] = [...pointers.current.values()];
      const g = gesture.current;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const z = zoomAt(g.start, g.start.s * Math.hypot(a.x - b.x, a.y - b.y) / g.dist, g.mid);
      setView(z.s === 1 ? z : { ...z, x: z.x + mid.x - g.mid.x, y: z.y + mid.y - g.mid.y });
    } else if (pointers.current.size === 1) {
      setView(v => (v.s === 1 ? v : { ...v, x: v.x + p.x - prev.x, y: v.y + p.y - prev.y }));
    }
  }
  function up(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) gesture.current = null;
    if (moved.current || pointers.current.size) return;
    const now = Date.now();
    if (now - lastTap.current < 300) {
      const p = local(e.clientX, e.clientY);
      setView(v => (v.s > 1 ? { s: 1, x: 0, y: 0 } : zoomAt(v, 2.5, p)));
      lastTap.current = 0;
    } else lastTap.current = now;
  }
  const step = (f: number) => setView(v => zoomAt(v, v.s * f, { x: 0, y: 0 }));

  return (
    <div className="zoom-viewer" role="dialog" aria-modal="true" aria-label={alt}>
      <div className="zoom-stage" ref={stage} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
        onClick={e => { if (e.target === e.currentTarget && view.s === 1 && !moved.current) onClose(); }}>
        <img src={src} alt={alt} draggable={false}
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`, cursor: view.s > 1 ? 'grab' : 'zoom-in' }}/>
      </div>
      <div className="zoom-tools">
        <button className="icon-btn" onClick={() => step(1 / 1.6)} aria-label="缩小" disabled={view.s <= 1}><Minus size={20}/></button>
        <button className="icon-btn" onClick={() => step(1.6)} aria-label="放大" disabled={view.s >= MAX}><Plus size={20}/></button>
        <button className="icon-btn" onClick={onClose} aria-label="关闭"><X size={20}/></button>
      </div>
    </div>
  );
}
