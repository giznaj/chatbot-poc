import { readdir, writeFile } from 'node:fs/promises';
import { extname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const supportedExtensions = new Set(['.pdf', '.txt', '.md']);
const maxKnowledgeDocuments = 3;

export function createManifest(paths) {
  const supportedFiles = paths
    .filter((path) => supportedExtensions.has(extname(path).toLowerCase()))
    .sort((left, right) => left.localeCompare(right));

  if (supportedFiles.length > maxKnowledgeDocuments) {
    throw new Error(
      `Found ${supportedFiles.length} supported knowledge documents; only the three approved airline reference documents may be stored in public/knowledge/. Keep the held-out test case outside the repository.`,
    );
  }

  return supportedFiles.map((path) => ({
    path: `knowledge/${path.split(sep).join('/')}`,
    name: path.split(/[\\/]/).at(-1),
  }));
}

async function listFiles(directory, parent = '') {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const relativePath = join(parent, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(join(directory, entry.name), relativePath)));
    } else {
      files.push(relativePath);
    }
  }
  return files;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const projectRoot = resolve(fileURLToPath(new URL('..', import.meta.url)));
  const knowledgeDirectory = join(projectRoot, 'public', 'knowledge');
  const outputFile = join(projectRoot, 'public', 'knowledge-manifest.json');

  try {
    const files = await listFiles(knowledgeDirectory);
    const manifest = createManifest(files);
    await writeFile(outputFile, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');
    console.log(`Created knowledge manifest with ${manifest.length} document(s).`);
  } catch (error) {
    if (error?.code === 'ENOENT') {
      await writeFile(outputFile, '[]\n', 'utf8');
      console.log('Knowledge directory not found; created an empty manifest.');
    } else {
      throw error;
    }
  }
}
