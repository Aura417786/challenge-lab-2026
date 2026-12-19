import { build } from 'esbuild'
import { mkdir, copyFile } from 'node:fs/promises'
await mkdir('dist', { recursive: true })
await build({
  entryPoints: ['src/main.jsx'],
  bundle: true,
  outfile: 'dist/studio.js',
  format: 'esm',
  minify: true,
  loader: { '.woff2': 'file' },
  legalComments: 'eof',
  define: { 'process.env.NODE_ENV': '"production"' },
})
await copyFile('index.html', 'dist/index.html')
import { readFile, readdir, writeFile } from 'node:fs/promises'
import { zipSync } from 'fflate'
const files = [
  'proof/fixtures.mjs',
  'proof/sets.mjs',
  'proof/sets.py',
  'proof/readback.py',
  'proof/trials.py',
  'README.md',
  'LICENSE',
  'THIRD_PARTY.txt',
  '.gitignore',
  'index.html',
  'build.mjs',
  'serve.mjs',
  'package.json',
  'package-lock.json',
]
for (const dir of ['src', 'test'])
  for (const name of await readdir(dir))
    if (/^[\w.-]+\.(jsx|mjs|css)$/.test(name)) files.push(dir + '/' + name)
const source = {}
for (const name of files.sort()) source[name] = await readFile(name)
await writeFile('dist/source.zip', zipSync(source, { level: 8 }))
await copyFile('THIRD_PARTY.txt', 'dist/THIRD_PARTY.txt')
