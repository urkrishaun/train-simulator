// Day cycle, weather, wind, mist, rain, particles, birds and windmills
function setupWeather(scene, renderer, camera, sun, train) {
  const rnd = (a, b = 0) => b + Math.random() * (a - b);
  const clamp = x => Math.max(0, Math.min(1, x));
  const lin = c => new THREE.Color(c).convertSRGBToLinear();
  const modes = ['Auto', 'Clear', 'Cloudy', 'Rain'];
  let hour = 7, mode = 0, time = 0, cloud = .2, rain = 0;

  // find existing sky, mountains, materials and foliage
  const hemi = scene.children.find(o => o.isHemisphereLight);
  const uniforms = { time: { value: 0 }, wind: { value: 1 }, sunDir: { value: new THREE.Vector3(0, 1, 0) },
    day: { value: 1 }, cloud: { value: .2 }, dawn: { value: 0 } };
  const standards = new Map(), peaks = [], swaying = new Set();
  scene.traverse(o => {
    const m = o.material;
    if (!m) return;
    if (m.isShaderMaterial) {
      m.uniforms = uniforms;
      m.fragmentShader = `varying vec3 v; uniform vec3 sunDir; uniform float time, day, cloud, dawn;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
          return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+1.0), f.x), f.y); }
        void main(){
          vec3 d = normalize(v);
          float up = smoothstep(0.0, 0.5, d.y);
          vec3 sky = mix(mix(vec3(0.04,0.06,0.11), vec3(0.74,0.83,0.90), day), mix(vec3(0.01,0.02,0.06), vec3(0.22,0.47,0.82), day), up);
          sky = mix(sky, vec3(0.95,0.62,0.42), dawn * (1.0 - up) * 0.7);
          sky += step(0.997, h(floor(d.xz / (d.y + 0.3) * 250.0))) * (1.0 - day) * up * 0.7;
          sky += vec3(1.0,0.9,0.7) * (pow(max(dot(d, sunDir), 0.0), 900.0) + 0.15 * pow(max(dot(d, sunDir), 0.0), 20.0)) * (0.25 + 0.75 * day);
          vec2 p = d.xz / (d.y + 0.12) * 1.6 + vec2(time * 0.012, time * 0.004);
          float c = n(p)*0.55 + n(p*2.3)*0.27 + n(p*5.1)*0.12 + n(p*11.0)*0.06;
          float cover = smoothstep(0.65 - cloud * 0.45, 0.85 - cloud * 0.35, c) * smoothstep(0.0, 0.2, d.y);
          vec3 puff = mix(vec3(1.0), vec3(0.55,0.58,0.62), cloud) * (0.12 + 0.88 * day);
          sky = mix(sky, puff, cover);
          sky = mix(sky, vec3(0.45,0.49,0.54) * (0.12 + 0.88 * day), cloud * cloud * 0.6);
          gl_FragColor = vec4(sky, 1.0);
        }`;
      m.needsUpdate = true;
    } else if (m.isMeshStandardMaterial) standards.set(m, m.envMapIntensity);
    else if (m.isMeshBasicMaterial && !m.fog) peaks.push([m, m.color.clone()]);
    if (o.isInstancedMesh && m.alphaTest && !swaying.has(m)) {
      swaying.add(m);
      o.geometry.computeBoundingBox();
      const grass = o.geometry.boundingBox.max.y < 1;
      m.onBeforeCompile = s => {
        s.uniforms.time = uniforms.time;
        s.uniforms.wind = uniforms.wind;
        // keep the same normals on both sides of a leaf card
        s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>',
          'float faceDirection = 1.0; vec3 normal = normalize(vNormal); vec3 geometryNormal = normal;');
        s.vertexShader = 'uniform float time, wind;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
          vec3 root = instanceMatrix[3].xyz;
          float gust = sin(time * 1.7 + root.x * 0.3 + root.z * 0.2 + position.x) * wind;
          transformed.x += gust * ${grass ? '0.12 * uv.y' : '0.015 * position.y'};`);
      };
      m.customProgramCacheKey = () => grass ? 'grass' : 'leaves';
      m.needsUpdate = true;
    }
  });

  // headlight beam for night running
  const beam = new THREE.SpotLight('#fff0c8', 0, 110, .42, .6);
  beam.position.set(0, 2, -.4);
  beam.target.position.set(0, 0, -30);
  train.add(beam, beam.target);

  // particles around the camera: pollen by day, fireflies at night, and rain
  function cloudOf(count, spread, tall) {
    const a = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) a.set([rnd(spread, -spread), rnd(tall), rnd(spread, -spread)], i * 3);
    return new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(a, 3));
  }
  const motes = new THREE.Points(cloudOf(250, 30, 8), new THREE.PointsMaterial({ size: .08, transparent: true, depthWrite: false }));
  const drops = new Float32Array(1400 * 6);
  for (let i = 0; i < 1400; i++) {
    const x = rnd(30, -30), y = rnd(25), z = rnd(30, -30);
    drops.set([x, y, z, x + .08, y + .7, z], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(drops, 3));
  const rainLines = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: lin('#b8c8da'), transparent: true, opacity: .35, depthWrite: false }));
  motes.frustumCulled = rainLines.frustumCulled = false;
  scene.add(motes, rainLines);

  // low morning mist over the fields
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, 'rgba(255,255,255,1)');
  fade.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  const mistMat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, opacity: 0 });
  const mist = Array.from({ length: 36 }, (_, i) => {
    const s = new THREE.Sprite(mistMat);
    s.scale.set(rnd(50, 28), rnd(8, 4), 1);
    s.position.set((i % 2 ? 1 : -1) * rnd(75, 24), rnd(3, 1), -i * 12);
    scene.add(s);
    return s;
  });

  // birds with flapping wings
  const ink = new THREE.MeshBasicMaterial({ color: lin('#262a30'), side: THREE.DoubleSide });
  const wing = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, -.25, 0, 0, .25, 1.1, 0, .15], 3));
  const birds = Array.from({ length: 12 }, () => {
    const bird = new THREE.Group(), l = new THREE.Mesh(wing, ink), r = new THREE.Mesh(wing, ink);
    r.scale.x = -1;
    bird.add(l, r);
    scene.add(bird);
    return { bird, l, r, phase: rnd(6.28), radius: rnd(35, 12), height: rnd(32, 20) };
  });

  // distant windmills
  const white = new THREE.MeshLambertMaterial({ color: lin('#e6e8ea') });
  const rotors = [400, 1900, 3300, 4600].map((z, i) => {
    const x = i % 2 ? 95 : -95, rotor = new THREE.Group();
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(.5, 1.1, 24, 8), white);
    tower.position.set(x, 11, -z);
    rotor.position.set(x, 23, -z + 1);
    for (let k = 0; k < 3; k++) {
      const arm = new THREE.Group();
      const blade = new THREE.Mesh(new THREE.BoxGeometry(.6, 9, .15), white);
      blade.position.y = 4.5;
      arm.add(blade);
      arm.rotation.z = k * 2.094;
      rotor.add(arm);
    }
    scene.add(tower, rotor);
    return rotor;
  });

  const night = lin('#0b1020'), noon = lin('#b7cbdc'), warm = lin('#d9a98a'), grey = lin('#8d97a3');
  const fogColor = new THREE.Color(), dir = new THREE.Vector3();

  return {
    label: '',
    skipTime() { hour = (hour + 3) % 24; },
    nextMode() { mode = (mode + 1) % 4; },
    update(dt) {
      time += dt;
      hour = (hour + dt / 25) % 24; // one full day takes ten minutes
      const phase = Math.floor(time / 75) % 5;
      const kind = mode || [1, 1, 2, 3, 2][phase];
      cloud += ([0, .2, .7, 1][kind] - cloud) * Math.min(1, dt * .3);
      rain += ((kind === 3 ? 1 : 0) - rain) * Math.min(1, dt * .25);

      const a = (hour - 6) / 12 * Math.PI, height = Math.sin(a);
      const day = clamp((height + .1) / .35), dawn = clamp(1 - Math.abs(height) * 2.5) * (1 - cloud);
      const morning = Math.exp(-Math.pow((hour - 7) / 1.4, 2));
      uniforms.time.value = time;
      uniforms.wind.value = .6 + cloud + .3 * Math.sin(time * .23);
      uniforms.day.value = day;
      uniforms.cloud.value = cloud;
      uniforms.dawn.value = dawn;

      // the sun crosses the sky; at night the same light acts as the moon
      if (height > -.05) dir.set(Math.cos(a) * .85, Math.max(.22, height), .35).normalize();
      else dir.set(-.3, .8, .4).normalize();
      uniforms.sunDir.value.copy(dir);
      sun.position.copy(sun.target.position).addScaledVector(dir, 62);
      sun.color.set('#9db4e8').lerp(lin('#ffedd0'), day).lerp(lin('#ff9a55'), dawn * .7);
      sun.intensity = (.35 + 1.65 * day) * (1 - .7 * cloud * cloud);
      hemi.intensity = .2 + .35 * day;
      standards.forEach((base, m) => m.envMapIntensity = base * (.15 + .85 * day));
      peaks.forEach(([m, base]) => m.color.copy(base).multiplyScalar(.08 + .92 * day));

      fogColor.copy(night).lerp(noon, day).lerp(warm, dawn * .6).lerp(grey, cloud * day * .8);
      scene.fog.color.copy(fogColor).convertLinearToSRGB();
      scene.fog.near = 100 - 45 * Math.max(morning, rain);
      scene.fog.far = 560 - 220 * Math.max(morning * .7, rain);
      beam.intensity = 2.2 * Math.max(1 - day, rain * .5);

      mistMat.opacity = .22 * Math.max(morning, rain * .4);
      mistMat.color.copy(fogColor);
      mist.forEach(s => {
        s.position.x += dt * .5 * Math.sign(s.position.x) * Math.sin(time * .1);
        if (s.position.z > camera.position.z + 40) s.position.z -= 430;
        if (s.position.z < camera.position.z - 390) s.position.z += 430;
      });

      motes.position.set(camera.position.x + Math.sin(time * .4) * 2, Math.sin(time * .7) * .4, camera.position.z);
      motes.material.color.copy(lin(day > .4 ? '#fff6d0' : '#d8ff70'));
      motes.material.opacity = (1 - rain) * (day > .4 ? .4 : .8);

      rainLines.visible = rain > .02;
      rainLines.material.opacity = .4 * rain;
      rainLines.position.set(camera.position.x, 0, camera.position.z);
      for (let i = 1; rainLines.visible && i < drops.length; i += 6) {
        let y = drops[i] - 22 * dt;
        if (y < 0) y += 25;
        drops[i] = y;
        drops[i + 3] = y + .7;
      }
      rainGeo.attributes.position.needsUpdate = rainLines.visible;

      birds.forEach(b => {
        b.bird.visible = day > .5 && rain < .3;
        const t = time * .18 + b.phase;
        b.bird.position.set(Math.cos(t) * b.radius + 30, b.height, camera.position.z - 110 + Math.sin(t) * b.radius);
        b.bird.rotation.y = -t;
        b.l.rotation.z = Math.sin(time * 6 + b.phase) * .5;
        b.r.rotation.z = -b.l.rotation.z;
      });
      rotors.forEach(r => r.rotation.z += dt * (.4 + cloud));

      const h = Math.floor(hour), min = String(Math.floor(hour % 1 * 60)).padStart(2, '0');
      this.label = `${h}:${min} ${['', 'Clear', 'Cloudy', 'Rain'][kind]}${mode ? '' : ' (auto)'}`;
    }
  };
}
