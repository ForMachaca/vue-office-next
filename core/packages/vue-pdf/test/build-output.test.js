// @vitest-environment node

import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { basename, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { beforeAll, describe, expect, it } from 'vitest'
import { build, createServer } from 'vite'
import vue from '@vitejs/plugin-vue'
import { vueOfficePdfSource } from '../vite.config.js'

const officialWorkerPath = createRequire(import.meta.url).resolve(
  'pdfjs-dist/legacy/build/pdf.worker.min.mjs'
)

async function listFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = await Promise.all(
    entries.map((entry) => {
      const filePath = resolve(directory, entry.name)
      return entry.isDirectory() ? listFiles(filePath) : filePath
    })
  )
  return files.flat()
}

describe('VueOfficePdf 构建隔离', () => {
  const libDirectory = resolve(process.cwd(), 'lib')

  beforeAll(async () => {
    const nodeEnv = process.env.NODE_ENV
    process.env.NODE_ENV = 'production'
    try {
      await build({
        configFile: resolve(process.cwd(), 'vite.config.js'),
        logLevel: 'silent'
      })
      await build({
        configFile: resolve(process.cwd(), 'vite.config.js'),
        logLevel: 'silent',
        mode: 'compat'
      })
    } finally {
      process.env.NODE_ENV = nodeEnv
    }
  })

  it('输出私有 PDF chunk 和独立 worker，且不读写 pdfjsLib 全局', async () => {
    const files = await listFiles(libDirectory)
    const relativeFiles = files.map((file) =>
      file.slice(libDirectory.length + 1)
    )
    const jsFiles = files.filter((file) => /\.jsx?$/.test(file))
    const javascript = (
      await Promise.all(jsFiles.map((file) => readFile(file, 'utf8')))
    ).join('\n')

    expect(relativeFiles).toContain('index.js')
    expect(relativeFiles).toContain('pdfjs.js')
    expect(await readFile(resolve(libDirectory, 'index.d.ts'), 'utf8')).toBe(
      await readFile(resolve(process.cwd(), 'index.d.ts'), 'utf8')
    )
    const pdfjsDts = await readFile(resolve(process.cwd(), 'pdfjs.d.ts'), 'utf8')
    expect(pdfjsDts).toContain('getViewport(params: {')
    expect(pdfjsDts).not.toContain('getViewport(params?:')
    expect(await readFile(resolve(libDirectory, 'pdfjs.d.ts'), 'utf8')).toBe(pdfjsDts)
    const modernIndexEntry = await readFile(resolve(libDirectory, 'index.js'), 'utf8')
    const modernPdfjsEntry = await readFile(resolve(libDirectory, 'pdfjs.js'), 'utf8')
    expect(modernPdfjsEntry).not.toContain('"vue"')
    expect(modernPdfjsEntry).not.toContain("'vue'")
    const modernSharedChunk = modernPdfjsEntry.match(/\.\/chunks\/pdfjs-[^"']+\.js/)?.[0]
    expect(modernSharedChunk).toBeTruthy()
    expect(modernIndexEntry).toContain(modernSharedChunk)
    expect(relativeFiles.some((file) => /^chunks\/pdf-.*\.js$/.test(file))).toBe(
      true
    )
    expect(relativeFiles.filter((file) => file.includes('pdf.worker')).sort()).toEqual([
      'compat/assets/pdf.worker.legacy.min.js',
      'compat/assets/pdf.worker.min.js'
    ])
    const worker = await readFile(resolve(libDirectory, 'compat/assets/pdf.worker.min.js'), 'utf8')
    const officialWorker = await readFile(officialWorkerPath, 'utf8')
    expect(worker === officialWorker.replace('globalThis.pdfjsWorker={WorkerMessageHandler};', '')).toBe(true)
    expect(worker).not.toContain('pdfjsWorker')
    const pdfChunks = await Promise.all(
      files
        .filter((file) => /\/chunks\/pdf-.*\.js$/.test(file))
        .map((file) => readFile(file, 'utf8'))
    )
    expect(pdfChunks).toHaveLength(2)
    expect(pdfChunks.join('\n')).not.toContain('pdfjsWorker')
    expect(javascript).not.toContain('globalThis.pdfjsLib')
    expect(javascript).not.toContain('_pdfjsTestingUtils')
    expect(javascript).not.toContain('pdfjs-dist@3.1.81')
    expect(javascript).not.toContain('unpkg.com')
    expect(javascript).not.toContain('lodash')
    expect(javascript).not.toContain('data:text/javascript')
    expect(javascript).not.toContain('?pdfjs-asset=')
    expect(javascript).not.toContain(
      'pdfjs-dist/legacy/build/pdf.mjs'
    )
    expect(relativeFiles).not.toContain('assets/cmaps/Adobe-CNS1-0.bcmap')
    expect(relativeFiles).not.toContain('assets/wasm/openjpeg.wasm')
  })

  it('输出 Chromium 80 compat 入口、worker 和自包含资源', async () => {
    const files = await listFiles(libDirectory)
    const relativeFiles = files.map((file) =>
      file.slice(libDirectory.length + 1)
    )
    const compatRuntimeJsFiles = files.filter(
      (file) =>
        file.startsWith(resolve(libDirectory, 'compat')) &&
        /\.jsx?$/.test(file) &&
        !file.endsWith('pdf.worker.min.js')
    )
    const compatJavascript = (
      await Promise.all(
        compatRuntimeJsFiles.map((file) => readFile(file, 'utf8'))
      )
    ).join('\n')
    const compatEntry = await readFile(
      resolve(libDirectory, 'compat/index.js'),
      'utf8'
    )
    const compatPdfjsEntry = await readFile(
      resolve(libDirectory, 'compat/pdfjs.js'),
      'utf8'
    )

    expect(relativeFiles).toContain('compat/index.js')
    expect(relativeFiles).toContain('compat/pdfjs.js')
    expect(relativeFiles).toContain(
      'compat/assets/cmaps/Adobe-CNS1-0.bcmap'
    )
    expect(relativeFiles).toContain(
      'compat/assets/standard_fonts/FoxitFixed.pfb'
    )
    expect(relativeFiles).toContain('compat/assets/wasm/openjpeg.wasm')
    expect(relativeFiles).toContain('compat/index.d.ts')
    expect(relativeFiles).toContain('compat/pdfjs.d.ts')
    expect(await readFile(resolve(libDirectory, 'compat/pdfjs.d.ts'), 'utf8')).toBe(
      await readFile(resolve(process.cwd(), 'pdfjs.d.ts'), 'utf8')
    )
    expect(relativeFiles).toContain('compat/assets/standard_fonts/LICENSE_FOXIT')
    expect(relativeFiles.filter((file) => file.startsWith('compat/assets/wasm/')).sort()).toEqual([
      'compat/assets/wasm/LICENSE_JBIG2',
      'compat/assets/wasm/LICENSE_OPENJPEG',
      'compat/assets/wasm/LICENSE_PDFJS_JBIG2',
      'compat/assets/wasm/LICENSE_PDFJS_OPENJPEG',
      'compat/assets/wasm/jbig2.wasm',
      'compat/assets/wasm/jbig2_nowasm_fallback.js',
      'compat/assets/wasm/openjpeg.wasm',
      'compat/assets/wasm/openjpeg_nowasm_fallback.js'
    ])
    const compatPdfChunkFile = files.find((file) =>
      file.startsWith(resolve(libDirectory, 'compat/chunks')) &&
      /\/pdf-.*\.js$/.test(file)
    )
    expect(compatPdfChunkFile).toBeTruthy()
    const compatPdfChunk = await readFile(compatPdfChunkFile, 'utf8')

    expect(compatEntry).not.toContain('LICENSE')
    expect(compatPdfjsEntry).not.toContain('"vue"')
    expect(compatPdfjsEntry).not.toContain("'vue'")
    expect(compatJavascript).toContain('5.7.284')
    expect(compatJavascript).not.toContain('globalThis.pdfjsLib')
    expect(compatJavascript).not.toContain('/Users/')
    expect(compatJavascript).not.toMatch(/\?\?=|\|\|=|&&=/)
    expect(compatJavascript).not.toMatch(/\bstatic\s*\{/)
    expect(compatJavascript).not.toContain('await import("')
    expect(compatJavascript).not.toMatch(/globalThis\.structuredClone\s*=[^=]/)
    expect(compatPdfChunk).toContain('import "${')
    expect(compatEntry).not.toContain('.workerPort')
    expect(compatPdfjsEntry).not.toContain('.workerPort')
    expect(relativeFiles).not.toContain('compat/assets/class-static-block-probe.js')
    expect(compatEntry).not.toContain('assets/pdf.worker.min.js')
    expect(compatPdfjsEntry).not.toContain('assets/pdf.worker.min.js')
    expect(compatJavascript).toContain(
      'new URL("../assets/pdf.worker.legacy.min.js", import.meta.url).href'
    )
  })

  it('compat 构建产物在缺失原生 structuredClone 和 ES2021+ API 时仍可懒补并完整解析 PDF', () => {
    const compatPdfjsUrl = pathToFileURL(resolve(libDirectory, 'compat/pdfjs.js')).href
    const script = `
      delete globalThis.structuredClone;
      delete Object.hasOwn;
      delete Array.prototype.at;
      delete String.prototype.at;
      delete Object.getPrototypeOf(Int8Array.prototype).at;
      delete Array.prototype.findLast;
      delete Object.getPrototypeOf(Int8Array.prototype).findLast;
      delete String.prototype.replaceAll;

      const compat = await import(${JSON.stringify(compatPdfjsUrl)});
      const before = {
        hasOwn: typeof Object.hasOwn,
        at: typeof Array.prototype.at,
        findLast: typeof Array.prototype.findLast,
        replaceAll: typeof String.prototype.replaceAll,
        structuredClone: typeof globalThis.structuredClone
      };

      const minimalPdf = new TextEncoder().encode(
        "%PDF-1.4\\n" +
        "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\\n" +
        "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\\n" +
        "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] >> endobj\\n" +
        "xref\\n0 4\\n" +
        "0000000000 65535 f \\n" +
        "0000000009 00000 n \\n" +
        "0000000058 00000 n \\n" +
        "0000000115 00000 n \\n" +
        "trailer << /Size 4 /Root 1 0 R >>\\n" +
        "startxref\\n185\\n%%EOF"
      );
      const originalPdf = minimalPdf.slice();

      const task = await compat.getDocument(minimalPdf);
      const doc = await task.promise;
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 1 });
      if (minimalPdf.byteLength) minimalPdf.fill(0);
      const loadedPdf = await doc.getData();
      const result = {
        before,
        after: {
          hasOwn: typeof Object.hasOwn,
          at: typeof Array.prototype.at,
          findLast: typeof Array.prototype.findLast,
          replaceAll: typeof String.prototype.replaceAll,
          structuredClone: typeof globalThis.structuredClone,
          pdfjsLib: typeof globalThis.pdfjsLib
        },
        numPages: doc.numPages,
        width: vp.width,
        height: vp.height,
        originalBytesPreserved: loadedPdf.length === originalPdf.length &&
          loadedPdf.every((byte, index) => byte === originalPdf[index])
      };
      await doc.destroy();
      process.stdout.write(JSON.stringify(result));
    `

    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8'
    })
    const parsed = JSON.parse(stdout)

    expect(parsed.before).toEqual({
      hasOwn: 'undefined',
      at: 'undefined',
      findLast: 'undefined',
      replaceAll: 'undefined',
      structuredClone: 'undefined'
    })
    expect(parsed.after).toEqual({
      hasOwn: 'function',
      at: 'function',
      findLast: 'function',
      replaceAll: 'function',
      structuredClone: 'undefined',
      pdfjsLib: 'undefined'
    })
    expect(parsed.numPages).toBe(1)
    expect(parsed.width).toBe(200)
    expect(parsed.height).toBe(300)
    expect(parsed.originalBytesPreserved).toBe(true)
  })

  it('compat 构建在 WASM 和 Blob URL 不可用时通过随包回退解码 JPEG 2000 与 CCITT 图像', () => {
    const compatPdfjsUrl = pathToFileURL(resolve(libDirectory, 'compat/pdfjs.js')).href
    const script = `
      import { readFile } from 'node:fs/promises';
      WebAssembly.instantiate = () => Promise.reject(new WebAssembly.CompileError('SIMD unsupported'));
      globalThis.fetch = async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(new URL(url))).buffer
      });
      URL.createObjectURL = () => { throw new Error('Blob URLs unavailable'); };

      const enc = (text) => new TextEncoder().encode(text);
      const jpx = Uint8Array.from(atob('/0//UQAvAAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEBBQQEAAD/XAAjIncedup26na8bwBvAG7iZ0xnTGdkUANQA1BFV9JX0ldh/2QAEQABS2FrYWR1LXY1LjIuMf+QAAoAAAAAACwAAf+Tx9gECBXH3gQF0d9gEASOgICAgICAgICAgICAgICA/9k='), (c) => c.charCodeAt(0));
      const fax = Uint8Array.of(0xff, 0x00, 0x10, 0x01);
      const stream = (dict, bytes) => [enc('<< ' + dict + ' /Length ' + bytes.length + ' >>\\nstream\\n'), bytes, enc('\\nendstream')];
      const objects = [
        [enc('<< /Type /Catalog /Pages 2 0 R >>')],
        [enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
        [enc('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 20 10] /Resources << /XObject << /Jpx 5 0 R /Fax 6 0 R >> >> /Contents 4 0 R >>')],
        stream('', enc('q 4 0 0 4 0 0 cm /Jpx Do Q q 8 0 0 8 10 0 cm /Fax Do Q')),
        stream('/Type /XObject /Subtype /Image /Width 4 /Height 4 /Filter /JPXDecode', jpx),
        stream('/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 8 /Rows 8 >>', fax)
      ];
      const chunks = [enc('%PDF-1.7\\n')];
      let length = chunks[0].length;
      const offsets = objects.map((parts, index) => {
        const offset = length;
        for (const part of [enc((index + 1) + ' 0 obj\\n'), ...parts, enc('\\nendobj\\n')]) {
          chunks.push(part);
          length += part.length;
        }
        return offset;
      });
      chunks.push(enc('xref\\n0 7\\n0000000000 65535 f \\n' + offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \\n').join('') + 'trailer << /Size 7 /Root 1 0 R >>\\nstartxref\\n' + length + '\\n%%EOF'));
      const pdf = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
      chunks.reduce((offset, chunk) => (pdf.set(chunk, offset), offset + chunk.length), 0);

      const compat = await import(${JSON.stringify(compatPdfjsUrl)});
      const { OPS } = await compat.loadPdfjs();
      const doc = await (await compat.getDocument({ data: pdf, verbosity: 0 })).promise;
      const page = await doc.getPage(1);
      const { fnArray, argsArray } = await page.getOperatorList();
      const images = await Promise.all(
        fnArray
          .flatMap((fn, index) => (fn === OPS.paintImageXObject ? [argsArray[index][0]] : []))
          .map((id) => new Promise((resolve) => page.objs.get(id, resolve)))
      );
      await doc.destroy();
      process.stdout.write(JSON.stringify(images.map((image) => image && {
        width: image.width,
        height: image.height,
        head: [...image.data.slice(0, 4)]
      })));
    `

    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8'
    })
    expect(JSON.parse(stdout)).toEqual([
      { width: 4, height: 4, head: [255, 0, 0, 255] },
      { width: 8, height: 8, head: [255, 255, 255, 255] }
    ])
  })

  it('compat 构建在 CSP 禁用 WASM 且主线程回退下，关闭另一个 PDF 或 cleanup 后仍可解码 JPEG 2000 与 CCITT 图像', () => {
    const compatPdfjsUrl = pathToFileURL(resolve(libDirectory, 'compat/pdfjs.js')).href
    const script = `
      import { readFile } from 'node:fs/promises';
      WebAssembly.instantiate = () => Promise.reject(new WebAssembly.CompileError('Wasm code generation disallowed by embedder'));
      globalThis.fetch = async (url) => ({
        ok: true,
        arrayBuffer: async () => new Uint8Array(await readFile(new URL(url))).buffer
      });

      const enc = (text) => new TextEncoder().encode(text);
      const jpx = Uint8Array.from(atob('/0//UQAvAAAAAAAEAAAABAAAAAAAAAAAAAAABAAAAAQAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEBBQQEAAD/XAAjIncedup26na8bwBvAG7iZ0xnTGdkUANQA1BFV9JX0ldh/2QAEQABS2FrYWR1LXY1LjIuMf+QAAoAAAAAACwAAf+Tx9gECBXH3gQF0d9gEASOgICAgICAgICAgICAgICA/9k='), (c) => c.charCodeAt(0));
      const fax = Uint8Array.of(0xff, 0x00, 0x10, 0x01);
      const stream = (dict, bytes) => [enc('<< ' + dict + ' /Length ' + bytes.length + ' >>\\nstream\\n'), bytes, enc('\\nendstream')];
      const objects = [
        [enc('<< /Type /Catalog /Pages 2 0 R >>')],
        [enc('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')],
        [enc('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 20 10] /Resources << /XObject << /Jpx 5 0 R /Fax 6 0 R >> >> /Contents 4 0 R >>')],
        stream('', enc('q 4 0 0 4 0 0 cm /Jpx Do Q q 8 0 0 8 10 0 cm /Fax Do Q')),
        stream('/Type /XObject /Subtype /Image /Width 4 /Height 4 /Filter /JPXDecode', jpx),
        stream('/Type /XObject /Subtype /Image /Width 8 /Height 8 /ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns 8 /Rows 8 >>', fax)
      ];
      const chunks = [enc('%PDF-1.7\\n')];
      let length = chunks[0].length;
      const offsets = objects.map((parts, index) => {
        const offset = length;
        for (const part of [enc((index + 1) + ' 0 obj\\n'), ...parts, enc('\\nendobj\\n')]) {
          chunks.push(part);
          length += part.length;
        }
        return offset;
      });
      chunks.push(enc('xref\\n0 7\\n0000000000 65535 f \\n' + offsets.map((offset) => String(offset).padStart(10, '0') + ' 00000 n \\n').join('') + 'trailer << /Size 7 /Root 1 0 R >>\\nstartxref\\n' + length + '\\n%%EOF'));
      const pdfA = new Uint8Array(chunks.reduce((total, chunk) => total + chunk.length, 0));
      chunks.reduce((offset, chunk) => (pdfA.set(chunk, offset), offset + chunk.length), 0);

      const pdfB = enc(
        '%PDF-1.4\\n' +
        '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\\n' +
        '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\\n' +
        '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 200 300] >> endobj\\n' +
        'xref\\n0 4\\n' +
        '0000000000 65535 f \\n' +
        '0000000009 00000 n \\n' +
        '0000000058 00000 n \\n' +
        '0000000115 00000 n \\n' +
        'trailer << /Size 4 /Root 1 0 R >>\\n' +
        'startxref\\n185\\n%%EOF'
      );

      const compat = await import(${JSON.stringify(compatPdfjsUrl)});
      const { OPS } = await compat.loadPdfjs();
      async function decodeImages(doc) {
        const page = await doc.getPage(1);
        const { fnArray, argsArray } = await page.getOperatorList();
        const images = await Promise.all(
          fnArray
            .flatMap((fn, index) => (fn === OPS.paintImageXObject ? [argsArray[index][0]] : []))
            .map((id) => new Promise((resolve) => page.objs.get(id, resolve)))
        );
        return images.map((image) => image && {
          width: image.width,
          height: image.height,
          head: [...image.data.slice(0, 4)]
        });
      }

      const docA = await (await compat.getDocument({ data: pdfA.slice(), verbosity: 0 })).promise;
      const docB = await (await compat.getDocument({ data: pdfB.slice(), verbosity: 0 })).promise;
      await docB.destroy();
      const afterCloseB = await decodeImages(docA);

      await docA.cleanup();
      const afterCleanup = await decodeImages(docA);
      await docA.destroy();

      const docA2 = await (await compat.getDocument({ data: pdfA.slice(), useWasm: false, verbosity: 0 })).promise;
      const docB2 = await (await compat.getDocument({ data: pdfB.slice(), useWasm: false, verbosity: 0 })).promise;
      await docB2.destroy();
      const afterCloseBNoWasm = await decodeImages(docA2);
      await docA2.destroy();

      process.stdout.write(JSON.stringify({ afterCloseB, afterCleanup, afterCloseBNoWasm }));
    `

    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8',
      timeout: 15000
    })
    const expected = [
      { width: 4, height: 4, head: [255, 0, 0, 255] },
      { width: 8, height: 8, head: [255, 255, 255, 255] }
    ]
    expect(JSON.parse(stdout)).toEqual({
      afterCloseB: expected,
      afterCleanup: expected,
      afterCloseBNoWasm: expected
    })
  })

  it('pdf.worker.legacy.min.js 在干净缺失 ES2021+ API 的环境中可独立补齐 polyfill 并导出 WorkerMessageHandler', () => {
    const compatWorkerUrl = pathToFileURL(
      resolve(libDirectory, 'compat/assets/pdf.worker.legacy.min.js')
    ).href
    const script = `
      const TA = Object.getPrototypeOf(Int8Array.prototype);
      delete Object.hasOwn;
      delete Array.prototype.at;
      delete String.prototype.at;
      delete TA.at;
      delete Array.prototype.findLast;
      delete TA.findLast;
      delete String.prototype.replaceAll;

      const workerMod = await import(${JSON.stringify(compatWorkerUrl)});
      process.stdout.write(JSON.stringify({
        workerHandler: typeof workerMod.WorkerMessageHandler,
        hasOwn: typeof Object.hasOwn,
        arrAt: typeof Array.prototype.at,
        strAt: typeof String.prototype.at,
        taAt: typeof TA.at,
        arrFindLast: typeof Array.prototype.findLast,
        taFindLast: typeof TA.findLast,
        replaceAll: typeof String.prototype.replaceAll,
        pdfjsWorker: typeof globalThis.pdfjsWorker
      }));
    `

    const stdout = execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      encoding: 'utf8'
    })
    expect(JSON.parse(stdout)).toEqual({
      workerHandler: 'function',
      hasOwn: 'function',
      arrAt: 'function',
      strAt: 'function',
      taAt: 'function',
      arrFindLast: 'function',
      taFindLast: 'function',
      replaceAll: 'function',
      pdfjsWorker: 'undefined'
    })
  })

  it('构建产物中组件入口与 pdfjs 入口共享同一份私有运行时，且 GlobalWorkerOptions 只读', async () => {
    const [modernIndex, modernPdfjs, compatIndex, compatPdfjs] = await Promise.all([
      import(pathToFileURL(resolve(libDirectory, 'index.js')).href),
      import(pathToFileURL(resolve(libDirectory, 'pdfjs.js')).href),
      import(pathToFileURL(resolve(libDirectory, 'compat/index.js')).href),
      import(pathToFileURL(resolve(libDirectory, 'compat/pdfjs.js')).href)
    ])

    expect(modernIndex.loadPdfjs).toBe(modernPdfjs.loadPdfjs)
    expect(modernIndex.getDocument).toBe(modernPdfjs.getDocument)
    expect(compatIndex.loadPdfjs).toBe(compatPdfjs.loadPdfjs)
    expect(compatIndex.getDocument).toBe(compatPdfjs.getDocument)

    const modernLib = await modernPdfjs.loadPdfjs()
    const compatLib = await compatPdfjs.loadPdfjs()

    expect(await modernIndex.loadPdfjs()).toBe(modernLib)
    expect(await compatIndex.loadPdfjs()).toBe(compatLib)
    expect(modernLib.version).toBe('5.7.284')
    expect(compatLib.version).toBe('5.7.284')
    expect(modernLib.GlobalWorkerOptions.workerSrc).toMatch(/\/compat\/assets\/pdf\.worker\.min\.js$/)
    expect(compatLib.GlobalWorkerOptions.workerSrc).toMatch(/\/compat\/assets\/pdf\.worker\.legacy\.min\.js$/)
    expect(() => {
      modernLib.GlobalWorkerOptions.workerSrc = '/tampered.js'
    }).toThrow(TypeError)
    expect(() => {
      compatLib.GlobalWorkerOptions.workerSrc = '/tampered.js'
    }).toThrow(TypeError)
    expect(globalThis.pdfjsLib).toBeUndefined()
  })

  it('Vite 默认预构建后两个 PDF.js 子入口都能解析包内 Worker 和资源', async () => {
    const root = await realpath(await mkdtemp(resolve(tmpdir(), 'vue-office-pdf-vite-')))
    const packageName = 'vue-office-pdf-isolated'
    const installed = resolve(root, 'node_modules', packageName)
    const packageUrl = `/node_modules/${packageName}/lib/`
    const cacheUrl = '/node_modules/.vite/deps/'
    let server
    try {
      await mkdir(installed, { recursive: true })
      await Promise.all([
        cp(libDirectory, resolve(installed, 'lib'), { recursive: true }),
        cp(resolve(process.cwd(), 'package.json'), resolve(installed, 'package.json')),
        writeFile(resolve(root, 'package.json'), '{"type":"module"}'),
        writeFile(resolve(root, 'index.html'), '<script type="module" src="/main.js"></script>'),
        writeFile(resolve(root, 'main.js'), `
          import * as pdfjs from '${packageName}/pdfjs';
          import * as compat from '${packageName}/compat/pdfjs';
          console.log(pdfjs, compat);
        `)
      ])
      server = await createServer({
        root,
        configFile: false,
        logLevel: 'silent',
        server: { middlewareMode: true, hmr: false }
      })
      const { code: main } = await server.transformRequest('/main.js')
      const moduleImports = /(?:\bfrom\s+|\bimport\(\s*)["']([^"'\n]+)["']/g
      const entries = [...main.matchAll(moduleImports)].map(([, url]) => url)
      expect(entries).toHaveLength(2)
      expect(entries.every((url) => url.startsWith(cacheUrl))).toBe(true)

      const modules = new Set(entries)
      const activeModules = new Set(entries)
      const assetPaths = new Set()
      const viteDepPattern = /\/\.vite\/deps\/|\/deps\/[^/?#]+\.js\?(?:[^#]*&)?v=/
      for (const url of modules) {
        const { code } = await server.transformRequest(url)
        const isActive = activeModules.has(url)
        const ternaryMatch = code.match(
          /\.test\(import\.meta\.url\)\s*\?\s*import\(["']([^"'\n]+)["']\)\s*:\s*import\(["']([^"'\n]+)["']\)/
        )
        if (ternaryMatch) {
          const chosen = viteDepPattern.test(`http://localhost:5173${url}`) ? ternaryMatch[1] : ternaryMatch[2]
          expect(chosen.startsWith(packageUrl)).toBe(true)
          if (isActive) {
            activeModules.add(chosen)
          }
          modules.add(chosen)
          continue
        }
        for (const [, imported] of code.matchAll(moduleImports)) {
          if (imported.startsWith(cacheUrl) || imported.startsWith(packageUrl)) {
            modules.add(imported)
            if (isActive) {
              activeModules.add(imported)
            }
          }
        }
        if (isActive) {
          for (const [, asset] of code.matchAll(/new URL\("([^"\n]+)", import\.meta\.url\)/g)) {
            expect(asset.startsWith(`${packageUrl}compat/assets/`)).toBe(true)
            assetPaths.add(resolve(root, asset.slice(1)))
          }
        }
      }

      const assets = await listFiles(resolve(installed, 'lib/compat/assets'))
      expect([...assetPaths].sort()).toEqual(
        assets.filter((file) => !basename(file).startsWith('LICENSE')).sort()
      )
    } finally {
      await server?.close()
      await rm(root, { recursive: true, force: true })
    }
  })

  it('纯 Rollup 4 可无插件直接打包全部 4 个 ESM 入口且无 UNRESOLVED_IMPORT', async () => {
    const require = createRequire(import.meta.url)
    const rollupPath = require.resolve('rollup', {
      paths: [resolve(require.resolve('vite'), '..')]
    })
    const { rollup } = await import(pathToFileURL(rollupPath).href)

    for (const entry of ['index.js', 'compat/index.js', 'pdfjs.js', 'compat/pdfjs.js']) {
      const warnings = []
      const bundle = await rollup({
        input: resolve(libDirectory, entry),
        external: ['vue'],
        onwarn(warning) {
          warnings.push(warning)
        }
      })
      try {
        const { output } = await bundle.generate({ format: 'es' })
        expect(output.length).toBeGreaterThan(0)
        expect(warnings).toEqual([])
      } finally {
        await bundle.close()
      }
    }
  })

  it('非 Vite 打包器 esbuild 可直接解析内部 URL 模块', async () => {
    const esbuild = createRequire(createRequire(import.meta.url).resolve('vite'))('esbuild')
    const { outputFiles } = await esbuild.build({
      entryPoints: ['pdfjs.js', 'compat/pdfjs.js'].map((file) => resolve(libDirectory, file)),
      bundle: true,
      splitting: true,
      format: 'esm',
      outdir: 'esbuild-smoke',
      write: false,
      logLevel: 'silent'
    })
    const javascript = outputFiles.map((file) => file.text).join('\n')
    expect(javascript).toContain('"../compat/assets/pdf.worker.min.js"')
    expect(javascript).toContain('"../assets/pdf.worker.legacy.min.js"')
  })

  it('宿主 Vite 应用通过源码插件解析运行时虚拟模块，输出隔离的 worker 与资源', async () => {
    const outDir = await mkdtemp(resolve(tmpdir(), 'vue-office-pdf-source-'))
    try {
      await build({
        configFile: false,
        logLevel: 'silent',
        plugins: [vue(), vueOfficePdfSource()],
        build: {
          outDir,
          rollupOptions: { input: resolve(process.cwd(), 'index.js') }
        }
      })
      const files = await listFiles(outDir)
      const worker = await readFile(files.find((file) => /pdf\.worker\.min-.*\.js$/.test(file)), 'utf8')
      const javascript = (
        await Promise.all(files.filter((file) => file.endsWith('.js')).map((file) => readFile(file, 'utf8')))
      ).join('\n')
      expect(worker).not.toContain('pdfjsWorker')
      expect(worker).toContain('export{WorkerMessageHandler}')
      expect(javascript).not.toContain('pdfjsWorker')
      expect(javascript).not.toContain('globalThis.pdfjsLib')
      expect(files.some((file) => file.endsWith('.bcmap'))).toBe(true)
    } finally {
      await rm(outDir, { recursive: true, force: true })
    }
  })
})
