import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BINS, HEADS, PLATES, isFull, isHead, weight, type Plate } from './record';

export type Run = {
	tokens: string[];
	markers: number[];
	labels: string[];
	plates: Plate[];
};

export type View = 'overview' | 'layer' | 'side';

export type Choice = {
	plate: number;
	/** Which answer's marker is followed. */
	option: number;
	/** Probability of each answer, read at the chosen plate. */
	probabilities: number[];
};

type Events = {
	hover: (tip: { x: number; y: number; text: string } | null) => void;
	pick: (plate: number) => void;
};

/** Room along the model: between two layers, and opened up in front of the chosen one. */
const GAP = 1.1;
const ROW = 0.2;
const WIDE = 4.2;
/** Where the column of token nodes stands, beside a plate. */
const EDGE = WIDE / 2 + 0.35;

const VIOLET = new THREE.Color('#a77bff');
const PINK = new THREE.Color('#ff6fb5');
const SLATE = new THREE.Color('#7f8bb0');
const GOLD = new THREE.Color('#ffd166');

const tintOf = (plate: number) => (isHead(plate) ? PINK : isFull(plate) ? VIOLET : SLATE);

/** Colour for a value from -1 to 1: teal below zero, dark at zero, violet to white above. */
function heat(value: number): [number, number, number] {
	const v = Math.sign(value) * Math.min(1, Math.abs(value)) ** 0.5;
	const t = Math.min(1, Math.abs(v));
	const [r, g, b] = v < 0 ? [45, 212, 191] : [167, 123, 255];
	const white = Math.max(0, t - 0.75) * 4;
	const mix = (c: number) => Math.round(14 + (c - 14) * t + (255 - c) * white * 0.7);
	return [mix(r), mix(g), mix(b)];
}

function texture(width: number, height: number, value: (x: number, y: number) => number) {
	const data = new Uint8Array(width * height * 4);
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			// The first row of the data is the bottom of a plane.
			const at = ((height - 1 - y) * width + x) * 4;
			data.set([...heat(value(x, y)), 255], at);
		}
	}
	const map = new THREE.DataTexture(data, width, height);
	map.colorSpace = THREE.SRGBColorSpace;
	map.magFilter = THREE.NearestFilter;
	map.needsUpdate = true;
	return map;
}

function label(
	text: string,
	height = 0.3,
	colour = '#e8e6f0',
	align: 'left' | 'center' = 'center'
) {
	const canvas = document.createElement('canvas');
	const brush = canvas.getContext('2d')!;
	const font = '500 48px Inter, system-ui, sans-serif';
	brush.font = font;
	canvas.width = Math.ceil(brush.measureText(text).width) + 16;
	canvas.height = 64;
	brush.font = font;
	brush.fillStyle = colour;
	brush.textBaseline = 'middle';
	brush.fillText(text, 8, 34);
	const map = new THREE.CanvasTexture(canvas);
	map.colorSpace = THREE.SRGBColorSpace;
	const sprite = new THREE.Sprite(
		new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, depthTest: false })
	);
	sprite.scale.set((height * canvas.width) / canvas.height, height, 1);
	if (align === 'left') sprite.center.set(0, 0.5);
	return sprite;
}

/** A flat picture standing across the model, facing back along it. */
function sheet(width: number, height: number, map: THREE.Texture, opacity = 1) {
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(width, height),
		new THREE.MeshBasicMaterial({
			map,
			transparent: true,
			opacity,
			side: THREE.DoubleSide,
			depthWrite: opacity > 0.85
		})
	);
	mesh.rotation.y = -Math.PI / 2;
	return mesh;
}

function outline(width: number, height: number, colour: THREE.Color, opacity: number) {
	const line = new THREE.LineSegments(
		new THREE.EdgesGeometry(new THREE.PlaneGeometry(width, height)),
		new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity })
	);
	line.rotation.y = -Math.PI / 2;
	return line;
}

function release(root: THREE.Object3D) {
	root.traverse((child) => {
		const mesh = child as THREE.Mesh;
		mesh.geometry?.dispose();
		for (const material of [mesh.material ?? []].flat()) {
			(material as THREE.MeshBasicMaterial).map?.dispose();
			material.dispose();
		}
	});
	root.clear();
}

export function createScene(canvas: HTMLCanvasElement, events: Events) {
	const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
	renderer.setPixelRatio(Math.min(2, devicePixelRatio));
	const scene = new THREE.Scene();
	scene.background = new THREE.Color('#06050a');
	const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 400);
	const controls = new OrbitControls(camera, canvas);
	controls.enableDamping = true;
	controls.dampingFactor = 0.09;
	// The page keeps the wheel; Ctrl or full screen gives it to the model.
	controls.enableZoom = false;

	const composer = new EffectComposer(renderer);
	composer.addPass(new RenderPass(scene, camera));
	const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.34, 0.3, 0.5);
	composer.addPass(bloom);
	composer.addPass(new OutputPass());

	const world = new THREE.Group();
	scene.add(world);
	const still = matchMedia('(prefers-reduced-motion: reduce)').matches;

	let run: Run | null = null;
	let choice: Choice = { plate: PLATES - 1, option: 0, probabilities: [] };
	let view: View = 'overview';
	let pickable: THREE.Mesh[] = [];
	let flows: THREE.Curve<THREE.Vector3>[] = [];
	let sparks: THREE.Points | null = null;
	const goal = { position: new THREE.Vector3(), target: new THREE.Vector3(), moving: false };

	const inside = () => view === 'layer' && choice.plate > 0;
	/** Where a plate stands along the model. */
	const at = (plate: number) => plate * GAP + (isHead(plate) ? GAP : 0);
	const length = () => at(PLATES - 1) + 4;
	const rowY = (token: number) => ((run!.tokens.length - 1) / 2 - token) * ROW;
	const node = (plate: number, token: number) => new THREE.Vector3(at(plate), rowY(token), EDGE);
	/** The room the drawing takes, for the camera to fit. */
	const bounds = new THREE.Box3();

	/** Stands the camera off along `from`, just far enough for the whole box to show. */
	function frame(jump = false) {
		if (!run) return;
		const tall = run.tokens.length * ROW;
		const narrow = camera.aspect < 1;
		if (inside()) {
			bounds.set(
				new THREE.Vector3(-2.6, -tall / 2 - 1.2, -0.5),
				new THREE.Vector3(28.5, tall / 2 + 2.6, 0.5)
			);
		} else {
			bounds.set(
				new THREE.Vector3(-0.5, -tall / 2 - 1, -WIDE / 2),
				new THREE.Vector3(length() + 2.5, tall / 2 + 1, EDGE + 1)
			);
		}
		const from = inside()
			? new THREE.Vector3(narrow ? -0.55 : -0.16, 0.14, 1)
			: view === 'side'
				? new THREE.Vector3(0, 0, 1)
				: new THREE.Vector3(narrow ? -1.6 : -0.62, 0.34, narrow ? 0.55 : 0.72);
		from.normalize();
		// Turning stops short of looking straight down the model, where its plates hide each other.
		const limit = narrow ? 1.3 : 1.05;
		controls.minAzimuthAngle = -limit;
		controls.maxAzimuthAngle = limit;
		// The points that must show. The whole model is a long prism with the answers past its end,
		// so its own ends fit much closer than a box around it would.
		const points: THREE.Vector3[] = [];
		const ends = inside() ? [bounds.min.x, bounds.max.x] : [at(0) - 0.5, at(PLATES - 1)];
		for (const x of ends) {
			for (const y of [bounds.min.y, bounds.max.y]) {
				for (const z of inside() ? [0] : [-WIDE / 2, EDGE + 0.6]) {
					points.push(new THREE.Vector3(x, y, z));
				}
			}
		}
		const right = new THREE.Vector3().crossVectors(camera.up, from).normalize();
		const up = new THREE.Vector3().crossVectors(from, right);
		if (!inside()) {
			// The answers' words run to the right on screen, whichever way the model is turned.
			for (const y of [-2.2, 2.2]) {
				const start = new THREE.Vector3(at(PLATES - 1) + 4.8, y, EDGE);
				points.push(start, start.clone().addScaledVector(right, 6.5));
			}
		}

		const half = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
		const middle = bounds.getCenter(new THREE.Vector3());
		let distance = bounds.getSize(new THREE.Vector3()).length();
		// Perspective makes the near end larger, so centre and size are settled in a few rounds.
		for (let round = 0; round < 8; round++) {
			let [left, rightmost, low, high] = [Infinity, -Infinity, Infinity, -Infinity];
			for (const spot of points) {
				const offset = spot.clone().sub(middle);
				const depth = Math.max(1, distance - offset.dot(from)) * half;
				const x = offset.dot(right) / (depth * camera.aspect);
				const y = offset.dot(up) / depth;
				[left, rightmost] = [Math.min(left, x), Math.max(rightmost, x)];
				[low, high] = [Math.min(low, y), Math.max(high, y)];
			}
			middle.addScaledVector(right, ((left + rightmost) / 2) * distance * half * camera.aspect);
			middle.addScaledVector(up, ((low + high) / 2) * distance * half);
			distance *= Math.max((rightmost - left) / 2, (high - low) / 2) / 0.94;
		}
		goal.target.copy(middle);
		goal.position.copy(middle).addScaledVector(from, distance);
		goal.moving = !jump && !still;
		if (!goal.moving) {
			camera.position.copy(goal.position);
			controls.target.copy(goal.target);
		}
	}

	/** The size that all but the largest few of a plate's values stay under. */
	const usual = (values: Int8Array) =>
		Math.max(1, Int8Array.from(values, Math.abs).sort()[Math.floor(values.length * 0.985)]);

	/** Curves from the tokens a marker reads, on one plate, to the marker on the next. */
	function fibres(plate: number, segments: number[], colours: number[]) {
		const { markers, plates } = run!;
		const n = run!.tokens.length;
		markers.forEach((marker, m) => {
			const chosen = m === choice.option;
			const row = plates[plate].attention.subarray(marker * n, (marker + 1) * n);
			const strongest = Array.from(row, (byte, token) => ({ token, share: weight(byte) }))
				.sort((a, b) => b.share - a.share)
				.slice(0, chosen ? 7 : 2);
			const front = plate === choice.plate;
			for (const { token, share } of strongest) {
				const from = node(plate - 1, token);
				const to = node(plate, marker);
				const middle = from.clone().add(to).multiplyScalar(0.5);
				middle.z += 0.4 + Math.abs(token - marker) * 0.025;
				const curve = new THREE.QuadraticBezierCurve3(from, middle, to);
				const strength =
					Math.min(1, 0.08 + share * 2.2) * (chosen ? (front ? 1 : 0.55) : front ? 0.2 : 0.08);
				const colour = (chosen ? VIOLET : SLATE).clone().multiplyScalar(strength);
				const points = curve.getPoints(14);
				for (let i = 1; i < points.length; i++) {
					segments.push(...points[i - 1].toArray(), ...points[i].toArray());
					colours.push(...colour.toArray(), ...colour.toArray());
				}
				if (chosen && share > 0.04) flows.push(curve);
			}
		});
	}

	/**
	 * The chosen layer by itself, as a circuit read from left to right: the tokens that come in,
	 * attention and its heads, the feed-forward block, and the tokens that go out.
	 */
	function insides() {
		const { tokens, markers, plates } = run!;
		const n = tokens.length;
		const p = choice.plate;
		const plate = plates[p];
		const marker = markers[choice.option];
		const tall = n * ROW;
		const tint = tintOf(p);
		const top = tall / 2;
		const y = rowY(marker);

		const flat = (
			width: number,
			height: number,
			map: THREE.Texture,
			x: number,
			colour: THREE.Color,
			data?: Record<string, unknown>
		) => {
			const geometry = new THREE.PlaneGeometry(width, height);
			const mesh = new THREE.Mesh(
				geometry,
				new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide })
			);
			mesh.position.set(x, 0, 0);
			const edge = new THREE.LineSegments(
				new THREE.EdgesGeometry(geometry),
				new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity: 0.85 })
			);
			edge.position.copy(mesh.position);
			world.add(mesh, edge);
			if (data) {
				mesh.userData = data;
				pickable.push(mesh);
			}
		};
		const write = (text: string, x: number, at: number, height = 0.42, colour = '#e8e6f0') => {
			const sprite = label(text, height, colour);
			sprite.position.set(x, at, 0.02);
			world.add(sprite);
		};
		const line = (points: THREE.Vector3[], colour: THREE.Color, opacity: number) =>
			world.add(
				new THREE.Line(
					new THREE.BufferGeometry().setFromPoints(points),
					new THREE.LineBasicMaterial({
						color: colour,
						transparent: true,
						opacity,
						blending: THREE.AdditiveBlending,
						depthWrite: false
					})
				)
			);
		const wire = (a: THREE.Vector3, b: THREE.Vector3, colour: THREE.Color, opacity: number) => {
			const bend = (b.x - a.x) / 2;
			const curve = new THREE.CubicBezierCurve3(
				a,
				new THREE.Vector3(a.x + bend, a.y, 0.04),
				new THREE.Vector3(b.x - bend, b.y, 0.04),
				b
			);
			line(curve.getPoints(28), colour, opacity);
			if (opacity > 0.3) flows.push(curve);
		};
		const point = (x: number, at: number) => new THREE.Vector3(x, at, 0.04);
		/** A small box that stands for a step with no picture of its own. */
		const step = (x: number, at: number, text: string) => {
			const width = 2.1;
			const geometry = new THREE.PlaneGeometry(width, 0.7);
			const box = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#16131f' }));
			const edge = new THREE.LineSegments(
				new THREE.EdgesGeometry(geometry),
				new THREE.LineBasicMaterial({ color: tint })
			);
			box.position.set(x, at, 0);
			edge.position.set(x, at, 0.01);
			world.add(box, edge);
			write(text, x, at, 0.34);
		};

		const states = (of: Plate) => {
			const scaled = usual(of.states);
			return texture(BINS, n, (x, row) => of.states[row * BINS + x] / scaled);
		};
		const IN = 0.9;
		const NORM = 3.6;
		const MATRIX = 9;
		const HEAD = 15.2;
		const SUM = 17.9;
		const FEED = 21.6;
		const OUT = 26.6;
		const square = Math.min(tall, 7.4);
		const half = square / 2;

		flat(2.4, tall, states(plates[p - 1]), IN, SLATE, { kind: 'plate', plate: p - 1 });
		write('tokens in', IN, -top - 0.55);
		tokens.forEach((token, i) => {
			const sprite = label(token.trim() || '␣', 0.19, i === marker ? '#ffd166' : '#a9a5ba');
			sprite.center.set(1, 0.5);
			sprite.position.set(IN - 1.3, rowY(i), 0);
			world.add(sprite);
		});

		step(NORM, y, p === 1 ? '(no norm)' : 'LayerNorm');
		wire(point(IN + 1.2, y), point(NORM - 1.05, y), GOLD, 0.9);

		const matrix = texture(n, n, (x, row) => Math.sqrt(plate.attention[row * n + x] / 255));
		flat(square, square, matrix, MATRIX, tint, { kind: 'matrix' });
		write(`attention ${n} × ${n}`, MATRIX, -half - 0.55);
		wire(point(NORM + 1.05, y), point(MATRIX - half, y), GOLD, 0.9);
		// The marker's own row, outlined across the matrix.
		const rowAt = half - ((marker + 0.5) / n) * square;
		const thick = square / n / 2;
		line(
			[
				point(MATRIX - half, rowAt + thick),
				point(MATRIX + half, rowAt + thick),
				point(MATRIX + half, rowAt - thick),
				point(MATRIX - half, rowAt - thick),
				point(MATRIX - half, rowAt + thick)
			],
			GOLD,
			1
		);

		// Sixteen strips, one a head: where this marker's eye falls.
		for (let head = 0; head < HEADS; head++) {
			const start = (choice.option * HEADS + head) * n;
			const x = HEAD + (head - (HEADS - 1) / 2) * 0.24;
			flat(
				0.18,
				tall,
				texture(1, n, (_, row) => plate.heads[start + row] / 255),
				x,
				SLATE,
				{ kind: 'head', head }
			);
		}
		write('16 heads', HEAD, -top - 0.55);
		wire(point(MATRIX + half, rowAt), point(HEAD - 2, y), GOLD, 0.9);

		step(SUM, y, '+  norm');
		wire(point(HEAD + 2, y), point(SUM - 1.05, y), GOLD, 0.9);

		const cells = plate.feed.subarray(choice.option * BINS, (choice.option + 1) * BINS);
		flat(
			4,
			4,
			texture(8, 8, (x, row) => cells[row * 8 + x] / 127),
			FEED,
			tint,
			{ kind: 'feed' }
		);
		write(isHead(p) ? 'ReLU · 4,096' : 'GeGLU · 2,624', FEED, -2.55);
		wire(point(SUM + 1.05, y), point(FEED - 2, Math.max(-2, Math.min(2, y))), GOLD, 0.9);

		step(OUT - 2.3, y, '+');
		wire(point(FEED + 2, Math.max(-2, Math.min(2, y))), point(OUT - 3.35, y), GOLD, 0.9);
		flat(2.4, tall, states(plate), OUT, tint, { kind: 'plate', plate: p });
		write('tokens out', OUT, -top - 0.55);
		wire(point(OUT - 1.55, y), point(OUT - 1.2, y), GOLD, 0.9);

		// What the marker reads: from the tokens coming in to its row of the matrix.
		const row = plate.attention.subarray(marker * n, (marker + 1) * n);
		row.forEach((byte, i) => {
			const share = weight(byte);
			if (share < 0.012) return;
			wire(
				point(IN + 1.2, rowY(i)),
				point(MATRIX - half, rowAt),
				VIOLET,
				Math.min(0.85, 0.12 + share * 3)
			);
		});

		// The two ways round, which carry the input past each block.
		const skip = (from: number, to: number) => {
			const high = top + 1.3;
			const curve = new THREE.CubicBezierCurve3(
				point(from, y),
				point(from + 1, high * 1.25),
				point(to - 1, high * 1.25),
				point(to, y + 0.35)
			);
			line(curve.getPoints(40), tint, 0.55);
		};
		skip(IN + 1.35, SUM);
		skip(SUM + 0.3, OUT - 2.3);
		write('skip', (IN + SUM) / 2, top + 1.95, 0.34, '#8d8a9b');
		write('skip', (SUM + OUT) / 2 - 1, top + 1.95, 0.34, '#8d8a9b');
	}

	function sendSparks() {
		if (still || !flows.length) return;
		const geometry = new THREE.BufferGeometry();
		geometry.setAttribute(
			'position',
			new THREE.Float32BufferAttribute(new Float32Array(flows.length * 3), 3)
		);
		sparks = new THREE.Points(
			geometry,
			new THREE.PointsMaterial({
				color: '#efe6ff',
				size: 0.11,
				transparent: true,
				blending: THREE.AdditiveBlending,
				depthWrite: false
			})
		);
		sparks.frustumCulled = false;
		world.add(sparks);
	}

	function build() {
		release(world);
		pickable = [];
		flows = [];
		sparks = null;
		if (!run) return;
		if (inside()) {
			insides();
			sendSparks();
			return;
		}
		const { tokens, markers, plates, labels } = run;
		const n = tokens.length;
		const tall = n * ROW;
		const marker = markers[choice.option];

		const nodes = new THREE.InstancedMesh(
			new THREE.SphereGeometry(0.055, 10, 8),
			new THREE.MeshBasicMaterial(),
			PLATES * n
		);
		const place = new THREE.Object3D();
		const segments: number[] = [];
		const colours: number[] = [];

		plates.forEach((plate, p) => {
			const reached = p <= choice.plate;
			const front = p === choice.plate;
			const tint = tintOf(p);

			const scaled = usual(plate.states);
			const face = sheet(
				WIDE,
				tall,
				texture(BINS, n, (x, y) => plate.states[y * BINS + x] / scaled),
				front ? 0.82 : reached ? 0.34 : 0.05
			);
			face.position.x = at(p);
			face.userData = { kind: 'plate', plate: p };
			const edge = outline(WIDE, tall, tint, front ? 1 : reached ? 0.55 : 0.16);
			edge.position.x = at(p);
			world.add(face, edge);
			pickable.push(face);

			for (let token = 0; token < n; token++) {
				const moved = Math.max(plate.byAttention[token], plate.byFeed[token]) / 255;
				const isMarker = token === marker;
				place.position.copy(node(p, token));
				place.scale.setScalar(isMarker ? 1.7 : 0.5 + moved * 0.9);
				place.updateMatrix();
				nodes.setMatrixAt(p * n + token, place.matrix);
				const colour = (isMarker ? GOLD : tint)
					.clone()
					.multiplyScalar(!reached ? 0.12 : isMarker ? 1 : 0.18 + moved * 0.55);
				nodes.setColorAt(p * n + token, colour);
			}

			if (reached && p > 0) fibres(p, segments, colours);

			if (p === 0 || p === 1 || p % 5 === 0 || isHead(p)) {
				const text = p === 0 ? 'embed' : isHead(p) ? `head ${p - 28}` : String(p).padStart(2, '0');
				const sprite = label(text, 0.7, isHead(p) ? '#ff9bcd' : '#9d99ad');
				sprite.position.set(at(p), -tall / 2 - (p === PLATES - 1 ? 1.35 : 0.55), 0);
				world.add(sprite);
			}
		});
		world.add(nodes);

		const lines = new THREE.BufferGeometry();
		lines.setAttribute('position', new THREE.Float32BufferAttribute(segments, 3));
		lines.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
		world.add(
			new THREE.LineSegments(
				lines,
				new THREE.LineBasicMaterial({
					vertexColors: true,
					transparent: true,
					blending: THREE.AdditiveBlending,
					depthWrite: false
				})
			)
		);

		tokens.forEach((token, i) => {
			const isMarker = i === marker;
			const sprite = label(token.trim() || '␣', 0.21, isMarker ? '#ffd166' : '#b9b5c9', 'left');
			sprite.position.set(-0.2, rowY(i), EDGE + 0.25);
			world.add(sprite);
		});

		// The scorer and the answers, after the last layer.
		const end = at(PLATES - 1);
		const done = choice.plate === PLATES - 1;
		const scorer = label('scorer · 1,024 → 1', 0.6);
		scorer.position.set(end + 2, tall / 2 + 0.45, 0);
		world.add(scorer);
		labels.forEach((name, i) => {
			const share = done ? choice.probabilities[i] : 0;
			const spot = new THREE.Vector3(end + 4, ((labels.length - 1) / 2 - i) * 1.5, EDGE);
			const orb = new THREE.Mesh(
				new THREE.SphereGeometry(0.14 + share * 0.3, 24, 18),
				new THREE.MeshBasicMaterial({ color: GOLD.clone().multiplyScalar(0.2 + share * 0.8) })
			);
			orb.position.copy(spot);
			const from = node(PLATES - 1, markers[i]);
			const bend = new THREE.QuadraticBezierCurve3(
				from,
				new THREE.Vector3(end + 2, from.y, EDGE),
				spot
			);
			const wire = new THREE.Line(
				new THREE.BufferGeometry().setFromPoints(bend.getPoints(24)),
				new THREE.LineBasicMaterial({
					color: GOLD,
					transparent: true,
					opacity: 0.12 + share * 0.85
				})
			);
			const text = done ? `${name}  ${(share * 100).toFixed(1)}%` : name;
			const sprite = label(text, 0.75, done ? '#ffe3a3' : '#8d8a9b', 'left');
			sprite.position.set(spot.x + 0.85, spot.y, EDGE);
			world.add(orb, wire, sprite);
			if (share > 0.04) flows.push(bend);
		});

		sendSparks();
	}

	const ray = new THREE.Raycaster();
	const pointer = new THREE.Vector2();
	let pressed: { x: number; y: number } | null = null;

	function under(event: PointerEvent) {
		pointer.set(
			(event.offsetX / canvas.clientWidth) * 2 - 1,
			1 - (event.offsetY / canvas.clientHeight) * 2
		);
		ray.setFromCamera(pointer, camera);
		const hits = ray.intersectObjects(pickable);
		// A faint plate lets the parts behind it be read.
		return (
			hits.find((h) => h.object.userData.kind !== 'plate') ??
			hits.find((h) => h.object.userData.plate === choice.plate) ??
			hits[0]
		);
	}

	function describe(hit: THREE.Intersection): string {
		const { tokens, markers, plates } = run!;
		const n = tokens.length;
		const plate = plates[choice.plate];
		const uv = hit.uv!;
		const data = hit.object.userData;
		const word = (i: number) => tokens[i].trim() || '␣';
		const row = Math.min(n - 1, Math.floor((1 - uv.y) * n));
		if (data.kind === 'matrix') {
			const column = Math.min(n - 1, Math.floor(uv.x * n));
			const share = weight(plate.attention[row * n + column]);
			return `${word(row)} → ${word(column)} · ${(share * 100).toFixed(1)}%`;
		}
		if (data.kind === 'head') {
			const share = weight(plate.heads[(choice.option * HEADS + data.head) * n + row]);
			return `head ${data.head + 1} → ${word(row)} · ${(share * 100).toFixed(1)}%`;
		}
		if (data.kind === 'feed') {
			const cell = Math.min(7, Math.floor((1 - uv.y) * 8)) * 8 + Math.min(7, Math.floor(uv.x * 8));
			const value = (plate.feed[choice.option * BINS + cell] / 127) * plate.ff;
			return `${word(markers[choice.option])} · feed-forward bin ${cell + 1} · ${value.toFixed(3)}`;
		}
		const column = Math.min(BINS - 1, Math.max(0, Math.floor(uv.x * BINS)));
		const own = plates[data.plate];
		const value = (own.states[row * BINS + column] / 127) * own.state;
		const where = data.plate === 0 ? 'embeddings' : `layer ${data.plate}`;
		return `${where} · ${word(row)} · values ${column * 16 + 1}–${column * 16 + 16}: ${value.toFixed(3)}`;
	}

	canvas.onpointerdown = (event) => {
		pressed = { x: event.clientX, y: event.clientY };
		goal.moving = false;
	};
	canvas.onpointerup = (event) => {
		const tapped = pressed && Math.hypot(event.clientX - pressed.x, event.clientY - pressed.y) < 5;
		pressed = null;
		if (!tapped || !run) return;
		const hit = under(event);
		if (hit?.object.userData.kind === 'plate') events.pick(hit.object.userData.plate);
	};
	canvas.onpointermove = (event) => {
		if (pressed || !run) return events.hover(null);
		const hit = under(event);
		events.hover(hit ? { x: event.offsetX, y: event.offsetY, text: describe(hit) } : null);
	};
	canvas.onpointerleave = () => events.hover(null);

	const wheel = (event: WheelEvent) => {
		controls.enableZoom = event.ctrlKey || !!document.fullscreenElement;
		if (controls.enableZoom) goal.moving = false;
	};
	canvas.addEventListener('wheel', wheel, { capture: true, passive: true });

	const sizes = new ResizeObserver(() => {
		const { clientWidth: width, clientHeight: height } = canvas;
		if (!width || !height) return;
		renderer.setSize(width, height, false);
		composer.setSize(width, height);
		camera.aspect = width / height;
		camera.updateProjectionMatrix();
		frame(true);
	});
	sizes.observe(canvas);

	let seen = true;
	const watcher = new IntersectionObserver((entries) => {
		seen = entries[entries.length - 1].isIntersecting;
	});
	watcher.observe(canvas);

	renderer.setAnimationLoop((time) => {
		if (!seen) return;
		if (goal.moving) {
			camera.position.lerp(goal.position, 0.08);
			controls.target.lerp(goal.target, 0.08);
			goal.moving = camera.position.distanceTo(goal.position) > 0.05;
		}
		if (sparks) {
			const spots = sparks.geometry.getAttribute('position');
			const point = new THREE.Vector3();
			flows.forEach((curve, i) => {
				curve.getPoint((time / 1400 + i * 0.137) % 1, point);
				spots.setXYZ(i, point.x, point.y, point.z);
			});
			spots.needsUpdate = true;
		}
		controls.update();
		composer.render();
	});

	return {
		show(nextRun: Run, nextChoice: Choice, nextView: View) {
			// Another run can have more or fewer tokens, so it is fitted afresh too.
			const reframe = !run || nextView !== view || nextRun.tokens.length !== run.tokens.length;
			const first = !run;
			run = nextRun;
			choice = nextChoice;
			view = nextView;
			build();
			if (reframe) frame(first);
		},
		reset() {
			frame();
		},
		destroy() {
			renderer.setAnimationLoop(null);
			sizes.disconnect();
			watcher.disconnect();
			canvas.removeEventListener('wheel', wheel, { capture: true });
			controls.dispose();
			release(world);
			composer.dispose();
			bloom.dispose();
			renderer.dispose();
		}
	};
}
