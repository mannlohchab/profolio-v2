/**
 * One recorded run of laya-candle: everything the 3D view draws for one message and question.
 * The files in /static/laya were written by a patched copy of the model; see `parse` for the layout.
 */
export const PLATES = 31;
export const HEADS = 16;
export const BINS = 64;

export type PlateMeta = {
	/** Raw score of each answer if the model stopped at this plate. */
	logits: number[];
	/** Largest absolute value behind each set of bytes, to turn them back into numbers. */
	state: number;
	ff: number;
	attn: number;
	mlp: number;
};

export type Plate = PlateMeta & {
	/** n × n: how much each token (row) looks at each token (column), averaged over heads. */
	attention: Uint8Array;
	/** markers × 16 heads × n: where each head of each marker looks. */
	heads: Uint8Array;
	/** n × 64: each token's vector, as means of 16 neighbouring values. */
	states: Int8Array;
	/** markers × 64: feed-forward activations at each marker, binned the same way. */
	feed: Int8Array;
	/** n: size of the attention update to each token, against the largest. */
	byAttention: Uint8Array;
	/** n: the same for the feed-forward update. */
	byFeed: Uint8Array;
};

/** Attention bytes hold the square root of a weight, so that small weights keep some detail. */
export const weight = (byte: number) => (byte / 255) ** 2;

export function parse(
	buffer: ArrayBuffer,
	meta: PlateMeta[],
	tokens: number,
	markers: number
): Plate[] {
	let at = 0;
	const take = (length: number) => {
		const part = new Uint8Array(buffer, at, length);
		at += length;
		return part;
	};
	const signed = (length: number) => {
		const part = take(length);
		return new Int8Array(part.buffer, part.byteOffset, part.length);
	};
	const plates = meta.map((plate) => ({
		...plate,
		attention: take(tokens * tokens),
		heads: take(markers * HEADS * tokens),
		states: signed(tokens * BINS),
		feed: signed(markers * BINS),
		byAttention: take(tokens),
		byFeed: take(tokens)
	}));
	if (at !== buffer.byteLength) throw new Error('The recording does not match its index.');
	return plates;
}

let index: Promise<Record<string, PlateMeta[]>> | undefined;

export async function load(name: string, tokens: number, markers: number): Promise<Plate[]> {
	const get = async (path: string) => {
		const response = await fetch(path);
		if (!response.ok) throw new Error(`${path} answered ${response.status}`);
		return response;
	};
	index ??= get('/laya/index.json').then((response) => response.json());
	const [meta, buffer] = await Promise.all([
		index,
		get(`/laya/${name}.bin`).then((response) => response.arrayBuffer())
	]);
	return parse(buffer, meta[name], tokens, markers);
}

export const isHead = (plate: number) => plate > 28;
export const isFull = (plate: number) => plate > 0 && plate < 29 && (plate - 1) % 3 === 0;

export function plateName(plate: number): string {
	if (plate === 0) return 'Token embeddings';
	if (isHead(plate)) return `Decision head, layer ${plate - 28} of 2`;
	return `Encoder layer ${plate} of 28 · ${isFull(plate) ? 'full attention' : 'sliding window'}`;
}

/** The operations inside a plate, in the order the code runs them. */
export function operations(plate: number): [string, string][] {
	if (plate === 0)
		return [
			['Embedding', 'token id → 1,024 values, from a table of 50,368'],
			['LayerNorm', 'no bias']
		];
	if (isHead(plate))
		return [
			['LayerNorm', 'norm first, as in PyTorch'],
			['Self-attention', '16 heads × 64, every token'],
			['Add', 'back onto the input'],
			['LayerNorm', ''],
			['Linear → ReLU', '1,024 → 4,096'],
			['Linear', '4,096 → 1,024'],
			['Add', '']
		];
	return [
		['LayerNorm', plate === 1 ? 'skipped in the first layer' : ''],
		[
			'Self-attention',
			`16 heads × 64, rotary positions, ${isFull(plate) ? 'every token' : '64 tokens each way'}`
		],
		['Add', 'back onto the input'],
		['LayerNorm', ''],
		['Linear → GeGLU', '1,024 → 2 × 2,624, one half gates the other'],
		['Linear', '2,624 → 1,024'],
		['Add', '']
	];
}
