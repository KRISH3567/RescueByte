"use client";

import React, { Suspense, useEffect, useState } from "react";

const LazyRescueVesselScene = React.lazy(() => import("./RescueVesselScene"));

function VesselSvgFallback() {
  return (
    <div className="flex h-full w-full items-center justify-center p-6">
      <svg
        viewBox="0 0 240 240"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="h-full max-h-64 w-auto"
        aria-label="Insulated food rescue container diagram"
      >
        <ellipse cx="120" cy="204" rx="68" ry="12" fill="rgba(0,0,0,0.45)" />
        <path
          d="M66 92H174V186C174 192 150 198 120 198C90 198 66 192 66 186V92Z"
          fill="#1B1916"
          stroke="#C9A461"
          strokeWidth="1.5"
        />
        <ellipse cx="120" cy="92" rx="54" ry="12" fill="#292520" stroke="#A8A095" strokeWidth="1.25" />
        <path
          d="M62 66C62 59 88 54 120 54C152 54 178 59 178 66V78C178 85 152 90 120 90C88 90 62 85 62 78V66Z"
          fill="#151310"
          stroke="#C9A461"
          strokeWidth="1.5"
        />
        <rect x="96" y="46" width="48" height="10" rx="3" stroke="#A8A095" strokeWidth="1.5" />
        <rect x="106" y="112" width="28" height="36" rx="4" fill="#C9A461" />
        <rect x="112" y="120" width="16" height="16" rx="2" fill="#151310" />
      </svg>
    </div>
  );
}

class CanvasErrorBoundary extends React.Component<
  { children: React.ReactNode; fallback: React.ReactNode },
  { failed: boolean }
> {
  constructor(props: { children: React.ReactNode; fallback: React.ReactNode }) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return this.props.fallback;
    return this.props.children;
  }
}

export function RescueVesselStage({
  scrollProgressRef,
}: {
  scrollProgressRef: React.MutableRefObject<number>;
}) {
  const [mounted, setMounted] = useState(false);
  const [hasWebGL, setHasWebGL] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [isMobile, setIsMobile] = useState(false);

  useEffect(() => {
    setMounted(true);

    const motionMq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(motionMq.matches);
    const onMotionChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    motionMq.addEventListener("change", onMotionChange);

    const mobileMq = window.matchMedia("(max-width: 767px)");
    setIsMobile(mobileMq.matches);
    const onMobileChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mobileMq.addEventListener("change", onMobileChange);

    try {
      const testCanvas = document.createElement("canvas");
      const gl =
        testCanvas.getContext("webgl2") ||
        testCanvas.getContext("webgl") ||
        testCanvas.getContext("experimental-webgl");
      setHasWebGL(Boolean(gl));
    } catch {
      setHasWebGL(false);
    }

    return () => {
      motionMq.removeEventListener("change", onMotionChange);
      mobileMq.removeEventListener("change", onMobileChange);
    };
  }, []);

  if (!mounted || !hasWebGL) {
    return <VesselSvgFallback />;
  }

  return (
    <CanvasErrorBoundary fallback={<VesselSvgFallback />}>
      <Suspense fallback={<VesselSvgFallback />}>
        <LazyRescueVesselScene
          scrollProgressRef={scrollProgressRef}
          reducedMotion={reducedMotion}
          isMobile={isMobile}
        />
      </Suspense>
    </CanvasErrorBoundary>
  );
}
