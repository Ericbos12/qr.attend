import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const siteRoot = path.dirname(fileURLToPath(import.meta.url));
const outputDir = path.join(siteRoot, 'dist');
const staticFiles = [
  'index.html',
  'home.html',
  'products.html',
  'privacy.html',
  'contact.html',
  'styles.css',
  'app.js',
  'sitemap.xml',
  'robots.txt',
  'ricloop-logo.png',
  'ricloop-logo-light.png',
  'ricloop-logo-dark.png',
  'og-image.png',
  'favicon.svg',
  'favicon.ico',
  'favicon-48x48.png',
  'favicon-96x96.png',
  'favicon-192x192.png',
  'apple-touch-icon.png',
];

await mkdir(outputDir, { recursive: true });

for (const file of staticFiles) {
  const sourcePath = path.join(siteRoot, file);
  const outputPath = path.join(outputDir, file);
  let contents = await readFile(sourcePath);

  if (file.endsWith('.html')) {
    contents = Buffer.from(
      contents.toString('utf8').replaceAll('/motion-controller.jsx', '/motion-controller.js')
    );
  }

  await writeFile(outputPath, contents);
}
