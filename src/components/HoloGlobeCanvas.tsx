import React, { useEffect, useRef } from 'react';

export interface GlobeCityPin {
  id: string;
  name: string;
  lat: number;
  lon: number;
}

export const GLOBE_CITIES: GlobeCityPin[] = [
  { id: 'colombo', name: 'Colombo', lat: 6.93, lon: 79.86 },
  { id: 'london', name: 'London', lat: 51.51, lon: -0.13 },
  { id: 'tokyo', name: 'Tokyo', lat: 35.68, lon: 139.65 },
  { id: 'ny', name: 'New York', lat: 40.71, lon: -74.01 },
];

interface HoloGlobeCanvasProps {
  activeCityId: string;
  onSelectCity?: (city: GlobeCityPin) => void;
  activityBoost?: number; // 0 to 1
  ecoMode?: boolean;
}

interface SpherePoint {
  x: number;
  y: number;
  z: number;
  isLand: boolean;
}

// Approximate continental land masks for authentic Earth wireframe silhouette
function isApproxLand(lat: number, lon: number): boolean {
  // North America
  if (lat >= 15 && lat <= 70 && lon >= -165 && lon <= -55) {
    if (lat < 30 && lon > -90) return false;
    return true;
  }
  // South America
  if (lat >= -55 && lat <= 12 && lon >= -80 && lon <= -35) {
    if (lat < -20 && lon > -55) return false;
    return true;
  }
  // Europe
  if (lat >= 36 && lat <= 70 && lon >= -10 && lon <= 45) return true;
  // Africa
  if (lat >= -35 && lat <= 35 && lon >= -17 && lon <= 51) {
    if (lat < 5 && lon < 8) return false;
    return true;
  }
  // Asia & Middle East
  if (lat >= 8 && lat <= 73 && lon >= 42 && lon <= 145) {
    if (lat < 22 && lon > 108) return false;
    return true;
  }
  // Sri Lanka & India tip
  if (lat >= 5 && lat <= 24 && lon >= 72 && lon <= 86) return true;
  // Australia
  if (lat >= -40 && lat <= -11 && lon >= 113 && lon <= 154) return true;
  // Japan
  if (lat >= 31 && lat <= 45 && lon >= 130 && lon <= 146) return true;
  return false;
}

function generateSpherePoints(): SpherePoint[] {
  const pts: SpherePoint[] = [];
  for (let lat = -75; lat <= 75; lat += 6) {
    const step = Math.max(6, Math.round(6 / Math.max(0.3, Math.cos((lat * Math.PI) / 180))));
    for (let lon = -180; lon < 180; lon += step) {
      const phi = (lat * Math.PI) / 180;
      const theta = (lon * Math.PI) / 180;
      const x = Math.cos(phi) * Math.sin(theta);
      const y = -Math.sin(phi);
      const z = Math.cos(phi) * Math.cos(theta);
      pts.push({ x, y, z, isLand: isApproxLand(lat, lon) });
    }
  }
  return pts;
}

const SPHERE_POINTS = generateSpherePoints();

export const HoloGlobeCanvas: React.FC<HoloGlobeCanvasProps> = ({
  activeCityId,
  onSelectCity,
  activityBoost = 0,
  ecoMode = false,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rotYRef = useRef(-1.2);
  const rotXRef = useRef(0.28);
  const draggingRef = useRef(false);
  const lastPointerRef = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    let rafId = 0;
    let lastTs = performance.now();
    let lastDrawTs = 0;

    const draw = (now: number) => {
      if (ecoMode && now - lastDrawTs < 85) {
        rafId = requestAnimationFrame(draw);
        return;
      }
      lastDrawTs = now;
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;

      if (!draggingRef.current && !prefersReduced) {
        rotYRef.current += dt * (0.36 + activityBoost * 0.55) * (ecoMode ? 0.55 : 1);
      }

      const dpr = window.devicePixelRatio || 1;
      const rect = canvas.getBoundingClientRect();
      const targetW = Math.max(180, Math.round(rect.width * dpr));
      const targetH = Math.max(180, Math.round(rect.height * dpr));
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const w = rect.width;
      const h = rect.height;
      const cx = w / 2;
      const cy = h / 2;
      const radius = Math.min(w, h) * 0.34;

      ctx.clearRect(0, 0, w, h);

      // Outer atmospheric crimson-blue glow
      const glow = ctx.createRadialGradient(cx, cy, radius * 0.45, cx, cy, radius * 1.45);
      glow.addColorStop(0, 'rgba(59, 130, 246, 0.16)');
      glow.addColorStop(0.58, 'rgba(239, 68, 68, 0.14)');
      glow.addColorStop(1, 'rgba(5, 7, 14, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.45, 0, Math.PI * 2);
      ctx.fill();

      // Core dark sphere backdrop + wireframe rim
      const sphereGrad = ctx.createRadialGradient(
        cx - radius * 0.3,
        cy - radius * 0.3,
        radius * 0.1,
        cx,
        cy,
        radius
      );
      sphereGrad.addColorStop(0, 'rgba(30, 58, 138, 0.38)');
      sphereGrad.addColorStop(0.75, 'rgba(10, 16, 36, 0.72)');
      sphereGrad.addColorStop(1, 'rgba(239, 68, 68, 0.28)');
      ctx.fillStyle = sphereGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Tilted dual orbital rings
      const drawOrbit = (tilt: number, rX: number, rY: number, color: string, speed: number) => {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(tilt);
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.ellipse(0, 0, rX, rY, 0, 0, Math.PI * 2);
        ctx.stroke();

        const satAngle = now * 0.001 * speed;
        const sx = Math.cos(satAngle) * rX;
        const sy = Math.sin(satAngle) * rY;
        ctx.fillStyle = '#F8FAFC';
        ctx.shadowColor = color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      };

      drawOrbit(-0.36, radius * 1.38, radius * 0.36, 'rgba(248, 113, 113, 0.85)', 0.9);
      drawOrbit(0.42, radius * 1.24, radius * 0.3, 'rgba(56, 189, 248, 0.65)', -1.2);

      // 3D Rotate & Project sphere points
      const cosY = Math.cos(rotYRef.current);
      const sinY = Math.sin(rotYRef.current);
      const cosX = Math.cos(rotXRef.current);
      const sinX = Math.sin(rotXRef.current);

      for (let i = 0; i < SPHERE_POINTS.length; i++) {
        const pt = SPHERE_POINTS[i];
        // Rotate Y
        const x1 = pt.x * cosY + pt.z * sinY;
        const z1 = -pt.x * sinY + pt.z * cosY;
        // Rotate X
        const y2 = pt.y * cosX - z1 * sinX;
        const z2 = pt.y * sinX + z1 * cosX;

        if (z2 < -0.15) continue; // cull deep back-face
        const alpha = Math.max(0.08, (z2 + 0.2) * 0.85);
        const px = cx + x1 * radius;
        const py = cy + y2 * radius;

        if (pt.isLand) {
          ctx.fillStyle = `rgba(248, 113, 113, ${Math.min(1, alpha * 1.05)})`;
          ctx.fillRect(px - 1.2, py - 1.2, 2.4, 2.4);
        } else {
          ctx.fillStyle = `rgba(56, 189, 248, ${alpha * 0.42})`;
          ctx.fillRect(px - 0.75, py - 0.75, 1.5, 1.5);
        }
      }

      // Draw Active & Reference City Markers
      for (const city of GLOBE_CITIES) {
        const phi = (city.lat * Math.PI) / 180;
        const theta = (city.lon * Math.PI) / 180;
        const x = Math.cos(phi) * Math.sin(theta);
        const y = -Math.sin(phi);
        const z = Math.cos(phi) * Math.cos(theta);

        const x1 = x * cosY + z * sinY;
        const z1 = -x * sinY + z * cosY;
        const y2 = y * cosX - z1 * sinX;
        const z2 = y * sinX + z1 * cosX;

        if (z2 > 0.05) {
          const px = cx + x1 * radius;
          const py = cy + y2 * radius;
          const isActive = city.id === activeCityId;
          ctx.beginPath();
          ctx.arc(px, py, isActive ? 4.2 : 2.4, 0, Math.PI * 2);
          ctx.fillStyle = isActive ? '#FFFFFF' : '#38BDF8';
          ctx.fill();
          if (isActive) {
            ctx.beginPath();
            ctx.arc(px, py, 8 + Math.sin(now * 0.006) * 2.5, 0, Math.PI * 2);
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
            ctx.lineWidth = 1.4;
            ctx.stroke();
          }
        }
      }

      ctx.restore();
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeCityId, activityBoost, ecoMode]);

  return (
    <div className="relative flex flex-col items-center">
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          draggingRef.current = true;
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          const dx = e.clientX - lastPointerRef.current.x;
          const dy = e.clientY - lastPointerRef.current.y;
          lastPointerRef.current = { x: e.clientX, y: e.clientY };
          rotYRef.current += dx * 0.01;
          rotXRef.current = Math.max(-1.1, Math.min(1.1, rotXRef.current + dy * 0.01));
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
        }}
        aria-label="Interactive 3D holographic globe"
        className="h-44 w-full cursor-grab active:cursor-grabbing"
      />
      {onSelectCity && (
        <div className="mt-1 flex flex-wrap items-center justify-center gap-1.5">
          {GLOBE_CITIES.map((city) => (
            <button
              key={city.id}
              type="button"
              onClick={() => onSelectCity(city)}
              className={`px-2 py-0.5 font-mono text-[10px] tracking-wide border transition-colors whitespace-nowrap ${
                activeCityId === city.id
                  ? 'border-red-500/80 bg-red-500/20 text-red-200'
                  : 'border-blue-500/30 bg-[#070B16]/80 text-slate-400 hover:border-blue-400/60 hover:text-blue-200'
              }`}
            >
              {city.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
