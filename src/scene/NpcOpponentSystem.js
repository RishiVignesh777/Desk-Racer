import * as THREE from 'three';

/**
 * NpcOpponentSystem
 * Manages 3 distinct AI-controlled racing opponents (Viper, Blaze, Shadow)
 * with individual liveries, high-poly 3D models, right-handed banked 3D spline
 * poses, realistic suspension/roll/pitch/drift dynamics, 4-wheel contact shadows,
 * exhaust boost plumes, brake-light flares, competitive overtaking AI, drafting,
 * and real-time race standings.
 */

export const NPC_RACERS = [
  {
    id: 'npc_viper',
    name: 'VIPER',
    number: '7',
    colorName: 'NEON LIME',
    colorHex: 0x00e85c,
    accentHex: 0x262d38,
    glowHex: 0x22ff77,
    suitHex: 0x152618,
    helmetHex: 0x00ff66,
    stripeHex: 0xf4f7fb,
    rimHex: 0xf0be3c, // Racing gold rims
    topSpeedMult: 1.04,
    accelMult: 1.04,
    corneringSkill: 0.96,
    aggression: 0.94,
    preferredLane: -0.0030, // Hugs inside apex lines
    gridRow: 1,
    gridCol: -1, // Front-Left
  },
  {
    id: 'npc_blaze',
    name: 'BLAZE',
    number: '23',
    colorName: 'SUNSET ORANGE',
    colorHex: 0xff5200,
    accentHex: 0x2e2420,
    glowHex: 0xff8400,
    suitHex: 0x2e1810,
    helmetHex: 0xff941a,
    stripeHex: 0xfff3d1,
    rimHex: 0xdce4f0, // Polished chrome rims
    topSpeedMult: 1.06,
    accelMult: 0.98,
    corneringSkill: 0.90,
    aggression: 0.88,
    preferredLane: 0.0025, // Sweeps high-speed outside-in arcs
    gridRow: 2,
    gridCol: -1, // Mid-Left
  },
  {
    id: 'npc_shadow',
    name: 'SHADOW',
    number: '99',
    colorName: 'COBALT PURPLE',
    colorHex: 0x3b4cff,
    accentHex: 0x27233a,
    glowHex: 0x7b5cff,
    suitHex: 0x161830,
    helmetHex: 0x8b46ff,
    stripeHex: 0xede6ff,
    rimHex: 0xb8c4d8, // Anodized titanium-silver rims
    topSpeedMult: 1.02,
    accelMult: 1.06,
    corneringSkill: 0.95,
    aggression: 0.90,
    preferredLane: 0.0000, // Tactical center lane & late braking
    gridRow: 2,
    gridCol: 1, // Mid-Right
  },
];

function attachReadabilityRimShader(mat, cacheKey, minFloorStrength, topFillStrength, rimStrength) {
  mat.customProgramCacheKey = () => cacheKey;
  mat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      `
      vec3 kViewDir = normalize( vViewPosition );
      float kNdotV = clamp( abs( dot( normal, kViewDir ) ), 0.0, 1.0 );
      float kGrazing = pow( 1.0 - kNdotV, 2.15 );
      float kTopFill = clamp( normal.y * 0.65 + normal.z * 0.35, 0.0, 1.0 );
      vec3 minFloorRgb = diffuseColor.rgb * (${minFloorStrength.toFixed(3)} + ${topFillStrength.toFixed(3)} * kTopFill);
      vec3 rimHighlightRgb = mix(diffuseColor.rgb, vec3(1.0, 0.97, 0.92), 0.48) * (kGrazing * ${rimStrength.toFixed(3)});
      gl_FragColor.rgb = max(gl_FragColor.rgb, minFloorRgb) + rimHighlightRgb * (0.45 + 0.55 * kTopFill);
      #include <dithering_fragment>
      `
    );
  };
}

function createExhaustFlameMaterial(pipePhase) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0.0 },
      uIntensity: { value: 1.0 },
      uPhase: { value: pipePhase },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    toneMapped: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPhase;
      varying float vPlumeU;
      varying float vRadialR;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        float u = clamp(-position.z / 0.0052, 0.0, 1.0);
        vPlumeU = u;
        vRadialR = clamp(length(position.xy) / 0.00078, 0.0, 1.0);
        vLocalPos = position;

        float flutter = u * u * 0.00022;
        vec3 displaced = position;
        displaced.x += sin(u * 18.0 - uTime * 48.0 + uPhase) * flutter;
        displaced.y += cos(u * 15.0 - uTime * 42.0 + uPhase * 1.7) * flutter * 0.85;

        vec4 mvPos = modelViewMatrix * vec4(displaced, 1.0);
        vViewPos = -mvPos.xyz;
        vViewNormal = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uIntensity;
      uniform float uPhase;
      varying float vPlumeU;
      varying float vRadialR;
      varying vec3 vLocalPos;
      varying vec3 vViewNormal;
      varying vec3 vViewPos;
      void main() {
        float u = clamp(vPlumeU, 0.0, 1.0);
        vec3 viewDir = normalize(vViewPos);
        float ndotv = abs(dot(normalize(vViewNormal), viewDir));
        float viewWeight = 0.58 + 0.42 * sqrt(clamp(ndotv, 0.0, 1.0));
        float radialCore = exp(-vRadialR * vRadialR * (2.1 + u * 2.4));
        float radialMask = radialCore * viewWeight;

        float angle = atan(vLocalPos.y, vLocalPos.x);
        float turb1 = sin(u * 22.0 - uTime * 56.0 + angle * 2.0 + uPhase);
        float turb2 = cos(u * 35.0 - uTime * 74.0 - angle * 3.0 + uPhase * 1.3);
        float turbulence = 0.82 + 0.18 * (turb1 * 0.6 + turb2 * 0.4);

        float machWave = max(0.0, cos(u * 15.5 - uTime * 34.0 + uPhase * 0.5));
        float machDiamond = pow(machWave, 3.2) * smoothstep(0.85, 0.04, u) * exp(-vRadialR * vRadialR * 3.6);

        float tipCut = clamp(1.0 - u + (turb1 * 0.11 + turb2 * 0.07) * u, 0.0, 1.0);
        float axialEnv = (0.35 + 0.65 * smoothstep(0.0, 0.08, u)) * pow(tipCut, 1.45);

        vec3 butaneBlue = vec3(0.32, 0.76, 1.35);
        vec3 whiteHot = vec3(1.55, 1.38, 0.96);
        vec3 goldenAmber = vec3(1.45, 0.68, 0.12);
        vec3 fieryCrimson = vec3(1.25, 0.22, 0.02);

        vec3 baseCol = mix(butaneBlue, goldenAmber, smoothstep(0.04, 0.34, u));
        baseCol = mix(baseCol, fieryCrimson, smoothstep(0.38, 0.86, u));
        float coreHotness = clamp(radialCore * (1.0 - u * 0.52) + machDiamond * 0.90, 0.0, 1.0);
        vec3 flameRgb = mix(baseCol, whiteHot, pow(coreHotness, 1.35));

        float alpha = clamp(axialEnv * radialMask * turbulence * uIntensity * 1.45, 0.0, 1.0);
        if (alpha < 0.01) discard;
        gl_FragColor = vec4(flameRgb * alpha * 1.35, alpha);
      }
    `,
  });
}

export function createNpcOpponentSystem({ scene, splineData, startFinishArc }) {
  const totalLength = splineData.total_length_m || 3.8371;
  const samples = splineData.samples;
  const N = samples.length;

  const opponentsRoot = new THREE.Group();
  opponentsRoot.name = 'NpcOpponentsRoot';
  scene.add(opponentsRoot);

  // Re-usable scratch vectors & matrices for zero-GC 60FPS simulation
  const _tangent = new THREE.Vector3();
  const _normal = new THREE.Vector3();
  const _right = new THREE.Vector3();
  const _left = new THREE.Vector3();
  const _pos = new THREE.Vector3();
  const _rotMat = new THREE.Matrix4();
  const _baseQuat = new THREE.Quaternion();
  const _yawQuat = new THREE.Quaternion();

  // Shared multi-layered 4-wheel + under-chassis contact shadow texture (matches MicroKartBuilder)
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = 256;
  shadowCanvas.height = 256;
  const sCtx = shadowCanvas.getContext('2d');
  sCtx.clearRect(0, 0, 256, 256);

  // 1. Wide ambient-occlusion penumbra across the entire kart footprint
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.86, 1.08);
  const penumbraGrad = sCtx.createRadialGradient(0, 0, 14, 0, 0, 112);
  penumbraGrad.addColorStop(0.0, 'rgba(2, 2, 5, 0.92)');
  penumbraGrad.addColorStop(0.48, 'rgba(3, 3, 7, 0.76)');
  penumbraGrad.addColorStop(0.76, 'rgba(5, 5, 10, 0.34)');
  penumbraGrad.addColorStop(1.0, 'rgba(6, 6, 12, 0.0)');
  sCtx.fillStyle = penumbraGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 112, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // 2. Deep under-chassis floorpan, nose splitter & rear diffuser umbra core
  sCtx.save();
  sCtx.translate(128, 128);
  sCtx.scale(0.58, 0.92);
  const coreGrad = sCtx.createRadialGradient(0, 0, 10, 0, 0, 96);
  coreGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.96)');
  coreGrad.addColorStop(0.62, 'rgba(2, 2, 5, 0.88)');
  coreGrad.addColorStop(0.88, 'rgba(4, 4, 8, 0.38)');
  coreGrad.addColorStop(1.0, 'rgba(4, 4, 8, 0.0)');
  sCtx.fillStyle = coreGrad;
  sCtx.beginPath();
  sCtx.arc(0, 0, 96, 0, Math.PI * 2);
  sCtx.fill();
  sCtx.restore();

  // 3. Four dark elliptical wheel-contact shadow blobs at (±0.28, ±0.22/0.23) in UV space
  for (const [wx, wz] of [
    [-0.28, -0.22],
    [+0.28, -0.22],
    [-0.28, +0.23],
    [+0.28, +0.23],
  ]) {
    const cx = 128 + wx * 256;
    const cy = 128 + wz * 256;
    sCtx.save();
    sCtx.translate(cx, cy);
    sCtx.scale(0.82, 1.28);
    const wGrad = sCtx.createRadialGradient(0, 0, 4, 0, 0, 34);
    wGrad.addColorStop(0.0, 'rgba(1, 1, 3, 0.95)');
    wGrad.addColorStop(0.55, 'rgba(2, 2, 5, 0.72)');
    wGrad.addColorStop(1.0, 'rgba(4, 4, 8, 0.0)');
    sCtx.fillStyle = wGrad;
    sCtx.beginPath();
    sCtx.arc(0, 0, 34, 0, Math.PI * 2);
    sCtx.fill();
    sCtx.restore();
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);

  // Shared exhaust flame geometry across NPCs
  const outerConeGeo = new THREE.CylinderGeometry(0.00072, 0.00022, 0.0052, 14, 6, true);
  outerConeGeo.rotateX(Math.PI / 2);
  outerConeGeo.translate(0, 0, -0.0026);
  const innerCoreGeo = new THREE.CylinderGeometry(0.00046, 0.00012, 0.0040, 12, 4, true);
  innerCoreGeo.rotateX(Math.PI / 2);
  innerCoreGeo.translate(0, 0, -0.0020);
  const nozzleDiscGeo = new THREE.CircleGeometry(0.00074, 14);
  nozzleDiscGeo.rotateY(Math.PI);
  nozzleDiscGeo.translate(0, 0, -0.00025);

  function sampleTrackAtS(s) {
    const sNorm = ((s % totalLength) + totalLength) % totalLength;
    let low = 0;
    let high = N - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      if (samples[mid].arc_length_m < sNorm) low = mid + 1;
      else high = mid - 1;
    }
    const idx0 = (low - 1 + N) % N;
    const idx1 = low % N;
    const s0 = samples[idx0];
    const s1 = samples[idx1];
    let ds = s1.arc_length_m - s0.arc_length_m;
    if (ds < 0) ds += totalLength;
    let t = ds > 1e-5 ? (sNorm - s0.arc_length_m) / ds : 0.0;
    if (t < 0) t += totalLength / ds;
    t = THREE.MathUtils.clamp(t, 0.0, 1.0);

    const p0 = s0.position;
    const p1 = s1.position;
    _pos.set(
      p0[0] + (p1[0] - p0[0]) * t,
      p0[1] + (p1[1] - p0[1]) * t,
      p0[2] + (p1[2] - p0[2]) * t
    );

    const t0 = s0.tangent;
    const t1 = s1.tangent;
    _tangent.set(
      t0[0] + (t1[0] - t0[0]) * t,
      t0[1] + (t1[1] - t0[1]) * t,
      t0[2] + (t1[2] - t0[2]) * t
    ).normalize();

    const n0 = s0.normal;
    const n1 = s1.normal;
    _normal.set(
      n0[0] + (n1[0] - n0[0]) * t,
      n0[1] + (n1[1] - n0[1]) * t,
      n0[2] + (n1[2] - n0[2]) * t
    ).normalize();

    _right.crossVectors(_tangent, _normal).normalize();
    _normal.crossVectors(_right, _tangent).normalize();

    const curvature = THREE.MathUtils.lerp(s0.signed_curvature || 0, s1.signed_curvature || 0, t);
    const slope = THREE.MathUtils.lerp(s0.slope || 0, s1.slope || 0, t);

    return {
      position: _pos,
      tangent: _tangent,
      normal: _normal,
      right: _right,
      curvature,
      slope,
      sector: s0.sector,
    };
  }

  // ---------------------------------------------------------------------------
  // BUILD 3D KARTS FOR EACH NPC
  // ---------------------------------------------------------------------------
  const opponents = NPC_RACERS.map((profile, index) => {
    const root = new THREE.Group();
    root.name = `NpcKart_${profile.name}`;
    root.scale.setScalar(0.38);
    opponentsRoot.add(root);

    const chassis = new THREE.Group();
    chassis.name = `NpcChassis_${profile.name}`;
    root.add(chassis);

    // Livery PBR materials with readability rim shaders matching player kart
    const bodyMat = new THREE.MeshStandardMaterial({
      color: profile.colorHex,
      roughness: 0.20,
      metalness: 0.46,
      envMapIntensity: 1.32,
      emissive: profile.glowHex,
      emissiveIntensity: 0.06,
    });
    attachReadabilityRimShader(bodyMat, `npc_body_rim_${profile.id}`, 0.28, 0.34, 0.26);

    const stripeMat = new THREE.MeshStandardMaterial({
      color: profile.stripeHex,
      roughness: 0.20,
      metalness: 0.10,
      envMapIntensity: 0.95,
      emissive: 0x181c24,
      emissiveIntensity: 0.10,
    });
    attachReadabilityRimShader(stripeMat, `npc_stripe_rim_${profile.id}`, 0.22, 0.28, 0.18);

    const carbonMat = new THREE.MeshStandardMaterial({
      color: profile.accentHex,
      roughness: 0.28,
      metalness: 0.56,
      envMapIntensity: 1.25,
    });
    attachReadabilityRimShader(carbonMat, `npc_carbon_rim_${profile.id}`, 0.26, 0.34, 0.28);

    const rimMat = new THREE.MeshStandardMaterial({
      color: profile.rimHex,
      roughness: 0.22,
      metalness: 0.84,
      envMapIntensity: 1.15,
    });
    attachReadabilityRimShader(rimMat, `npc_rim_rim_${profile.id}`, 0.22, 0.28, 0.24);

    const suitMat = new THREE.MeshStandardMaterial({
      color: profile.suitHex,
      roughness: 0.48,
      metalness: 0.12,
      envMapIntensity: 0.85,
    });
    attachReadabilityRimShader(suitMat, `npc_suit_rim_${profile.id}`, 0.20, 0.24, 0.16);

    const tireMat = new THREE.MeshStandardMaterial({
      color: 0x16191e,
      roughness: 0.72,
      metalness: 0.06,
      envMapIntensity: 0.65,
    });
    attachReadabilityRimShader(tireMat, `npc_tire_rim_${profile.id}`, 0.14, 0.18, 0.14);

    const helmetMat = new THREE.MeshStandardMaterial({
      color: profile.helmetHex,
      roughness: 0.18,
      metalness: 0.25,
      envMapIntensity: 1.05,
    });
    attachReadabilityRimShader(helmetMat, `npc_helmet_rim_${profile.id}`, 0.22, 0.28, 0.20);

    const visorMat = new THREE.MeshStandardMaterial({
      color: 0x050608,
      roughness: 0.12,
      metalness: 0.10,
      envMapIntensity: 0.22,
    });

    const headlightMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff4d8,
      emissiveIntensity: 2.2,
      roughness: 0.08,
    });

    const taillightMat = new THREE.MeshStandardMaterial({
      color: 0xff0014,
      emissive: 0xff0020,
      emissiveIntensity: 1.4,
      roughness: 0.08,
      toneMapped: false,
    });

    // Multi-layered 4-wheel + chassis contact shadow anchored to `root` (stays planted on track while chassis rolls/hops!)
    const shadowQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(0.0175, 0.0240),
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        opacity: 0.94,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
      })
    );
    shadowQuad.rotation.x = -Math.PI / 2;
    shadowQuad.position.set(0, 0.00072, -0.0002);
    shadowQuad.castShadow = false;
    shadowQuad.receiveShadow = false;
    root.add(shadowQuad);

    // Procedural parts tracking (used before GLB attaches or as fallback)
    const proceduralParts = [];
    const wheelMeshes = [];
    const frontPivots = [];

    // Floor pan
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(0.0082, 0.0009, 0.0155), carbonMat);
    floorPan.position.set(0, 0.0014, 0);
    chassis.add(floorPan);
    proceduralParts.push(floorPan);

    // Sloped front nose cone
    const noseCone = new THREE.Mesh(new THREE.BoxGeometry(0.0086, 0.0021, 0.0046), bodyMat);
    noseCone.position.set(0, 0.0023, 0.0068);
    noseCone.rotation.x = 0.22;
    chassis.add(noseCone);
    proceduralParts.push(noseCone);

    // Nose central stripe / number plate
    const noseStripe = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0004, 0.0030), stripeMat);
    noseStripe.position.set(0, 0.0033, 0.0066);
    noseStripe.rotation.x = 0.22;
    chassis.add(noseStripe);
    proceduralParts.push(noseStripe);

    // Side pods
    const podL = new THREE.Mesh(new THREE.BoxGeometry(0.0024, 0.0024, 0.0076), bodyMat);
    podL.position.set(-0.0044, 0.0024, -0.0004);
    const podR = podL.clone();
    podR.position.x = 0.0044;
    chassis.add(podL, podR);
    proceduralParts.push(podL, podR);

    // Rear wing
    const rearWing = new THREE.Mesh(new THREE.BoxGeometry(0.0108, 0.0007, 0.0026), carbonMat);
    rearWing.position.set(0, 0.0066, -0.0078);
    rearWing.rotation.x = -0.18;
    const wingStripe = new THREE.Mesh(new THREE.BoxGeometry(0.0109, 0.00075, 0.0007), stripeMat);
    wingStripe.position.set(0, 0.0068, -0.0085);
    wingStripe.rotation.x = -0.18;
    chassis.add(rearWing, wingStripe);
    proceduralParts.push(rearWing, wingStripe);

    // Driver seat, torso, helmet & visor
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.0042, 0.0040, 0.0036), carbonMat);
    seat.position.set(0, 0.0034, -0.0015);
    seat.rotation.x = -0.22;
    const torso = new THREE.Mesh(new THREE.BoxGeometry(0.0036, 0.0036, 0.0026), suitMat);
    torso.position.set(0, 0.0046, -0.0008);
    torso.rotation.x = 0.14;
    const driverHead = new THREE.Group();
    driverHead.position.set(0, 0.0076, -0.0004);
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.00215, 16, 14), helmetMat);
    helmet.scale.set(0.95, 1.0, 1.08);
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.0025, 0.0011, 0.0014), visorMat);
    visor.position.set(0, 0.0001, 0.0015);
    driverHead.add(helmet, visor);
    chassis.add(seat, torso, driverHead);
    proceduralParts.push(seat, torso, driverHead);

    // Twin chrome exhaust pipes & animated boost flame plumes (kept visible with GLB!)
    const flameCones = [];
    for (let i = 0; i < 2; i++) {
      const ex = i === 0 ? -0.00108 : 0.00108;
      const pipe = new THREE.Mesh(
        new THREE.CylinderGeometry(0.00056, 0.00062, 0.0032, 12),
        rimMat
      );
      pipe.rotation.x = Math.PI / 2 + 0.12;
      pipe.position.set(ex, 0.00215, -0.0076);
      chassis.add(pipe);
      proceduralParts.push(pipe);

      const plumeGroup = new THREE.Group();
      plumeGroup.position.set(ex, 0.00208, -0.00895);
      plumeGroup.rotation.x = 0.18;
      plumeGroup.visible = false;

      const jetMat = createExhaustFlameMaterial(i * 2.15 + index * 1.1);
      for (const geo of [outerConeGeo, innerCoreGeo, nozzleDiscGeo]) {
        const m = new THREE.Mesh(geo, jetMat);
        m.frustumCulled = false;
        plumeGroup.add(m);
      }
      plumeGroup.userData.jetMat = jetMat;
      plumeGroup.userData.pipeIndex = i;
      chassis.add(plumeGroup);
      flameCones.push(plumeGroup);
    }

    // Wheels
    function createWheel(isRear = false) {
      const wRadius = isRear ? 0.00215 : 0.00185;
      const wWidth = isRear ? 0.0022 : 0.0017;
      const g = new THREE.Group();
      const tGeo = new THREE.CylinderGeometry(wRadius, wRadius, wWidth, 16);
      tGeo.rotateZ(Math.PI / 2);
      const rGeo = new THREE.CylinderGeometry(wRadius * 0.62, wRadius * 0.62, wWidth * 1.04, 12);
      rGeo.rotateZ(Math.PI / 2);
      const t = new THREE.Mesh(tGeo, tireMat);
      const r = new THREE.Mesh(rGeo, rimMat);
      g.add(t, r);
      return g;
    }

    // Front Left Pivot & Wheel
    const flPivot = new THREE.Group();
    flPivot.position.set(-0.0056, 0.00185, 0.0054);
    const flW = createWheel(false);
    flPivot.add(flW);
    chassis.add(flPivot);
    frontPivots.push(flPivot);
    wheelMeshes.push(flW);
    proceduralParts.push(flPivot);

    // Front Right Pivot & Wheel
    const frPivot = new THREE.Group();
    frPivot.position.set(0.0056, 0.00185, 0.0054);
    const frW = createWheel(false);
    frPivot.add(frW);
    chassis.add(frPivot);
    frontPivots.push(frPivot);
    wheelMeshes.push(frW);
    proceduralParts.push(frPivot);

    // Rear Left Wheel
    const rlW = createWheel(true);
    rlW.position.set(-0.0059, 0.00215, -0.0054);
    chassis.add(rlW);
    wheelMeshes.push(rlW);
    proceduralParts.push(rlW);

    // Rear Right Wheel
    const rrW = createWheel(true);
    rrW.position.set(0.0059, 0.00215, -0.0054);
    chassis.add(rrW);
    wheelMeshes.push(rrW);
    proceduralParts.push(rrW);

    // Headlights
    const hlL = new THREE.Mesh(new THREE.SphereGeometry(0.00075, 8, 8), headlightMat);
    hlL.position.set(-0.0032, 0.0027, 0.0092);
    const hlR = hlL.clone();
    hlR.position.x = 0.0032;
    chassis.add(hlL, hlR);
    proceduralParts.push(hlL, hlR);

    // Taillight
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.0035, 0.0008, 0.0006), taillightMat);
    tl.position.set(0, 0.0028, -0.0090);
    chassis.add(tl);
    proceduralParts.push(tl);

    // Staggered grid starting position
    let gridOffsetS = 0.0;
    let gridLateral = 0.0;
    if (index === 0) {
      gridOffsetS = -0.016; // Viper P1 Pole
      gridLateral = -0.0035;
    } else if (index === 1) {
      gridOffsetS = -0.034; // Blaze P3
      gridLateral = -0.0035;
    } else {
      gridOffsetS = -0.043; // Shadow P4
      gridLateral = 0.0035;
    }

    const initS = (startFinishArc + gridOffsetS + totalLength) % totalLength;

    return {
      profile,
      root,
      chassis,
      shadowQuad,
      driverHead,
      flameCones,
      wheelMeshes,
      frontPivots,
      proceduralParts,
      materials: {
        body: bodyMat,
        stripe: stripeMat,
        carbon: carbonMat,
        rim: rimMat,
        suit: suitMat,
        tire: tireMat,
        helmet: helmetMat,
        visor: visorMat,
        headlight: headlightMat,
        taillight: taillightMat,
      },
      // Live Physics & AI State
      s: initS,
      initS,
      lateralOffset: gridLateral,
      initLateral: gridLateral,
      targetLateral: gridLateral,
      lateralVel: 0.0,
      speed: 0.0,
      headingYaw: 0.0,
      steerAngle: 0.0,
      steerSmooth: 0.0,
      boostActive: 0.0,
      boostCharge: 0.25,
      isDrifting: false,
      isBraking: false,
      driftAngle: 0.0,
      bodyRoll: 0.0,
      bodyPitch: 0.0,
      curbRumble: 0.0,
      isDrafting: false,
      lapCount: 1,
      currentLapTime: 0.0,
      totalRaceTime: 0.0,
      lapTimes: [],
      finished: false,
      finishTotalTime: null,
      launchBoostGiven: false,
      position: new THREE.Vector3(),
      quaternion: new THREE.Quaternion(),
      tangent: new THREE.Vector3(),
      normal: new THREE.Vector3(),
      right: new THREE.Vector3(),
    };
  });

  // Attach high-poly GLB Kart clone when available
  function attachGlbKart(glbScene) {
    if (!glbScene) return;

    function resolveNpcMaterial(mat, nodeName, opp) {
      if (!mat) return mat;
      const mName = (mat.name || '').toLowerCase();
      const nName = (nodeName || '').toLowerCase();

      if (mName.includes('visor') || nName.includes('visor')) {
        return opp.materials.visor;
      }
      if (mName.includes('headlight') || nName.includes('headlight')) {
        return opp.materials.headlight;
      }
      if (mName.includes('rainlight') || mName.includes('taillight') || nName.includes('tail')) {
        return opp.materials.taillight;
      }
      if (mName.includes('tire') || mName.includes('rubber')) {
        return opp.materials.tire;
      }
      if (mName.includes('helmet')) {
        return opp.materials.helmet;
      }
      if (mName.includes('suit')) {
        return opp.materials.suit;
      }
      if (mName.includes('white') || mName.includes('stripe')) {
        return opp.materials.stripe;
      }
      if (mName.includes('red') || mName.includes('crimson') || mName.includes('body')) {
        return opp.materials.body;
      }
      if (mName.includes('gold') || mName.includes('rim') || mName.includes('chrome')) {
        return opp.materials.rim;
      }
      if (mName.includes('carbon') || mName.includes('frame') || mName.includes('gunmetal')) {
        return opp.materials.carbon;
      }
      return opp.materials.carbon;
    }

    for (const opp of opponents) {
      // Hide procedural fallback parts (exhaust flames & contact shadow remain active)
      for (const p of opp.proceduralParts) {
        if (p) p.visible = false;
      }

      const cloned = glbScene.clone(true);
      cloned.name = `NpcGlb_${opp.profile.name}`;
      cloned.position.set(0, 0, 0);
      cloned.rotation.set(0, 0, 0);

      const newWheels = [];
      const rawFrontWheels = [];

      cloned.traverse((child) => {
        if (child.isMesh) {
          // Disable directional shadow-map self-shadowing on 5mm mesh to avoid texel acne;
          // 4-wheel contact shadowQuad renders crisp ground contact occlusion instead.
          child.castShadow = false;
          child.receiveShadow = false;
          if (child.geometry && !child.geometry.attributes.normal) {
            child.geometry.computeVertexNormals();
          }

          if (Array.isArray(child.material)) {
            child.material = child.material.map((m) => resolveNpcMaterial(m, child.name, opp));
          } else {
            child.material = resolveNpcMaterial(child.material, child.name, opp);
          }
        }

        if (child.name === 'Wheel_FL' || child.name === 'Wheel_FR') {
          rawFrontWheels.push(child);
          newWheels.push(child);
        } else if (child.name === 'Wheel_RL' || child.name === 'Wheel_RR') {
          newWheels.push(child);
        }
      });

      // Wrap each front GLB wheel in a clean Y-axis steer pivot so steering (Y)
      // and rolling spin (X) never wobble on shared Euler axes
      const newFrontPivots = [];
      for (const fw of rawFrontWheels) {
        if (fw.parent) {
          const steerPivot = new THREE.Group();
          steerPivot.name = `${fw.name}_SteerPivot`;
          steerPivot.position.copy(fw.position);
          fw.parent.add(steerPivot);
          fw.position.set(0, 0, 0);
          steerPivot.add(fw);
          newFrontPivots.push(steerPivot);
        } else {
          newFrontPivots.push(fw);
        }
      }

      opp.chassis.add(cloned);
      if (newWheels.length > 0) opp.wheelMeshes = newWheels;
      if (newFrontPivots.length > 0) opp.frontPivots = newFrontPivots;
    }
  }

  // ---------------------------------------------------------------------------
  // RESET / RESTART GRID
  // ---------------------------------------------------------------------------
  function resetToGrid() {
    for (const opp of opponents) {
      opp.s = opp.initS;
      opp.lateralOffset = opp.initLateral;
      opp.targetLateral = opp.initLateral;
      opp.lateralVel = 0.0;
      opp.speed = 0.0;
      opp.headingYaw = 0.0;
      opp.steerAngle = 0.0;
      opp.steerSmooth = 0.0;
      opp.boostActive = 0.0;
      opp.boostCharge = 0.25;
      opp.isDrifting = false;
      opp.isBraking = false;
      opp.driftAngle = 0.0;
      opp.bodyRoll = 0.0;
      opp.bodyPitch = 0.0;
      opp.curbRumble = 0.0;
      opp.isDrafting = false;
      opp.lapCount = 1;
      opp.currentLapTime = 0.0;
      opp.totalRaceTime = 0.0;
      opp.lapTimes = [];
      opp.finished = false;
      opp.finishTotalTime = null;
      opp.launchBoostGiven = false;

      opp.chassis.position.set(0, 0, 0);
      opp.chassis.rotation.set(0, 0, 0);
      for (const plume of opp.flameCones) {
        plume.visible = false;
      }
      opp.materials.taillight.emissiveIntensity = 1.4;

      // Update 3D pose on the starting grid
      syncOpponentPose(opp);
    }
  }

  function syncOpponentPose(opp) {
    const frame = sampleTrackAtS(opp.s);
    opp.tangent.copy(frame.tangent);
    opp.normal.copy(frame.normal);
    opp.right.copy(frame.right);

    // Subtle curb rumble height ripple when cutting across FIA red/white curbs
    const rumbleLift =
      opp.curbRumble > 0
        ? Math.abs(Math.sin(opp.s * 620.0)) * 0.00024 * opp.curbRumble
        : 0.0;

    // Grounded 3D track clearance matching Player Kart (0.3mm normal offset)
    opp.position
      .copy(frame.position)
      .addScaledVector(frame.right, opp.lateralOffset)
      .addScaledVector(frame.normal, 0.0003 + rumbleLift);

    // True Right-Handed orthonormal basis: +X = left = normal x tangent, +Y = normal, +Z = tangent (det = +1)
    _left.crossVectors(frame.normal, frame.tangent).normalize();
    _rotMat.makeBasis(_left, frame.normal, frame.tangent);
    _baseQuat.setFromRotationMatrix(_rotMat);
    _yawQuat.setFromAxisAngle(frame.normal, opp.headingYaw);
    // Pre-multiply world-normal yaw onto track basis (identical to KartPhysicsController)
    opp.quaternion.multiplyQuaternions(_yawQuat, _baseQuat);

    opp.root.position.copy(opp.position);
    opp.root.quaternion.copy(opp.quaternion);
  }

  // Initial grid alignment
  resetToGrid();

  // ---------------------------------------------------------------------------
  // 60FPS SIMULATION STEP
  // ---------------------------------------------------------------------------
  function update(dt, playerSt, isCountdownLocked, isRaceClockActive) {
    const clampedDt = Math.min(dt, 0.05);
    const nowSec = performance.now() * 0.001;

    // Collect all 4 racers' live positions for competitive overtaking / drafting
    const allRacers = [
      {
        id: 'player',
        isPlayer: true,
        s: playerSt.s,
        lateralOffset: playerSt.lateralOffset,
        speed: playerSt.speed,
        position: playerSt.position,
        lapCount: playerSt.lapCount || 1,
        finished: playerSt.raceFinished || false,
      },
      ...opponents.map((o) => ({
        id: o.profile.id,
        isPlayer: false,
        opp: o,
        s: o.s,
        lateralOffset: o.lateralOffset,
        speed: o.speed,
        position: o.position,
        lapCount: o.lapCount,
        finished: o.finished,
      })),
    ];

    // Simulate each AI opponent
    for (let idx = 0; idx < opponents.length; idx++) {
      const opp = opponents[idx];

      if (isCountdownLocked) {
        // Idling on the starting grid
        opp.speed = 0.0;
        opp.isDrifting = false;
        opp.isBraking = false;
        opp.headingYaw = THREE.MathUtils.lerp(opp.headingYaw, 0.0, 0.2);
        opp.driftAngle = THREE.MathUtils.lerp(opp.driftAngle, 0.0, 0.2);
        opp.bodyRoll = THREE.MathUtils.lerp(opp.bodyRoll, 0.0, 0.2);
        opp.bodyPitch = THREE.MathUtils.lerp(opp.bodyPitch, 0.0, 0.2);
        // Subtle idle engine vibration
        opp.chassis.position.y = Math.sin(nowSec * 48.0 + opp.s * 10.0) * 0.00014;
        opp.chassis.rotation.set(opp.bodyPitch, opp.driftAngle, opp.bodyRoll);
        for (const plume of opp.flameCones) {
          plume.visible = false;
        }
        opp.materials.taillight.emissiveIntensity = 1.4;
        syncOpponentPose(opp);
        continue;
      }

      // F1 Grid Launch surge upon lights out!
      if (isRaceClockActive && !opp.launchBoostGiven) {
        opp.launchBoostGiven = true;
        opp.boostActive = 0.85 * opp.profile.accelMult;
        opp.speed = 0.08;
      }

      const frame = sampleTrackAtS(opp.s);

      // Track race times
      if (isRaceClockActive && !opp.finished) {
        opp.currentLapTime += clampedDt;
        opp.totalRaceTime += clampedDt;
      }

      // Base top speeds (calibrated to match player: cruise ~0.202 m/s, boost ~0.285 m/s)
      const baseCruiseSpeed = 0.202 * opp.profile.topSpeedMult;
      const baseBoostSpeed = 0.285 * opp.profile.topSpeedMult;
      const baseAccel = 0.220 * opp.profile.accelMult;

      // Check upcoming track curvature (Cat Helix, Lamp Corkscrew, etc.) for dynamic braking
      const lookAheadS = (opp.s + 0.12) % totalLength;
      const lookAheadFrame = sampleTrackAtS(lookAheadS);
      const absCurvature = Math.abs(lookAheadFrame.curvature);
      const isTightCorner = absCurvature > 0.45;

      let targetSpeed = baseCruiseSpeed;

      // Cornering speed governor
      if (isTightCorner) {
        const cornerFactor = THREE.MathUtils.clamp(
          1.0 - absCurvature * 0.28 * (2.0 - opp.profile.corneringSkill),
          0.68,
          0.95
        );
        targetSpeed = baseCruiseSpeed * cornerFactor;
      } else if (frame.sector === 6) {
        targetSpeed = baseCruiseSpeed * 1.05;
      }

      // Handle active turbo boost
      if (opp.boostActive > 0) {
        opp.boostActive = Math.max(0.0, opp.boostActive - clampedDt);
        targetSpeed = baseBoostSpeed;
      } else {
        opp.boostCharge = Math.min(1.0, opp.boostCharge + clampedDt * 0.08);
      }

      // -----------------------------------------------------------------------
      // COMPETITIVE AI: RACING LINE, DRAFTING & OVERTAKING
      // -----------------------------------------------------------------------
      let desiredLane = opp.profile.preferredLane;
      if (Math.abs(frame.curvature) > 0.30) {
        // Dive toward inside apex
        const apexDir = -Math.sign(frame.curvature) || 1;
        desiredLane = apexDir * 0.0055 * opp.profile.corneringSkill;
      }

      // Scan all other 3 karts ahead on the track
      let nearestDistAhead = Infinity;
      let carAhead = null;

      for (const other of allRacers) {
        if (other.id === opp.profile.id) continue;
        const dS = ((other.s - opp.s) % totalLength + totalLength) % totalLength;
        if (dS > 0 && dS < nearestDistAhead) {
          nearestDistAhead = dS;
          carAhead = other;
        }
      }

      opp.isDrafting = false;

      if (carAhead && nearestDistAhead < 0.055) {
        const latDelta = opp.lateralOffset - carAhead.lateralOffset;

        // 1. Slipstream Drafting if tucked in behind
        if (Math.abs(latDelta) < 0.0035 && nearestDistAhead > 0.016) {
          opp.isDrafting = true;
          opp.boostCharge = Math.min(1.0, opp.boostCharge + clampedDt * 0.45);
          targetSpeed *= 1.12;
        }

        // 2. Overtaking: steer cleanly around slower car ahead
        if (opp.speed >= carAhead.speed * 0.96 && nearestDistAhead < 0.044) {
          if (carAhead.lateralOffset > 0) {
            desiredLane = THREE.MathUtils.clamp(carAhead.lateralOffset - 0.0056, -0.0076, 0.0076);
          } else {
            desiredLane = THREE.MathUtils.clamp(carAhead.lateralOffset + 0.0056, -0.0076, 0.0076);
          }

          if (opp.boostCharge > 0.45 && opp.boostActive <= 0 && Math.random() < 0.35) {
            opp.boostActive = 0.65;
            opp.boostCharge -= 0.40;
          }
        }

        // 3. Anti-Clipping Bumper Match: brake smoothly if blocked directly behind
        if (nearestDistAhead < 0.0145 && Math.abs(latDelta) < 0.0042) {
          targetSpeed = Math.min(targetSpeed, carAhead.speed * 0.92);
        }
      }

      // Wheel-to-Wheel bump separation: push karts apart physically if rubbing side-by-side
      for (const other of allRacers) {
        if (other.id === opp.profile.id) continue;
        let dS = Math.abs(other.s - opp.s);
        if (dS > totalLength * 0.5) dS = totalLength - dS;

        if (dS < 0.018) {
          const latDiff = opp.lateralOffset - other.lateralOffset;
          if (Math.abs(latDiff) < 0.0075) {
            const pushDir = Math.sign(latDiff) || (opp.profile.gridCol || 1);
            opp.lateralOffset += pushDir * 0.014 * clampedDt;
            if (other.isPlayer && playerSt) {
              playerSt.lateralOffset -= pushDir * 0.008 * clampedDt;
            }
          }
        }
      }

      // Smooth front-wheel steering & heading rotation (no 2D sideways strafing!)
      opp.targetLateral = desiredLane;
      const latError = opp.targetLateral - opp.lateralOffset;
      const speedSteerScale = THREE.MathUtils.clamp(opp.speed / 0.08, 0.25, 1.0);
      const steerDemand = THREE.MathUtils.clamp(latError * 48.0, -0.65, 0.65);
      opp.steerSmooth = THREE.MathUtils.lerp(
        opp.steerSmooth,
        steerDemand,
        1.0 - Math.exp(-11.0 * clampedDt)
      );

      // Nose points into the desired turn arc proportional to speed & steering
      const targetYaw = THREE.MathUtils.clamp(-opp.steerSmooth * 0.28 * speedSteerScale, -0.26, 0.26);
      opp.headingYaw = THREE.MathUtils.lerp(
        opp.headingYaw,
        targetYaw,
        1.0 - Math.exp(-12.5 * clampedDt)
      );

      // Pure nose-driven 3D Ackermann lateral velocity (wheels follow nose heading)
      const latVel = opp.speed * (-Math.sin(opp.headingYaw)) * 1.15;
      opp.lateralVel = latVel;
      opp.lateralOffset += latVel * clampedDt;
      opp.lateralOffset = THREE.MathUtils.clamp(opp.lateralOffset, -0.0082, 0.0082);
      opp.curbRumble =
        Math.abs(opp.lateralOffset) > 0.0074
          ? THREE.MathUtils.clamp((Math.abs(opp.lateralOffset) - 0.0074) / 0.0008, 0.0, 1.0)
          : 0.0;

      // Longitudinal acceleration & braking
      const speedErr = targetSpeed - opp.speed;
      const accel = THREE.MathUtils.clamp(speedErr * 5.2, -1.2, baseAccel * 1.5);
      const slopeFactor = -frame.slope * 0.18;
      opp.speed = Math.max(0.0, opp.speed + (accel + slopeFactor) * clampedDt);

      // Detect braking & cornering drift for chassis physics, brake lights, skid marks & tire smoke
      opp.isBraking = accel < -0.22 && opp.speed > 0.042;
      const cornerSlip = Math.abs(opp.steerSmooth) * (opp.speed / 0.16);
      opp.isDrifting =
        (cornerSlip > 0.18 && opp.speed > 0.08) ||
        (Math.abs(frame.curvature) > 0.38 && opp.speed > 0.09);

      // Realistic 3D Drift Slip Angle, Cornering Body Roll & Braking/Accel Pitch
      const driftDirection =
        Math.abs(opp.steerSmooth) > 0.08
          ? Math.sign(opp.steerSmooth)
          : Math.sign(frame.curvature) || 1;
      const targetDriftAngle = opp.isDrifting ? -driftDirection * 0.16 : 0.0;
      opp.driftAngle = THREE.MathUtils.lerp(
        opp.driftAngle,
        targetDriftAngle,
        1.0 - Math.exp(-10.0 * clampedDt)
      );

      // Front wheels turn into corner (+left / -right) with subtle drift counter-steer
      const baseSteerRad = THREE.MathUtils.clamp(-opp.steerSmooth * 0.72, -0.45, 0.45);
      opp.steerAngle = THREE.MathUtils.clamp(baseSteerRad - opp.driftAngle * 0.35, -0.48, 0.48);

      // Chassis leans into lateral G-force (steer + track curvature)
      const lateralG =
        (opp.steerSmooth * 0.65 - frame.curvature * 0.18) *
        THREE.MathUtils.clamp(opp.speed / 0.18, 0.0, 1.2);
      const targetRoll = THREE.MathUtils.clamp(-lateralG * 0.11, -0.10, 0.10);
      opp.bodyRoll = THREE.MathUtils.lerp(opp.bodyRoll, targetRoll, 1.0 - Math.exp(-11.0 * clampedDt));

      // Chassis pitches nose-down under braking, nose-up under boost/hard acceleration
      const targetPitch = opp.isBraking
        ? 0.065
        : opp.boostActive > 0
          ? -0.055
          : THREE.MathUtils.clamp(-accel * 0.09, -0.04, 0.05);
      opp.bodyPitch = THREE.MathUtils.lerp(
        opp.bodyPitch,
        targetPitch,
        1.0 - Math.exp(-10.0 * clampedDt)
      );

      // Advance arc-length s along 3D coaster spline
      const prevS = opp.s;
      const forwardProj = Math.max(0.0, Math.cos(opp.headingYaw));
      const ds = opp.speed * forwardProj * clampedDt;
      opp.s = ((opp.s + ds) % totalLength + totalLength) % totalLength;

      // Lap Detection
      if (!opp.finished && opp.speed > 0 && opp.currentLapTime > 3.0) {
        const distBefore = ((startFinishArc - prevS) % totalLength + totalLength) % totalLength;
        if (distBefore > 0 && distBefore <= ds * 1.8) {
          opp.lapTimes.push(opp.currentLapTime);
          if (opp.lapCount < 3) {
            opp.lapCount++;
            opp.currentLapTime = 0.0;
          } else {
            opp.finished = true;
            opp.finishTotalTime = opp.totalRaceTime;
          }
        }
      }

      // -----------------------------------------------------------------------
      // 3D POSE, CHASSIS SUSPENSION, EXHAUST FLAMES & WHEEL ROTATIONS
      // -----------------------------------------------------------------------
      syncOpponentPose(opp);

      const speedIdleBob =
        opp.speed > 0.005 ? Math.sin(nowSec * 52.0 + idx * 2.1) * 0.00016 : 0.0;
      opp.chassis.position.y = speedIdleBob;
      opp.chassis.rotation.set(opp.bodyPitch, opp.driftAngle, opp.bodyRoll);

      // Driver helmet leans slightly into corners
      if (opp.driverHead) {
        opp.driverHead.rotation.z = -opp.steerAngle * 0.35;
        opp.driverHead.rotation.y = opp.steerAngle * 0.45;
      }

      // Brake-light flare when decelerating
      opp.materials.taillight.emissiveIntensity = opp.isBraking ? 4.2 : 1.4;

      // Twin exhaust flame plumes during turbo boost / slipstream surge
      const showFlames = opp.boostActive > 0 && opp.speed > 0.05;
      for (const pGroup of opp.flameCones) {
        pGroup.visible = showFlames;
        if (!showFlames) continue;
        const pIdx = pGroup.userData.pipeIndex || 0;
        const phase = pIdx * 1.85 + idx * 1.1;
        const crackle =
          0.82 +
          0.18 * Math.sin(nowSec * 58.0 + phase) +
          0.12 * Math.cos(nowSec * 93.0 - phase * 1.4);
        const rScale = 0.96 + 0.08 * Math.sin(nowSec * 44.0 + phase);
        const zScale = Math.max(0.55, 0.88 + 0.28 * crackle);
        pGroup.scale.set(rScale, rScale, zScale);
        if (pGroup.userData.jetMat) {
          pGroup.userData.jetMat.uniforms.uTime.value = nowSec;
          pGroup.userData.jetMat.uniforms.uIntensity.value = Math.min(1.35, 0.92 * crackle);
        }
      }

      // Steer dedicated front pivots (Y) and spin all 4 wheels cleanly (X)
      for (const pivot of opp.frontPivots) {
        pivot.rotation.y = opp.steerAngle;
      }
      const wheelSpin = (opp.speed * clampedDt) / 0.0020;
      for (const w of opp.wheelMeshes) {
        w.rotation.x += wheelSpin;
      }
    }
  }

  // Sync scales for camera mode
  function syncKartScale(scale) {
    for (const opp of opponents) {
      opp.root.scale.setScalar(scale);
    }
  }

  // ---------------------------------------------------------------------------
  // LIVE RACE CLASSIFICATION / LEADERBOARD (1ST THROUGH 4TH)
  // ---------------------------------------------------------------------------
  function getLeaderboard(playerSt) {
    const list = [
      {
        id: 'player',
        name: 'YOU',
        number: '4',
        colorHex: 0x00e5ff,
        isPlayer: true,
        lapCount: Math.min(3, Math.max(1, playerSt.lapCount || 1)),
        finished: playerSt.raceFinished || false,
        totalTime: playerSt.finishTotalTime || playerSt.totalRaceTime || 0,
        s: playerSt.s || 0,
        speed: playerSt.speed || 0,
      },
      ...opponents.map((o) => ({
        id: o.profile.id,
        name: o.profile.name,
        number: o.profile.number,
        colorHex: o.profile.colorHex,
        isPlayer: false,
        lapCount: Math.min(3, Math.max(1, o.lapCount)),
        finished: o.finished,
        totalTime: o.finishTotalTime || o.totalRaceTime || 0,
        s: o.s,
        speed: o.speed,
      })),
    ];

    for (const r of list) {
      if (r.finished) {
        r.score = 10000.0 - r.totalTime;
      } else {
        r.score = (r.lapCount - 1) * totalLength + r.s;
      }
    }

    list.sort((a, b) => b.score - a.score);

    const leader = list[0];
    let playerRank = 1;

    for (let i = 0; i < list.length; i++) {
      const r = list[i];
      r.rank = i + 1;
      if (r.isPlayer) playerRank = i + 1;

      if (i === 0) {
        r.gapStr = 'LEADER';
      } else {
        const distBehindLeader = leader.score - r.score;
        const refSpeed = Math.max(0.12, r.speed);
        const secBehind = distBehindLeader / refSpeed;
        r.gapStr = `+${secBehind.toFixed(1)}s`;
      }

      const m = Math.floor(r.totalTime / 60);
      const s = (r.totalTime % 60).toFixed(2);
      r.timeStr = `${String(m).padStart(2, '0')}:${String(s).padStart(5, '0')}`;
    }

    return {
      playerRank,
      racers: list,
    };
  }

  function getOpponentsMinimapPositions() {
    return opponents.map((o) => ({
      name: o.profile.name,
      colorHex: o.profile.colorHex,
      glowHex: o.profile.glowHex,
      position: o.position,
    }));
  }

  return {
    opponentsRoot,
    opponents,
    update,
    syncKartScale,
    attachGlbKart,
    resetToGrid,
    getLeaderboard,
    getOpponentsMinimapPositions,
  };
}
