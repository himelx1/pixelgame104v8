import React, { useCallback, useEffect, useRef, useState } from 'react';
import { SharedInputState } from '../game/engine/InputState';

interface VirtualJoystickProps {
  inputState: SharedInputState;
  disabled?: boolean;
}

const BASE_SIZE = 122; // Generous mobile thumb pad
const KNOB_SIZE = 46;
const MAX_RADIUS = 38;
const DEAD_ZONE = 0.14;

/**
 * V8 zero-lag multi-touch virtual joystick styled in crisp pixel art.
 * Drives thumb knob transform directly via DOM ref on pointermove (zero React re-renders
 * during dragging), uses Pointer Capture per pointerId for rock-solid multi-touch,
 * and cleans up reliably on blur, visibilitychange, pointercancel, or disabled state.
 */
export const VirtualJoystick: React.FC<VirtualJoystickProps> = ({
  inputState,
  disabled = false,
}) => {
  const baseRef = useRef<HTMLDivElement | null>(null);
  const knobRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const centerRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const isDraggingRef = useRef(false);
  const [active, setActive] = useState(false);

  const applyKnobTransform = useCallback((kx: number, ky: number, dragging: boolean) => {
    const el = knobRef.current;
    if (!el) return;
    el.style.transition = dragging
      ? 'none'
      : 'transform 110ms cubic-bezier(0.16, 1, 0.3, 1)';
    el.style.transform = `translate3d(${kx}px, ${ky}px, 0)`;
  }, []);

  const resetStick = useCallback(() => {
    const el = baseRef.current;
    const pid = activePointerId.current;
    if (el && pid !== null) {
      try {
        if (el.hasPointerCapture(pid)) {
          el.releasePointerCapture(pid);
        }
      } catch {
        // Ignore synthetic/detached pointer capture errors
      }
    }
    activePointerId.current = null;
    inputState.joyX = 0;
    inputState.joyY = 0;
    inputState.joyActive = false;
    applyKnobTransform(0, 0, false);
    if (isDraggingRef.current) {
      isDraggingRef.current = false;
      setActive(false);
    }
  }, [applyKnobTransform, inputState]);

  // Reset stick immediately whenever disabled, window loses focus, or tab hides
  useEffect(() => {
    if (disabled) {
      resetStick();
    }
  }, [disabled, resetStick]);

  useEffect(() => {
    const onHideOrBlur = () => {
      if (activePointerId.current !== null || inputState.joyActive) {
        resetStick();
      }
    };
    const onVisibility = () => {
      if (document.hidden) onHideOrBlur();
    };
    window.addEventListener('blur', onHideOrBlur);
    window.addEventListener('pagehide', onHideOrBlur);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('blur', onHideOrBlur);
      window.removeEventListener('pagehide', onHideOrBlur);
      document.removeEventListener('visibilitychange', onVisibility);
      resetStick();
    };
  }, [inputState, resetStick]);

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const dx = clientX - centerRef.current.x;
      const dy = clientY - centerRef.current.y;
      const dist = Math.hypot(dx, dy);
      const clampedDist = dist > MAX_RADIUS ? MAX_RADIUS : dist;
      const inv = dist > 0.0001 ? 1 / dist : 0;
      const nx = dx * inv;
      const ny = dy * inv;

      const kx = Math.round(nx * clampedDist);
      const ky = Math.round(ny * clampedDist);

      const normMag = clampedDist / MAX_RADIUS;
      if (normMag < DEAD_ZONE) {
        inputState.joyX = 0;
        inputState.joyY = 0;
      } else {
        // Smooth linear rescaling outside dead-zone for fine isometric control
        const rescaled = (normMag - DEAD_ZONE) / (1 - DEAD_ZONE);
        inputState.joyX = nx * rescaled;
        inputState.joyY = ny * rescaled;
      }
      inputState.joyActive = true;
      applyKnobTransform(kx, ky, true);
      if (!isDraggingRef.current) {
        isDraggingRef.current = true;
        setActive(true);
      }
    },
    [applyKnobTransform, inputState]
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (disabled) return;
      if (activePointerId.current !== null) return;
      e.preventDefault();
      e.stopPropagation();

      const el = baseRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      centerRef.current = {
        x: rect.left + rect.width * 0.5,
        y: rect.top + rect.height * 0.5,
      };
      activePointerId.current = e.pointerId;
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        // Pointer capture may fail in synthetic headless environments
      }
      updateFromClient(e.clientX, e.clientY);
    },
    [disabled, updateFromClient]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerId.current !== e.pointerId) return;
      if (disabled) {
        resetStick();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      updateFromClient(e.clientX, e.clientY);
    },
    [disabled, resetStick, updateFromClient]
  );

  const handlePointerEnd = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      if (activePointerId.current !== e.pointerId) return;
      e.preventDefault();
      e.stopPropagation();
      resetStick();
    },
    [resetStick]
  );

  return (
    <div
      ref={baseRef}
      role="application"
      aria-label="Movement joystick"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerEnd}
      onPointerCancel={handlePointerEnd}
      onLostPointerCapture={resetStick}
      style={{
        width: BASE_SIZE,
        height: BASE_SIZE,
        touchAction: 'none',
      }}
      className={`relative flex items-center justify-center select-none cursor-grab active:cursor-grabbing transition-opacity duration-150 ${
        active ? 'opacity-95' : 'opacity-72 hover:opacity-90'
      }`}
    >
      {/* Crisp stepped pixel-art octagonal pad base */}
      <svg
        viewBox="0 0 30 30"
        shapeRendering="crispEdges"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <path
          d="M9 1 H21 V3 H24 V5 H26 V7 H27 V9 H29 V21 H27 V23 H26 V25 H24 V27 H21 V29 H9 V27 H6 V25 H4 V23 H3 V21 H1 V9 H3 V7 H4 V5 H6 V3 H9 Z"
          fill="#120f0d"
          fillOpacity="0.72"
        />
        <path
          d="M10 3 H20 V4 H23 V6 H25 V10 H27 V20 H25 V24 H23 V26 H20 V27 H10 V26 H7 V24 H5 V20 H3 V10 H5 V6 H7 V4 H10 Z"
          fill="#26211d"
          fillOpacity="0.62"
        />
        <rect x="10" y="3" width="10" height="1" fill="#6b5c4d" fillOpacity="0.65" />
        <rect x="3" y="10" width="1" height="10" fill="#6b5c4d" fillOpacity="0.65" />
        <rect x="14" y="5" width="2" height="2" fill="#f4efe1" fillOpacity="0.45" />
        <rect x="14" y="23" width="2" height="2" fill="#f4efe1" fillOpacity="0.45" />
        <rect x="5" y="14" width="2" height="2" fill="#f4efe1" fillOpacity="0.45" />
        <rect x="23" y="14" width="2" height="2" fill="#f4efe1" fillOpacity="0.45" />
        <rect x="14" y="14" width="2" height="2" fill="#b8aa95" fillOpacity="0.32" />
      </svg>

      {/* GPU-composited pixel-art thumb knob (direct DOM transform, zero drag re-renders) */}
      <div
        ref={knobRef}
        className="pointer-events-none flex items-center justify-center will-change-transform"
        style={{
          width: KNOB_SIZE,
          height: KNOB_SIZE,
          transform: 'translate3d(0px, 0px, 0)',
        }}
      >
        <svg
          viewBox="0 0 14 15"
          shapeRendering="crispEdges"
          className="w-full h-full"
          aria-hidden="true"
        >
          {/* Crisp baked pixel drop-shadow (avoids slow dynamic SVG CSS filter on mobile GPUs) */}
          <path
            d="M4 1 H10 V2 H12 V3 H13 V5 H14 V11 H13 V13 H12 V14 H10 V15 H4 V14 H2 V13 H1 V11 H0 V5 H1 V3 H2 V2 H4 Z"
            fill="#0a0806"
            fillOpacity="0.58"
          />
          <path
            d="M4 0 H10 V1 H12 V2 H13 V4 H14 V10 H13 V12 H12 V13 H10 V14 H4 V13 H2 V12 H1 V10 H0 V4 H1 V2 H2 V1 H4 Z"
            fill="#120f0d"
          />
          <path
            d="M4 1 H10 V2 H12 V4 H13 V10 H12 V12 H10 V13 H4 V12 H2 V10 H1 V4 H2 V2 H4 Z"
            fill={active ? '#6bd054' : '#e6dcc8'}
          />
          <rect x="4" y="2" width="5" height="1" fill={active ? '#b0f077' : '#ffffff'} />
          <rect x="2" y="4" width="1" height="4" fill={active ? '#b0f077' : '#ffffff'} />
          <rect x="4" y="11" width="6" height="1" fill={active ? '#3a8c35' : '#9c8f78'} />
          <rect x="11" y="5" width="1" height="6" fill={active ? '#3a8c35' : '#9c8f78'} />
          <rect x="6" y="6" width="2" height="2" fill={active ? '#2b6824' : '#786b58'} />
        </svg>
      </div>
    </div>
  );
};
