import { extname } from 'node:path';
import { readFile } from 'node:fs/promises';

export async function load(url, context, nextLoad) {
  if (url.startsWith('file:') && url.endsWith('.md?raw')) {
    const markdown = await readFile(new URL(url), 'utf8');
    return { format: 'module', source: `export default ${JSON.stringify(markdown)};`, shortCircuit: true };
  }
  return nextLoad(url, context);
}

export async function resolve(specifier, context, nextResolve) {
  try {
    return await nextResolve(specifier, context);
  } catch (error) {
    const isRelativeOrAbsolute = specifier.startsWith('.') || specifier.startsWith('/');
    if (!isRelativeOrAbsolute || extname(specifier) !== '') {
      throw error;
    }

    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      return nextResolve(`${specifier}/index.ts`, context);
    }
  }
}
