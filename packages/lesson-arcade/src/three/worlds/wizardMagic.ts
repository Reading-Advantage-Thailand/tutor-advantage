import * as THREE from "three";

const smooth = THREE.MathUtils.smoothstep;

function starGeometry() {
  const star = new THREE.Shape();
  star.moveTo(0, 1);
  star.quadraticCurveTo(.11, .16, .71, 0);
  star.quadraticCurveTo(.11, -.14, 0, -1);
  star.quadraticCurveTo(-.11, -.14, -.71, 0);
  star.quadraticCurveTo(-.11, .16, 0, 1);
  return new THREE.ShapeGeometry(star, 3);
}

/** A single feathered ribbon follows the crystal through the cast. Its bright
 * head reaches the object before the trailing light leaves the wand. */
function createSpellRibbon(low: boolean) {
  const sections = low ? 8 : 16;
  const positions = new THREE.BufferAttribute(new Float32Array((sections + 1) * 6), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  const uv: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= sections; i++) {
    const n = i * 2;
    uv.push(i / sections, 0, i / sections, 1);
    if (i < sections) indices.push(n, n + 1, n + 2, n + 2, n + 1, n + 3);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", positions);
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: { opacity: { value: 1 } },
    vertexShader: `varying vec2 trail;
      void main(){trail=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 trail; uniform float opacity;
      void main(){
        float edge=abs(2.*trail.y-1.);
        float core=1.-smoothstep(.08,.38,edge);
        vec3 glow=mix(vec3(.17,.90,.89),vec3(.94,1.,.90),core);
        gl_FragColor=vec4(glow,(1.-smoothstep(.20,1.,edge))*opacity);
      }`,
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = "wizard-cast-trail";
  mesh.frustumCulled = false;
  function draw(from: THREE.Vector3, to: THREE.Vector3, progress: number, motion: boolean, power = 1) {
    mesh.visible = progress >= 0 && progress < .53;
    if (!mesh.visible) return;
    const start = motion ? smooth(progress, .25, .53) : 0;
    const end = motion ? .06 + .94 * smooth(progress, 0, .18) : 1;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const bow = .14 + .12 * Math.min(1, Math.abs(dx));
    for (let i = 0; i <= sections; i++) {
      const along = i / sections;
      const t = THREE.MathUtils.lerp(start, end, along);
      const x = from.x + dx * t;
      const y = from.y + dy * t + 4 * bow * t * (1 - t);
      const z = THREE.MathUtils.lerp(from.z, to.z, t) + .012;
      const tangentY = dy + 4 * bow * (1 - 2 * t);
      const width = power * (.015 + .056 * Math.sin(Math.PI * along)) / Math.max(.01, Math.hypot(dx, tangentY));
      positions.setXYZ(i * 2, x - tangentY * width, y + dx * width, z);
      positions.setXYZ(i * 2 + 1, x + tangentY * width, y - dx * width, z);
    }
    positions.needsUpdate = true;
    material.uniforms.opacity.value = 1 - smooth(progress, .34, .53);
  }
  return { mesh, draw };
}

export function createWizardMagic(low: boolean) {
  const group = new THREE.Group();
  const ribbon = createSpellRibbon(low);
  const glint = starGeometry();
  const gold = new THREE.MeshBasicMaterial({ color: 0xffe7a0, side: THREE.DoubleSide });
  const flash = new THREE.Mesh(glint, new THREE.MeshBasicMaterial({ color: 0xc5fff4, side: THREE.DoubleSide }));
  flash.name = "wizard-spell-impact";
  const light = new THREE.Mesh(glint, gold);
  light.name = "wizard-staff-glint";
  // Keep the centre of the portrait clear. The little paper stars frame the
  // hat and raised staff, while the white centre stays on the crystal itself.
  const crown = new THREE.InstancedMesh(glint, gold, low ? 5 : 9);
  crown.name = "wizard-victory-stars";
  // The released spell lights the mist on the far bank. Let the silhouette
  // read against soft light even if a dark roof is directly behind the hat.
  const afterglow = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 4.6), new THREE.ShaderMaterial({
    uniforms: { strength: { value: 0 } },
    vertexShader: `varying vec2 glowUv;
      void main(){glowUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 glowUv; uniform float strength;
      void main(){
        vec2 p=(glowUv-.5)*vec2(3.2,2.3);
        float soft=1.-smoothstep(.08,1.19,length(p));
        float core=1.-smoothstep(.05,.76,length(p));
        vec3 tint=mix(vec3(.65,.56,.66), vec3(.99,.81,.59),core);
        gl_FragColor=vec4(tint,strength*soft*(.32+.19*core));
      }`,
    transparent: true, depthWrite: false,
  }));
  afterglow.name = "wizard-victory-afterglow";
  afterglow.renderOrder = -1;
  const dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0),
    new THREE.MeshBasicMaterial({ color: 0xe0bc96, transparent: true, opacity: .72, depthWrite: false }), low ? 3 : 5);
  dust.name = "wizard-foot-dust";
  for (const mesh of [crown, dust]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }
  group.add(ribbon.mesh, flash, light, crown, afterglow, dust);
  const particle = new THREE.Object3D();
  const solePoint = new THREE.Vector3();
  function footsteps(soles: readonly THREE.Object3D[], stride: number, stumble: number, active: boolean) {
    const halfStep = stride * 2;
    const foot = Math.floor(halfStep) % 2;
    const age = (halfStep % 1) / .76;
    const hit = stumble > 0;
    // Only the most recent touchdown leaves dust, so resizing or rebuilding
    // the world half way through a stride doesn't produce a second impact.
    dust.visible = active && (hit || age < 1);
    if (!dust.visible) return;
    soles[foot].getWorldPosition(solePoint);
    const t = hit ? stumble : age;
    const decay = 1 - smooth(t, .18, 1);
    for (let i = 0; i < dust.count; i++) {
      const fan = i / (dust.count - 1);
      const radius = (hit ? .047 : .029) * (.73 + .45 * fan) * decay;
      particle.position.set(
        solePoint.x - .035 - (.08 + fan * (hit ? .44 : .23)) * t,
        .016 + Math.sin(Math.PI * t) * (.042 + (i % 3) * (hit ? .066 : .033)),
        solePoint.z + (fan - .5) * .24,
      );
      particle.scale.set(radius * 1.4, radius * .62, radius);
      particle.rotation.set(0, 0, fan + t);
      particle.updateMatrix();
      dust.setMatrixAt(i, particle.matrix);
    }
    dust.instanceMatrix.needsUpdate = true;
  }
  function spell(from: THREE.Vector3, to: THREE.Vector3, progress: number, motion: boolean, wave: boolean) {
    ribbon.draw(from, to, progress, motion, wave ? 1.65 : 1);
    flash.visible = !wave && progress >= .13 && progress < .46;
    if (!flash.visible) return;
    flash.position.copy(to);
    flash.position.z += .07;
    const size = motion ? .22 * (1 - smooth(progress, .2, .46)) : .15;
    flash.scale.setScalar(size);
    flash.rotation.z = -.16;
  }
  function victory(hero: THREE.Vector3, tip: THREE.Vector3, reveal: number, time: number, motion: boolean) {
    crown.visible = light.visible = afterglow.visible = reveal > 0;
    if (!crown.visible) return;
    afterglow.position.set(hero.x, .68, -1.45);
    afterglow.material.uniforms.strength.value = reveal;
    light.position.copy(tip);
    light.position.z += .095;
    light.scale.setScalar(reveal * (.103 + (motion ? .017 * Math.sin(time * 3.1) : 0)));
    light.rotation.z = .18;
    for (let i = 0; i < crown.count; i++) {
      const arc = .32 + (i / (crown.count - 1)) * (Math.PI - .64);
      const drift = motion ? Math.sin(time * 1.8 + i * 2.2) : 0;
      const arrival = motion ? smooth(reveal, (i % 3) * .09, .77 + (i % 3) * .09) : 1;
      particle.position.set(hero.x + Math.cos(arc) * (.76 + .1 * (i % 2)),
        hero.y + .57 + .98 * Math.sin(arc) + .03 * drift + (arrival - 1) * .13, -.12);
      particle.scale.setScalar(arrival * (.032 + .014 * (i % 3) + drift * .009));
      particle.rotation.set(0, 0, .14 * Math.cos(i * 1.83) + drift * .05);
      particle.updateMatrix();
      crown.setMatrixAt(i, particle.matrix);
    }
    crown.instanceMatrix.needsUpdate = true;
  }
  return { group, footsteps, spell, victory };
}
