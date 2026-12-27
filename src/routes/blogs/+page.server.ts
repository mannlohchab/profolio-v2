import type { ServerLoad } from '@sveltejs/kit';
import { formatPostDate, listPosts } from '$lib/server/posts';

export const load: ServerLoad = async () => {
	const posts = await listPosts();
	return {
		posts: posts.map((post) => ({
			...post,
			date: formatPostDate(post.date),
			day: new Date(post.date).toLocaleDateString('en-US', { month: 'short', day: '2-digit' }),
			year: new Date(post.date).getFullYear()
		}))
	};
};
