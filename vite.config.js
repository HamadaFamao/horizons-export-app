import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { createLogger, defineConfig } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import inlineEditPlugin from './plugins/visual-editor/vite-plugin-react-inline-editor.js';
import editModeDevPlugin from './plugins/visual-editor/vite-plugin-edit-mode.js';
import iframeRouteRestorationPlugin from './plugins/vite-plugin-iframe-route-restoration.js';
import selectionModePlugin from './plugins/selection-mode/vite-plugin-selection-mode.js';

const isDev = process.env.NODE_ENV !== 'production';

const configHorizonsViteErrorHandler = `
const observer = new MutationObserver((mutations) => {
	for (const mutation of mutations) {
		for (const addedNode of mutation.addedNodes) {
			if (
				addedNode.nodeType === Node.ELEMENT_NODE &&
				(
					addedNode.tagName?.toLowerCase() === 'vite-error-overlay' ||
					addedNode.classList?.contains('backdrop')
				)
			) {
				handleViteOverlay(addedNode);
			}
		}
	}
});

observer.observe(document.documentElement, {
	childList: true,
	subtree: true
});

function handleViteOverlay(node) {
	if (!node.shadowRoot) {
		return;
	}

	const backdrop = node.shadowRoot.querySelector('.backdrop');

	if (backdrop) {
		const overlayHtml = backdrop.outerHTML;
		const parser = new DOMParser();
		const doc = parser.parseFromString(overlayHtml, 'text/html');
		const messageBodyElement = doc.querySelector('.message-body');
		const fileElement = doc.querySelector('.file');
		const messageText = messageBodyElement ? messageBodyElement.textContent.trim() : '';
		const fileText = fileElement ? fileElement.textContent.trim() : '';
		const error = messageText + (fileText ? ' File:' + fileText : '');

		window.parent.postMessage({
			type: 'horizons-vite-error',
			error,
		}, '*');
	}
}
`;

const configHorizonsRuntimeErrorHandler = `
window.onerror = (message, source, lineno, colno, errorObj) => {
	const errorDetails = errorObj ? JSON.stringify({
		name: errorObj.name,
		message: errorObj.message,
		stack: errorObj.stack,
		source,
		lineno,
		colno,
	}) : null;

	window.parent.postMessage({
		type: 'horizons-runtime-error',
		message,
		error: errorDetails
	}, '*');
};
`;

const configHorizonsConsoleErrorHandler = `
const originalConsoleError = console.error;
const MATCH_LINE_COL_REGEX = /:(\\d+):(\\d+)\\)?\\s*$/; // regex to match the :lineNum:colNum
const MATCH_AT_REGEX = /^\\s*at\\s+(?:async\\s+)?(?:.*?\\s+)?\\(?/; // regex to remove the 'at' keyword and any 'async' or function name
const MATCH_PATH_REGEX = /^\\//; // regex to remove the leading slash

function parseStackFrameLine(line) {
	const lineColMatch = line.match(MATCH_LINE_COL_REGEX);
	if (!lineColMatch) return null;
	const [, lineNum, colNum] = lineColMatch;
	const suffix = \`:\${lineNum}:\${colNum}\`;
	const idx = line.lastIndexOf(suffix);
	if (idx === -1) return null;
	const before = line.substring(0, idx);
	const path = before.replace(MATCH_AT_REGEX, '').trim();
	if (!path) return null;

	try {
		const pathname = new URL(path).pathname;
		const filePath = pathname.replace(MATCH_PATH_REGEX, '') || pathname;
		return \`\${filePath}:\${lineNum}:\${colNum}\`;
	} catch (e) {
		const filePath = path.replace(MATCH_PATH_REGEX, '') || path;
		return \`\${filePath}:\${lineNum}:\${colNum}\`;
	}
}

function getFilePathFromStack(stack, skipFrames = 0) {
	if (!stack || typeof stack !== 'string') return null;
	const lines = stack.split('\\n').slice(1);

	const frames = lines.map(line => parseStackFrameLine(line.replace(/\\r$/, ''))).filter(Boolean);

	return frames[skipFrames] ?? null;
}

console.error = function(...args) {
	originalConsoleError.apply(console, args);

	let errorString = '';
	let filePath = null;

	for (let i = 0; i < args.length; i++) {
		const arg = args[i];
		if (arg instanceof Error) {
			filePath = getFilePathFromStack(arg.stack, 0);
			errorString = \`\${arg.name}: \${arg.message}\`;
			if (filePath) {
				errorString = \`\${errorString} at \${filePath}\`;
			}
			break;
		}
	}

	if (!errorString) {
		errorString = args.map(arg => typeof arg === 'object' ? JSON.stringify(arg) : String(arg)).join(' ');
		const stack = new Error().stack;
		filePath = getFilePathFromStack(stack, 1);
		if (filePath) {
			errorString = \`\${errorString} at \${filePath}\`;
		}
	}

	window.parent.postMessage({
		type: 'horizons-console-error',
		error: errorString
	}, '*');
};
`;

const configWindowFetchMonkeyPatch = `
const originalFetch = window.fetch;

window.fetch = function(...args) {
	const url = args[0] instanceof Request ? args[0].url : args[0];

	// Skip WebSocket URLs
	if (url.startsWith('ws:') || url.startsWith('wss:')) {
		return originalFetch.apply(this, args);
	}

	return originalFetch.apply(this, args)
		.then(async response => {
			const contentType = response.headers.get('Content-Type') || '';

			// Exclude HTML document responses
			const isDocumentResponse =
				contentType.includes('text/html') ||
				contentType.includes('application/xhtml+xml');

			if (!response.ok && !isDocumentResponse) {
					const responseClone = response.clone();
					const errorFromRes = await responseClone.text();
					const requestUrl = response.url;
					console.error(\`Fetch error from \${requestUrl}: \${errorFromRes}\`);
			}

			return response;
		})
		.catch(error => {
			if (!url.match(/\.html?$/i)) {
				console.error(error);
			}

			throw error;
		});
};
`;

const configNavigationHandler = `
if (window.navigation && window.self !== window.top) {
	window.navigation.addEventListener('navigate', (event) => {
		const url = event.destination.url;

		try {
			const destinationUrl = new URL(url);
			const destinationOrigin = destinationUrl.origin;
			const currentOrigin = window.location.origin;

			if (destinationOrigin === currentOrigin) {
				return;
			}
		} catch (error) {
			return;
		}

		window.parent.postMessage({
			type: 'horizons-navigation-error',
			url,
		}, '*');
	});
}
`;

const addTransformIndexHtml = {
	name: 'add-transform-index-html',
	apply: 'serve',
	transformIndexHtml(html) {
		const tags = [
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configHorizonsRuntimeErrorHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configHorizonsViteErrorHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: {type: 'module'},
				children: configHorizonsConsoleErrorHandler,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configWindowFetchMonkeyPatch,
				injectTo: 'head',
			},
			{
				tag: 'script',
				attrs: { type: 'module' },
				children: configNavigationHandler,
				injectTo: 'head',
			},
		];

		if (!isDev && process.env.TEMPLATE_BANNER_SCRIPT_URL && process.env.TEMPLATE_REDIRECT_URL) {
			tags.push(
				{
					tag: 'script',
					attrs: {
						src: process.env.TEMPLATE_BANNER_SCRIPT_URL,
						'template-redirect-url': process.env.TEMPLATE_REDIRECT_URL,
					},
					injectTo: 'head',
				}
			);
		}

		return {
			html,
			tags,
		};
	},
};

const SELF_UNREGISTERING_SW_SCRIPT = `// Famo Dev Service Worker Kill-Switch
self.addEventListener('install', () => {
	self.skipWaiting();
});
self.addEventListener('activate', (event) => {
	event.waitUntil((async () => {
		try {
			const keys = await caches.keys();
			await Promise.all(keys.map((key) => caches.delete(key)));
		} catch (_) {
			// Ignore CacheStorage cleanup errors
		}
		try {
			await self.registration.unregister();
		} catch (_) {
			// Ignore unregister errors
		}
		try {
			const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
			for (const client of clients) {
				if (client && typeof client.navigate === 'function') {
					await client.navigate(client.url).catch(() => {});
				}
			}
		} catch (_) {
			// Ignore client navigation errors
		}
	})());
});
`;

const DEV_REGISTER_SW_PURGE_SCRIPT = `// Famo Dev /registerSW.js Purge Stub
(function () {
	try {
		if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
		var hadController = Boolean(navigator.serviceWorker.controller);
		navigator.serviceWorker.getRegistrations()
			.then(function (regs) {
				return Promise.all(regs.map(function (reg) { return reg.unregister(); }));
			})
			.then(function () {
				if ('caches' in window) {
					return caches.keys().then(function (keys) {
						return Promise.all(keys.map(function (k) { return caches.delete(k); }));
					});
				}
			})
			.then(function () {
				try {
					if (hadController && !sessionStorage.getItem('famo_sw_purged_v2')) {
						sessionStorage.setItem('famo_sw_purged_v2', '1');
						window.location.reload();
					}
				} catch (_) {}
			})
			.catch(function () {});
	} catch (_) {}
})();
`;

function famoDevSwKillSwitch() {
	return {
		name: 'famo-dev-sw-kill-switch',
		apply: 'serve',
		configureServer(server) {
			server.middlewares.use((req, res, next) => {
				if (req.method !== 'GET' && req.method !== 'HEAD') {
					return next();
				}
				const pathname = String(req.url || '').split('?')[0];
				if (pathname === '/sw.js') {
					res.statusCode = 200;
					res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
					res.setHeader('Service-Worker-Allowed', '/');
					res.end(req.method === 'HEAD' ? undefined : SELF_UNREGISTERING_SW_SCRIPT);
					return;
				}
				if (pathname === '/registerSW.js') {
					res.statusCode = 200;
					res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
					res.end(req.method === 'HEAD' ? undefined : DEV_REGISTER_SW_PURGE_SCRIPT);
					return;
				}
				if (/^\/workbox-[^/?]+\.js$/i.test(pathname)) {
					res.statusCode = 200;
					res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
					res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
					res.end(req.method === 'HEAD' ? undefined : '// Famo dev workbox stub\n');
					return;
				}
				next();
			});
		},
	};
}

console.warn = () => {};

const logger = createLogger()
const loggerError = logger.error

logger.error = (msg, options) => {
	if (options?.error?.toString().includes('CssSyntaxError: [postcss]')) {
		return;
	}

	loggerError(msg, options);
}

const LOCAL_ALPHA_PILOT_DIR =
	'C:\\Users\\Yousef\\.codex\\visualizations\\2026\\10\\05\\01a10c9d-9fb2-7b83-ad97-de0d8e7f8165\\alpha-pilot';

const LOCAL_ALPHA_VEHICLE_MANIFEST =
	'C:\\Users\\Yousef\\.codex\\visualizations\\2026\\10\\05\\01a10c9d-9fb2-7b83-ad97-de0d8e7f8165\\alpha-vehicle-library\\manifest.json';

const LOCAL_ALPHA_PILOT_FILES = {
	'phantom-rgb-alpha.mp4': path.join(LOCAL_ALPHA_PILOT_DIR, 'phantom-rgb-alpha.mp4'),
	'lion-rgb-alpha.mp4': path.join(LOCAL_ALPHA_PILOT_DIR, 'lion-rgb-alpha.mp4'),
};

function readLocalAlphaLibraryMap() {
	try {
		const raw = JSON.parse(fs.readFileSync(LOCAL_ALPHA_VEHICLE_MANIFEST, 'utf8'));
		const list = Array.isArray(raw?.vehicles) ? raw.vehicles : [];
		const map = new Map();
		for (const v of list) {
			if (v?.name && v?.output) {
				map.set(String(v.name), {
					name: String(v.name),
					duration: Number(v.duration) || 10,
					group: String(v.group || 'standard'),
					output: String(v.output),
				});
			}
		}
		return map;
	} catch {
		return new Map();
	}
}

function attachLocalAlphaPilotMiddleware(middlewares) {
	middlewares.use('/__alpha-pilot', (req, res, next) => {
		const rawPath = String(req.url || '').split('?')[0].replace(/^\/+/, '');
		if (rawPath === 'library.json') {
			const map = readLocalAlphaLibraryMap();
			res.statusCode = 200;
			res.setHeader('Content-Type', 'application/json; charset=utf-8');
			res.setHeader('Cache-Control', 'no-store');
			res.setHeader('Access-Control-Allow-Origin', '*');
			res.end(
				JSON.stringify({
					vehicles: Array.from(map.values()).map(({ name, duration, group }) => ({
						name,
						duration,
						group,
					})),
				})
			);
			return;
		}
		let targetFile = LOCAL_ALPHA_PILOT_FILES[rawPath];
		if (!targetFile && rawPath.startsWith('lib/') && rawPath.endsWith('.mp4')) {
			const slug = rawPath.slice(4, -4);
			const entry = readLocalAlphaLibraryMap().get(slug);
			if (entry?.output) targetFile = entry.output;
		}
		if (!targetFile) {
			next();
			return;
		}
		if (req.method === 'OPTIONS') {
			res.statusCode = 204;
			res.setHeader('Access-Control-Allow-Origin', '*');
			res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
			res.setHeader('Access-Control-Allow-Headers', 'Range');
			res.end();
			return;
		}
		if (req.method !== 'GET' && req.method !== 'HEAD') {
			res.statusCode = 405;
			res.end('Method Not Allowed');
			return;
		}
		let stat;
		try {
			stat = fs.statSync(targetFile);
		} catch {
			res.statusCode = 404;
			res.end('Pilot sample not found');
			return;
		}
		const total = stat.size;
		res.setHeader('Content-Type', 'video/mp4');
		res.setHeader('Accept-Ranges', 'bytes');
		res.setHeader('Cache-Control', 'no-store');
		res.setHeader('Access-Control-Allow-Origin', '*');
		res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

		const rangeHeader = req.headers.range;
		if (typeof rangeHeader === 'string' && rangeHeader.startsWith('bytes=')) {
			const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
			if (!match) {
				res.statusCode = 416;
				res.setHeader('Content-Range', `bytes */${total}`);
				res.end();
				return;
			}
			const start = match[1] ? Number(match[1]) : Math.max(0, total - Number(match[2] || 0));
			const end = match[2] && match[1] ? Math.min(total - 1, Number(match[2])) : total - 1;
			if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= total) {
				res.statusCode = 416;
				res.setHeader('Content-Range', `bytes */${total}`);
				res.end();
				return;
			}
			res.statusCode = 206;
			res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
			res.setHeader('Content-Length', String(end - start + 1));
			if (req.method === 'HEAD') {
				res.end();
				return;
			}
			const stream = fs.createReadStream(targetFile, { start, end });
			stream.on('error', () => {
				if (!res.headersSent) res.statusCode = 500;
				res.end();
			});
			stream.pipe(res);
			return;
		}

		res.statusCode = 200;
		res.setHeader('Content-Length', String(total));
		if (req.method === 'HEAD') {
			res.end();
			return;
		}
		const stream = fs.createReadStream(targetFile);
		stream.on('error', () => {
			if (!res.headersSent) res.statusCode = 500;
			res.end();
		});
		stream.pipe(res);
	});
}

function famoLocalAlphaPilotPlugin() {
	return {
		name: 'famo-local-alpha-pilot',
		configureServer(server) {
			attachLocalAlphaPilotMiddleware(server.middlewares);
		},
		configurePreviewServer(server) {
			attachLocalAlphaPilotMiddleware(server.middlewares);
		},
	};
}

export default defineConfig({
	customLogger: logger,
	plugins: [
		famoDevSwKillSwitch(),
		famoLocalAlphaPilotPlugin(),
		...(isDev ? [inlineEditPlugin(), editModeDevPlugin(), iframeRouteRestorationPlugin(), selectionModePlugin()] : []),
		react(),
		...(isDev ? [addTransformIndexHtml] : []),
		VitePWA({
			registerType: 'autoUpdate',
			injectRegister: null,
			// favicon.ico/-96x96.png/famo-launch-v2-any-180.png are already picked up by the
			// workbox globPatterns below (ico/png extensions); favicon.svg is deliberately
			// excluded there (see globIgnores) since it is an oversized asset unsuited to
			// eager precaching, so it is intentionally left out of includeAssets too.
			manifest: {
				name: 'Famo',
				short_name: 'Famo',
				description: 'Meet new people, make friends, and discover meaningful connections with Famo.',
				display: 'standalone',
				orientation: 'portrait',
				theme_color: '#faf9f6',
				background_color: '#faf9f6',
				scope: '/',
				start_url: '/',
				icons: [
					{
						src: '/famo-launch-v2-any-96.png',
						sizes: '96x96',
						type: 'image/png',
					},
					{
						src: '/famo-launch-v2-any-180.png',
						sizes: '180x180',
						type: 'image/png',
						purpose: 'any',
					},
					{
						src: '/famo-launch-v2-any-192.png',
						sizes: '192x192',
						type: 'image/png',
						purpose: 'any',
					},
					{
						src: '/famo-launch-v2-maskable-192.png',
						sizes: '192x192',
						type: 'image/png',
						purpose: 'maskable',
					},
					{
						src: '/famo-launch-v2-any-512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'any',
					},
					{
						src: '/famo-launch-v2-maskable-512.png',
						sizes: '512x512',
						type: 'image/png',
						purpose: 'maskable',
					},
				],
			},
			workbox: {
				cleanupOutdatedCaches: true,
				clientsClaim: true,
				skipWaiting: true,
				navigateFallback: null,
				importScripts: ['/sw-cache-guard.js'],
				globPatterns: ['manifest.webmanifest', 'favicon*.{ico,png,svg}', 'icons/**/*.{png,svg,ico}'],
				// Oversized, non-critical assets (marketing branding art, an unoptimized
				// favicon.svg, and heavy media folders) are excluded from eager precaching
				// so the SW install stays fast; they're cached on first use via runtimeCaching.
				globIgnores: ['**/favicon.svg', '**/branding/**', '**/creator-photos/**', '**/live-studios/**', '**/vision_bundle-*.js', '**/accessories/**', '**/gifts/**', '**/room-backgrounds/**', '**/crush-demos/**', '**/meeting-backgrounds/**'],
				maximumFileSizeToCacheInBytes: 5 * 1024 * 1024, // 5 MiB, covers the main app bundle
				runtimeCaching: [
					{
						// Always fetch fresh index.html on navigation; fall back to cache only offline
						urlPattern: ({ request, url, sameOrigin }) =>
							sameOrigin && request.mode === 'navigate' && !url.pathname.startsWith('/api/'),
						handler: 'NetworkFirst',
						options: {
							cacheName: 'html-navigation',
							networkTimeoutSeconds: 3,
							expiration: {
								maxEntries: 5,
								maxAgeSeconds: 60 * 60 * 24,
							},
						},
					},
					{
						// Never intercept Supabase API requests, and let the browser's native media stack
						// stream video/audio Range (206) requests directly without SW overhead.
						urlPattern: ({ request, url }) =>
							request.destination !== 'video' &&
							request.destination !== 'audio' &&
							/^https:\/\/[^/]+\.supabase\.co\/.*/i.test(url.href),
						handler: 'NetworkOnly',
					},
					{
						// Content-hashed Vite JS/CSS chunks under /assets/* are immutable (never cache HTML fallbacks)
						urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith('/assets/'),
						handler: 'CacheFirst',
						options: {
							cacheName: 'hashed-assets-v2',
							expiration: {
								maxEntries: 120,
								maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
							},
							plugins: [
								{
									cacheWillUpdate: async ({ request, response }) => {
										if (!response || response.status !== 200) return null;
										const ct = (response.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										if (request.destination === 'script' && !ct.includes('javascript') && !ct.includes('ecmascript') && !ct.includes('wasm')) return null;
										if (request.destination === 'style' && !ct.includes('text/css')) return null;
										return response;
									},
									cachedResponseWillBeUsed: async ({ request, cachedResponse }) => {
										if (!cachedResponse || cachedResponse.status !== 200) return null;
										const ct = (cachedResponse.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										if (request.destination === 'script' && !ct.includes('javascript') && !ct.includes('ecmascript') && !ct.includes('wasm')) return null;
										if (request.destination === 'style' && !ct.includes('text/css')) return null;
										return cachedResponse;
									},
								},
							],
						},
					},
					{
						urlPattern: ({ request }) => request.destination === 'image',
						handler: 'CacheFirst',
						options: {
							cacheName: 'images-cache-v2',
							expiration: {
								maxEntries: 200,
								maxAgeSeconds: 60 * 60 * 24 * 30, // 30 days
							},
							plugins: [
								{
									cacheWillUpdate: async ({ response }) => {
										if (!response || response.status !== 200) return null;
										const ct = (response.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										return response;
									},
									cachedResponseWillBeUsed: async ({ cachedResponse }) => {
										if (!cachedResponse || cachedResponse.status !== 200) return null;
										const ct = (cachedResponse.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										return cachedResponse;
									},
								},
							],
						},
					},
					{
						urlPattern: ({ request }) => request.destination === 'font',
						handler: 'CacheFirst',
						options: {
							cacheName: 'fonts-cache',
							expiration: {
								maxEntries: 50,
								maxAgeSeconds: 60 * 60 * 24 * 365, // 1 year
							},
						},
					},
					{
						urlPattern: ({ request }) => request.destination === 'style',
						handler: 'NetworkFirst',
						options: {
							cacheName: 'css-cache-v2',
							plugins: [
								{
									cacheWillUpdate: async ({ response }) => {
										if (!response || response.status !== 200) return null;
										const ct = (response.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html') || !ct.includes('text/css')) return null;
										return response;
									},
									cachedResponseWillBeUsed: async ({ cachedResponse }) => {
										if (!cachedResponse || cachedResponse.status !== 200) return null;
										const ct = (cachedResponse.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html') || !ct.includes('text/css')) return null;
										return cachedResponse;
									},
								},
							],
						},
					},
					{
						urlPattern: ({ request }) => request.destination === 'script',
						handler: 'NetworkFirst',
						options: {
							cacheName: 'js-cache-v2',
							plugins: [
								{
									cacheWillUpdate: async ({ response }) => {
										if (!response || response.status !== 200) return null;
										const ct = (response.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										if (!ct.includes('javascript') && !ct.includes('ecmascript') && !ct.includes('wasm')) return null;
										return response;
									},
									cachedResponseWillBeUsed: async ({ cachedResponse }) => {
										if (!cachedResponse || cachedResponse.status !== 200) return null;
										const ct = (cachedResponse.headers.get('content-type') || '').toLowerCase();
										if (ct.includes('text/html')) return null;
										if (!ct.includes('javascript') && !ct.includes('ecmascript') && !ct.includes('wasm')) return null;
										return cachedResponse;
									},
								},
							],
						},
					},
				],
			},
			devOptions: {
				enabled: false,
			},
		}),
	],
	server: {
		cors: true,
		headers: {
			'Cross-Origin-Embedder-Policy': 'credentialless',
		},
		allowedHosts: true,
	},
	resolve: {
		extensions: ['.jsx', '.js', '.tsx', '.ts', '.json', ],
		alias: {
			'@': path.resolve(__dirname, './src'),
		},
	},
	build: {
		rollupOptions: {
			external: [
				'@babel/parser',
				'@babel/traverse',
				'@babel/generator',
				'@babel/types'
			],
			output: {
				manualChunks(id) {
					const normalizedId = id.replace(/\\/g, '/');
					if (normalizedId.includes('commonjsHelpers')) {
						return 'react-vendor';
					}
					if (!normalizedId.includes('/node_modules/')) return undefined;
					if (/\/node_modules\/(react|react-dom|react-router|react-router-dom|scheduler)\//.test(normalizedId)) {
						return 'react-vendor';
					}
					if (/\/node_modules\/@supabase\//.test(normalizedId)) {
						return 'supabase-vendor';
					}
					if (/\/node_modules\/@radix-ui\//.test(normalizedId)) {
						return 'radix-vendor';
					}
					if (/\/node_modules\/lucide-react\//.test(normalizedId)) {
						return 'icons-vendor';
					}
					if (/\/node_modules\/(lottie-web|lottie-react|@lottiefiles)\//.test(normalizedId)) {
						return 'lottie-vendor';
					}
					if (/\/node_modules\/(livekit-client|@livekit)\//.test(normalizedId)) {
						return 'livekit-vendor';
					}
					return undefined;
				},
			},
		},
	}
});
