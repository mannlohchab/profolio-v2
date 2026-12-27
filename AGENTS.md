# AGENTS.md

Personal site for Mann Lohchab (`mann.expert`). SvelteKit, Tailwind v4, mdsvex. Production is the Node adapter on Heroku app `mann-works-ui`. Package name is `ui.mann.works`.

Documented install and scripts use npm. `package-lock.json` and `bun.lock` are both in the tree. `.npmrc` sets `engine-strict=true`, but `package.json` has no `engines` field.

## Commands

| Command           | What it does                                                                 |
| ----------------- | ---------------------------------------------------------------------------- |
| `npm install`     | Install. README path.                                                        |
| `npm run dev`     | Vite dev server. README uses `npm run dev -- --port 43123 --host 127.0.0.1`. |
| `npm run build`   | Production build to `build/`.                                                |
| `npm start`       | `node build/index.js`. This is the production process, not `vite preview`.   |
| `npm run preview` | Preview the production build.                                                |
| `npm run check`   | `svelte-kit sync` then `svelte-check`.                                       |
| `npm run lint`    | `prettier --check .` and `eslint .`.                                         |
| `npm run format`  | `prettier --write .`.                                                        |
| `npm test`        | `vitest --run`.                                                              |

There is no Procfile. Heroku details (app name, domains, DNS) are in `README.md`. Do not invent a deploy script.

## Where things live

Routes:

- `/` is `src/routes/+page.svelte`, one large page. Experience, education, skills, and socials are inline data, not loaded from markdown.
- `/projects` globs `src/lib/projects/*.{md,mdx}`.
- `/blogs` and `/blogs/[slug]` do not route markdown files. They SSR-compile posts in `src/lib/server/posts.ts`.
- `/resume` is a `GET` endpoint (`src/routes/resume/+server.ts`), not a page. It streams the PDF inline.
- `/llms.txt` is a hardcoded text endpoint. It is not generated from the homepage. Update it when public bio, work, or links change.

`src/lib/layouts/BlogLayout.svelte` is not wired in `svelte.config.js` and is not used by `/blogs/[slug]`. Do not assume new posts go through it.

The homepage top nav is hidden (`isHome` in `+layout.svelte`). Inner pages get the pill nav. Home has its own `RightNavbar`.

## Content model

### Projects

Add a `.md` or `.mdx` file under `src/lib/projects/`. mdsvex exports frontmatter as `metadata`. The pages read `title`, `year`, `stack` (tools grouped by role, such as `Database: ['PostgreSQL']`), `order`, and optional `site`. Both `/` and `/projects` sort by `metadata.order` ascending. The homepage then `.slice(0, 2)`. A new project with a high `order` will not show on the homepage.

The body is rendered with `<svelte:component this={project.component} />`. Both pages render `stack` as text with `$lib/components/ProjectStack.svelte`.

Project markdown is highlighted by the Shiki instance in `svelte.config.js`, which only loads `zig`, `js`, `ts`, `bash`, and `json`. A fence in another language can fail the highlight step. Blog posts use a different highlighter (see below).

### Posts

`listPosts()` and `getPost()` read `src/lib/posts/*.md`, then also `GET https://api.github.com/repos/mannlohchab/blogs/contents/` and each file's `download_url`. No auth; a successful answer is kept in memory for five minutes. Any failure returns `[]` for the remote set, so the blog silently drops GitHub posts under rate limit or network errors.

Local wins on slug collision. Publish rules:

- `draft: true` or `published: false` is always skipped.
- A local file that is not also on GitHub is skipped unless `published: true` (and the same block also requires `title` and `date` before that check). `src/lib/posts/first-post.md` has no `published: true`, so it does not appear.
- GitHub posts are not held to `published: true`.

Homepage `load` returns only the two newest posts, dates already formatted with `formatPostDate` (`en-US`, long). `/blogs` returns the full list, also preformatted. Do not format dates again in the page.

`/blogs/[slug]` compiles with its own Shiki instance (`zig`, `js`, `ts`, `bash`, `json`, `html`, `css`, `svelte`, `c`, `rust`). Unknown langs fall back to `text`. `<script>` tags are stripped before `{@html}`. TOC entries come only from `##` headings. The sidebar renders only when there is more than one. Heading ids are slugified and injected onto `<h2>` if missing. `###` and deeper are not in the TOC.

An empty `<div data-demo="laya"></div>` in a post is replaced by `$lib/components/laya/LayaExplorer.svelte`. `data-demo="laya-model"` does the same with `LayaModel.svelte`, the three.js view of all layers, which also has its own page at `/laya`. It reads `static/laya/`, recorded from the `laya-candle` repo; the model does not run in the browser.

Cover images are public paths (for example `/blog/zledger-hero.jpg` in `static/`).

### Resume

`/resume` tries, in order: `static/resume.pdf`, `build/client/resume.pdf`, `client/resume.pdf`. Dev hits the first. The Node adapter serves the later paths. Response is `Content-Disposition: inline`, cache 1 hour. The nav link is `target="_blank"`. Replacing this with a plain static link drops the inline filename header.

### Other homepage data

- Experience entries live in `src/lib/components/ExperienceList.svelte`. KMOS has `blurred: true` on purpose (name and logo). Do not unblur it.
- Skills chips use local files in `static/icons/`. `invertDark: true` is only for near-black marks. A missing image is replaced by a letter, not a broken icon.
- Contribution graph is custom (`src/lib/components/gitCal/GitCal.svelte`). It fetches `https://github-contributions-api.jogruber.de/v4/{username}?y=last` in the browser. `svelte-gitcal` and `activity-calendar-widget` are dependencies, not what the page renders.
- The player card uses the YouTube IFrame API (`videoId` in `Player/player.svelte`), not a local audio file.
- Homepage LinkedIn social has `href: null` so the icon is not a link. The footer still links to LinkedIn. Do not "fix" the null href unless asked.
- `oneko` is loaded from `src/app.html` via `/oneko.js` and `/oneko.png` in `static/`, after the document. It is not a Svelte component.

## Theme and styling

Dark mode is the `dark` class on `<html>`, not `prefers-color-scheme` media queries in components. Tokens are CSS variables in `src/routes/layout.css` (`--bg`, `--text`, `--text-muted`, `--border`, `--accent`, blueprint and contribution colors). Tailwind v4 is registered with `@custom-variant dark (&:where(.dark, .dark *))`. Prefer those variables over new hardcoded palettes.

`src/app.html` sets `.dark` before paint from `localStorage.theme`, or from `prefers-color-scheme` when that key is absent. `$lib/stores/theme` defaults to `'dark'` when `localStorage` has no `theme`, then writes that value on subscribe. A visitor with no stored theme and a light system preference can be flipped to dark once the store runs. Change both places together if you touch this.

Fonts are loaded in `app.html`: Inter (body), Playfair Display (nav and display titles), Space Mono (`.mono`).

Prettier: tabs, single quotes, no trailing commas, print width 100. Plugins: `prettier-plugin-svelte`, `prettier-plugin-tailwindcss` with `tailwindStylesheet` pointed at `src/routes/layout.css`. Tailwind class order is enforced. Run format before lint.

## Svelte style in this repo

Svelte 5 is installed. Files are mixed:

- Runes: `+layout.svelte`, `NucleoIcon.svelte` (`$props`, `$derived`). `ThemeToggle` uses `onclick`, not `on:click`.
- Svelte 4 style: homepage, blog pages, `ExperienceList`, `GitCal`, `Player` (`export let`, `$:`).

Match the file you are editing. Do not convert a file to runes unless that is the task.

New UI icons go through `NucleoIcon.svelte`: extend `NucleoIconName` and add the SVG branch. Do not drop in a random icon set for nav, social, or player controls.

Component filenames are inconsistent (`ThemeToggle.svelte` vs `footer/footer.svelte`). Follow the folder you are in.

## Tests and checks

Vitest has two projects in `vite.config.ts`:

- `client`: Playwright Chromium, headless, include `src/**/*.svelte.{test,spec}.{js,ts}`, exclude `src/lib/server/**`.
- `server`: Node, include `src/**/*.{test,spec}.{js,ts}`, exclude svelte specs.

`expect.requireAssertions` is true. A test with no `expect` fails.

Current tests are scaffolds (`src/demo.spec.ts`, `src/routes/page.svelte.spec.ts`). The page spec renders `+page.svelte` with no `data`. It is not coverage of load functions or blog compilation.

`npm run check` needs `svelte-kit sync` first (the script does that). `tsconfig.json` extends `./.svelte-kit/tsconfig.json`, which does not exist until sync.

## Analytics

PostHog initializes only in the browser when `PUBLIC_POSTHOG_KEY` is set (`$env/dynamic/public`). Host defaults to `https://us.i.posthog.com`. `capture_pageview` is false. `+layout.svelte` calls `capturePageview()` from `afterNavigate`. Missing env means no events, not a crash. Do not hardcode a key.

## Do not "clean up" without being asked

- `dependencies` includes a package named `install`. Nothing in `src/` imports it.
- `@tanstack/svelte-query` is a dependency and is not used by the routes above.
- `@sveltejs/adapter-auto` is a devDependency. The config imports `@sveltejs/adapter-node`.
- Favicons linked by the layout are `static/favicon-32.png` and `static/favicon.png`. Copies under `src/lib/` are not what the browser loads.
- Light banner is `src/lib/assets/banners/banner-light.webp`. Dark banner is `banner-dark.gif`. Portraits are `image-light.webp` and `image.webp`.
