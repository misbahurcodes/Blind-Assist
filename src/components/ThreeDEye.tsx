import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { useReducedMotion } from '../hooks/useReducedMotion';

interface ThreeDEyeProps {
  isActive: boolean;
  isDetecting: boolean;
  isSpeaking: boolean;
  hasUrgentObject: boolean;
  pauseWhileCameraHeavy?: boolean;
}

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const str = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(str);
  } catch {
    return true;
  }
}

export function ThreeDEye({
  isActive,
  isDetecting,
  isSpeaking,
  hasUrgentObject,
  pauseWhileCameraHeavy = false,
}: ThreeDEyeProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const [fallback, setFallback] = useState(false);

  const stateRef = useRef({
    isActive,
    isDetecting,
    isSpeaking,
    hasUrgentObject,
    reducedMotion,
    pauseWhileCameraHeavy,
  });
  stateRef.current = {
    isActive,
    isDetecting,
    isSpeaking,
    hasUrgentObject,
    reducedMotion,
    pauseWhileCameraHeavy,
  };

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'default',
      });
    } catch {
      setFallback(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    const width = container.clientWidth || 320;
    const height = container.clientHeight || 220;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 50);
    camera.position.set(0, 0, 5.2);

    // Particle sphere forming the acoustic AI eye
    const sphereParticles = 540;
    const positions = new Float32Array(sphereParticles * 3);
    const colors = new Float32Array(sphereParticles * 3);
    const cViolet = new THREE.Color(0x8b5cf6);
    const cCyan = new THREE.Color(0x22d3ee);
    const tmp = new THREE.Color();

    for (let i = 0; i < sphereParticles; i += 1) {
      const i3 = i * 3;
      const phi = Math.acos(1 - (2 * (i + 0.5)) / sphereParticles);
      const theta = Math.PI * (1 + Math.sqrt(5)) * i;
      const r = 1.15;
      positions[i3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i3 + 1] = r * Math.sin(phi) * Math.sin(theta);
      positions[i3 + 2] = r * Math.cos(phi);

      const mix = (Math.sin(theta * 2) + 1) * 0.5;
      tmp.copy(cViolet).lerp(cCyan, mix);
      colors[i3] = tmp.r;
      colors[i3 + 1] = tmp.g;
      colors[i3 + 2] = tmp.b;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));

    const particleMat = new THREE.PointsMaterial({
      size: 0.06,
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const eyeSphere = new THREE.Points(particleGeo, particleMat);
    scene.add(eyeSphere);

    // Inner core mesh
    const coreGeo = new THREE.SphereGeometry(0.42, 24, 24);
    const coreMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.72,
    });
    const coreMesh = new THREE.Mesh(coreGeo, coreMat);
    scene.add(coreMesh);

    // Sound-wave rings
    const waveRings: THREE.Mesh[] = [];
    const waveGeo = new THREE.TorusGeometry(1.32, 0.018, 8, 64);
    const waveMats: THREE.MeshBasicMaterial[] = [];

    for (let i = 0; i < 3; i += 1) {
      const wMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x22d3ee : 0x8b5cf6,
        transparent: true,
        opacity: 0.35,
        depthWrite: false,
      });
      waveMats.push(wMat);
      const ring = new THREE.Mesh(waveGeo, wMat);
      scene.add(ring);
      waveRings.push(ring);
    }

    const handleResize = () => {
      const nextW = container.clientWidth || 320;
      const nextH = container.clientHeight || 220;
      camera.aspect = nextW / nextH;
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH, false);
    };
    window.addEventListener('resize', handleResize);

    let disposed = false;
    let frameId = 0;
    const clock = new THREE.Clock();

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const t = clock.getElapsedTime();
      const s = stateRef.current;

      const targetCoreColor = s.hasUrgentObject
        ? 0xfb7185
        : s.isSpeaking
          ? 0x22d3ee
          : s.isDetecting
            ? 0xa78bfa
            : 0x6d28d9;
      coreMat.color.lerp(tmp.setHex(targetCoreColor), Math.min(1, dt * 6));

      if (!s.reducedMotion) {
        // Gentle up-and-down circular orbit while keeping the acoustic eye centered
        const orbitAngle = t * 0.9;
        const orbitX = Math.cos(orbitAngle) * 0.12;
        const orbitY = Math.sin(orbitAngle) * 0.16;
        eyeSphere.position.set(orbitX, orbitY, 0);
        coreMesh.position.set(orbitX, orbitY, 0);

        // Smooth human-like blink on the glowing blue eye core
        const blinkCycle = t % 3.0;
        let blink = 0;
        const bt = blinkCycle - 0.65;
        if (bt >= 0 && bt <= 0.38) {
          if (bt < 0.13) blink = (bt / 0.13) * (bt / 0.13);
          else if (bt < 0.19) blink = 1;
          else blink = Math.pow(1 - (bt - 0.19) / 0.19, 3);
        }

        eyeSphere.rotation.z = t * (s.isActive ? 0.22 : 0.1);
        eyeSphere.rotation.x = Math.sin(orbitAngle) * 0.1;

        const basePulse = s.isSpeaking ? 1.12 : s.isDetecting ? 1.07 : 1.0;
        const pulse = basePulse + Math.sin(t * (s.isSpeaking ? 7.5 : 2.2)) * 0.05;
        coreMesh.scale.set(pulse * (1 + blink * 0.08), Math.max(0.06, pulse * (1 - blink * 0.93)), pulse);
        eyeSphere.scale.setScalar(1 + (s.isDetecting ? 0.05 : 0) * Math.sin(t * 3.5));

        waveRings.forEach((ring, idx) => {
          const speed = s.isSpeaking ? 1.35 : s.isActive ? 0.55 : 0.25;
          const phase = (t * speed + idx * 0.33) % 1;
          const scale = 0.92 + phase * (s.isSpeaking ? 0.95 : 0.52);
          ring.position.set(orbitX, orbitY, 0);
          ring.scale.setScalar(scale);
          waveMats[idx].opacity = (1 - phase) * (s.isSpeaking ? 0.72 : s.isActive ? 0.38 : 0.2);
          waveMats[idx].color.setHex(
            s.hasUrgentObject ? 0xfb7185 : idx % 2 === 0 ? 0x22d3ee : 0x8b5cf6,
          );
        });
      }

      renderer.render(scene, camera);

      if (s.reducedMotion) {
        return;
      }

      // Pace down on software WebGL or when camera inference is running
      if (isSoftwareGl || s.pauseWhileCameraHeavy) {
        frameId = window.setTimeout(() => {
          if (!disposed) frameId = requestAnimationFrame(animate);
        }, isSoftwareGl ? 140 : 65);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('resize', handleResize);
      particleGeo.dispose();
      particleMat.dispose();
      coreGeo.dispose();
      coreMat.dispose();
      waveGeo.dispose();
      waveMats.forEach((m) => m.dispose());
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (fallback) {
    return (
      <div
        className="flex h-48 w-full items-center justify-center rounded-2xl border border-white/10 bg-[#08080e]"
        aria-hidden="true"
      >
        <div
          className={`flex h-24 w-24 items-center justify-center rounded-full border-2 ${
            hasUrgentObject
              ? 'border-rose-400 bg-rose-500/20'
              : isSpeaking
                ? 'border-[#22D3EE] bg-[#22D3EE]/20'
                : 'border-[#8B5CF6] bg-[#8B5CF6]/20'
          }`}
        >
          <div className="h-8 w-8 rounded-full bg-white/85" />
        </div>
      </div>
    );
  }

  return (
    <div
      className="relative h-48 w-full overflow-hidden rounded-2xl border border-white/10 bg-[#07070c]"
      aria-hidden="true"
      data-testid="assistance-3d-eye"
    >
      <div ref={mountRef} className="absolute inset-0 h-full w-full" />
    </div>
  );
}
