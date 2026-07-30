import React, { useRef, useEffect, FC, ReactNode, useState } from 'react';

// Self-contained 2D Vector interface and helper (no external package required)
export interface Vec2 {
  x: number;
  y: number;
  lerp(target: { x: number; y: number }, t: number): Vec2;
  clone(): Vec2;
  sub(v: { x: number; y: number }): Vec2;
  copy(v: { x: number; y: number }): Vec2;
}

export class Vec2Impl implements Vec2 {
  x: number;
  y: number;
  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }
  lerp(target: { x: number; y: number }, t: number): Vec2 {
    this.x += (target.x - this.x) * t;
    this.y += (target.y - this.y) * t;
    return this;
  }
  clone(): Vec2 {
    return new Vec2Impl(this.x, this.y);
  }
  sub(v: { x: number; y: number }): Vec2 {
    this.x -= v.x;
    this.y -= v.y;
    return this;
  }
  copy(v: { x: number; y: number }): Vec2 {
    this.x = v.x;
    this.y = v.y;
    return this;
  }
}

export function vec2(x = 0, y = 0): Vec2 {
  return new Vec2Impl(x, y);
}

// Safe GSAP instance resolver (supports module import or global UMD window.gsap)
declare global {
  interface Window {
    gsap?: any;
  }
}

let gsapInstance: any = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const g = require('gsap');
  gsapInstance = g?.default || g;
} catch (e) {
  if (typeof window !== 'undefined' && window.gsap) {
    gsapInstance = window.gsap;
  }
}

export interface MagneticCursorProps {
  children?: ReactNode;
  magneticFactor?: number;
  lerpAmount?: number;
  hoverPadding?: number;
  hoverAttribute?: string;
  cursorSize?: number;
  cursorColor?: string;
  blendMode?: 'difference' | 'exclusion' | 'normal' | 'screen' | 'overlay';
  cursorClassName?: string;
  shape?: 'circle' | 'square' | 'rounded-square';
  disableOnTouch?: boolean;
  speedMultiplier?: number;
  maxScaleX?: number;
  maxScaleY?: number;
  /** 
   * Boosts background contrast before blending. 
   * Higher values (1.5 - 2.0) fix visibility on low-contrast/dim backgrounds.
   * Default: 1.5 (150%)
   */
  contrastBoost?: number;
}

interface CursorState {
  el: HTMLDivElement | null;
  pos: {
    current: Vec2;
    target: Vec2;
    previous: Vec2;
  };
  hover: { isHovered: boolean };
  isDetaching: boolean;
}

export const MagneticCursor: FC<MagneticCursorProps> = ({
  children,
  lerpAmount = 0.1,
  magneticFactor = 0.2,
  hoverPadding = 12,
  hoverAttribute = 'data-magnetic',
  cursorSize = 40,
  cursorColor = 'white', // Pure white works best for exclusion/difference
  blendMode = 'exclusion', // Exclusion is safer than difference for text
  cursorClassName = '',
  shape = 'circle',
  disableOnTouch = true,
  speedMultiplier = 0.02,
  maxScaleX = 1,
  maxScaleY = 0.3,
  contrastBoost = 1.5, // 1.5x contrast boost by default
}) => {
  const cursorRef = useRef<HTMLDivElement>(null);
  const cursorStateRef = useRef<CursorState | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  const activeGsap = gsapInstance || (typeof window !== 'undefined' ? window.gsap : null);

  const configRef = useRef({
    magneticFactor,
    speedMultiplier,
    maxScaleX,
    maxScaleY,
    cursorSize,
    lerpAmount,
    hoverPadding,
  });

  useEffect(() => {
    configRef.current = {
      magneticFactor,
      speedMultiplier,
      maxScaleX,
      maxScaleY,
      cursorSize,
      lerpAmount,
      hoverPadding,
    };
  }, [magneticFactor, speedMultiplier, maxScaleX, maxScaleY, cursorSize, lerpAmount, hoverPadding]);

  useEffect(() => {
    setIsTouchDevice('ontouchstart' in window || navigator.maxTouchPoints > 0);
  }, []);

  useEffect(() => {
    if (disableOnTouch && isTouchDevice) return;
    const cursorEl = cursorRef.current;
    if (!cursorEl) return;

    if (activeGsap) {
      activeGsap.set(cursorEl, { xPercent: -50, yPercent: -50 });
    }

    const prefersReducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const detachDuration = prefersReducedMotion ? 0.1 : 0.35;

    if (!cursorStateRef.current) {
      cursorStateRef.current = {
        el: cursorEl,
        pos: {
          current: vec2(-100, -100),
          target: vec2(-100, -100),
          previous: vec2(-100, -100),
        },
        hover: { isHovered: false },
        isDetaching: false,
      };
    }

    const update = () => {
      const state = cursorStateRef.current;
      if (!state || state.hover.isHovered) return;

      const { speedMultiplier, maxScaleX, maxScaleY, lerpAmount } = configRef.current;
      const effectiveLerp = prefersReducedMotion ? 1 : lerpAmount;

      state.pos.current.lerp(state.pos.target, effectiveLerp);
      const delta = state.pos.current.clone().sub(state.pos.previous);
      state.pos.previous.copy(state.pos.current);

      if (activeGsap) {
        if (state.isDetaching) {
          activeGsap.set(state.el, {
            x: state.pos.current.x,
            y: state.pos.current.y,
            scaleX: 1,
            scaleY: 1,
            rotate: 0,
            overwrite: 'auto'
          });
        } else {
          const speed = Math.sqrt(delta.x * delta.x + delta.y * delta.y) * speedMultiplier;
          activeGsap.set(state.el, {
            x: state.pos.current.x,
            y: state.pos.current.y,
            rotate: Math.atan2(delta.y, delta.x) * (180 / Math.PI),
            scaleX: 1 + Math.min(speed, maxScaleX),
            scaleY: 1 - Math.min(speed, maxScaleY),
            overwrite: 'auto'
          });
        }
      }
    };

    const initializePosition = (event: MouseEvent) => {
      const state = cursorStateRef.current;
      if (!state) return;
      const x = event.clientX;
      const y = event.clientY;
      state.pos.current.x = x;
      state.pos.current.y = y;
      state.pos.target.x = x;
      state.pos.target.y = y;
      state.pos.previous.x = x;
      state.pos.previous.y = y;
      if (activeGsap) {
        activeGsap.set(cursorEl, { x, y, opacity: 1 });
      }
    };

    const onMouseMove = (event: PointerEvent) => {
      const state = cursorStateRef.current;
      if (!state) return;

      state.pos.target.x = event.clientX;
      state.pos.target.y = event.clientY;

      const isInViewport =
        event.clientX >= 0 &&
        event.clientX <= window.innerWidth &&
        event.clientY >= 0 &&
        event.clientY <= window.innerHeight;

      if (activeGsap) {
        activeGsap.to(cursorEl, { opacity: isInViewport ? 1 : 0, duration: 0.2, overwrite: 'auto' });
      }

      const target = event.target as HTMLElement;
      const isTextContent =
        target && (
          ['P', 'SPAN', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(target.tagName) ||
          (typeof window !== 'undefined' && window.getComputedStyle(target).cursor === 'text')
        );

      if (isTextContent && !state.hover.isHovered && !state.isDetaching) {
        if (activeGsap) {
          activeGsap.to(cursorEl, { scaleX: 0.5, scaleY: 1.5, duration: 0.3, overwrite: 'auto' });
        }
      }
    };

    const handleMouseLeave = () => { if (activeGsap) activeGsap.to(cursorEl, { opacity: 0, duration: 0.3 }); };
    const handleMouseEnter = () => { if (activeGsap) activeGsap.to(cursorEl, { opacity: 1, duration: 0.3 }); };
    const handleClick = (event: MouseEvent) => { };

    if (activeGsap) {
      activeGsap.ticker.add(update);
    }
    window.addEventListener('pointermove', onMouseMove);
    window.addEventListener('pointermove', initializePosition, { once: true });
    document.addEventListener('mouseleave', handleMouseLeave);
    document.addEventListener('mouseenter', handleMouseEnter);
    window.addEventListener('click', handleClick);

    const cleanupFunctions: (() => void)[] = [];

    if (activeGsap) {
      const magneticElements = activeGsap.utils.toArray(`[${hoverAttribute}]`);
      magneticElements.forEach((el: HTMLElement) => {
        const xTo = activeGsap.quickTo(el, 'x', { duration: 1, ease: 'elastic.out(1, 0.3)' });
        const yTo = activeGsap.quickTo(el, 'y', { duration: 1, ease: 'elastic.out(1, 0.3)' });

        const handlePointerEnter = () => {
          const state = cursorStateRef.current;
          if (!state) return;
          const { magneticFactor, hoverPadding } = configRef.current;

          state.hover.isHovered = true;
          state.isDetaching = false;

          const bounds = el.getBoundingClientRect();
          const computedStyle = window.getComputedStyle(el);
          const magneticColor = el.getAttribute('data-magnetic-color') || cursorColor;
          const dynamicPadding = hoverPadding * (1 + magneticFactor);
          const centerX = bounds.left + bounds.width / 2;
          const centerY = bounds.top + bounds.height / 2;

          activeGsap.killTweensOf(cursorEl);
          activeGsap.to(cursorEl, {
            x: centerX,
            y: centerY,
            width: bounds.width + dynamicPadding * 2,
            height: bounds.height + dynamicPadding * 2,
            borderRadius: computedStyle.borderRadius,
            backgroundColor: magneticColor,
            scaleX: 1,
            scaleY: 1,
            rotate: 0,
            duration: 0.3,
            ease: 'power3.out',
            overwrite: 'all'
          });
        };

        const handlePointerLeave = () => {
          const state = cursorStateRef.current;
          if (!state) return;
          const currentX = activeGsap.getProperty(cursorEl, "x") as number;
          const currentY = activeGsap.getProperty(cursorEl, "y") as number;

          state.pos.current.x = currentX;
          state.pos.current.y = currentY;
          state.pos.previous.x = currentX;
          state.pos.previous.y = currentY;

          state.hover.isHovered = false;
          state.isDetaching = true;

          const { cursorSize } = configRef.current;
          const shapeBorderRadius = shape === 'circle' ? '50%' : shape === 'square' ? '0' : '8px';

          activeGsap.killTweensOf(cursorEl);
          activeGsap.to(cursorEl, {
            width: cursorSize,
            height: cursorSize,
            borderRadius: shapeBorderRadius,
            backgroundColor: cursorColor,
            scaleX: 1,
            scaleY: 1,
            duration: detachDuration,
            ease: 'power3.out',
            overwrite: 'all',
            onComplete: () => { state.isDetaching = false; }
          });
        };

        let rafId: number | null = null;
        const handlePointerMove = (event: PointerEvent) => {
          if (rafId) return;
          rafId = requestAnimationFrame(() => {
            const { clientX, clientY } = event;
            const { height, width, left, top } = el.getBoundingClientRect();
            const { magneticFactor } = configRef.current;
            xTo((clientX - (left + width / 2)) * magneticFactor);
            yTo((clientY - (top + height / 2)) * magneticFactor);
            rafId = null;
          });
        };

        const handlePointerOut = () => { xTo(0); yTo(0); };

        el.addEventListener('pointerenter', handlePointerEnter);
        el.addEventListener('pointerleave', handlePointerLeave);
        el.addEventListener('pointermove', handlePointerMove);
        el.addEventListener('pointerout', handlePointerOut);

        cleanupFunctions.push(() => {
          el.removeEventListener('pointerenter', handlePointerEnter);
          el.removeEventListener('pointerleave', handlePointerLeave);
          el.removeEventListener('pointermove', handlePointerMove);
          el.removeEventListener('pointerout', handlePointerOut);
        });
      });
    }

    return () => {
      if (activeGsap) {
        activeGsap.ticker.remove(update);
      }
      window.removeEventListener('pointermove', onMouseMove);
      document.removeEventListener('mouseleave', handleMouseLeave);
      document.removeEventListener('mouseenter', handleMouseEnter);
      window.removeEventListener('click', handleClick);
      cleanupFunctions.forEach((cleanup) => cleanup());
    };
  }, [activeGsap, disableOnTouch, isTouchDevice, hoverPadding, hoverAttribute, cursorColor, shape]);

  if (disableOnTouch && isTouchDevice) return <>{children}</>;

  const styles: React.CSSProperties = {
    position: 'fixed',
    top: 0,
    left: 0,
    zIndex: 9999,
    pointerEvents: 'none',
    willChange: 'transform, width, height, border-radius',
    backgroundColor: cursorColor,
    mixBlendMode: blendMode as any,
    width: cursorSize,
    height: cursorSize,
    borderRadius: shape === 'circle' ? '50%' : shape === 'square' ? '0' : '8px',
    // KEY FIX: Contrast Boost using backdrop-filter
    backdropFilter: contrastBoost !== 1 ? `contrast(${contrastBoost})` : 'none',
    WebkitBackdropFilter: contrastBoost !== 1 ? `contrast(${contrastBoost})` : 'none',
  };

  return (
    <>
      <div ref={cursorRef} className={`magnetic-cursor ${cursorClassName}`} style={styles} />
      {children}
    </>
  );
};
