import * as THREE from "three";
import { paintedGeometry as stonework } from "../paintedGeometry";
export { stonework };

const SKY_VERTEX = `
varying vec2 screenUv;
void main(){ screenUv=position.xy*.5+.5; gl_Position=vec4(position.xy,.999,1.); }`;
const SKY_FRAGMENT = `
varying vec2 screenUv;
uniform float aspect;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
void main(){
  float y=screenUv.y;
  vec3 col=mix(vec3(.72,.51,.48),vec3(.22,.32,.52),smoothstep(.24,.74,y));
  col=mix(col,vec3(.08,.13,.29),smoothstep(.65,1.,y));
  // Thin evening clouds catch the last peach light above the treeline.
  float cloudY=y+.028*sin(screenUv.x*aspect*7.)+.013*cos(screenUv.x*aspect*21.);
  float cloudMask=smoothstep(.48,.67,cloudY)*(1.-smoothstep(.67,.86,cloudY));
  float wisp=sin(cloudY*81.+1.2*sin(screenUv.x*aspect*12.));
  float strands=smoothstep(.31,.88,.5+.5*sin(screenUv.x*aspect*13.+cloudY*37.));
  col+=vec3(.071,.051,.038)*cloudMask*smoothstep(.35,.95,wisp)*strands;
  vec2 grid=vec2(screenUv.x*aspect,screenUv.y)*30.;
  vec2 cell=floor(grid);
  vec2 dotPos=.14+.70*vec2(hash(cell),hash(cell+11.));
  float pin=(1.-smoothstep(.024,.065,length(fract(grid)-dotPos)))*step(.80,hash(cell+35.));
  col+=vec3(.71,.78,.87)*pin*smoothstep(.5,.81,y);
  gl_FragColor=vec4(col,1.);
}`;

// The moon stays in the sky while the distant hills and the nearer aqueduct
// move at different speeds. Every landscape strip wraps across identical ends.
function mountainTile() {
  const ridges = stonework();
  const palette = [0x71839c, 0x617792, 0x536f83];
  for (let r = 0; r < 3; r++) {
    const shape = new THREE.Shape();
    shape.moveTo(-7.5, -12);
    for (let i = 0; i <= 24; i++) {
      const x = -7.5 + (i * 15) / 24;
      const a = (i * Math.PI * 2) / 24;
      const y =
        -0.1 - r * 0.37 + 0.57 * Math.cos(2 * a + r) + 0.32 * Math.sin(3 * a + r) + 0.15 * Math.cos(7 * a + r);
      shape.lineTo(x, y);
    }
    shape.lineTo(7.5, -12);
    shape.closePath();
    ridges.piece(new THREE.ShapeGeometry(shape), palette[r], 0, 0, r * 0.07);
  }
  return ridges.finish(true);
}

function woodlandTile(low: boolean) {
  const land = stonework();
  const olive = [0x365b60, 0x466b68, 0x517a6d];
  land.box(0, -3.12, 0, 15, 5, 1.2, 0x405c65);
  const crest = new THREE.Shape();
  crest.moveTo(-7.5, -1);
  for (let i = 0; i <= 24; i++) {
    const a = (i * Math.PI) / 12;
    crest.lineTo(-7.5 + i * 0.625, -0.54 + 0.12 * Math.sin(2 * a) + 0.09 * Math.cos(3 * a));
  }
  crest.lineTo(7.5, -1);
  crest.closePath();
  land.piece(new THREE.ShapeGeometry(crest), 0x476c6b, 0, 0, 0.62);
  for (let i = 0; i < (low ? 15 : 24); i++) {
    const x = -7.25 + (i * 14.5) / (low ? 14 : 23),
      h = 0.69 + 0.58 * (0.5 + 0.5 * Math.sin(i * 3.82));
    land.piece(
      new THREE.ConeGeometry(0.23 + 0.09 * Math.cos(i * 1.57), h, 5),
      olive[i % 3],
      x,
      -0.51 + h * 0.5,
      -0.45 + (i % 3) * 0.09,
    );
    land.piece(
      new THREE.ConeGeometry(0.16, h * 0.75, 5),
      olive[(i + 1) % 3],
      x,
      -0.4 + h * 0.77,
      -0.45 + (i % 3) * 0.09,
    );
  }
  // A settlement on the opposite bank, with lit windows to set its scale.
  for (const [x, y, width, h] of [
    [-4, 0.09, 0.93, 1.6],
    [-3.4, 0.04, 0.54, 1.27],
    [2.6, 0.06, 0.82, 1.72],
    [3.42, -0.09, 0.54, 1.26],
  ]) {
    land.box(x, y, -0.5, width, h, 0.84, 0x6b6b82);
    land.box(x, y + h / 2 - 0.03, -0.5, width * 1.13, 0.085, 0.94, 0x48485e);
    land.box(x, y + 0.12, -0.069, width * 0.98, 0.046, 0.028, 0x91818a);
    const roof = new THREE.ConeGeometry(width * 0.91, 0.8 + (h - 1.2) * 0.8, 4).rotateY(Math.PI / 4);
    land.piece(roof, 0x554b6b, x, y + h / 2 + 0.36 + (h - 1.2) * 0.33, -0.5);
    land.box(x, y + h * 0.27, -0.063, 0.09, 0.2, 0.015, 0xffcf8c);
    land.box(x, y + h * 0.27, -0.049, 0.104, 0.018, 0.015, 0x735c66);
    land.box(x - width * 0.24, y + 0.01, -0.063, 0.073, 0.15, 0.015, 0xdba772);
    land.box(x + width * 0.31, y + h * 0.68, -0.5, 0.1, 0.48, 0.17, 0x665669);
    land.box(x + width * 0.31, y + h * 0.68 + 0.23, -0.5, 0.14, 0.065, 0.2, 0x9a7e83);
  }
  land.box(3, -0.1, -0.2, 0.62, 0.8, 0.43, 0x627478);
  for (let i = 0; i < 9; i++) {
    const x = -7.1 + i * 1.67;
    land.piece(
      new THREE.IcosahedronGeometry(0.26, 0).scale(1.55, 0.61, 0.82),
      i % 2 ? 0x648584 : 0x617b80,
      x,
      -0.59,
      0.89,
    );
    for (let leaf = 0; leaf < 3; leaf++) {
      land.piece(
        new THREE.OctahedronGeometry(0.17).scale(0.3, 1.56, 0.33).rotateZ((leaf - 1) * 0.52),
        leaf % 2 ? 0x63936d : 0x528674,
        x + (leaf - 1) * 0.1,
        -0.44,
        0.9,
      );
    }
  }
  return land.finish(true);
}

function deckTile(low: boolean) {
  const stone = stonework();
  const base = 0x343b56,
    mortar = 0x45546a,
    sand = 0xa78978;
  // Two Roman arches form a four-unit repeating span. Their openings are actual holes.
  for (const center of [-1, 1]) {
    const arch = new THREE.Shape();
    arch.moveTo(-1, -4.5);
    arch.lineTo(-1, -0.16);
    arch.lineTo(1, -0.16);
    arch.lineTo(1, -4.5);
    arch.lineTo(0.74, -4.5);
    arch.lineTo(0.74, -1.23);
    arch.absarc(0, -1.23, 0.74, 0, Math.PI, false);
    arch.lineTo(-0.74, -4.5);
    arch.closePath();
    stone.piece(
      new THREE.ExtrudeGeometry(arch, { depth: 1.08, bevelEnabled: false, curveSegments: low ? 5 : 9 }),
      base,
      center,
      0,
      -0.56,
    );
    for (let i = 0; i < 9; i++) {
      const a = ((i + 0.5) * Math.PI) / 9,
        r = 0.82;
      stone.box(
        center + Math.cos(a) * r,
        -1.23 + Math.sin(a) * r,
        0.535,
        0.19,
        0.25,
        0.12,
        [0x7a7380, 0x67667a, 0x827986][i % 3],
        a - Math.PI / 2,
      );
    }
    stone.box(center - 0.97, -2.02, 0.56, 0.27, 3.65, 0.2, mortar);
    stone.box(center - 0.97, -1.21, 0.58, 0.37, 0.105, 0.25, sand);
    stone.box(center, -0.39, 0.6, 0.185, 0.18, 0.07, 0xd8b896);
    for (let i = 0; i < 5; i++) {
      const x = center - 0.77 + i * 0.087;
      stone.piece(
        new THREE.OctahedronGeometry(0.076).scale(0.66, 1.26, 0.25).rotateZ((i % 2 ? 1 : -1) * 0.48),
        i % 2 ? 0x6e8a64 : 0x5c816b,
        x,
        -0.29 - (i % 3) * 0.075,
        0.72,
      );
    }
  }
  stone.box(0, -0.27, 0, 4, 0.17, 1.4, 0x6e6472);
  stone.box(0, -0.2, 0.68, 4, 0.038, 0.045, 0xc59a7f);
  for (let i = 0; i < 8; i++) {
    const x = -1.75 + i * 0.5;
    stone.box(x, -0.097, 0, 0.492, 0.19, 1.46, [0xae9890, 0xbea393, 0xa99491, 0xc0a794][i % 4]);
    stone.box(x, -0.006, 0.654, 0.494, 0.018, 0.093, 0xe3ba93);
  }
  return stone.finish();
}

function createRiver() {
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(75, 21),
    new THREE.ShaderMaterial({
      uniforms: { drift: { value: 0 } },
      vertexShader: `varying vec2 p;void main(){p=position.xy;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 p;uniform float drift;void main(){
      vec2 w=p+vec2(drift*.26,0.);
      float ripple=sin(w.y*31.+1.3*sin(w.x*6.+1.6*sin(w.y*2.)));
      float glints=smoothstep(.75,.99,ripple)*smoothstep(.44,.97,.5+.5*cos(w.x*5.3+w.y*3.8));
      vec3 color=mix(vec3(.15,.32,.38),vec3(.29,.48,.51),.5+.5*sin(w.y*1.7+w.x*.5));
      gl_FragColor=vec4(color+glints*vec3(.21,.19,.16),1.);
    }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = -1.86;
  water.position.z = 7;
  return water;
}

function crescent() {
  const arc = new THREE.Shape();
  arc.moveTo(0.29, 0.48);
  arc.bezierCurveTo(-0.34, 0.77, -0.88, 0.09, -0.49, -0.38);
  arc.bezierCurveTo(-0.26, -0.7, 0.13, -0.7, 0.43, -0.44);
  arc.bezierCurveTo(-0.06, -0.51, -0.44, 0.12, 0.29, 0.48);
  return new THREE.Mesh(
    new THREE.ShapeGeometry(arc, 30),
    new THREE.MeshBasicMaterial({ color: 0xffddac, side: THREE.DoubleSide }),
  );
}

function repeatTile(mesh: THREE.Mesh, length: number, count: number, y: number, z: number) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) group.add(i === 0 ? mesh : mesh.clone());
  group.position.set(0, y, z);
  function setOffset(offset: number) {
    const cycle = THREE.MathUtils.euclideanModulo(offset + length * 0.5, length) - length * 0.5;
    group.children.forEach((tile, i) => {
      tile.position.x = (i - (count - 1) / 2) * length - cycle;
    });
  }
  setOffset(0);
  return { group, setOffset };
}

export function createRunnerStage(low: boolean) {
  const group = new THREE.Group();
  const sky = new THREE.Mesh(
    new THREE.PlaneGeometry(2, 2),
    new THREE.ShaderMaterial({
      uniforms: { aspect: { value: 1 } },
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      depthTest: false,
      depthWrite: false,
    }),
  );
  sky.frustumCulled = false;
  sky.renderOrder = -100;
  const moon = crescent();
  const water = createRiver();
  const hills = repeatTile(mountainTile(), 15, 3, -0.27, -7);
  const woods = repeatTile(woodlandTile(low), 15, 3, -0.16, -3.4);
  const deck = repeatTile(deckTile(low), 4, 9, 0, 0);
  // Reveal the actual open gorge by clipping the aqueduct only; the opposite
  // bank and its lights stay visible through the gap and through every arch.
  const gapCenter = { value: 0 },
    gapWidth = { value: 0 };
  const stone = (deck.group.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
  stone.onBeforeCompile = (shader) => {
    shader.uniforms.crossingCenter = gapCenter;
    shader.uniforms.crossingWidth = gapWidth;
    shader.vertexShader =
      "varying float roadX;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nroadX=(modelMatrix*vec4(position,1.)).x;",
      );
    shader.fragmentShader =
      "varying float roadX; uniform float crossingCenter; uniform float crossingWidth;\n" +
      shader.fragmentShader.replace(
        "#include <clipping_planes_fragment>",
        "#include <clipping_planes_fragment>\nif(abs(roadX-crossingCenter)<crossingWidth) discard;",
      );
  };
  const ends = [-1, 1].map(() => {
    const face = new THREE.Mesh(
      new THREE.BoxGeometry(0.035, 0.62, 1.4),
      new THREE.MeshStandardMaterial({ color: 0x927d7b, roughness: 1 }),
    );
    group.add(face);
    return face;
  });
  group.add(sky, moon, water, hills.group, woods.group, deck.group);
  return {
    group,
    resize(width: number, height: number, spanX: number, spanY: number, groundFromBottom: number) {
      sky.material.uniforms.aspect.value = width / height;
      const z = -8.0,
        incline = 0.18;
      moon.position.set(spanX * 0.22, (0.8 - groundFromBottom) * spanY + z * incline, z);
      moon.scale.setScalar(Math.min(1.35, spanY * 0.11));
    },
    update(distance: number, gapX: number, broken: boolean) {
      hills.setOffset(distance * 0.14);
      woods.setOffset(distance * 0.34);
      deck.setOffset(distance);
      water.material.uniforms.drift.value = distance;
      gapCenter.value = gapX;
      gapWidth.value = broken ? 0.71 : 0;
      ends.forEach((face, i) => {
        face.visible = broken;
        face.position.set(gapX + (i ? 1 : -1) * 0.72, -0.31, 0);
      });
    },
  };
}
