// Small WebGL toolkit on three.js: outlined boxes, glows, tubes and an orbiting ortho camera.
const T = window.THREE;

export const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
export const C = {
	bid: rgb('#4fd1b5'),
	ask: rgb('#ff9466'),
	hot: rgb('#b67cff'),
	pale: rgb('#ece8f5'),
	dim: rgb('#8d889b'),
	slab: rgb('#4a4658'),
	bad: rgb('#ff4d5e')
};

/** A keyed set of boxes that glide to their targets. One draw call. */
export class Boxes {
	constructor(scene, max, { ghost = false } = {}) {
		this.items = new Map();
		this.max = max;
		const geo = new T.BoxGeometry(1, 1, 1);
		this.color = new T.InstancedBufferAttribute(new Float32Array(max * 3), 3);
		this.style = new T.InstancedBufferAttribute(new Float32Array(max * 4), 4);
		geo.setAttribute('iColor', this.color);
		geo.setAttribute('iStyle', this.style); // face, edge, alpha, hatch
		const mat = new T.ShaderMaterial({
			transparent: ghost,
			depthWrite: !ghost,
			vertexShader: `
				attribute vec3 iColor; attribute vec4 iStyle;
				varying vec3 vC, vP, vN, vS, vW; varying vec4 vStyle;
				void main() {
					vC = iColor; vStyle = iStyle; vP = position; vN = normal;
					vS = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
					vec4 w = instanceMatrix * vec4(position, 1.0); vW = w.xyz;
					gl_Position = projectionMatrix * modelViewMatrix * w;
				}`,
			fragmentShader: `
				varying vec3 vC, vP, vN, vS, vW; varying vec4 vStyle;
				void main() {
					vec3 n = abs(vN);
					vec3 d = (0.5 - abs(vP)) * vS + n * 1e3;
					float e = min(d.x, min(d.y, d.z));
					float px = fwidth(e) + 1e-4;
					float edge = 1.0 - smoothstep(px * 0.7, px * 1.7, e);
					float inner = exp(-e * 7.0) * 0.22;
					float shade = vN.y > 0.5 ? 1.0 : (n.z > 0.5 ? 0.62 : 0.4);
					float grad = 0.72 + 0.28 * (vP.y + 0.5);
					float hx = (vW.x + vW.y + vW.z) * 5.0;
					float hatch = smoothstep(0.35, 0.5, abs(fract(hx) - 0.5) * 2.0) * vStyle.w;
					float face = vStyle.x * shade * grad * (1.0 - 0.6 * hatch) + inner * vStyle.y;
					vec3 col = vC * max(face, 0.0) + mix(vC, vec3(1.0), 0.25) * edge * vStyle.y;
					gl_FragColor = vec4(col, ${ghost ? 'max(edge * 0.9, 0.06) * vStyle.z' : '1.0'});
					${ghost ? '' : 'if (vStyle.z < 0.02) discard; gl_FragColor.rgb *= vStyle.z;'}
				}`
		});
		this.mesh = new T.InstancedMesh(geo, mat, max);
		this.mesh.frustumCulled = false;
		this.mesh.count = 0;
		scene.add(this.mesh);
		this.keys = [];
		this.epoch = 0;
		this.m = new T.Matrix4();
	}
	begin() {
		this.epoch++;
	}
	/** pos is the centre of the bottom face; size is w,h,d. */
	put(key, pos, size, color, [face = 0.5, edge = 0.7, alpha = 1, hatch = 0] = [], opt = {}) {
		let it = this.items.get(key);
		const to = [...pos, ...size, ...color, face, edge, alpha, hatch];
		if (!it) {
			it = { now: to.slice(), data: opt.data, rate: 9 };
			if (opt.from) opt.from.forEach((v, i) => (it.now[i] = v));
			else it.now[4] = 0.001;
			it.now[11] = 0;
			this.items.set(key, it);
		}
		it.to = to;
		it.data = opt.data;
		it.rate = opt.rate ?? 9;
		it.epoch = this.epoch;
	}
	end() {
		for (const it of this.items.values())
			if (it.epoch !== this.epoch && !it.dying) {
				it.dying = true;
				it.to = it.to.slice();
				it.to[11] = 0;
				it.to[4] = Math.max(0.001, it.to[4] * 0.15);
			} else if (it.epoch === this.epoch) it.dying = false;
	}
	step(dt, snap) {
		let moving = false;
		let i = 0;
		this.keys.length = 0;
		const e = this.m.elements;
		for (const [key, it] of this.items) {
			const k = snap ? 1 : 1 - Math.exp(-it.rate * dt);
			let far = 0;
			for (let j = 0; j < 13; j++) {
				const d = it.to[j] - it.now[j];
				far = Math.max(far, Math.abs(d));
				it.now[j] = Math.abs(d) < 0.002 ? it.to[j] : it.now[j] + d * k;
			}
			if (far > 0.002) moving = true;
			if (it.dying && it.now[11] < 0.03) {
				this.items.delete(key);
				continue;
			}
			if (i >= this.max) continue;
			const n = it.now;
			e.fill(0);
			e[0] = n[3];
			e[5] = n[4];
			e[10] = n[5];
			e[12] = n[0];
			e[13] = n[1] + n[4] / 2;
			e[14] = n[2];
			e[15] = 1;
			this.mesh.setMatrixAt(i, this.m);
			this.color.array.set(n.slice(6, 9), i * 3);
			this.style.array.set(n.slice(9, 13), i * 4);
			this.keys.push(key);
			i++;
		}
		this.mesh.count = i;
		this.mesh.instanceMatrix.needsUpdate = this.color.needsUpdate = this.style.needsUpdate = true;
		return moving;
	}
	now(key) {
		return this.items.get(key)?.now;
	}
}

/** Soft additive round points, rewritten every frame. */
export class Glows {
	constructor(scene, max, dot = false) {
		this.max = max;
		const g = (this.geo = new T.BufferGeometry());
		this.p = new T.Float32BufferAttribute(new Float32Array(max * 3), 3);
		this.c = new T.Float32BufferAttribute(new Float32Array(max * 4), 4);
		this.s = new T.Float32BufferAttribute(new Float32Array(max), 1);
		g.setAttribute('position', this.p);
		g.setAttribute('aC', this.c);
		g.setAttribute('aS', this.s);
		this.mat = new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			depthTest: dot,
			blending: T.AdditiveBlending,
			uniforms: { uK: { value: 20 } },
			vertexShader: `attribute vec4 aC; attribute float aS; uniform float uK; varying vec4 vC;
				void main(){ vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); gl_PointSize = max(1.5, aS * uK); }`,
			fragmentShader: `varying vec4 vC;
				void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
				float a = ${dot ? 'smoothstep(1.0, 0.7, r)' : 'pow(1.0 - r, 2.4) + smoothstep(0.2, 0.08, r) * 0.9'};
				gl_FragColor = vec4(vC.rgb * a * vC.a, a * vC.a); }`
		});
		this.pts = new T.Points(g, this.mat);
		this.pts.frustumCulled = false;
		scene.add(this.pts);
		this.n = 0;
	}
	begin() {
		this.n = 0;
	}
	add(x, y, z, size, c, a = 1) {
		const i = this.n;
		if (i >= this.max) return;
		this.p.array.set([x, y, z], i * 3);
		this.c.array.set([c[0], c[1], c[2], a], i * 4);
		this.s.array[i] = size;
		this.n++;
	}
	end(k) {
		this.geo.setDrawRange(0, this.n);
		this.p.needsUpdate = this.c.needsUpdate = this.s.needsUpdate = true;
		this.mat.uniforms.uK.value = k;
	}
}

/** Hairlines with per-vertex colour. set() takes flat [x,y,z,r,g,b,a] vertices. */
export class Lines {
	constructor(scene, max) {
		this.max = max;
		this.geo = new T.BufferGeometry();
		this.p = new T.Float32BufferAttribute(new Float32Array(max * 3), 3);
		this.c = new T.Float32BufferAttribute(new Float32Array(max * 4), 4);
		this.geo.setAttribute('position', this.p);
		this.geo.setAttribute('aC', this.c);
		const mat = new T.ShaderMaterial({
			transparent: true,
			depthWrite: false,
			vertexShader: `attribute vec4 aC; varying vec4 vC; void main(){ vC = aC; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
			fragmentShader: `varying vec4 vC; void main(){ gl_FragColor = vC; }`
		});
		this.obj = new T.LineSegments(this.geo, mat);
		this.obj.frustumCulled = false;
		scene.add(this.obj);
	}
	set(verts) {
		const n = Math.min(verts.length / 7, this.max);
		for (let i = 0; i < n; i++) {
			for (let j = 0; j < 3; j++) this.p.array[i * 3 + j] = verts[i * 7 + j];
			for (let j = 0; j < 4; j++) this.c.array[i * 4 + j] = verts[i * 7 + 3 + j];
		}
		this.geo.setDrawRange(0, n);
		this.p.needsUpdate = this.c.needsUpdate = true;
	}
}
export const seg = (out, a, b, c, a0, a1 = a0) => out.push(...a, ...c, a0, ...b, ...c, a1);

/** Glowing arcs that carry a pulse. */
export class Arcs {
	constructor(scene) {
		this.scene = scene;
		this.live = new Map();
	}
	begin() {
		this.used = new Set();
	}
	/** head 0..1 is where the pulse is; keep is the brightness the trail settles to. */
	draw(key, a, b, color, head, { lift = 3, keep = 0.25, r = 0.045 } = {}) {
		const id = `${key}|${[...a, ...b].map((v) => v.toFixed(1)).join()}`;
		this.used.add(id);
		let m = this.live.get(id);
		if (!m) {
			const pts = [];
			for (let i = 0; i <= 4; i++) {
				const t = i / 4;
				pts.push(
					new T.Vector3(
						a[0] + (b[0] - a[0]) * t,
						a[1] + (b[1] - a[1]) * t + 4 * lift * t * (1 - t),
						a[2] + (b[2] - a[2]) * t
					)
				);
			}
			const curve = new T.CatmullRomCurve3(pts);
			m = new T.Mesh(
				new T.TubeGeometry(curve, 48, r, 6, false),
				new T.ShaderMaterial({
					transparent: true,
					depthWrite: false,
					blending: T.AdditiveBlending,
					uniforms: { h: { value: 0 }, k: { value: 0 }, c: { value: new T.Vector3(...color) } },
					vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
					fragmentShader: `uniform float h, k; uniform vec3 c; varying vec2 vUv;
						void main(){ float t = vUv.x; if (t > h) discard;
						float tail = exp(-(h - t) * 6.0) * (1.0 - smoothstep(1.0, 1.35, h));
						gl_FragColor = vec4(mix(c, vec3(1.0), tail * 0.5) * (k + tail), 1.0); }`
				})
			);
			m.frustumCulled = false;
			m.curve = curve;
			this.scene.add(m);
			this.live.set(id, m);
		}
		m.material.uniforms.h.value = head;
		m.material.uniforms.k.value = keep;
		return head < 1 ? m.curve.getPoint(Math.max(0, head)) : null;
	}
	end() {
		for (const [id, m] of this.live)
			if (!this.used.has(id)) {
				this.scene.remove(m);
				m.geometry.dispose();
				m.material.dispose();
				this.live.delete(id);
			}
	}
}

/** Text lying on the floor. dir 'x' reads along +x, 'z' reads into the scene. */
export function floorText(
	scene,
	text,
	x,
	z,
	h,
	{ dir = 'x', align = 'left', color = '#8d889b' } = {}
) {
	const cv = document.createElement('canvas');
	const font = '500 44px "Space Mono", ui-monospace, monospace';
	let g = cv.getContext('2d');
	g.font = font;
	cv.width = Math.ceil(g.measureText(text).width) + 8;
	cv.height = 60;
	g = cv.getContext('2d');
	g.font = font;
	g.fillStyle = color;
	g.textBaseline = 'middle';
	g.fillText(text, 4, 32);
	const w = (h * cv.width) / cv.height;
	const s = align === 'right' ? -w : align === 'center' ? -w / 2 : 0;
	const y = 0.02;
	const quad =
		dir === 'x'
			? [x + s, y, z + h / 2, x + s + w, y, z + h / 2, x + s + w, y, z - h / 2, x + s, y, z - h / 2]
			: [
					x - h / 2,
					y,
					z - s,
					x - h / 2,
					y,
					z - s - w,
					x + h / 2,
					y,
					z - s - w,
					x + h / 2,
					y,
					z - s
				];
	const uv = dir === 'x' ? [0, 0, 1, 0, 1, 1, 0, 1] : [0, 1, 1, 1, 1, 0, 0, 0];
	const geo = new T.BufferGeometry();
	geo.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(quad), 3));
	geo.setAttribute('uv', new T.Float32BufferAttribute(new Float32Array(uv), 2));
	geo.setIndex([0, 1, 2, 0, 2, 3]);
	const tex = new T.CanvasTexture(cv);
	tex.anisotropy = 8;
	const mesh = new T.Mesh(
		geo,
		new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, side: T.DoubleSide })
	);
	scene.add(mesh);
	return mesh;
}

export class Camera {
	constructor() {
		this.cam = new T.OrthographicCamera(-1, 1, 1, -1, -200, 400);
		this.now = { az: -0.5, el: 0.56, k: 20, x: 0, y: 0, z: 0 };
		this.to = { ...this.now };
	}
	basis(s = this.to) {
		const [ca, sa, ce, se] = [Math.cos(s.az), Math.sin(s.az), Math.cos(s.el), Math.sin(s.el)];
		return { r: [ca, 0, -sa], u: [-sa * se, ce, -ca * se], f: [sa * ce, se, ca * ce] };
	}
	/** Frame a world box inside a pixel rect of the canvas. */
	fit([lo, hi], rect, size, angles) {
		Object.assign(this.to, angles);
		const { r, u } = this.basis();
		const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
		let [x0, x1, y0, y1] = [1e9, -1e9, 1e9, -1e9];
		for (let i = 0; i < 8; i++) {
			const p = [i & 1 ? hi[0] : lo[0], i & 2 ? hi[1] : lo[1], i & 4 ? hi[2] : lo[2]];
			x0 = Math.min(x0, dot(p, r));
			x1 = Math.max(x1, dot(p, r));
			y0 = Math.min(y0, dot(p, u));
			y1 = Math.max(y1, dot(p, u));
		}
		const k = (this.to.k = Math.min(rect.w / (x1 - x0), rect.h / (y1 - y0)));
		const cx = (x0 + x1) / 2 - (rect.x + rect.w / 2 - size.w / 2) / k;
		const cy = (y0 + y1) / 2 + (rect.y + rect.h / 2 - size.h / 2) / k;
		this.to.x = r[0] * cx + u[0] * cy;
		this.to.y = r[1] * cx + u[1] * cy;
		this.to.z = r[2] * cx + u[2] * cy;
	}
	pan(dx, dy) {
		const { r, u } = this.basis();
		'xyz'.split('').forEach((a, i) => (this.to[a] -= (r[i] * dx - u[i] * dy) / this.to.k));
	}
	zoom(f, px, py, size) {
		const k = Math.min(220, Math.max(7, this.to.k * f));
		const g = k / this.to.k;
		this.pan((size.w / 2 - px) * (1 - 1 / g) * 1, (size.h / 2 - py) * (1 - 1 / g));
		this.to.k = k;
	}
	step(dt, size, snap) {
		let moving = false;
		const t = snap ? 1 : 1 - Math.exp(-7 * dt);
		for (const a in this.to) {
			const d = this.to[a] - this.now[a];
			if (Math.abs(d) > 0.0005) moving = true;
			this.now[a] = moving ? this.now[a] + d * t : this.to[a];
		}
		const s = this.now;
		const { f } = this.basis(s);
		const c = this.cam;
		c.left = -size.w / 2 / s.k;
		c.right = -c.left;
		c.top = size.h / 2 / s.k;
		c.bottom = -c.top;
		c.position.set(s.x + f[0] * 60, s.y + f[1] * 60, s.z + f[2] * 60);
		c.lookAt(s.x, s.y, s.z);
		c.updateProjectionMatrix();
		c.updateMatrixWorld();
		return moving;
	}
	project([x, y, z], size) {
		const s = this.now;
		const { r, u } = this.basis(s);
		const d = [x - s.x, y - s.y, z - s.z];
		return [
			size.w / 2 + (d[0] * r[0] + d[1] * r[1] + d[2] * r[2]) * s.k,
			size.h / 2 - (d[0] * u[0] + d[1] * u[1] + d[2] * u[2]) * s.k
		];
	}
}
