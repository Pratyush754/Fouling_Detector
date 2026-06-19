import { useRef, useMemo } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";

interface ZoneData {
  zoneNumber: number;
  foulingLevel: number;
  status: string;
}

interface Props {
  zones: ZoneData[];
  phase: string;
  robotZone: number | null;
  pressureBar?: number;
}

// Zone Y center: zone 1 = top = +4.5, zone 10 = bottom = -4.5
function zoneY(zoneNum: number) {
  return 4.5 - (zoneNum - 1) * 1.0;
}

function getRobotTargetY(phase: string, robotZone: number | null): number {
  if (phase === "ENTERING") return 7.0;
  if (phase === "EXITING" || phase === "COMPLETE") return 7.5;
  if (robotZone !== null) return zoneY(robotZone);
  return 7.0;
}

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
function ZoneSegment({ zone, index }: { zone: ZoneData; index: number }) {
  const meshRef = useRef<THREE.Mesh>(null!);
  const matRef  = useRef<THREE.MeshStandardMaterial>(null!);

  useFrame(() => {
    if (!matRef.current) return;
    const s = zone.status;
    if (s === "SCANNING" || s === "CLEANING") {
      matRef.current.emissiveIntensity = 0.25 + Math.sin(Date.now() * 0.004) * 0.2;
    }
  });

  return (
    <mesh ref={meshRef} position={[0, zoneY(index + 1), 0]}>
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

// ─── Hydrojet spray particles ──────────────────────────────────────────────────
function HydrojetSpray({ robotZone, phase }: { robotZone: number | null; phase: string }) {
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
    if (phase !== "CLEANING") {
      pointsRef.current.visible = false;
      return;
    }
    pointsRef.current.visible = true;
    const t = state.clock.elapsedTime;
    const pos = pointsRef.current.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < N; i++) {
      const seed = i * 0.31;
      const angle = seed * 6.28 + t * 1.5;
      const phase2 = ((t * 0.8 + seed) % 1.0);
      const r = phase2 * 1.3;
      pos[i * 3 + 0] = Math.cos(angle) * r;
      pos[i * 3 + 1] = (Math.sin(seed * 7.3 + t * 2) * 0.4) * (1 - phase2);
      pos[i * 3 + 2] = Math.sin(angle) * r;
    }
    pointsRef.current.geometry.attributes.position.needsUpdate = true;
  });

  const yPos = robotZone !== null ? zoneY(robotZone) : 0;

  return (
    <points ref={pointsRef} position={[0, yPos, 0]}>
      <bufferGeometry>
        <bufferAttribute
          attach="attributes-position"
          count={N}
          array={positions}
          itemSize={3}
        />
      </bufferGeometry>
      <pointsMaterial color="#22d3ee" size={0.055} transparent opacity={0.85} sizeAttenuation />
    </points>
  );
}

// ─── Robot mesh ────────────────────────────────────────────────────────────────
function Robot({ phase, robotZone }: { phase: string; robotZone: number | null }) {
  const groupRef = useRef<THREE.Group>(null!);
  const lightRef = useRef<THREE.PointLight>(null!);

  const targetY = getRobotTargetY(phase, robotZone);

  useFrame((_, delta) => {
    if (!groupRef.current) return;
    groupRef.current.position.y = THREE.MathUtils.lerp(
      groupRef.current.position.y,
      targetY,
      Math.min(delta * 2.5, 0.15)
    );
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
      {/* Drive wheels/skids */}
      {[-0.32, 0.32].map((x) => (
        [-0.3, 0.3].map((z) => (
          <mesh key={`${x}-${z}`} position={[x, -0.2, z]}>
            <sphereGeometry args={[0.08, 8, 6]} />
            <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
          </mesh>
        ))
      ))}
      {/* Glow light */}
      <pointLight ref={lightRef} color={lightColor} intensity={2} distance={4} decay={2} />
    </group>
  );
}

// ─── Animated scanning beam ────────────────────────────────────────────────────
function ScanBeam({ robotZone, phase }: { robotZone: number | null; phase: string }) {
  const meshRef = useRef<THREE.Mesh>(null!);

  useFrame((state) => {
    if (!meshRef.current) return;
    meshRef.current.visible = phase === "SCANNING";
    if (phase === "SCANNING") {
      meshRef.current.rotation.y = state.clock.elapsedTime * 2.5;
      const mat = meshRef.current.material as THREE.MeshStandardMaterial;
      mat.opacity = 0.15 + Math.sin(state.clock.elapsedTime * 5) * 0.08;
    }
  });

  const yPos = robotZone !== null ? zoneY(robotZone) : 0;

  return (
    <mesh ref={meshRef} position={[0, yPos, 0]} visible={phase === "SCANNING"}>
      <cylinderGeometry args={[0, 1.35, 0.6, 6, 1, true]} />
      <meshStandardMaterial color="#3b82f6" transparent opacity={0.18} side={THREE.DoubleSide} depthWrite={false} />
    </mesh>
  );
}

// ─── Camera rig ────────────────────────────────────────────────────────────────
function CameraRig({ phase, robotZone }: { phase: string; robotZone: number | null }) {
  const { camera } = useThree();
  const targetY = getRobotTargetY(phase, robotZone);

  useFrame((_, delta) => {
    const camTargetY = targetY + 1.8;
    const s = Math.min(delta * 1.8, 0.12);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, 5, s);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, camTargetY, s);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, 9, s);
    camera.lookAt(0, targetY - 0.5, 0);
  });

  return null;
}

// ─── Column structure ──────────────────────────────────────────────────────────
function Column() {
  return (
    <>
      {/* Outer shell — open cylinder */}
      <mesh>
        <cylinderGeometry args={[1.5, 1.5, 10, 48, 1, true]} />
        <meshStandardMaterial color="#374151" transparent opacity={0.12} side={THREE.DoubleSide} roughness={0.8} metalness={0.5} depthWrite={false} />
      </mesh>

      {/* Top flange */}
      <mesh position={[0, 5.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.65, 40]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>
      {/* Bottom flange */}
      <mesh position={[0, -5.05, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <ringGeometry args={[1.38, 1.65, 40]} />
        <meshStandardMaterial color="#4b5563" metalness={0.8} roughness={0.3} />
      </mesh>

      {/* Zone separator rings */}
      {Array.from({ length: 9 }).map((_, i) => (
        <mesh key={i} position={[0, 4.0 - i * 1.0, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <ringGeometry args={[1.37, 1.52, 40]} />
          <meshStandardMaterial color="#1f2937" metalness={0.6} roughness={0.5} />
        </mesh>
      ))}

      {/* Inlet pipe (top) */}
      <mesh position={[0, 6.25, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 2.5, 16]} />
        <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
      </mesh>
      {/* Outlet pipe (bottom) */}
      <mesh position={[0, -6.25, 0]}>
        <cylinderGeometry args={[0.28, 0.28, 2.5, 16]} />
        <meshStandardMaterial color="#374151" metalness={0.9} roughness={0.2} />
      </mesh>

      {/* Pipe flanges */}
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

// ─── Main exported component ───────────────────────────────────────────────────
export default function ColumnScene3D({ zones, phase, robotZone, pressureBar }: Props) {
  const defaultZones: ZoneData[] = Array.from({ length: 10 }, (_, i) => ({
    zoneNumber: i + 1,
    foulingLevel: 0,
    status: "PENDING",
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

      {/* Column */}
      <Column />

      {/* Zone segments */}
      {displayZones.map((zone, i) => (
        <ZoneSegment key={zone.zoneNumber} zone={zone} index={i} />
      ))}

      {/* Effects */}
      <ScanBeam robotZone={robotZone} phase={phase} />
      <HydrojetSpray robotZone={robotZone} phase={phase} />

      {/* Robot */}
      <Robot phase={phase} robotZone={robotZone} />

      {/* Camera follow rig */}
      <CameraRig phase={phase} robotZone={robotZone} />

      {/* Manual orbit override */}
      <OrbitControls
        enableDamping
        dampingFactor={0.06}
        minDistance={5}
        maxDistance={22}
        enablePan={false}
      />
    </Canvas>
  );
}
