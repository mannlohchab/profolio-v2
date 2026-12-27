import { text } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const body = `# Mann Lohchab

> Software Engineer · Full Stack Developer

Hi there! I'm Mann, a Full Stack web developer with a focus on UI design and robust systems. I build elegant web applications using TypeScript, React, and Svelte. On the backend, I leverage Hono, Bun, and MongoDB. Recently, I've been expanding my systems programming and data engineering skills with Rust, Python, and PostgreSQL. Enthusiastic about Zig. I've also completed Linux From Scratch, building a Linux system from source.

India. Building elegant software & digital products.

Home: https://mann.expert

## Work

- BhaaratMind — Foundational Backend Engineer (2026 — Present, India). Leading backend architecture for BhaaratMind AI products built for India across 22+ languages. https://bhaaratmind.com
- Ghostway — Co-founder (2026 — Present, Remote · India). Co-founding Ghostway.in, a food startup focused on modern dining experiences and digital-first operations. https://ghostway.in
- KMOS — Co-founder & Adviser (2024 — Present, India). Co-founding and advising KMOS, a software collective that designs and builds websites, apps, and the systems that run them. https://mann.expert/#experience
- oriental.sh (2026, TypeScript · Deno · React). A one-stop backend for hobbyists building with AI agents: every project gets its own o1 database with JavaScript functions deployed beside it, behind an API an agent can drive end to end, with snapshots to restore when it gets something wrong. Next: S3 storage and connections to outside databases. https://oriental.mann.expert (preview: https://mann.expert/projects/oriental-preview.jpg)
- klasc.space (2026, React · TypeScript · Bun · Hono · PostgreSQL). A workspace where chat, voice, and boards share one room. https://klasc.space (preview: https://mann.expert/projects/klasc-preview.png)
- Edge (2026, TypeScript · Bun). Modular high-performance backend framework built natively for Bun. https://github.com/mannlohchab/Edge
- SDGC — Separation-Driven Graph Coloring (2026, Python). Research companion for a unified scoring-based heuristic for constraint-aware graph coloring, co-authored with Dr. R.P. Yadav at SRM University. https://github.com/mannlohchab/SDGC
- zledger (2026, Zig · Node.js · Python · PostgreSQL). Exchange orderbook, ledger, and matching engine powered by a Zig Node-API native addon. https://github.com/mannlohchab/zledger
- laya-candle (2026, Rust · Candle). English Laya decision-model inference built on Hugging Face Candle. https://github.com/mannlohchab/laya-candle
- Climate Predictor (2025, Python · PyTorch). Deep learning temperature forecasting for Indian cities using LSTM networks on historical weather data. https://github.com/mannlohchab/climate_predictor
- Projects: https://mann.expert/projects
- Blog: https://mann.expert/blogs
- laya-candle: watching a decision model think: https://mann.expert/blogs/laya-candle
- Inside Laya, a 3D view of the model layer by layer: https://mann.expert/laya
- Building High-Performance Node.js Native Addons with Zig and Node-API: https://mann.expert/blogs/1
- zledger — an exchange engine in Zig that Node can call: https://mann.expert/blogs/zledger
- Resume: https://mann.expert/resume

## Contact

- Email: mannworks.dev@gmail.com
- GitHub: https://github.com/mannlohchab
- Codeforces: https://codeforces.com/profile/mannlohchab
- X: https://x.com/quietttmann
- LinkedIn: https://linkedin.com/in/mann-lohchab-4bb336364
`;

export const GET: RequestHandler = () => {
	return text(body, {
		headers: {
			'content-type': 'text/plain; charset=utf-8'
		}
	});
};
