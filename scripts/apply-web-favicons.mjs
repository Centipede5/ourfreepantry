import { copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const publicDir = join(root, 'public');
const distDir = join(root, 'dist');
const distIndex = join(distDir, 'index.html');

const faviconFiles = [
  'favicon-96x96.png',
  'favicon.svg',
  'favicon.ico',
  'apple-touch-icon.png',
  'site.webmanifest',
  'web-app-manifest-192x192.png',
  'web-app-manifest-512x512.png',
];

if (!existsSync(distIndex)) {
  throw new Error('dist/index.html was not found. Run the web export before applying favicons.');
}

for (const file of faviconFiles) {
  copyFileSync(join(publicDir, file), join(distDir, file));
}

const faviconHead = `    <meta name="theme-color" content="#ffffff" />
    <link rel="icon" type="image/png" href="/favicon-96x96.png" sizes="96x96" />
    <link rel="icon" type="image/svg+xml" href="/favicon.svg" />
    <link rel="shortcut icon" href="/favicon.ico" />
    <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
    <link rel="manifest" href="/site.webmanifest" />`;

let html = readFileSync(distIndex, 'utf8');
html = html
  .replace(/\s*<meta name="theme-color" content="#ffffff" \/?>/g, '')
  .replace(/\s*<link rel="icon" type="image\/png" href="\/favicon-96x96\.png" sizes="96x96" \/?>/g, '')
  .replace(/\s*<link rel="icon" type="image\/svg\+xml" href="\/favicon\.svg" \/?>/g, '')
  .replace(/\s*<link rel="shortcut icon" href="\/favicon\.ico" \/?>/g, '')
  .replace(/\s*<link rel="apple-touch-icon" sizes="180x180" href="\/apple-touch-icon\.png" \/?>/g, '')
  .replace(/\s*<link rel="manifest" href="\/site\.webmanifest" \/?>/g, '');

if (html.includes('    <title>OurFreePantry</title>')) {
  html = html.replace('    <title>OurFreePantry</title>', `    <title>OurFreePantry</title>\n${faviconHead}`);
} else {
  html = html.replace('</head>', `${faviconHead}\n  </head>`);
}

writeFileSync(distIndex, html);
