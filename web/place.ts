import * as THREE from "three";

const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type Tween = { t: number; ms: number; fn: (k: number) => void; done: () => void };
export type Target = "door" | "car" | "painting";

/** The test place: a baseplate, a door with nothing behind it, a car and a painting. */
export class Place {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 0.1, 200);
  private tweens: Tween[] = [];
  private look = V(0, 1.6, 0);
  private you = this.person("#f2c230", "#2f6fd0", "#3f8f4c");
  private crowd: THREE.Group[] = [];
  private inspectors: THREE.Group[] = [];
  private doorHinge = new THREE.Group();
  private carHinge = new THREE.Group();
  private key = new THREE.Group();
  private finger = new THREE.Group();
  private lamps: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[] = [];
  private walking = new Set<THREE.Group>();
  private anchor: Record<Target, THREE.Vector3> = { door: V(0, 5.6, 0), car: V(7.6, 4.1, 1), painting: V(-7.2, 5.2, 0.4) };
  private spot: Record<Target, THREE.Vector3> = { door: V(0, 0, 2.6), car: V(5.1, 0, 3.4), painting: V(-6.6, 0, 2.8) };
  target: Target = "door";

  constructor(private host: HTMLElement, private onFrame: () => void) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    host.prepend(this.renderer.domElement);
    this.scene.background = new THREE.Color("#8fbcc4");
    this.scene.fog = new THREE.Fog("#8fbcc4", 34, 62);
    this.scene.add(new THREE.HemisphereLight("#e8f6ff", "#6d8a5e", 1.7));
    const sun = new THREE.DirectionalLight("#fff0cf", 2.6);
    sun.position.set(-9, 16, 12); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16 });
    sun.shadow.mapSize.set(2048, 2048); sun.shadow.normalBias = 0.04;
    this.scene.add(sun);
    this.build();
    this.reset();
    new ResizeObserver(() => this.resize()).observe(host);
    this.resize();
    let last = performance.now();
    this.renderer.setAnimationLoop((now) => {
      const dt = Math.min(now - last, 100); last = now;
      for (const w of [...this.tweens]) {
        w.t += dt; const k = Math.min(w.t / w.ms, 1); w.fn(k);
        if (k === 1) { this.tweens.splice(this.tweens.indexOf(w), 1); w.done(); }
      }
      for (const p of this.walking) { const s = Math.sin(now / 95) * 0.7; const l = p.userData.limbs; l[0].rotation.x = s; l[1].rotation.x = -s; l[2].rotation.x = -s; l[3].rotation.x = s; }
      if (!still) { const a = Math.sin(now / 5200) * 0.5; this.camera.position.x = this.home.x + a; }
      this.camera.lookAt(this.look);
      this.renderer.render(this.scene, this.camera);
      this.onFrame();
    });
  }
  private home = V(0, 8, 24);
  private resize() {
    const w = this.host.clientWidth, h = this.host.clientHeight; if (!w || !h) return;
    this.renderer.setSize(w, h, false); this.camera.aspect = w / h;
    // Keep about 21 units of width in view, whatever the shape of the window.
    const need = 21 / (2 * Math.tan((this.camera.fov * Math.PI) / 360) * this.camera.aspect);
    const d = Math.max(20, need); this.home.set(-1.5, 3 + d * 0.3, d); this.camera.position.copy(this.home); this.look.set(0, 2.5, 0);
    this.camera.updateProjectionMatrix();
  }
  /** Where the E prompt goes, in pixels. */
  promptAt() {
    const p = this.anchor[this.target].clone().project(this.camera);
    return { x: ((p.x + 1) / 2) * this.host.clientWidth, y: ((1 - p.y) / 2) * this.host.clientHeight };
  }
  private tween(ms: number, fn: (k: number) => void) {
    return new Promise<void>((done) => this.tweens.push({ t: 0, ms: still ? 1 : ms, fn: (k) => fn(k * k * (3 - 2 * k)), done }));
  }
  private box(w: number, h: number, d: number, color: string, x = 0, y = 0, z = 0) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.72 }));
    m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; return m;
  }
  private person(skin: string, shirt: string, legs: string, hat = false) {
    const g = new THREE.Group(), limbs: THREE.Group[] = [];
    const limb = (x: number, y: number, c: string) => { const l = new THREE.Group(); l.position.set(x, y, 0); l.add(this.box(0.44, 1, 0.46, c, 0, -0.5)); limbs.push(l); return l; };
    g.add(this.box(0.96, 1, 0.5, shirt, 0, 1.5), limb(-0.71, 1.98, skin), limb(0.71, 1.98, skin), limb(-0.24, 1, legs), limb(0.24, 1, legs));
    const head = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.62, 20), new THREE.MeshStandardMaterial({ color: skin, roughness: 0.6 }));
    head.position.y = 2.34; head.castShadow = true; g.add(head);
    for (const x of [-0.11, 0.11]) g.add(this.box(0.06, 0.13, 0.03, "#26232b", x, 2.4, 0.325));
    g.add(this.box(0.22, 0.04, 0.03, "#26232b", 0, 2.22, 0.32));
    if (hat) {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(0.4, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#ffd11a", roughness: 0.4 }));
      dome.position.y = 2.6; const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.52, 0.05, 20), dome.material); brim.position.set(0, 2.6, 0.05);
      g.add(dome, brim, this.box(0.36, 0.48, 0.05, "#fff6d8", 0.71, 1.2, 0.36));
    }
    g.userData.limbs = limbs; return g;
  }
  private label(text: string, w: number, h: number, bg: string, fg: string, px = 150) {
    const c = document.createElement("canvas"); c.width = 512; c.height = Math.round((512 * h) / w);
    const x = c.getContext("2d")!; x.fillStyle = bg; x.fillRect(0, 0, c.width, c.height); x.fillStyle = fg;
    x.font = `800 ${px}px Archivo, Arial`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(text, 256, c.height / 2 + px * 0.05);
    const map = new THREE.CanvasTexture(c); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.7 }));
  }
  private build() {
    const s = this.scene;
    const c = document.createElement("canvas"); c.width = c.height = 64; const x = c.getContext("2d")!;
    x.fillStyle = "#649a68"; x.fillRect(0, 0, 64, 64); x.fillStyle = "#517f56"; x.beginPath(); x.arc(34, 35, 19, 0, 7); x.fill(); x.fillStyle = "#72aa75"; x.beginPath(); x.arc(32, 32, 18, 0, 7); x.fill();
    const studs = new THREE.CanvasTexture(c); studs.wrapS = studs.wrapT = THREE.RepeatWrapping; studs.repeat.set(120, 120); studs.anisotropy = 8; studs.colorSpace = THREE.SRGBColorSpace;
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), new THREE.MeshStandardMaterial({ map: studs, roughness: 0.9 })); plate.rotation.x = -Math.PI / 2; plate.receiveShadow = true; s.add(plate);
    // The door, its wall, and twelve lamps along the top.
    s.add(this.box(2.1, 5, 0.6, "#e6dcc3", -2.2, 2.5), this.box(2.1, 5, 0.6, "#e6dcc3", 2.2, 2.5), this.box(2.3, 1.1, 0.6, "#e6dcc3", 0, 4.45), this.box(6.8, 0.36, 0.9, "#8a3c2c", 0, 5.1));
    s.add(this.box(0.16, 3.9, 0.72, "#5b3423", -1.1, 1.95), this.box(0.16, 3.9, 0.72, "#5b3423", 1.1, 1.95), this.box(2.36, 0.16, 0.72, "#5b3423", 0, 3.88));
    this.doorHinge.position.set(-1.02, 0, 0); this.doorHinge.add(this.box(2.02, 3.78, 0.18, "#c8452f", 1.01, 1.9), this.box(1.4, 1.3, 0.24, "#a93622", 1.01, 2.8), this.box(1.4, 1.3, 0.24, "#a93622", 1.01, 1.1));
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), new THREE.MeshStandardMaterial({ color: "#f0c64a", metalness: 0.7, roughness: 0.25 })); knob.position.set(1.8, 1.9, 0.2); this.doorHinge.add(knob); s.add(this.doorHinge);
    for (let i = 0; i < 12; i++) {
      const l = new THREE.Mesh(new THREE.SphereGeometry(0.17, 16, 12), new THREE.MeshStandardMaterial({ color: "#5d5648", roughness: 0.35 })); l.position.set(-2.97 + i * 0.54, 4.82, 0.4); this.lamps.push(l); s.add(l);
    }
    // The car.
    const car = new THREE.Group(); car.position.set(7.6, 0, 0.7); car.rotation.y = -0.42;
    car.add(this.box(5, 0.85, 2.2, "#2b7f9e", 0, 0.95), this.box(2.5, 0.12, 1.95, "#2b7f9e", -0.2, 2.42), this.box(0.12, 1, 1.9, "#a9dbe6", 1.06, 1.88), this.box(0.12, 1, 1.9, "#a9dbe6", -1.44, 1.88), this.box(0.2, 0.25, 0.45, "#fff3b8", 2.46, 1.02, 0.7), this.box(0.2, 0.25, 0.45, "#fff3b8", 2.46, 1.02, -0.7), this.box(0.9, 0.7, 0.8, "#3b2d2b", -0.3, 1.45, 0.45));
    for (const wx of [-1.55, 1.55]) for (const wz of [-1.08, 1.08]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 0.36, 22), new THREE.MeshStandardMaterial({ color: "#26232b" })); w.rotation.x = Math.PI / 2; w.position.set(wx, 0.55, wz); w.castShadow = true; car.add(w); }
    this.carHinge.position.set(0.85, 0, 1.13); this.carHinge.add(this.box(1.9, 0.9, 0.12, "#3793b4", -0.95, 1.0), this.box(1.9, 0.1, 0.1, "#3793b4", -0.95, 2.3), this.box(0.1, 0.9, 0.1, "#3793b4", -1.85, 1.85)); car.add(this.carHinge); s.add(car);
    // The painting of a door.
    const p = new THREE.Group(); p.position.set(-7.2, 0, 0); p.rotation.y = 0.35;
    p.add(this.box(2.9, 3.8, 0.16, "#d9a441", 0, 2.7), this.box(2.5, 3.4, 0.1, "#dfe8e4", 0, 2.7, 0.06), this.box(1.3, 2.5, 0.06, "#c8452f", 0, 2.35, 0.11), this.box(0.12, 0.12, 0.06, "#f0c64a", 0.45, 2.3, 0.15));
    for (const lx of [-1.1, 1.1]) { const leg = this.box(0.16, 4.6, 0.16, "#7c5433", lx, 2.1, -0.25); leg.rotation.z = lx * -0.08; p.add(leg); } s.add(p);
    // The key and the finger that is licensed to press it.
    this.key.position.set(-3.75, 0.62, 4.6); this.key.add(this.box(1.7, 0.6, 1.7, "#fff1c4", 0, 0.32)); const face = this.label("E", 1.4, 1.4, "#fff1c4", "#1f2a5a", 380); face.rotation.x = -Math.PI / 2; face.position.y = 0.63; this.key.add(face); s.add(this.box(2.2, 0.6, 2.2, "#3a3f55", -3.75, 0.3, 4.6), this.key);
    const skin = new THREE.MeshStandardMaterial({ color: "#eeb08a", roughness: 0.55 }); const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.7, 8, 20), skin); f.castShadow = true; f.position.y = 1.27;
    const nail = new THREE.Mesh(new THREE.SphereGeometry(0.27, 16, 12), new THREE.MeshStandardMaterial({ color: "#ffe0cf", roughness: 0.3 })); nail.scale.set(1, 1.3, 0.35); nail.position.set(0, 0.45, 0.34);
    this.finger.add(f, nail, this.box(1.05, 0.7, 1.05, "#1f2a5a", 0, 2.6), this.box(0.24, 3, 0.24, "#8d95ad", 0, 4.3)); this.finger.position.set(-3.75, 3.2, 4.6); s.add(this.finger, this.box(0.6, 0.6, 6.6, "#3a3f55", -3.75, 7.0, 1.6), this.box(0.6, 7, 0.6, "#3a3f55", -3.75, 3.5, -1.5));
    s.add(this.you);
    for (const [skinC, shirt, legs] of [["#e0a070", "#8a4fb0", "#2b2b33"], ["#d8d8d8", "#7d8597", "#4a5060"], ["#f2c230", "#d86f2a", "#27518f"]]) { const n = this.person(skinC, shirt, legs); this.crowd.push(n); s.add(n); }
    for (let i = 0; i < 5; i++) { const n = this.person(["#e0a070", "#f1cfa8", "#8d5a3b", "#f2c230", "#c98f62"][i], "#e8772e", "#39415a", true); this.inspectors.push(n); s.add(n); }
  }
  private walk(p: THREE.Group, to: THREE.Vector3, speed = 4.2) {
    const from = p.position.clone(), d = from.distanceTo(to); if (d < 0.05) return Promise.resolve();
    p.rotation.y = Math.atan2(to.x - from.x, to.z - from.z); this.walking.add(p);
    return this.tween((d / speed) * 1000, (k) => p.position.lerpVectors(from, to, k)).then(() => { this.walking.delete(p); for (const l of p.userData.limbs) l.rotation.x = 0; });
  }
  reset() {
    this.tweens = []; this.walking.clear();
    this.you.visible = true; this.you.scale.setScalar(1); this.you.position.set(1.2, 0, 8.2); this.you.rotation.y = Math.PI; for (const l of this.you.userData.limbs) l.rotation.x = 0;
    this.doorHinge.rotation.y = this.carHinge.rotation.y = 0; this.finger.position.y = 3.2; this.key.position.y = 0.62;
    for (const n of [...this.crowd, ...this.inspectors]) n.visible = false;
    for (const l of this.lamps) { l.material.color.set("#5d5648"); l.material.emissive.set("#000"); }
  }
  lamp(n: number, on: "working" | "retrying" | "done" | "stopped") {
    const m = this.lamps[n - 1].material, c = { working: "#ffc93d", retrying: "#ff7a1a", done: "#4be07c", stopped: "#ff3b4e" }[on];
    m.color.set(c); m.emissive.set(c); m.emissiveIntensity = on === "done" ? 0.8 : 1.5;
  }
  approach() { return this.walk(this.you, this.spot[this.target].clone().add(V(this.target === "door" ? 1.1 : 0, 0, 3.0))); }
  crowdArrives() {
    const s = this.spot[this.target];
    this.crowd.forEach((n, i) => { n.visible = true; n.position.set(s.x - 5 - i, 0, s.z + 6); this.walk(n, V(s.x - 0.6 - i * 0.1, 0, s.z + 0.5 + i * 1.45)).then(() => (n.rotation.y = Math.PI)); });
  }
  admit(who: string) {
    if (who === "You") return void this.walk(this.you, this.spot[this.target].clone().add(V(1.1, 0, 0.2)), 5).then(() => (this.you.rotation.y = Math.PI));
    const i = ["Builderman's cousin", "Guest 1337", "Noob #4"].indexOf(who); if (i >= 0) this.walk(this.crowd[i], V(14 + i, 0, 9 + i), 6).then(() => (this.crowd[i].visible = false));
  }
  async press(opened: boolean, rehearsal: boolean) {
    const down = rehearsal ? 1.42 : 1.02;
    await this.tween(260, (k) => (this.finger.position.y = 3.2 + (down - 3.2) * k));
    if (!rehearsal) this.key.position.y = 0.34;
    await this.tween(140, () => {}); this.key.position.y = 0.62;
    await this.tween(420, (k) => (this.finger.position.y = down + (3.2 - down) * k));
  }
  async open() {
    if (this.target === "car") {
      await this.tween(700, (k) => (this.carHinge.rotation.y = 1.15 * k));
      await this.walk(this.you, V(7.0, 0, 2.3), 3);
      this.you.position.set(7.35, 0.62, 0.95); this.you.rotation.y = Math.PI / 2 - 0.42; const l = this.you.userData.limbs; l[2].rotation.x = l[3].rotation.x = -1.5; l[0].rotation.x = l[1].rotation.x = -1.2; this.you.scale.setScalar(0.72);
      await this.tween(600, (k) => (this.carHinge.rotation.y = 1.15 * (1 - k * 0.45)));
    } else {
      await this.tween(1000, (k) => (this.doorHinge.rotation.y = 1.9 * k));
      await this.walk(this.you, V(0.25, 0, 1.4)); await this.walk(this.you, V(0.25, 0, -2.2)); this.you.rotation.y = 0;
    }
  }
  inspect(i: number) {
    const n = this.inspectors[i], s = this.spot[this.target]; n.visible = true; n.position.set(-11 + i, 0, 10);
    const slot = this.target === "car" ? V(3.4 + i * 1.75, 0, 4.7 + (i % 2) * 0.5) : V(s.x - 3 + i * 1.6, 0, s.z + (i % 2) * 0.7 + (i === 2 ? 1.4 : 0));
    this.walk(n, slot, 9).then(() => (n.rotation.y = Math.PI + 0.25 * (2 - i) * -1));
  }
  async leave() { await this.walk(this.you, V(3, 0, 13), 5); }
}
