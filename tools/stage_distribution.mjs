#!/usr/bin/env node

import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const releaseName = 'dh-character-manager.html';

async function readBuild(path) {
  try {
    return await fs.readFile(path);
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error(`Missing single-file app artifact: ${path}`, { cause: error });
    throw error;
  }
}

function loadsExternalAsset(tag) {
  if (!/\bhref\s*=/i.test(tag)) return false;
  const rel = /\brel\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
  const relationships = rel?.slice(1).find(value => value !== undefined)?.toLowerCase().split(/\s+/) ?? [];
  return relationships.includes('stylesheet') || relationships.includes('modulepreload')
    || /\bas\s*=\s*(?:"style"|'style'|style(?=[\s>]))/i.test(tag);
}

function assertCompleteHtml(markup, path) {
  const document = /^\s*<!doctype\s+html\s*>\s*<html\b[^>]*>[\s\S]*<\/html>\s*$/i;
  if (!document.test(markup) || !/<head\b[^>]*>[\s\S]*<\/head>\s*<body\b[^>]*>[\s\S]*<\/body>/i.test(markup)) {
    throw new Error(`Single-file app must be a complete HTML document: ${path}`);
  }
}

function readInlineAssets(html) {
  const scripts = [];
  const styles = [];
  const markup = html.replace(/<!--[\s\S]*?-->|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>/gi,
    (_match, tag, attributes, body) => {
      if (tag?.toLowerCase() === 'script') scripts.push({ attributes, body });
      if (tag?.toLowerCase() === 'style') styles.push(body);
      return '';
    });
  return { markup, scripts, styles };
}

function assertSingleFileHtml(html, path) {
  const { markup, scripts, styles } = readInlineAssets(html);
  assertCompleteHtml(markup, path);
  if (/<(?:script|style)\b/i.test(markup)) throw new Error(`Single-file app must be a complete HTML document: ${path}`);
  const externalScript = scripts.some(({ attributes }) => /(?:^|\s)src\s*=/i.test(attributes));
  const externalStyle = [...markup.matchAll(/<link\b[^>]*>/gi)].some(([tag]) => loadsExternalAsset(tag));
  if (externalScript || externalStyle) {
    throw new Error(`Single-file app contains external JavaScript or CSS asset references: ${path}`);
  }
  if (!scripts.some(({ body }) => body.trim()) || !styles.some(body => body.trim())) {
    throw new Error(`Single-file app must contain inline JavaScript and CSS: ${path}`);
  }
}

async function movePriorRelease(destination, backup) {
  try {
    await fs.rename(destination, backup);
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function publish(candidate, destination) {
  const backup = destination + '.backup-' + randomUUID();
  const hadPriorRelease = await movePriorRelease(destination, backup);
  try {
    await fs.rename(candidate, destination);
  } catch (error) {
    if (hadPriorRelease) await fs.rename(backup, destination);
    throw error;
  }
  if (hadPriorRelease) {
    await fs.rm(backup, { recursive: true, force: true }).catch(error => {
      console.error('Release published. Backup cleanup failed: ' + error.message);
    });
  }
}

async function stageDistribution(projectRoot) {
  const builtApp = join(projectRoot, '.pack-build', 'app', 'index.html');
  const bytes = await readBuild(builtApp);
  assertSingleFileHtml(bytes.toString('utf8'), builtApp);
  const candidate = await fs.mkdtemp(join(projectRoot, '.dist.pending-'));
  try {
    const path = join(candidate, releaseName);
    await fs.writeFile(path, bytes, { flag: 'wx' });
    if (!bytes.equals(await fs.readFile(path))) throw new Error('Staged app bytes differ from the validated build');
    await publish(candidate, join(projectRoot, 'dist'));
  } finally {
    await fs.rm(candidate, { recursive: true, force: true });
  }
  console.log(`release_artifact: ${releaseName} (${bytes.length} bytes)`);
}

async function main() {
  if (process.argv.length > 3) throw new Error('Usage: node tools/stage_distribution.mjs [project-root]');
  const projectRoot = resolve(process.argv[2] ?? fileURLToPath(new URL('..', import.meta.url)));
  await stageDistribution(projectRoot);
}

main().catch(error => {
  console.error('Distribution staging failed: ' + (error instanceof Error ? error.message : String(error)));
  process.exitCode = 1;
});
