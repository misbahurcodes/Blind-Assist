import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RectAreaLightUniformsLib } from 'three/examples/jsm/lights/RectAreaLightUniformsLib.js';
import { useReducedMotion } from '../hooks/useReducedMotion';

function detectSoftwareWebGL(): boolean {
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const rendererStr = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(rendererStr);
  } catch {
    return true;
  }
}

function createIrisTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const cx = size / 2;
    const cy = size / 2;
    ctx.fillStyle = '#05050a';
    ctx.fillRect(0, 0, size, size);

    const grad = ctx.createRadialGradient(cx, cy, 42, cx, cy, 240);
    grad.addColorStop(0.0, '#020205');
    grad.addColorStop(0.24, '#0c1026');
    grad.addColorStop(0.42, '#22d3ee');
    grad.addColorStop(0.62, '#6d28d9');
    grad.addColorStop(0.84, '#3b1578');
    grad.addColorStop(1.0, '#050508');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Fine radial iris striations
    for (let i = 0; i < 160; i += 1) {
      const angle = (i / 160) * Math.PI * 2;
      const innerR = 64 + (i % 5) * 4;
      const outerR = 195 + (i % 7) * 6;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * innerR, cy + Math.sin(angle) * innerR);
      ctx.lineTo(cx + Math.cos(angle) * outerR, cy + Math.sin(angle) * outerR);
      ctx.strokeStyle =
        i % 3 === 0 ? 'rgba(34, 211, 238, 0.32)' : 'rgba(167, 139, 250, 0.24)';
      ctx.lineWidth = i % 4 === 0 ? 2.1 : 1.1;
      ctx.stroke();
    }

    // Concentric optical calibration rings
    [95, 138, 178].forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.strokeStyle =
        idx === 1 ? 'rgba(34, 211, 238, 0.45)' : 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    });

    // Crisp pupil center
    ctx.beginPath();
    ctx.arc(cx, cy, 58, 0, Math.PI * 2);
    ctx.fillStyle = '#030306';
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    grad.addColorStop(0.0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.3, 'rgba(255,255,255,0.65)');
    grad.addColorStop(0.7, 'rgba(255,255,255,0.12)');
    grad.addColorStop(1.0, 'rgba(255,255,255,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 124);
    grad.addColorStop(0.0, 'rgba(139, 92, 246, 0.35)');
    grad.addColorStop(0.45, 'rgba(34, 211, 238, 0.14)');
    grad.addColorStop(1.0, 'rgba(5, 5, 5, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// Human blink curve: 0 = fully open, 1 = fully closed
// Smooth natural blink cycle (~2.5s) with an occasional double-blink.
function computeHumanBlink(elapsed: number): number {
  const cycleLen = 2.5;
  const cycleIdx = Math.floor(elapsed / cycleLen);
  const t = elapsed % cycleLen;

  const evalSingleBlink = (localT: number): number => {
    if (localT < 0 || localT > 0.48) return 0;
    if (localT < 0.16) {
      // Fast natural close (ease-in quadratic)
      const p = localT / 0.16;
      return p * p;
    }
    if (localT < 0.26) {
      // Brief fully closed pause
      return 1;
    }
    // Slightly slower smooth open (ease-out cubic)
    const p = (localT - 0.26) / 0.22;
    return Math.pow(1 - p, 3);
  };

  let blink = evalSingleBlink(t - 0.55);
  if (cycleIdx % 3 === 1) {
    blink = Math.max(blink, evalSingleBlink(t - 1.18));
  }
  return Math.max(0, Math.min(1, blink));
}

export function GlassHero() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = useReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const [webglUnavailable, setWebglUnavailable] = useState(false);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isSoftwareGl = detectSoftwareWebGL();
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isSoftwareGl,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglUnavailable(true);
      return;
    }

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x050505, 0);

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 520;
    renderer.setSize(width, height, false);
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.fog = new THREE.FogExp2(0x050505, 0.055);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const roomEnv = new RoomEnvironment();
    const envTarget = pmrem.fromScene(roomEnv, 0.04);
    scene.environment = envTarget.texture;
    roomEnv.dispose();
    pmrem.dispose();

    const camera = new THREE.PerspectiveCamera(40, width / height, 0.1, 100);
    const computeCameraZ = (aspect: number) => (aspect < 0.9 ? 9.8 : 8.4);
    camera.position.set(0, 0.08, computeCameraZ(width / height));

    // Three-point + colored rim lighting rig
    const hemi = new THREE.HemisphereLight(0x9be7ff, 0x1e133b, 0.9);
    scene.add(hemi);

    const keyDir = new THREE.DirectionalLight(0xf3f0ff, 1.4);
    keyDir.position.set(4.5, 5.5, 6);
    keyDir.castShadow = !isSoftwareGl;
    if (!isSoftwareGl) {
      keyDir.shadow.mapSize.set(1024, 1024);
      keyDir.shadow.camera.near = 1;
      keyDir.shadow.camera.far = 20;
      keyDir.shadow.bias = -0.0005;
      keyDir.shadow.normalBias = 0.02;
    }
    scene.add(keyDir);

    const violetLight = new THREE.PointLight(0x8b5cf6, 26, 24, 2);
    violetLight.position.set(-4.2, 2.2, 3.8);
    scene.add(violetLight);

    const cyanLight = new THREE.PointLight(0x22d3ee, 24, 24, 2);
    cyanLight.position.set(4.2, -1.6, 3.5);
    scene.add(cyanLight);

    const backRim = new THREE.PointLight(0xa78bfa, 16, 20, 2);
    backRim.position.set(0, 2.5, -5.0);
    scene.add(backRim);

    if (!isSoftwareGl) {
      RectAreaLightUniformsLib.init();
      const softboxLeft = new THREE.RectAreaLight(0x8b5cf6, 4.5, 3.5, 6);
      softboxLeft.position.set(-6, 1, 2);
      softboxLeft.lookAt(0, 0, 0);
      scene.add(softboxLeft);

      const softboxRight = new THREE.RectAreaLight(0x22d3ee, 4.0, 3.5, 6);
      softboxRight.position.set(6, -0.5, 2);
      softboxRight.lookAt(0, 0, 0);
      scene.add(softboxRight);
    }

    // Disposable resource registry
    const geometries: THREE.BufferGeometry[] = [];
    const materials: THREE.Material[] = [];
    const textures: THREE.Texture[] = [];

    const irisTexture = createIrisTexture();
    irisTexture.anisotropy = renderer.capabilities.getMaxAnisotropy();
    textures.push(irisTexture);

    const particleTexture = createSoftParticleTexture();
    textures.push(particleTexture);

    const shadowTexture = createContactShadowTexture();
    textures.push(shadowTexture);

    // Composite hero group: Optical Vision Sphere Assembly
    const heroGroup = new THREE.Group();
    scene.add(heroGroup);

    // 1. Inner obsidian optical core sphere with procedural iris texture
    const irisGeo = new THREE.SphereGeometry(0.92, 36, 36);
    geometries.push(irisGeo);
    const irisMat = new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: irisTexture,
      roughness: 0.14,
      metalness: 0.18,
      clearcoat: 1.0,
      clearcoatRoughness: 0.08,
      emissive: 0x3b1f8c,
      emissiveMap: irisTexture,
      emissiveIntensity: 0.75,
    });
    materials.push(irisMat);
    const irisCore = new THREE.Mesh(irisGeo, irisMat);
    irisCore.rotation.y = -Math.PI / 2;
    heroGroup.add(irisCore);

    // 2. Central glowing acoustic pupil ring (rich electric blue circle)
    const pupilRingGeo = new THREE.TorusGeometry(0.46, 0.036, 16, 48);
    geometries.push(pupilRingGeo);
    const pupilRingMat = new THREE.MeshStandardMaterial({
      color: 0x0ea5e9,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.25,
      roughness: 0.22,
      metalness: 0.45,
    });
    materials.push(pupilRingMat);
    const pupilRing = new THREE.Mesh(pupilRingGeo, pupilRingMat);
    pupilRing.position.z = 0.78;
    heroGroup.add(pupilRing);

    // 2b. Curved human-like upper and lower eyelid shells
    const lidRadius = 0.99;
    const lidMat = new THREE.MeshPhysicalMaterial({
      color: 0x0b0a14,
      roughness: 0.32,
      metalness: 0.48,
      clearcoat: 0.55,
      clearcoatRoughness: 0.22,
      emissive: 0x160f2e,
      emissiveIntensity: 0.42,
      side: THREE.DoubleSide,
    });
    materials.push(lidMat);

    const lidEdgeMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.15,
      roughness: 0.25,
      metalness: 0.6,
    });
    materials.push(lidEdgeMat);

    // Upper eyelid (front hemisphere cap, corners pinned on X axis)
    const upperLidGroup = new THREE.Group();
    const upperLidGeo = new THREE.SphereGeometry(
      lidRadius,
      36,
      18,
      0,
      Math.PI,
      0,
      Math.PI / 2,
    );
    geometries.push(upperLidGeo);
    const upperLidMesh = new THREE.Mesh(upperLidGeo, lidMat);
    upperLidGroup.add(upperLidMesh);

    const lidEdgeGeo = new THREE.TorusGeometry(lidRadius + 0.005, 0.014, 10, 48, Math.PI);
    geometries.push(lidEdgeGeo);
    const upperLidEdge = new THREE.Mesh(lidEdgeGeo, lidEdgeMat);
    // Align half-torus along the front equator (+Z, from -X to +X)
    upperLidEdge.rotation.x = Math.PI / 2;
    upperLidGroup.add(upperLidEdge);
    upperLidGroup.renderOrder = 2;
    heroGroup.add(upperLidGroup);

    // Lower eyelid (front lower hemisphere cap, corners pinned on X axis)
    const lowerLidGroup = new THREE.Group();
    const lowerLidGeo = new THREE.SphereGeometry(
      lidRadius,
      36,
      18,
      0,
      Math.PI,
      Math.PI / 2,
      Math.PI / 2,
    );
    geometries.push(lowerLidGeo);
    const lowerLidMesh = new THREE.Mesh(lowerLidGeo, lidMat);
    lowerLidGroup.add(lowerLidMesh);

    const lowerLidEdge = new THREE.Mesh(lidEdgeGeo, lidEdgeMat);
    lowerLidEdge.rotation.x = Math.PI / 2;
    lowerLidGroup.add(lowerLidEdge);
    lowerLidGroup.renderOrder = 2;
    heroGroup.add(lowerLidGroup);

    // Start eyes naturally wide open
    const lidOpenUpperAngle = -1.14;
    const lidOpenLowerAngle = 1.12;
    upperLidGroup.rotation.x = lidOpenUpperAngle;
    lowerLidGroup.rotation.x = lidOpenLowerAngle;

    // 3. Instanced aperture shutter blades surrounding the iris
    const bladeCount = 12;
    const bladeGeo = new THREE.BoxGeometry(0.42, 0.075, 0.03);
    geometries.push(bladeGeo);
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0x1e1f30,
      roughness: 0.38,
      metalness: 0.88,
    });
    materials.push(bladeMat);
    const blades = new THREE.InstancedMesh(bladeGeo, bladeMat, bladeCount);
    const dummy = new THREE.Object3D();
    for (let i = 0; i < bladeCount; i += 1) {
      const a = (i / bladeCount) * Math.PI * 2;
      const r = 1.18;
      dummy.position.set(Math.cos(a) * r, Math.sin(a) * r, 0.12);
      dummy.rotation.set(0, 0, a + 0.55);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      blades.setMatrixAt(i, dummy.matrix);
    }
    blades.computeBoundingSphere();
    heroGroup.add(blades);

    // 4. Precision equatorial titanium bezel ring
    const bezelGeo = new THREE.TorusGeometry(1.42, 0.048, 20, 72);
    geometries.push(bezelGeo);
    const bezelMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b3d52,
      roughness: 0.22,
      metalness: 0.94,
      clearcoat: 0.6,
    });
    materials.push(bezelMat);
    const bezelRing = new THREE.Mesh(bezelGeo, bezelMat);
    heroGroup.add(bezelRing);

    // 5. Tilted violet anodized gimbal ring
    const gimbalVioletGeo = new THREE.TorusGeometry(2.08, 0.022, 16, 96);
    geometries.push(gimbalVioletGeo);
    const gimbalVioletMat = new THREE.MeshStandardMaterial({
      color: 0x8b5cf6,
      emissive: 0x6d28d9,
      emissiveIntensity: 0.95,
      roughness: 0.28,
      metalness: 0.85,
    });
    materials.push(gimbalVioletMat);
    const gimbalViolet = new THREE.Mesh(gimbalVioletGeo, gimbalVioletMat);
    gimbalViolet.rotation.set(Math.PI * 0.34, Math.PI * 0.16, 0);
    heroGroup.add(gimbalViolet);

    // 6. Outer cyan optical guide ring
    const gimbalCyanGeo = new THREE.TorusGeometry(2.42, 0.014, 16, 96);
    geometries.push(gimbalCyanGeo);
    const gimbalCyanMat = new THREE.MeshStandardMaterial({
      color: 0x22d3ee,
      emissive: 0x06b6d4,
      emissiveIntensity: 1.05,
      roughness: 0.25,
      metalness: 0.78,
    });
    materials.push(gimbalCyanMat);
    const gimbalCyan = new THREE.Mesh(gimbalCyanGeo, gimbalCyanMat);
    gimbalCyan.rotation.set(-Math.PI * 0.26, Math.PI * 0.3, 0.2);
    heroGroup.add(gimbalCyan);

    // 7. Curved internal energy filament tube
    const curvePoints: THREE.Vector3[] = [];
    for (let i = 0; i <= 40; i += 1) {
      const t = (i / 40) * Math.PI * 2;
      const r = 1.56 + Math.sin(t * 3) * 0.14;
      curvePoints.push(
        new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r, Math.cos(t * 2) * 0.32),
      );
    }
    const filamentCurve = new THREE.CatmullRomCurve3(curvePoints, true);
    const filamentGeo = new THREE.TubeGeometry(filamentCurve, 80, 0.016, 8, true);
    geometries.push(filamentGeo);
    const filamentMat = new THREE.MeshStandardMaterial({
      color: 0x67e8f9,
      emissive: 0x22d3ee,
      emissiveIntensity: 1.2,
      roughness: 0.2,
      metalness: 0.4,
    });
    materials.push(filamentMat);
    const filamentMesh = new THREE.Mesh(filamentGeo, filamentMat);
    heroGroup.add(filamentMesh);

    // 8. Outer optical glass dome sphere
    const glassGeo = new THREE.SphereGeometry(1.86, 48, 48);
    geometries.push(glassGeo);
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b2f6e,
      roughness: 0.06,
      metalness: 0.05,
      transmission: isSoftwareGl ? 0 : 0.92,
      transparent: true,
      opacity: isSoftwareGl ? 0.14 : 1.0,
      thickness: 1.4,
      ior: 1.52,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      attenuationColor: new THREE.Color(0x8b5cf6),
      attenuationDistance: 4.5,
      depthWrite: false,
      envMapIntensity: 1.4,
    });
    materials.push(glassMat);
    const glassShell = new THREE.Mesh(glassGeo, glassMat);
    glassShell.renderOrder = 3;
    heroGroup.add(glassShell);

    // 8b. Subtle Fresnel optical rim glow for crisp crystal edge definition
    const fresnelMat = new THREE.ShaderMaterial({
      uniforms: {
        uColorA: { value: new THREE.Color(0x8b5cf6) },
        uColorB: { value: new THREE.Color(0x22d3ee) },
      },
      vertexShader: `
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        void main() {
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          vNormalDir = normalize(normalMatrix * normal);
          vViewDir = normalize(-mvPos.xyz);
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: `
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec3 vNormalDir;
        varying vec3 vViewDir;
        void main() {
          float rim = pow(1.0 - max(dot(vNormalDir, vViewDir), 0.0), 3.1);
          vec3 col = mix(uColorA, uColorB, smoothstep(-0.6, 0.7, vNormalDir.x + vNormalDir.y * 0.4));
          gl_FragColor = vec4(col, rim * 0.65);
        }
      `,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(fresnelMat);
    const fresnelShell = new THREE.Mesh(glassGeo, fresnelMat);
    fresnelShell.renderOrder = 4;
    heroGroup.add(fresnelShell);

    // 9. Soft radial reflection/glow base disc directly underneath
    const shadowPlaneGeo = new THREE.CircleGeometry(2.6, 48);
    geometries.push(shadowPlaneGeo);
    const shadowPlaneMat = new THREE.MeshBasicMaterial({
      map: shadowTexture,
      transparent: true,
      depthWrite: false,
      opacity: 0.65,
    });
    materials.push(shadowPlaneMat);
    const shadowPlane = new THREE.Mesh(shadowPlaneGeo, shadowPlaneMat);
    shadowPlane.rotation.x = -Math.PI / 2;
    shadowPlane.position.y = -2.65;
    scene.add(shadowPlane);

    // 10. Orbiting atmospheric particle halo
    const particleCount = 420;
    const pPositions = new Float32Array(particleCount * 3);
    const pColors = new Float32Array(particleCount * 3);
    const colorViolet = new THREE.Color(0x8b5cf6);
    const colorCyan = new THREE.Color(0x22d3ee);
    const colorWhite = new THREE.Color(0xe2e8f0);
    const tmpColor = new THREE.Color();

    for (let i = 0; i < particleCount; i += 1) {
      const i3 = i * 3;
      const radius = 2.25 + Math.random() * 2.85;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      pPositions[i3] = radius * Math.sin(phi) * Math.cos(theta);
      pPositions[i3 + 1] = radius * Math.cos(phi) * 0.82;
      pPositions[i3 + 2] = radius * Math.sin(phi) * Math.sin(theta);

      const mix = Math.random();
      if (mix < 0.45) tmpColor.copy(colorViolet);
      else if (mix < 0.85) tmpColor.copy(colorCyan);
      else tmpColor.copy(colorWhite);
      pColors[i3] = tmpColor.r;
      pColors[i3 + 1] = tmpColor.g;
      pColors[i3 + 2] = tmpColor.b;
    }

    const particlesGeo = new THREE.BufferGeometry();
    particlesGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    particlesGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    geometries.push(particlesGeo);

    const particlesMat = new THREE.PointsMaterial({
      size: 0.085,
      map: particleTexture,
      vertexColors: true,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    materials.push(particlesMat);
    const particleField = new THREE.Points(particlesGeo, particlesMat);
    scene.add(particleField);

    if (!isSoftwareGl) {
      renderer.compile(scene, camera);
    }

    // Pointer parallax state
    const pointerTarget = { x: 0, y: 0 };
    const pointerCurrent = { x: 0, y: 0 };

    const handlePointerMove = (event: PointerEvent) => {
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      pointerTarget.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      pointerTarget.y = -(((event.clientY - rect.top) / rect.height) * 2 - 1);
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });

    const handleResize = () => {
      const nextW = container.clientWidth || 640;
      const nextH = container.clientHeight || 520;
      camera.aspect = nextW / nextH;
      camera.position.z = computeCameraZ(nextW / nextH);
      camera.updateProjectionMatrix();
      renderer.setSize(nextW, nextH, false);
    };
    window.addEventListener('resize', handleResize);

    const handleContextLost = (e: Event) => {
      e.preventDefault();
      setWebglUnavailable(true);
    };
    const handleContextRestored = () => {
      setWebglUnavailable(false);
    };
    renderer.domElement.addEventListener('webglcontextlost', handleContextLost);
    renderer.domElement.addEventListener('webglcontextrestored', handleContextRestored);

    let frameId = 0;
    let disposed = false;
    const clock = new THREE.Clock();

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync =
        typeof gl.fenceSync === 'function'
          ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
          : null;
      if (typeof gl.flush === 'function') gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (state === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    const animate = () => {
      if (disposed) return;
      const dt = Math.min(clock.getDelta(), 0.1);
      const elapsed = clock.getElapsedTime();

      if (!reducedMotionRef.current) {
        pointerCurrent.x = THREE.MathUtils.damp(pointerCurrent.x, pointerTarget.x, 3.2, dt);
        pointerCurrent.y = THREE.MathUtils.damp(pointerCurrent.y, pointerTarget.y, 3.2, dt);

        // Smooth up-and-down circular orbital motion while keeping the eye facing forward
        const orbitAngle = elapsed * 0.85;
        heroGroup.position.x = Math.cos(orbitAngle) * 0.22;
        heroGroup.position.y = Math.sin(orbitAngle) * 0.30;
        shadowPlane.position.x = heroGroup.position.x * 0.85;

        // Subtle pointer look-at only (no full 360 spin hiding the iris)
        heroGroup.rotation.y = pointerCurrent.x * 0.24;
        heroGroup.rotation.x = Math.sin(orbitAngle) * 0.08 - pointerCurrent.y * 0.18;

        // Outer optical rings rotate continuously in circular motion
        blades.rotation.z = elapsed * 0.18;
        gimbalViolet.rotation.z = elapsed * 0.28;
        gimbalCyan.rotation.z = -elapsed * 0.22;
        filamentMesh.rotation.z = -elapsed * 0.34;
        particleField.rotation.y = elapsed * 0.045;
        particleField.rotation.x = Math.sin(elapsed * 0.15) * 0.08;

        // Human-like blink: upper & lower eyelids sweep shut and open smoothly,
        // and the glowing blue circle closes down and reopens in sync.
        const blink = computeHumanBlink(elapsed);
        upperLidGroup.rotation.x = THREE.MathUtils.lerp(lidOpenUpperAngle, 0.025, blink);
        lowerLidGroup.rotation.x = THREE.MathUtils.lerp(lidOpenLowerAngle, -0.025, blink);

        const scalePulse = 1 + Math.sin(elapsed * 1.4) * 0.03;
        pupilRing.scale.set(
          scalePulse * (1 + blink * 0.08),
          Math.max(0.05, scalePulse * (1 - blink * 0.94)),
          1,
        );
        pupilRingMat.emissiveIntensity = 1.25 * (1 - blink * 0.72);
        irisMat.emissiveIntensity = 0.78 * (1 - blink * 0.58);
      }

      renderer.render(scene, camera);

      if (reducedMotionRef.current) {
        return; // Render a single crisp static frame for reduced motion
      }
      if (isSoftwareGl) {
        afterDraw(animate);
      } else {
        frameId = requestAnimationFrame(animate);
      }
    };

    animate();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      window.clearTimeout(frameId);
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('resize', handleResize);
      renderer.domElement.removeEventListener('webglcontextlost', handleContextLost);
      renderer.domElement.removeEventListener('webglcontextrestored', handleContextRestored);

      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      envTarget.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  return (
    <div
      className="relative w-full h-[380px] sm:h-[460px] lg:h-[560px] select-none"
      aria-hidden="true"
      data-testid="hero-3d-viewport"
    >
      {/* Ambient radial lighting backdrop */}
      <div
        className="pointer-events-none absolute inset-0 rounded-full opacity-55"
        style={{
          background:
            'radial-gradient(circle at 46% 48%, rgba(139, 92, 246, 0.24) 0%, rgba(34, 211, 238, 0.12) 38%, rgba(5, 5, 5, 0) 70%)',
        }}
      />

      {webglUnavailable ? (
        <div className="absolute inset-0 flex items-center justify-center">
          <div className="animate-soft-float relative h-64 w-64 rounded-full border border-white/20 bg-gradient-to-br from-[#8B5CF6]/30 via-[#101018] to-[#22D3EE]/30 p-8 shadow-2xl">
            <div className="flex h-full w-full items-center justify-center rounded-full border border-[#22D3EE]/40 bg-[#050505]">
              <div className="h-20 w-20 rounded-full bg-gradient-to-tr from-[#8B5CF6] to-[#22D3EE] opacity-85" />
            </div>
          </div>
        </div>
      ) : (
        <div ref={mountRef} className="absolute inset-0 h-full w-full" />
      )}
    </div>
  );
}
