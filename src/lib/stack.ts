/** The tech stack, by group. The homepage lists it as text. */
export type Skill = {
	name: string;
	/** The name of its icon, which is also its logo in the drawing. */
	icon: string;
	/** A local branded SVG under /static/icons. */
	src: string;
	/** Only for near-black marks that need a light version in dark mode. */
	invertDark?: boolean;
};

export type GroupId = 'ai' | 'backend' | 'frontend' | 'data' | 'infra' | 'systems';

export type StackGroup = { id: GroupId; name: string; colour: string; skills: Skill[] };

const skill = (name: string, icon: string, invertDark = false): Skill => ({
	name,
	icon,
	src: `/icons/${icon}.svg`,
	invertDark
});

export const stack: StackGroup[] = [
	{
		id: 'ai',
		name: 'AI',
		colour: '#a06bff',
		skills: [
			skill('Python', 'python'),
			skill('uv', 'uv'),
			skill('PyTorch', 'pytorch'),
			skill('Candle', 'candle'),
			skill('NumPy', 'numpy'),
			skill('FastAPI', 'fastapi')
		]
	},
	{
		id: 'backend',
		name: 'Backend',
		colour: '#37c978',
		skills: [
			skill('Node.js', 'nodejs'),
			skill('Bun', 'bun', true),
			skill('Hono', 'hono'),
			skill('Express', 'express', true),
			skill('Axum', 'axum'),
			skill('Flask', 'flask', true),
			skill('Java', 'java', true)
		]
	},
	{
		id: 'frontend',
		name: 'Frontend',
		colour: '#5b78ff',
		skills: [
			skill('TypeScript', 'typescript'),
			skill('JavaScript', 'javascript'),
			skill('React', 'react'),
			skill('Svelte', 'svelte'),
			skill('TanStack', 'tanstack'),
			skill('pnpm', 'pnpm'),
			skill('Yarn', 'yarn')
		]
	},
	{
		id: 'data',
		name: 'Data',
		colour: '#22b3f0',
		skills: [
			skill('PostgreSQL', 'postgresql'),
			skill('MySQL', 'mysql'),
			skill('SQLite', 'sqlite'),
			skill('Turso', 'turso'),
			skill('Supabase', 'supabase'),
			skill('Convex', 'convex'),
			skill('Appwrite', 'appwrite'),
			skill('MongoDB', 'mongodb'),
			skill('Redis', 'redis')
		]
	},
	{
		id: 'infra',
		name: 'Infra',
		colour: '#ffae1f',
		skills: [
			skill('Docker', 'docker'),
			skill('Kubernetes', 'kubernetes'),
			skill('NGINX', 'nginx'),
			skill('Traefik', 'traefik'),
			skill('GitHub', 'github', true),
			skill('AWS', 'aws'),
			skill('Cloudflare', 'cloudflare')
		]
	},
	{
		id: 'systems',
		name: 'Systems',
		colour: '#ff6a48',
		skills: [
			skill('Rust', 'rust', true),
			skill('Zig', 'zig'),
			skill('Firecracker', 'firecracker'),
			skill('QEMU', 'qemu'),
			skill('Bash', 'bash')
		]
	}
];
