import { useRef, useMemo, useEffect } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

// ─── Mission timing (must match backend) ──────────────────────────────────────
const ENTER_MS   = 3000;
const SCAN_TOTAL = 3500 * 10; // 35 000 ms — full scan sweep

// Column Y layout: zone 1 = top (+4.5), zone 10 = bottom (−4.5)
function zoneY(zoneNum: number) {
  return 4.5 - (zoneNum - 1) * 1.0;
}

/**
 * Compute the continuous robot Y from live elapsed ms.
 * ENTERING : 7.0 → 4.5   (enters through top pipe)
 * SCANNING  : 4.5 → −4.5  (sweeps every tray continuously, no snapping)
 * CLEANING  : zoneY(robotZone) — returned as target; Robot lerps to it
 * EXITING   : −4.5 → 7.5  (exits back up)
 */
function continuousRobotY(
  phase: string,
  liveMs: number,
  robotZone: number | null,
): number {
  if (phase === "ENTERING") {
    const frac = Math.min(1, Math.max(0, liveMs / ENTER_MS));
    return 7.0 - frac * 2.5;                         // 7.0 → 4.5
  }
  if (phase === "SCANNING") {
    const scan = Math.max(0, liveMs - ENTER_MS);
    const frac = Math.min(1, scan / SCAN_TOTAL);
    return 4.5 - frac * 9.0;                          // 4.5 → −4.5
  }
  if (phase === "CLEANING" && robotZone !== null) {
    return zoneY(robotZone);                           // Robot lerps to this
  }
  if (phase === "EXITING" || phase === "COMPLETE") {
    return 7.5;
  }
  return 7.0;
}

// ─── Shared live state (updated once per frame by SceneController) ─────────────
interface Shared {
  robotY: number;
}

// ─── SceneController ──────────────────────────────────────────────────────────
// Lives inside <Canvas>. Owns the per-frame elapsed-time extrapolation and
// writes to `shared.current.robotY` so every sibling reads the same value.
function SceneController({
  phase, robotZone, elapsedMs, shared,
}: {
  phase: string;
  robotZone: number | null;
  elapsedMs: number;
  shared: React.MutableRefObject<Shared>;
}) {
  const baseRef = useRef({ elapsedMs: 0, receivedAt: Date.now() });

  useEffect(() => {
    baseRef.current = { elapsedMs, receivedAt: Date.now() };
  }, [elapsedMs]);

  useFrame(() => {
    const { elapsedMs: base, receivedAt } = baseRef.current;
    const live = base + (Date.now() - receivedAt);
    shared.current.robotY = continuousRobotY(phase, live, robotZone);
  });

  return null;
}

// ─── Zone colours ─────────────────────────────────────────────────────────────
function getZoneColor(status: string, foulingLevel: number): string {
  switch (status) {
    case "SCANNING":  return "#1d4ed8";
    case "CLEAN":     return "#14532d";
    case "FOULED":    return foulingLevel >= 3 ? "#92400e" : foulingLevel >= 2 ? "#b45309" : "#d97706";
    case "CLEANING":  return "#164e63";
    case "CLEANED":   return "#15803d";
    default:          return "#111827";
  }
}
function getZoneEmissive(status: string): string {
  switch (status) {
    case "SCANNING":  return "#1d4ed8";
    case "CLEANING":  return "#06b6d4";
    case "FOULED":    return "#78350f";
    case "CLEANED":   return "#15803d";
    default:          return "#000000";
  }
}

// ─── Zone segment ─────────────────────────────────────────────────────────────
interface ZoneData { zoneNumber: number; foulingLevel: number; status: string }

function ZoneSegment({ zone, index }: { zone: ZoneData; index: number }) {
  const matRef = useRef<THREE.MeshStandardMaterial>(null!);

  useFrame(() => {
    if (!matRef.current) return;
    const s = zone.status;
    if (s === "SCANNING" || s === "CLEANING") {
      matRef.current.emissiveIntensity = 0.25 + Math.sin(Date.now() * 0.004) * 0.2;
    }
  });

  return (
    <mesh position={[0, zoneY(index + 1), 0]}>
      <cylinderGeometry args={[1.38, 1.38, 0.93, 40]} />
      <meshStandardMaterial
        ref={matRef}
        color={getZoneColor(zone.status, zone.foulingLevel)}
        emissive={getZoneEmissive(zone.status)}
        emissiveIntensity={0.2}
        transparent
        opacity={zone.status === "PENDING" ? 0.25 : 0.88}
        roughness={0.7}
        metalness={0.15}
      />
    </mesh>
  );
}

// ─── Hydrojet spray ───────────────────────────────────────────────────────────
function HydrojetSpray({
  phase, shared,
}: {
  phase: string;
  shared: React.MutableRefObject<Shared>;
}) {
  const pointsRef = useRef<THREE.Points>(null!);
  const N = 200;

  const positions = useMemo(() => {
    const arr = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.2;
      arr[i * 3 + 0] = Math.cos(angle) * r;
      arr[i * 3 + 1] = (Math.random() - 0.5) * 0.6;
      arr[i * 3 + 2] = Math.sin(angle) * r;
    }
    return arr;
  }, []);

  useFrame((state) => {
    if (!pointsRef.current) return;
    if (phase !== "CLEANING") { pointsRef.current.visible = false; return; }
    pointsRef.current.visible = true;
    // Track continuous robot Y
    pointsRef.current.position.y = shared.current.robotY;
    const t = state.clock.elapsedTime;
    const pos = pointsRef.current.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < N; i++) {
      const seed = i * 0.31;
      const angle = seed * 6.28 + t * 1.5;
      const p2 = ((t * 0.8 + seed) % 1.0);
      const r = p2 * 1.3;
      pos[i * 3 + 0] = Math.cos(angle) * r;
      pos[i * 3 + 1] = (Math.sin(seed * 7.3 + t * 2) * 0.4) * (1 - p2);
      pos[i * 3 + 2] = Math.sin(angle) * r;
    }
    pointsRef.current.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <points ref={pointsRef} position={[0, 0, 0]}>
      <bufferGeometry>
        <bufferAttribute attach="attributes-position" args={[positions, 3]} />
      </bufferGeometry>
      <pointsMaterial color="#22d3ee" size={0.055} transparent opacity={0.85} sizeAttenuation />
    </points>
  );
}

// ─── Robot mesh ────────────────────────────────────────────────────────────────
function Robot({
  phase, shared,
}: {
  phase: string;
  shared: React.MutableRefObject<Shared>;
}) {
  const groupRef = useRef<THREE.Group>(null!);
  const lightRef = useRef<THREE.PointLight>(null!);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    const targetY = shared.current.robotY;

    if (phase === "SCANNING") {
      // During scanning: follow the continuously computed Y directly (no lerp lag)
      groupRef.current.position.y = targetY;
    } else {
      // Entering / Cleaning / Exiting: lerp for physical travel feel
      groupRef.current.position.y = THREE.MathUtils.lerp(
        groupRef.current.position.y,
        targetY,
        Math.min(delta * 3.0, 0.18),
      );
    }

    if (lightRef.current) {
      const t = Date.now() * 0.004;
      const base = phase === "CLEANING" ? 2.5 : phase === "SCANNING" ? 1.5 : 0.8;
      lightRef.current.intensity = base + Math.sin(t) * 0.6;
    }
  });

  const bodyColor  = phase === "SCANNING" ? "#3b82f6" : phase === "CLEANING" ? "#06b6d4" : "#cbd5e1";
  const emissive   = phase === "SCANNING" ? "#1d4ed8" : phase === "CLEANING" ? "#0e7490" : "#000000";
  const lightColor = phase === "CLEANING" ? "#22d3ee" : phase === "SCANNING" ? "#3b82f6" : "#f59e0b";

  return (
    <group ref={groupRef} position={[0, 7, 0]}>
      {/* Body */}
      <mesh castShadow>
        <boxGeometry args={[0.75, 0.35, 0.75]} />
        <meshStandardMaterial color={bodyColor} emissive={emissive} emissiveIntensity={0.5} roughness={0.25} metalness={0.85} />
      </mesh>
      {/* Front nozzle */}
      <mesh position={[0.55, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.07, 0.12, 0.38, 10]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.95} roughness={0.1} />
      </mesh>
      {/* Back nozzle */}
      <mesh position={[-0.55, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[0.07, 0.12, 0.38, 10]} />
        <meshStandardMaterial color="#94a3b8" metalness={0.95} roughness={0.1} />
      </mesh>
      {/* Top sensor dome */}
      <mesh position={[0, 0.24, 0]}>
        <sphereGeometry args={[0.14, 12, 8]} />
        <meshStandardMaterial color={bodyColor} emissive={emissive} emissiveIntensity={0.8} roughness={0.1} metalness={0.6} />
      </mesh>
      {/* Drive wheels */}
      {([-0.32, 0.32] as number[]).map((x) =>
        ([-0.3, 0.3] as number[]).map((z) => (
          <mesh key={`${x}-${z}`} position={[x, -0.2, z]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
          </mesh>
        ))
      )}
      {/* Glow light */}
      <pointLight ref={lightRef} color={lightColor} intensity={2} distance={4} decay={2} />
    </group>
  );
}

// ─── Animated scanning beam ────────────────────────────────────────────────────
function ScanBeam({
  phase, shared,
}: {
  phase: string;
  shared: React.MutableRefObject<Shared>;
}) {
  const meshRef = useRef<THREE.Mesh>(null!);

  useFrame((state) => {
    if (!meshRef.current) return;
    meshRef.current.visible = phase === "SCANNING";
    if (phase === "SCANNING") {
      // Follow robot Y continuously
      meshRef.current.position.y = shared.current.robotY;
      meshRef.current.rotation.y = state.clock.elapsedTime * 2.5;
      const mat = meshRef.current.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.15 + Math.sin(state.clock.elapsedTime * 5) * 0.08;
    }
  });

  return (
    <mesh ref={meshRef} position={[0, 4.5, 0]} visible={phase === "SCANNING"}>
      <cylinderGeometry args={[0, 1.35, 0.6, 6, 1, true]} />
      <meshStandardMaterial color="#3b82f6" transparent opacity={0.18} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

// ─── Camera follow rig ────────────────────────────────────────────────────────
function CameraRig({
  shared,
}: {
  shared: React.MutableRefObject<Shared>;
}) {
  const { camera } = useThree();

  useFrame((_, delta) => {
    const targetY = shared.current.robotY;
    const camY = targetY + 1.8;
    const s = Math.min(delta * 1.8, 0.12);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, 5, s);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, camY, s);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 9, s);
    camera.lookAt(0, targetY - 0.5, 0);
  });

  return null;
}

// ─── Column structure ──────────────────────────────────────────────────────────
function Column() {
  return (
    <>
      <mesh>
        <cylinderGeometry args={[1.5, 1.5, 10, 48, 1, true]} />
        <meshStandardMaterial color="#374151" transparent opacity={0.12} side={THREE.DoubleSide} roughness={0.8} metalness={0.5} depthWrite={false} />
      </mesh>
      <mesh position={[0, 5.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.65, 40]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, -5.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.65, 40]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={i} position={[0, 4.0 - i * 1.0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.37, 1.52, 40]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.5} />
        </mesh>
      ))}
      <mesh position={[0, 6.25, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 2.5, 16]} />
        <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, -6.25, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 2.5, 16]} />
        <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
      </mesh>
      <mesh position={[0, 7.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.28, 0.55, 20]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>
      <mesh position={[0, -7.4, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[0.28, 0.55, 20]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>
    </>
  );
}

// ─── Main export ──────────────────────────────────────────────────────────────
interface Props {
  zones: ZoneData[];
  phase: string;
  robotZone: number | null;
  pressureBar?: number;
  elapsedMs: number;
}

export default function ColumnScene3D({ zones, phase, robotZone, elapsedMs }: Props) {
  // Shared mutable ref read by every useFrame inside the Canvas.
  // Written once per frame by SceneController; zero extra renders.
  const shared = useRef<Shared>({ robotY: 7.0 });

  const defaultZones: ZoneData[] = Array.from({ length: 10 }, (_, i) => ({
    zoneNumber: i + 1, foulingLevel: 0, status: "PENDING",
  }));
  const displayZones = zones.length === 10 ? zones : defaultZones;

  return (
    <Canvas
      camera={{ position: [5, 8, 12], fov: 48 }}
      gl={{ antialias: true, alpha: false }}
      style={{ background: "#060a12", width: "100%", height: "100%" }}
      shadows
    >
      {/* Lighting */}
      <ambientLight intensity={0.35} />
      <directionalLight position={[6, 12, 8]} intensity={1.4} castShadow shadow-mapSize={[1024, 1024]} />
      <pointLight position={[-6, 0, 6]} intensity={0.6} color="#1e3a5f" />
      <pointLight position={[6, 0, -6]} intensity={0.4} color="#0f2027" />

      {/* Computes shared.robotY every frame from live elapsed time */}
      <SceneController
        phase={phase}
        robotZone={robotZone}
        elapsedMs={elapsedMs}
        shared={shared}
      />

      <Column />

      {displayZones.map((zone, i) => (
        <ZoneSegment key={zone.zoneNumber} zone={zone} index={i} />
      ))}

      {/* Effects track shared.robotY — no zone snapping */}
      <ScanBeam phase={phase} shared={shared} />
      <HydrojetSpray phase={phase} shared={shared} />

      {/* Robot reads shared.robotY; direct-sets Y during scanning */}
      <Robot phase={phase} shared={shared} />

      {/* Camera follows shared.robotY with smooth lag */}
      <CameraRig shared={shared} />

      <OrbitControls enableDamping dampingFactor={0.06} minDistance={5} maxDistance={22} enablePan={false} />
    </Canvas>
  );
}
