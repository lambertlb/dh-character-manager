import { readMaintainerSources, acquireSourceInputs, verifySourceInputs } from './source_inputs.mjs';
import fs from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, dirname, join, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const bundled = /native-pack-runner-[^/]+\.mjs$/u.test(fileURLToPath(import.meta.url));
const repository = resolve(dirname(fileURLToPath(import.meta.url)), bundled ? '../..' : '..');
const output = '.pack-build/native-pack';
const modelFixture = 'tests/fixtures/compiler-model-baseline.json';
const bodyFixture = 'tests/fixtures/compiler-source-bodies.json';
const catalogPath = 'tools/pack_metadata/compiler-format-compatibility.json';
const profilePath = 'docs/compiler-format-profiles.json';
const metaPath = 'tools/pack_metadata/compiler-release-meta.json';
const sourceMetadataPath = 'docs/srd-interpretation-manifest.json';
function outputPaths(current) { return ['documents.json', 'model.json', ...current.sources.map(source => 'legacy/' + source.legacyId + '.md')].sort(); }
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
function checkAbort(signal) { signal?.throwIfAborted(); }
function closed(value, keys) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw Error('Expected closed native fixture object');
    if (Object.getPrototypeOf(value) !== Object.prototype)
        throw Error('Invalid native fixture prototype');
    if (Reflect.ownKeys(value).length !== keys.length || keys.some(key => !Object.hasOwn(value, key)))
        throw Error('Invalid native fixture fields');
    return value;
}
async function contained(root, path) {
    const actual = await fs.realpath(join(root, path)), base = await fs.realpath(root);
    if (actual !== base && !actual.startsWith(base + sep))
        throw Error('Native fixture path escapes root: ' + path);
    return actual;
}
function readHashRow(value) {
    const row = closed(value, ['path', 'sha256']);
    if (typeof row.path !== 'string' || typeof row.sha256 !== 'string' || !/^[a-f0-9]{64}$/u.test(row.sha256))
        throw Error('Invalid native fixture hash row');
    return { path: row.path, sha256: row.sha256 };
}
function readManifest(value) {
    const row = closed(value, ['schemaVersion', 'inputs', 'outputs']);
    if (row.schemaVersion !== 1 || !Array.isArray(row.inputs) || !Array.isArray(row.outputs))
        throw Error('Invalid native fixture version');
    return { schemaVersion: 1, inputs: row.inputs.map(readHashRow), outputs: row.outputs.map(readHashRow) };
}
function exactPaths(rows, expected) {
    const paths = rows.map(row => row.path);
    return new Set(paths).size === paths.length && JSON.stringify(paths) === JSON.stringify(expected);
}
async function graphPaths(root) {
    const ts = await import('typescript');
    const pending = ['tools/native_pack.mjs'], seen = new Set();
    const options = { moduleResolution: ts.ModuleResolutionKind.Bundler, allowJs: true, resolveJsonModule: true };
    while (pending.length) {
        const path = pending.pop();
        if (seen.has(path))
            continue;
        seen.add(path);
        const absolute = await contained(root, path), text = await fs.readFile(absolute, 'utf8');
        for (const item of ts.preProcessFile(text, true, true).importedFiles) {
            if (!item.fileName.startsWith('.'))
                continue;
            const result = ts.resolveModuleName(item.fileName, absolute, options, { fileExists: existsSync, readFile: path => readFileSync(path, 'utf8') }).resolvedModule;
            if (!result)
                throw Error('Unresolved native program input: ' + item.fileName);
            pending.push(relative(root, result.resolvedFileName).split(sep).join('/'));
        }
    }
    return [...seen].sort();
}
function inputBytes(path, bytes) {
    if (path !== catalogPath)
        return bytes;
    const { preparation, ...runtime } = JSON.parse(bytes.toString('utf8'));
    return Buffer.from(JSON.stringify(runtime));
}
async function inputs(root, signal, workRoot = root) {
    const metadata = await fs.readFile(await contained(root, sourceMetadataPath)), sources = readMaintainerSources(metadata);
    const paths = [...new Set([...(await graphPaths(root)), sourceMetadataPath, ...sources.map(source => source.path), profilePath, catalogPath, metaPath, bodyFixture, modelFixture, 'package.json', 'package-lock.json'])].sort();
    const sourcePaths = new Set(sources.map(source => source.path));
    const bytes = new Map(), rows = [];
    for (const path of paths) {
        checkAbort(signal);
        const value = path === sourceMetadataPath ? metadata : await fs.readFile(await contained(sourcePaths.has(path) ? workRoot : root, path));
        bytes.set(path, value);
        rows.push({ path, sha256: hash(inputBytes(path, value)) });
    }
    return { rows, bytes, sources };
}
async function outputsCurrent(root, manifest, current, signal) {
    if (!exactPaths(manifest.outputs, outputPaths(current)))
        return false;
    for (const row of manifest.outputs) {
        checkAbort(signal);
        const bytes = await fs.readFile(await contained(root, output + '/' + row.path));
        if (hash(bytes) !== row.sha256)
            return false;
    }
    return true;
}
async function isCurrent(root, current, signal) {
    try {
        const manifest = readManifest(JSON.parse(await fs.readFile(await contained(root, output + '/manifest.json'), 'utf8')));
        if (!exactPaths(manifest.inputs, current.rows.map(row => row.path)))
            return false;
        if (JSON.stringify(manifest.inputs) !== JSON.stringify(current.rows))
            return false;
        return await outputsCurrent(root, manifest, current, signal);
    }
    catch {
        checkAbort(signal);
        return false;
    }
}
async function runtime(root, current) {
    const [{ createSourceDigest }, { createNormalizedMarkdownReader }, { createSourceRecordReconstructor }, { recordGrammar }, { createSheetSourceReconstructor }, { createInterpretedMetadataMerger }, { createRetainedMetadataResolver }, { createPackModelAssembler }, { createPackCompilationPipeline }, { createCompilerCandidateVerifier, encodeCompilerModel }, { createSourceDocumentNormalizer }, { createPdfjsTextExtractor }] = await Promise.all([
        import('../src/compiler/normalization/sourceDigest.ts'), import('../src/compiler/reading/markdownReader.ts'), import('../src/compiler/reconstruction/recordReconstructor.ts'), import('../src/compiler/reconstruction/recordIdentity.ts'),
        import('../src/compiler/sheets/sheetSourceReconstructor.ts'), import('../src/compiler/merging/metadataMerger.ts'), import('../src/compiler/retained/retainedMetadataResolver.ts'), import('../src/compiler/assembly/packModelAssembler.ts'),
        import('../src/compiler/runtime/packCompilationPipeline.ts'), import('../src/compiler/runtime/compilerCandidateVerifier.ts'), import('../src/compiler/normalization/normalizeSource.ts'), import('../src/compiler/normalization/pdfjsExtractor.ts')
    ]);
    const json = path => JSON.parse(current.bytes.get(path).toString('utf8'));
    const driver = json(profilePath), catalog = json(catalogPath), meta = json(metaPath), digest = createSourceDigest(), options = { catalog, digest };
    const reader = createNormalizedMarkdownReader(driver);
    const sourceProvider = { async retrieve(source, signal) { signal.throwIfAborted(); const entry = current.sources.find(entry => entry.id === source.id); if (!entry)
            throw Error('Unknown maintainer source'); return { source, finalUrl: source.url, bytes: new Uint8Array(current.bytes.get(entry.path)) }; } };
    const pipeline = createPackCompilationPipeline({ meta, sourceProvider, normalizer: createSourceDocumentNormalizer(createPdfjsTextExtractor(), driver, digest),
        rules: createSourceRecordReconstructor(reader, driver, recordGrammar(driver, 'rules').parser.recordSets.map(route => route.key)),
        sheets: createSheetSourceReconstructor(reader, driver, recordGrammar(driver, 'characterSheets').parser.recordSets.map(route => route.key), options),
        merger: createInterpretedMetadataMerger(driver, options), retained: createRetainedMetadataResolver(driver, options), assembler: createPackModelAssembler(driver) });
    const release = JSON.parse(await fs.readFile(await contained(root, 'tools/pack_metadata/compiler-release-authority.json'), 'utf8'));
    return { pipeline, verifier: createCompilerCandidateVerifier({ digest, release, replay: pipeline }), encode: encodeCompilerModel, json, sources: current.sources };
}
function body(markdown) { const index = markdown.indexOf('\n\n'); if (index < 0)
    throw Error('Missing normalized document header'); return markdown.slice(index + 2); }
function bodyHashes(value, sources) {
    const row = closed(value, ['schemaVersion', 'sources']);
    if (row.schemaVersion !== 1 || !Array.isArray(row.sources))
        throw Error('Invalid body fixture');
    const result = row.sources.map(item => { const entry = closed(item, ['path', 'bodySha256']); return readHashRow({ path: entry.path, sha256: entry.bodySha256 }); });
    if (!exactPaths(result, sources.map(source => source.path)))
        throw Error('Invalid body source paths');
    return result;
}
function assertBodies(documents, expected, sources) {
    assert.equal(documents.length, sources.length, 'Incomplete native corpus');
    for (const source of sources) {
        const document = documents.find(document => document.source.id === source.id);
        assert.ok(document, 'Missing native document');
        assert.equal(hash(Buffer.from(body(document.markdown))), expected.find(row => row.path === source.path).sha256, 'Normalized body regression: ' + source.path);
    }
}
async function verify(runtime, result, signal) {
    const selection = { schemaVersion: 1, sources: result.documents.map(document => document.source) };
    const verified = await runtime.verifier.verify({ candidate: result.model, selection, documents: result.documents }, signal);
    checkAbort(signal);
    assert.equal(verified.kind, 'verified', JSON.stringify(verified));
    const canonical = runtime.encode(verified.model);
    const baseline = closed(runtime.json(modelFixture), ['schemaVersion', 'canonicalModelSha256', 'recordCount', 'collectionCounts']);
    assert.equal(baseline.schemaVersion, 1, 'Invalid canonical baseline schema');
    assert.match(baseline.canonicalModelSha256, /^[a-f0-9]{64}$/u, 'Invalid canonical baseline digest');
    assert.ok(Number.isSafeInteger(baseline.recordCount) && baseline.recordCount > 0, 'Invalid canonical baseline count');
    const counts = Object.fromEntries(Object.entries(verified.model).filter(([, value]) => Array.isArray(value)).map(([key, value]) => [key, value.length]));
    assert.deepEqual(counts, baseline.collectionCounts, 'Canonical collection counts differ from reviewed baseline');
    assert.equal(Object.values(counts).reduce((sum, count) => sum + count, 0), baseline.recordCount, 'Canonical record count differs from reviewed baseline');
    assert.equal(hash(Buffer.from(canonical)), baseline.canonicalModelSha256, 'Canonical native model differs from reviewed baseline digest');
    const decoded = await runtime.verifier.decode(canonical, signal);
    checkAbort(signal);
    assert.equal(decoded.kind, 'verified');
    assert.equal(runtime.encode(decoded.model), canonical, 'Canonical model roundtrip changed content');
    assertBodies(result.documents, bodyHashes(runtime.json(bodyFixture), runtime.sources), runtime.sources);
    return { model: verified.model, documents: result.documents, canonical };
}
function legacy(document, source) {
    const boundary = document.markdown.indexOf('\n\n'), header = document.markdown.slice(0, boundary).split('\n');
    const projected = header.filter(line => !line.startsWith('> source-format:')).map(line => line.replace(document.source.id, source.legacyId).replace('> format: 3', '> format: 2'));
    return projected.join('\n') + '\n\n' + body(document.markdown);
}
async function prepareDirectory(root) {
    const directory = join(root, '.pack-build');
    await fs.mkdir(directory, { recursive: true });
    await contained(root, '.pack-build');
    return fs.mkdtemp(join(directory, 'native-pack.pending-'));
}
async function writeOutputs(stage, result, current) {
    await fs.mkdir(join(stage, 'legacy'));
    await fs.writeFile(join(stage, 'documents.json'), JSON.stringify(result.documents, null, 2) + '\n');
    await fs.writeFile(join(stage, 'model.json'), result.canonical + '\n');
    for (const source of current.sources)
        await fs.writeFile(join(stage, 'legacy', source.legacyId + '.md'), legacy(result.documents.find(document => document.source.id === source.id), source));
    const rows = [];
    for (const path of outputPaths(current))
        rows.push({ path, sha256: hash(await fs.readFile(join(stage, path))) });
    return rows;
}
async function moveIfPresent(from, to) { try {
    await fs.rename(from, to);
    return true;
}
catch (error) {
    if (error.code === 'ENOENT')
        return false;
    throw error;
} }
async function publish(root, stage, signal) {
    const destination = join(root, output), backup = destination + '.backup-' + randomUUID();
    checkAbort(signal);
    const previous = await moveIfPresent(destination, backup);
    try {
        checkAbort(signal);
        await fs.rename(stage, destination);
    }
    catch (error) {
        if (previous)
            await fs.rename(backup, destination);
        throw error;
    }
    if (previous)
        await fs.rm(backup, { recursive: true, force: true }).catch(error => console.error('Native fixture backup cleanup: ' + error.message));
}
async function generate(root, current, signal, workRoot = root) {
    const api = await runtime(root, current), selection = { schemaVersion: 1, sources: current.sources.map(({ id, url }) => ({ id, url })) };
    const result = await api.pipeline.compile({ selection, signal, onProgress() { } });
    const verified = await verify(api, result, signal), stage = await prepareDirectory(workRoot);
    try {
        const outputs = await writeOutputs(stage, verified, current);
        checkAbort(signal);
        const after = await inputs(root, signal, workRoot);
        assert.deepEqual(after.rows, current.rows, 'Native inputs changed during generation');
        await fs.writeFile(join(stage, 'manifest.json'), JSON.stringify({ schemaVersion: 1, inputs: current.rows, outputs }, null, 2) + '\n');
        await publish(workRoot, stage, signal);
    }
    finally {
        await fs.rm(stage, { recursive: true, force: true });
    }
}
async function withToolModule(root, run) {
    const { build } = await import('vite');
    const buildRoot = join(repository, '.pack-build');
    await fs.mkdir(buildRoot, { recursive: true });
    const directory = await fs.mkdtemp(join(buildRoot, 'native-tool-'));
    const name = 'native-pack-runner-bundle.mjs';
    try {
        await build({ configFile: false, logLevel: 'error', build: { target: 'node22', outDir: directory, emptyOutDir: false, minify: false,
            lib: { entry: join(root, 'tools/native_pack.mjs'), formats: ['es'], fileName: () => name },
            rollupOptions: { external: id => !id.startsWith('.') && !isAbsolute(id), output: { inlineDynamicImports: true } } } });
        const module = await import(pathToFileURL(join(directory, name)).href);
        return await run(module);
    }
    finally {
        await fs.rm(directory, { recursive: true, force: true });
    }
}
export async function acquireNativePackSources({ root = repository, workRoot = root, signal = new AbortController().signal, fetch: fetcher = globalThis.fetch } = {}) {
    checkAbort(signal);
    root = await fs.realpath(resolve(root));
    workRoot = await fs.realpath(resolve(workRoot));
    if (!bundled) return withToolModule(root, module => module.acquireNativePackSources({ root, workRoot, signal, fetch: fetcher }));
    const { createWebSourceProvider } = await import('../src/compiler/runtime/browserSourceProvider.ts');
    const sources = readMaintainerSources(await fs.readFile(await contained(root, sourceMetadataPath)));
    return acquireSourceInputs({ root: workRoot, sources, signal, provider: createWebSourceProvider({ fetch: fetcher }) });
}
async function ensureSourceInputs(root, workRoot, signal) {
    const sources = readMaintainerSources(await fs.readFile(await contained(root, sourceMetadataPath)));
    if (!await verifySourceInputs(workRoot, sources, signal)) await acquireNativePackSources({ root, workRoot, signal });
}
export async function ensureNativePackFixtures({ root = repository, workRoot = root, signal = new AbortController().signal } = {}) {
    checkAbort(signal);
    root = await fs.realpath(resolve(root));
    workRoot = await fs.realpath(resolve(workRoot));
    if (!bundled)
        return withToolModule(root, module => module.ensureNativePackFixtures({ root, workRoot, signal }));
    await ensureSourceInputs(root, workRoot, signal);
    const current = await inputs(root, signal, workRoot), reused = await isCurrent(workRoot, current, signal);
    if (!reused)
        await generate(root, current, signal, workRoot);
    return { directory: join(workRoot, output), reused };
}
export async function checkNativePack({ root = repository, workRoot = root, signal = new AbortController().signal } = {}) {
    checkAbort(signal);
    root = await fs.realpath(resolve(root));
    workRoot = await fs.realpath(resolve(workRoot));
    if (!bundled)
        return withToolModule(root, module => module.checkNativePack({ root, workRoot, signal }));
    const prepared = await ensureNativePackFixtures({ root, workRoot, signal }), current = await inputs(root, signal, workRoot), api = await runtime(root, current);
    const documents = JSON.parse(await fs.readFile(join(prepared.directory, 'documents.json'), 'utf8')), model = JSON.parse(await fs.readFile(join(prepared.directory, 'model.json'), 'utf8'));
    const verified = await verify(api, { model, documents }, signal);
    return { ...prepared, records: Object.values(verified.model).filter(Array.isArray).reduce((sum, values) => sum + values.length, 0), modelEqual: true, bodyDigestsEqual: true, independentReplay: true };
}
async function validate(root, path, workRoot = root) {
    if (!bundled)
        return withToolModule(root, module => module.validateNativePack(root, path, { workRoot }));
    await ensureSourceInputs(root, workRoot);
    const current = await inputs(root, undefined, workRoot), api = await runtime(root, current);
    const result = await api.verifier.decode(await fs.readFile(resolve(path), 'utf8'));
    assert.equal(result.kind, 'verified', 'Malformed canonical pack');
    return { valid: true };
}
export async function validateNativePack(root, path, { workRoot = root } = {}) { return validate(root, path, workRoot); }
function applyArgument(options, flag, argv) {
    if (flag === '--root') { options.root = resolve(argv.shift() ?? ''); return; }
    if (flag === '--work-root') { options.workRoot = resolve(argv.shift() ?? ''); return; }
    if (flag === '--validate') { options.action = 'validate'; options.path = argv.shift(); return; }
    const actions = { '--fetch-sources': 'sources', '--prepare-fixtures': 'prepare', '--check': 'check' };
    if (!Object.hasOwn(actions, flag)) throw Error('Unknown native pack option: ' + flag);
    options.action = actions[flag];
}
function argumentsFor(argv) {
    const options = { root: repository, action: 'check' };
    while (argv.length) applyArgument(options, argv.shift(), argv);
    if (options.action === 'validate' && !options.path) throw Error('Missing validation path');
    return options;
}

async function main() {
    const options = argumentsFor(process.argv.slice(2));
    const actions = { sources: () => acquireNativePackSources(options), prepare: () => ensureNativePackFixtures(options), check: () => checkNativePack(options), validate: () => validate(options.root, options.path, options.workRoot) };
    console.log(JSON.stringify(await actions[options.action](), null, 2));
}
if (!bundled && resolve(process.argv[1] ?? '') === fileURLToPath(import.meta.url))
    main().catch(error => { console.error(error instanceof Error ? error.stack : String(error)); process.exitCode = 1; });
