import { runInNewContext } from 'node:vm'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { installLegacyEsPolyfills } from '../src/runtime/legacy-es-polyfills.js'
import { compatStructuredClone } from '../src/runtime/compat-structured-clone.js'

const TypedArrayPrototype = Object.getPrototypeOf(Int8Array.prototype)

describe('Chromium 80 compat polyfills', () => {
  const savedDescriptors = []

  function stubProperty(target, key, value) {
    savedDescriptors.push([target, key, Object.getOwnPropertyDescriptor(target, key)])
    if (value === undefined) {
      delete target[key]
    } else {
      Object.defineProperty(target, key, {
        configurable: true,
        writable: true,
        value
      })
    }
  }

  afterEach(() => {
    while (savedDescriptors.length > 0) {
      const [target, key, descriptor] = savedDescriptors.pop()
      if (descriptor) {
        Object.defineProperty(target, key, descriptor)
      } else {
        delete target[key]
      }
    }
  })

  it('原生缺失时按需安装 Object.hasOwn、at、findLast、replaceAll 并符合标准语义', () => {
    stubProperty(Object, 'hasOwn', undefined)
    stubProperty(Array.prototype, 'at', undefined)
    stubProperty(String.prototype, 'at', undefined)
    stubProperty(TypedArrayPrototype, 'at', undefined)
    stubProperty(Array.prototype, 'findLast', undefined)
    stubProperty(TypedArrayPrototype, 'findLast', undefined)
    stubProperty(String.prototype, 'replaceAll', undefined)

    installLegacyEsPolyfills()

    const bare = Object.create(null)
    bare.a = 1
    expect(Object.hasOwn(bare, 'a')).toBe(true)
    expect(Object.hasOwn(bare, 'toString')).toBe(false)
    expect(() => Object.hasOwn(null, 'a')).toThrow(TypeError)

    expect([10, 20, 30].at(-1)).toBe(30)
    expect([10, 20, 30].at(5)).toBeUndefined()
    expect(Array.prototype.at.call({ length: -1, 0: 'x' }, 0)).toBeUndefined()
    expect('abc'.at(-2)).toBe('b')
    expect(new Uint8Array([4, 5, 6]).at(-1)).toBe(6)

    const ctx = { min: 15 }
    expect([10, 20, 12, 30].findLast(function (v) { return v > this.min }, ctx)).toBe(30)
    expect([10, 20, 12].findLast((v) => v > 15)).toBe(20)
    expect([1, 2, 3].findLast((v) => v > 10)).toBeUndefined()
    const predicate = vi.fn(() => true)
    expect(Array.prototype.findLast.call({ length: -1, 0: 'x' }, predicate)).toBeUndefined()
    expect(predicate).not.toHaveBeenCalled()
    expect(new Int16Array([1, 5, 2, 8]).findLast((v) => v < 5)).toBe(2)

    expect('a.b.c'.replaceAll('.', '-')).toBe('a-b-c')
    expect('ab'.replaceAll('', '_')).toBe('_a_b_')
    expect('ab'.replaceAll('', (_, offset) => String(offset))).toBe('0a1b2')
    expect('a1b2'.replaceAll(/\d/g, (m) => `[${m}]`)).toBe('a[1]b[2]')
    expect(() => 'abc'.replaceAll(/a/, 'x')).toThrow(TypeError)
  })

  it('replaceAll 校验跨上下文正则的全局标志并调用自定义 Symbol.replace', () => {
    stubProperty(String.prototype, 'replaceAll', undefined)
    installLegacyEsPolyfills()

    expect('aba'.replaceAll(runInNewContext('/a/g'), 'x')).toBe('xbx')
    const nonGlobal = runInNewContext('/a/')
    expect(() => 'aba'.replaceAll(nonGlobal, 'x')).toThrow(TypeError)
    Object.defineProperty(nonGlobal, Symbol.match, { value: undefined })
    expect(() => 'aba'.replaceAll(nonGlobal, 'x')).toThrow(TypeError)
    const receiver = { toString: vi.fn() }
    const replace = vi.fn(function (source, replacement) {
      expect(this).toBe(pattern)
      expect(source).toBe(receiver)
      expect(replacement).toBe('x')
      return 'custom'
    })
    const pattern = { [Symbol.replace]: replace }
    expect(String.prototype.replaceAll.call(receiver, pattern, 'x')).toBe('custom')
    expect(receiver.toString).not.toHaveBeenCalled()
    expect(() => 'aba'.replaceAll({ ...pattern, [Symbol.match]: true, flags: '' }, 'x')).toThrow(TypeError)
    expect(replace).toHaveBeenCalledTimes(1)
  })

  it('不覆盖宿主已存在的原生或自定义实现', () => {
    const customHasOwn = vi.fn(() => true)
    const customAt = vi.fn(() => 'custom')
    const customFindLast = vi.fn(() => 'last')
    const customReplaceAll = vi.fn(() => 'replaced')

    stubProperty(Object, 'hasOwn', customHasOwn)
    stubProperty(Array.prototype, 'at', customAt)
    stubProperty(Array.prototype, 'findLast', customFindLast)
    stubProperty(String.prototype, 'replaceAll', customReplaceAll)

    installLegacyEsPolyfills()

    expect(Object.hasOwn).toBe(customHasOwn)
    expect(Array.prototype.at).toBe(customAt)
    expect(Array.prototype.findLast).toBe(customFindLast)
    expect(String.prototype.replaceAll).toBe(customReplaceAll)
  })
})

describe('compatStructuredClone', () => {
  it('深拷贝对象、循环引用、null 原型对象、集合、日期、正则与错误对象', () => {
    const bare = Object.assign(Object.create(null), { key: 'val' })
    const re = /foo/gi
    re.lastIndex = 2
    const err = new TypeError('bad input')
    err.code = 42

    const source = {
      str: 'hello',
      num: 42,
      nil: null,
      undef: undefined,
      bare,
      date: new Date('2026-01-01T00:00:00.000Z'),
      re,
      map: new Map([['k', { nested: 1 }]]),
      set: new Set(['x', 'y']),
      arr: [1, { two: 2 }],
      err
    }
    source.self = source

    const cloned = compatStructuredClone(source)

    expect(cloned).not.toBe(source)
    expect(cloned.self).toBe(cloned)
    expect(Object.getPrototypeOf(cloned.bare)).toBe(Object.prototype)
    expect(cloned.bare).toEqual({ key: 'val' })
    expect(cloned.bare).not.toBe(source.bare)
    expect(cloned.date).toBeInstanceOf(Date)
    expect(cloned.date.getTime()).toBe(source.date.getTime())
    expect(cloned.date).not.toBe(source.date)
    expect(cloned.re).toBeInstanceOf(RegExp)
    expect(cloned.re.source).toBe('foo')
    expect(cloned.re.flags).toBe('gi')
    expect(cloned.re.lastIndex).toBe(0)
    expect(cloned.map.get('k')).toEqual({ nested: 1 })
    expect(cloned.map.get('k')).not.toBe(source.map.get('k'))
    expect([...cloned.set]).toEqual(['x', 'y'])
    expect(cloned.arr[1]).not.toBe(source.arr[1])
    expect(cloned.err).toBeInstanceOf(TypeError)
    expect(cloned.err.message).toBe('bad input')
    expect(cloned.err.code).toBe(42)
  })

  it('克隆 ArrayBuffer、共享缓冲区的 TypedArray/DataView 与 Blob，并隔离待移交的缓冲区', () => {
    const sharedBuf = new ArrayBuffer(8)
    const viewA = new Uint8Array(sharedBuf, 0, 4)
    const viewB = new DataView(sharedBuf, 4, 4)
    viewA.set([1, 2, 3, 4])
    viewB.setUint32(0, 0x11223344)

    const copied = compatStructuredClone({ viewA, viewB })
    expect(copied.viewA).toBeInstanceOf(Uint8Array)
    expect(copied.viewB).toBeInstanceOf(DataView)
    expect(copied.viewA.buffer).not.toBe(sharedBuf)
    expect(copied.viewA.buffer).toBe(copied.viewB.buffer)
    expect([...copied.viewA]).toEqual([1, 2, 3, 4])
    expect(copied.viewB.getUint32(0)).toBe(0x11223344)

    const transferredBuf = runInNewContext('new Uint8Array([9, 8, 7]).buffer')
    const transferredView = new Uint8Array(transferredBuf)
    const transferred = compatStructuredClone(
      { buffer: transferredBuf, data: transferredView },
      { transfer: [transferredBuf] }
    )
    expect(transferred.data).toBeInstanceOf(Uint8Array)
    expect(transferred.data).not.toBe(transferredView)
    expect(transferred.buffer).toBeInstanceOf(ArrayBuffer)
    expect(transferred.buffer).not.toBe(transferredBuf)
    expect(transferred.data.buffer).toBe(transferred.buffer)
    transferredView.fill(0)
    expect([...transferred.data]).toEqual([9, 8, 7])

    const blob = new Blob(['pdf'], { type: 'application/pdf' })
    const clonedBlob = compatStructuredClone(blob)
    expect(clonedBlob).toBeInstanceOf(Blob)
    expect(clonedBlob).not.toBe(blob)
    expect(clonedBlob.type).toBe('application/pdf')
    expect(clonedBlob.size).toBe(3)
  })

  it('对不可克隆的函数和 Symbol 抛出异常', () => {
    expect(() => compatStructuredClone(() => {})).toThrow()
    expect(() => compatStructuredClone(Symbol('s'))).toThrow()
  })

  it('非移交克隆 ImageBitmap 时通过 OffscreenCanvas 生成独立副本，移交时直接透传', () => {
    class FakeImageBitmap {
      constructor(width, height) {
        this.width = width
        this.height = height
        this.closed = false
      }
      close() {
        this.closed = true
        this.width = 0
        this.height = 0
      }
    }
    const drawImage = vi.fn()
    class FakeOffscreenCanvas {
      constructor(width, height) {
        this.width = width
        this.height = height
      }
      getContext(type) {
        return type === '2d' ? { drawImage } : null
      }
      transferToImageBitmap() {
        return new FakeImageBitmap(this.width, this.height)
      }
    }
    class FakeMessagePort {}

    vi.stubGlobal('ImageBitmap', FakeImageBitmap)
    vi.stubGlobal('OffscreenCanvas', FakeOffscreenCanvas)
    vi.stubGlobal('MessagePort', FakeMessagePort)

    try {
      const original = new FakeImageBitmap(64, 32)
      const cloned = compatStructuredClone({ bitmap: original })

      expect(cloned.bitmap).toBeInstanceOf(FakeImageBitmap)
      expect(cloned.bitmap).not.toBe(original)
      expect(drawImage).toHaveBeenCalledWith(original, 0, 0)
      original.close()
      expect(cloned.bitmap.closed).toBe(false)
      expect(cloned.bitmap.width).toBe(64)
      expect(cloned.bitmap.height).toBe(32)

      // 已关闭/分离的 ImageBitmap 不可克隆
      expect(() => compatStructuredClone(original)).toThrow()

      // 显式移交时透传原引用
      const transferableBitmap = new FakeImageBitmap(16, 16)
      expect(
        compatStructuredClone(
          { bitmap: transferableBitmap },
          { transfer: [transferableBitmap] }
        ).bitmap
      ).toBe(transferableBitmap)

      // 未移交的 OffscreenCanvas / MessagePort 不可克隆，移交时透传
      const canvas = new FakeOffscreenCanvas(10, 10)
      const port = new FakeMessagePort()
      expect(() => compatStructuredClone(canvas)).toThrow()
      expect(() => compatStructuredClone(port)).toThrow()
      expect(compatStructuredClone(canvas, { transfer: [canvas] })).toBe(canvas)
      expect(compatStructuredClone(port, { transfer: [port] })).toBe(port)
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('克隆含 __proto__ 自有键的对象时保留自有属性且不污染原型', () => {
    const payload = JSON.parse('{"__proto__":{"polluted":true},"a":1}')
    const cloned = compatStructuredClone(payload)

    expect(Object.prototype.hasOwnProperty.call(cloned, '__proto__')).toBe(true)
    expect(cloned['__proto__']).toEqual({ polluted: true })
    expect(cloned.polluted).toBeUndefined()
    expect(Object.getPrototypeOf(cloned)).toBe(Object.prototype)
  })
})
