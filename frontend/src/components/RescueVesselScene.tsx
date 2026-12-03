"use client";

import React, { useMemo, useRef } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import * as THREE from "three";

interface VesselProps {
  scrollProgressRef: React.MutableRefObject<number>;
  reducedMotion: boolean;
  isMobile: boolean;
}

function RescueVesselMesh({ scrollProgressRef, reducedMotion, isMobile }: VesselProps) {
  const rootRef = useRef<THREE.Group>(null);
  const lidRef = useRef<THREE.Group>(null);
  const gasketRef = useRef<THREE.Mesh>(null);
  const coreRef = useRef<THREE.Group>(null);
  const latchRef = useRef<THREE.Group>(null);

  const materials = useMemo(() => {
    const matteGraphite = new THREE.MeshStandardMaterial({
      color: "#1B1916",
      roughness: 0.72,
      metalness: 0.25,
    });
    const brushedSteel = new THREE.MeshStandardMaterial({
      color: "#A8A095",
      roughness: 0.34,
      metalness: 0.82,
    });
    const antiqueBronze = new THREE.MeshStandardMaterial({
      color: "#C9A461",
      roughness: 0.32,
      metalness: 0.88,
    });
    const thermalLiner = new THREE.MeshStandardMaterial({
      color: "#292520",
      roughness: 0.55,
      metalness: 0.38,
    });
    return { matteGraphite, brushedSteel, antiqueBronze, thermalLiner };
  }, []);

  useFrame((state, delta) => {
    const root = rootRef.current;
    const lid = lidRef.current;
    const gasket = gasketRef.current;
    const core = coreRef.current;
    const latch = latchRef.current;
    if (!root || !lid || !gasket || !core || !latch) return;

    if (reducedMotion) {
      root.position.y = 0;
      root.rotation.set(0.14, -0.5, 0);
      lid.position.y = 0.68;
      gasket.position.y = 0.5;
      core.position.y = 0.08;
      latch.position.set(0, 0.25, 0.92);
      return;
    }

    const p = THREE.MathUtils.clamp(scrollProgressRef.current, 0, 1);

    // Explode bell-curve peaking around p = 0.5, back to 0 at p = 0 and p >= 0.78
    let explode = 0;
    if (p > 0.25 && p < 0.78) {
      if (p <= 0.5) {
        explode = (p - 0.25) / 0.25;
      } else {
        explode = 1 - (p - 0.5) / 0.28;
      }
      explode = THREE.MathUtils.smoothstep(explode, 0, 1);
    }

    // Target rotation across the 5 scroll chapters:
    // 0% -> three-quarter (-0.55), 25% -> side (+1.1), 50% -> front-left (+0.35), 75% -> back (+3.15), 100% -> front (0.0)
    let targetRotY = -0.55;
    if (p <= 0.25) {
      targetRotY = THREE.MathUtils.lerp(-0.55, 1.1, p / 0.25);
    } else if (p <= 0.5) {
      targetRotY = THREE.MathUtils.lerp(1.1, 0.35, (p - 0.25) / 0.25);
    } else if (p <= 0.75) {
      targetRotY = THREE.MathUtils.lerp(0.35, 3.15, (p - 0.5) / 0.25);
    } else {
      targetRotY = THREE.MathUtils.lerp(3.15, 0.0, (p - 0.75) / 0.25);
    }

    const pointerLeanX = isMobile ? 0 : state.pointer.y * 0.14;
    const pointerLeanY = isMobile ? 0 : state.pointer.x * 0.24;
    const idleSpin = Math.sin(state.clock.elapsedTime * 0.45) * 0.08;

    const damp = Math.min(1, delta * 6);
    root.rotation.y = THREE.MathUtils.lerp(root.rotation.y, targetRotY + pointerLeanY + idleSpin, damp);
    root.rotation.x = THREE.MathUtils.lerp(root.rotation.x, 0.18 + pointerLeanX, damp);
    root.position.y = Math.sin(state.clock.elapsedTime * 1.1) * 0.045 - explode * 0.14;

    // Exploded separation along vertical axis and latch outward
    lid.position.y = THREE.MathUtils.lerp(lid.position.y, 0.68 + explode * 0.88, damp);
    gasket.position.y = THREE.MathUtils.lerp(gasket.position.y, 0.5 + explode * 0.54, damp);
    core.position.y = THREE.MathUtils.lerp(core.position.y, 0.08 + explode * 0.26, damp);
    latch.position.z = THREE.MathUtils.lerp(latch.position.z, 0.92 + explode * 0.42, damp);
    latch.position.y = THREE.MathUtils.lerp(latch.position.y, 0.25 - explode * 0.08, damp);
  });

  const vesselScale = isMobile ? 0.96 : 1.18;

  return (
    <group ref={rootRef} scale={vesselScale} position={[0, 0, 0]}>
      {/* Outer Insulated Shell */}
      <mesh material={materials.matteGraphite} position={[0, -0.08, 0]} castShadow={!isMobile} receiveShadow={!isMobile}>
        <cylinderGeometry args={[0.92, 0.84, 1.16, 36]} />
      </mesh>

      {/* Base Foot Ring */}
      <mesh material={materials.antiqueBronze} position={[0, -0.66, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.84, 0.032, 12, 48]} />
      </mesh>

      {/* Mid Thermal Rib */}
      <mesh material={materials.brushedSteel} position={[0, -0.05, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.915, 0.018, 10, 48]} />
      </mesh>

      {/* Back Structural Hinge Assembly (revealed at 75% scroll) */}
      <group position={[0, 0.35, -0.9]}>
        <mesh material={materials.brushedSteel}>
          <boxGeometry args={[0.38, 0.16, 0.08]} />
        </mesh>
        <mesh material={materials.antiqueBronze} position={[0, 0, -0.04]} rotation={[0, 0, Math.PI / 2]}>
          <cylinderGeometry args={[0.03, 0.03, 0.42, 16]} />
        </mesh>
      </group>

      {/* Inner Sealed Stainless Core Tray */}
      <group ref={coreRef} position={[0, 0.08, 0]}>
        <mesh material={materials.brushedSteel}>
          <cylinderGeometry args={[0.76, 0.72, 0.82, 32]} />
        </mesh>
        <mesh material={materials.thermalLiner} position={[0, 0.415, 0]}>
          <cylinderGeometry args={[0.72, 0.72, 0.03, 32]} />
        </mesh>
        <mesh material={materials.antiqueBronze} position={[0, 0.435, 0]} rotation={[Math.PI / 2, 0, 0]}>
          <torusGeometry args={[0.34, 0.014, 10, 32]} />
        </mesh>
      </group>

      {/* Cold-Chain Compression Seal Ring */}
      <mesh ref={gasketRef} material={materials.antiqueBronze} position={[0, 0.5, 0]} rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.86, 0.028, 12, 48]} />
      </mesh>

      {/* Removable Thermal Lid & Gauge */}
      <group ref={lidRef} position={[0, 0.68, 0]}>
        <mesh material={materials.matteGraphite} castShadow={!isMobile}>
          <cylinderGeometry args={[0.88, 0.94, 0.24, 36]} />
        </mesh>
        <mesh material={materials.antiqueBronze} position={[0, 0.125, 0]}>
          <cylinderGeometry args={[0.42, 0.45, 0.04, 24]} />
        </mesh>
        <mesh material={materials.brushedSteel} position={[0, 0.16, 0]}>
          <boxGeometry args={[0.56, 0.045, 0.1]} />
        </mesh>
      </group>

      {/* Single-Use Security Latch */}
      <group ref={latchRef} position={[0, 0.25, 0.92]}>
        <mesh material={materials.antiqueBronze}>
          <boxGeometry args={[0.32, 0.42, 0.07]} />
        </mesh>
        <mesh material={materials.matteGraphite} position={[0, 0.02, 0.04]}>
          <boxGeometry args={[0.18, 0.18, 0.02]} />
        </mesh>
        <mesh material={materials.brushedSteel} position={[0, -0.14, 0.035]}>
          <cylinderGeometry args={[0.025, 0.025, 0.08, 12]} />
        </mesh>
      </group>
    </group>
  );
}

export default function RescueVesselScene({
  scrollProgressRef,
  reducedMotion,
  isMobile,
}: VesselProps) {
  return (
    <Canvas
      dpr={isMobile ? 1 : [1, 1.5]}
      shadows={!isMobile}
      camera={{ position: [0, 0.45, 4.35], fov: 36 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ width: "100%", height: "100%", display: "block" }}
    >
      <ambientLight intensity={0.45} color="#F3EFE6" />
      <directionalLight
        position={[3.5, 4.5, 3.5]}
        intensity={1.7}
        color="#F3EFE6"
        castShadow={!isMobile}
      />
      <directionalLight position={[-3.2, 2.2, -2.5]} intensity={1.35} color="#C9A461" />
      <pointLight position={[0, -2.2, 2.0]} intensity={0.45} color="#C9A461" />

      <RescueVesselMesh
        scrollProgressRef={scrollProgressRef}
        reducedMotion={reducedMotion}
        isMobile={isMobile}
      />

      {/* Soft grounded shadow disc below canister on desktop */}
      {!isMobile && (
        <mesh position={[0, -1.08, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[1.45, 36]} />
          <meshBasicMaterial color="#000000" transparent opacity={0.34} />
        </mesh>
      )}
    </Canvas>
  );
}
