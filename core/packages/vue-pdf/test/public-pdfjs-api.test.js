import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  createPublicPdfjsApi,
  normalizeDocumentSource
} from '../src/runtime/public-api.js'
import { createDocumentOptions as createModernDocumentOptions } from '../src/runtime/modern.js'
import { createDocumentOptions as createCompatDocumentOptions } from '../src/runtime/compat.js'

describe('受控 PDF.js 公共 API', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('规范化字符串、URL、ArrayBuffer、TypedArray、参数对象与空输入', () => {
    const url = new URL('https://example.com/report.pdf')
    const buffer = new ArrayBuffer(8)
    const bytes = new Uint8Array([1, 2, 3])
    const params = { url: '/files/a.pdf', password: 'secret' }

    expect(normalizeDocumentSource('/files/a.pdf')).toEqual({ url: '/files/a.pdf' })
    expect(normalizeDocumentSource(url)).toEqual({ url })
    expect(normalizeDocumentSource(buffer)).toEqual({ data: buffer })
    expect(normalizeDocumentSource(bytes)).toEqual({ data: bytes })
    expect(normalizeDocumentSource(params)).toBe(params)
    expect(normalizeDocumentSource(undefined)).toEqual({})
    expect(normalizeDocumentSource(null)).toEqual({})
  })

  it('复用缓存的只读 pdfjs 外观对象，并禁止修改 GlobalWorkerOptions', async () => {
    const rawWorkerOptions = { workerSrc: '/assets/pdf.worker.min.js' }
    const rawGetDocument = vi.fn(() => ({ promise: Promise.resolve({}) }))
    const rawPdfjs = {
      version: '5.7.284',
      OPS: { paintImageXObject: 85 },
      GlobalWorkerOptions: rawWorkerOptions,
      getDocument: rawGetDocument
    }
    const loadPdfjsLib = vi.fn(async () => rawPdfjs)
    const createDocumentOptions = vi.fn((options) => ({
      ...options,
      useWorkerFetch: false
    }))

    const api = createPublicPdfjsApi({ loadPdfjsLib, createDocumentOptions })
    const first = await api.loadPdfjs()
    const second = await api.loadPdfjs()

    expect(first).toBe(second)
    expect(first.version).toBe('5.7.284')
    expect(first.OPS).toBe(rawPdfjs.OPS)
    expect(first.GlobalWorkerOptions).toEqual({
      workerSrc: '/assets/pdf.worker.min.js'
    })
    expect(Object.isFrozen(first)).toBe(true)
    expect(Object.isFrozen(first.GlobalWorkerOptions)).toBe(true)
    expect(() => {
      first.GlobalWorkerOptions.workerSrc = '/host/other.worker.js'
    }).toThrow(TypeError)
    expect(() => {
      first.GlobalWorkerOptions.workerPort = {}
    }).toThrow(TypeError)
    expect(() => {
      first.getDocument = vi.fn()
    }).toThrow(TypeError)
    expect(rawWorkerOptions.workerSrc).toBe('/assets/pdf.worker.min.js')
  })

  it('loadPdfjs 失败时不缓存错误，后续调用可恢复', async () => {
    const rawPdfjs = {
      version: '5.7.284',
      GlobalWorkerOptions: { workerSrc: '/assets/pdf.worker.min.js' },
      getDocument: vi.fn()
    }
    const loadPdfjsLib = vi
      .fn()
      .mockRejectedValueOnce(new Error('chunk load failed'))
      .mockResolvedValueOnce(rawPdfjs)

    const api = createPublicPdfjsApi({
      loadPdfjsLib,
      createDocumentOptions: (options) => options
    })

    await expect(api.loadPdfjs()).rejects.toThrow('chunk load failed')
    const pdfjs = await api.loadPdfjs()
    expect(pdfjs.version).toBe('5.7.284')
    expect(loadPdfjsLib).toHaveBeenCalledTimes(2)
  })

  it('getDocument 与 pdfjs.getDocument 均经过 createDocumentOptions 且不修改调用方入参', async () => {
    const loadingTask = { promise: Promise.resolve({ numPages: 2 }), destroy: vi.fn() }
    const rawGetDocument = vi.fn(() => loadingTask)
    const rawPdfjs = {
      version: '5.7.284',
      GlobalWorkerOptions: { workerSrc: '/assets/pdf.worker.min.js' },
      getDocument: rawGetDocument
    }
    class FakeBinaryDataFactory {}
    const createDocumentOptions = vi.fn((options) => ({
      ...options,
      useWorkerFetch: false,
      BinaryDataFactory: FakeBinaryDataFactory
    }))

    const api = createPublicPdfjsApi({
      loadPdfjsLib: async () => rawPdfjs,
      createDocumentOptions
    })

    const taskFromTopLevel = await api.getDocument('/files/report.pdf')
    expect(taskFromTopLevel).toBe(loadingTask)
    expect(rawGetDocument).toHaveBeenLastCalledWith({
      url: '/files/report.pdf',
      useWorkerFetch: false,
      BinaryDataFactory: FakeBinaryDataFactory
    })

    const callerOptions = { url: '/files/secure.pdf', withCredentials: true }
    const pdfjs = await api.loadPdfjs()
    const taskFromLib = pdfjs.getDocument(callerOptions)
    expect(taskFromLib).toBe(loadingTask)
    expect(rawGetDocument).toHaveBeenLastCalledWith({
      url: '/files/secure.pdf',
      withCredentials: true,
      useWorkerFetch: false,
      BinaryDataFactory: FakeBinaryDataFactory
    })
    expect(callerOptions).toEqual({
      url: '/files/secure.pdf',
      withCredentials: true
    })
  })

  it('直接传入或通过 data 传入 DataView 时只使用视图范围内的字节', async () => {
    const rawGetDocument = vi.fn()
    const api = createPublicPdfjsApi({
      loadPdfjsLib: async () => ({ getDocument: rawGetDocument }),
      createDocumentOptions: (options) => options
    })
    const bytes = new Uint8Array([0, 37, 80, 68, 70, 0])
    const data = new DataView(bytes.buffer, 1, 4)
    const expected = new Uint8Array([37, 80, 68, 70])

    await api.getDocument(data)
    expect(rawGetDocument).toHaveBeenLastCalledWith({ data: expected })

    const pdfjs = await api.loadPdfjs()
    const options = { data, password: 'secret' }
    pdfjs.getDocument(options)
    expect(rawGetDocument).toHaveBeenLastCalledWith(expect.objectContaining({ data: expected, password: 'secret' }))
    expect(options.data).toBe(data)
  })

  it('叠加包内配置时保留调用方原型 getter 与私有字段的读取行为', async () => {
    class Source {
      #data
      #password = 'secret'
      constructor(data) {
        this.#data = data
      }
      get data() {
        return this.#data
      }
      get password() {
        return this.#password
      }
    }
    const bytes = new Uint8Array([0, 37, 80, 68, 70, 0])
    const readOptions = (src) => ({
      data: src.data,
      password: src.password,
      BinaryDataFactory: src.BinaryDataFactory
    })

    for (const createDocumentOptions of [createModernDocumentOptions, createCompatDocumentOptions]) {
      const api = createPublicPdfjsApi({
        loadPdfjsLib: async () => ({ getDocument: readOptions }),
        createDocumentOptions
      })
      expect(await api.getDocument(new Source(bytes))).toEqual({
        data: bytes,
        password: 'secret',
        BinaryDataFactory: expect.any(Function)
      })
      expect(await api.getDocument(new Source(new DataView(bytes.buffer, 1, 4)))).toEqual({
        data: new Uint8Array([37, 80, 68, 70]),
        password: 'secret',
        BinaryDataFactory: expect.any(Function)
      })
    }
  })

  it('将共享 Uint8Array 和 DataView 的字节复制到 Worker 可移交的缓冲区', async () => {
    const rawGetDocument = vi.fn()
    const api = createPublicPdfjsApi({
      loadPdfjsLib: async () => ({ getDocument: rawGetDocument }),
      createDocumentOptions: (options) => options
    })
    const bytes = new Uint8Array(new SharedArrayBuffer(6))
    bytes.set([0, 37, 80, 68, 70, 0])
    const view = new DataView(bytes.buffer, 1, 4)

    await api.getDocument(bytes)
    const direct = rawGetDocument.mock.lastCall[0].data
    const pdfjs = await api.loadPdfjs()
    pdfjs.getDocument({ data: view })
    const fromOptions = rawGetDocument.mock.lastCall[0].data
    bytes.fill(0)

    expect(direct.buffer).toBeInstanceOf(ArrayBuffer)
    expect(fromOptions.buffer).toBeInstanceOf(ArrayBuffer)
    expect([...direct]).toEqual([0, 37, 80, 68, 70, 0])
    expect([...fromOptions]).toEqual([37, 80, 68, 70])
  })

  it('在 compat 运行时策略下强制覆盖资源选项以维持自包含边界', async () => {
    const rawGetDocument = vi.fn(() => ({ promise: Promise.resolve({}) }))
    const rawPdfjs = {
      version: '5.7.284',
      GlobalWorkerOptions: { workerSrc: '/assets/pdf.worker.legacy.min.js' },
      getDocument: rawGetDocument
    }
    class CompatFactory {}
    const api = createPublicPdfjsApi({
      loadPdfjsLib: async () => rawPdfjs,
      createDocumentOptions: (options) => ({
        ...options,
        cMapUrl: null,
        cMapPacked: true,
        standardFontDataUrl: null,
        wasmUrl: null,
        useWorkerFetch: false,
        BinaryDataFactory: CompatFactory
      })
    })

    await api.getDocument({
      url: '/files/compat.pdf',
      wasmUrl: '/host/wasm/',
      cMapUrl: '/host/cmaps/',
      useWorkerFetch: true,
      password: '123'
    })

    expect(rawGetDocument).toHaveBeenCalledWith({
      url: '/files/compat.pdf',
      password: '123',
      cMapUrl: null,
      cMapPacked: true,
      standardFontDataUrl: null,
      wasmUrl: null,
      useWorkerFetch: false,
      BinaryDataFactory: CompatFactory
    })
  })
})
