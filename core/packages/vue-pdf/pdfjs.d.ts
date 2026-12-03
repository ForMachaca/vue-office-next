type PdfjsBinaryView =
  | DataView
  | Int8Array
  | Uint8Array
  | Uint8ClampedArray
  | Int16Array
  | Uint16Array
  | Int32Array
  | Uint32Array
  | Float32Array
  | Float64Array

export interface PdfjsDocumentInitParameters {
  url?: string | URL | undefined
  data?: string | number[] | ArrayBuffer | PdfjsBinaryView | undefined
  httpHeaders?: object | undefined
  withCredentials?: boolean | undefined
  password?: string | undefined
  cMapUrl?: string | null | undefined
  cMapPacked?: boolean | undefined
  standardFontDataUrl?: string | null | undefined
  wasmUrl?: string | null | undefined
  useWorkerFetch?: boolean | undefined
  useSystemFonts?: boolean | undefined
  enableXfa?: boolean | undefined
  readonly BYTES_PER_ELEMENT?: never
  [key: string]: any
}

export type PdfjsDocumentSource =
  | string
  | URL
  | ArrayBuffer
  | PdfjsBinaryView
  | PdfjsDocumentInitParameters

export interface ReadonlyPdfjsWorkerOptions {
  readonly workerSrc: string
}

export interface PdfjsPageViewport {
  width: number
  height: number
  scale: number
  rotation: number
  [key: string]: any
}

export interface PdfjsRenderTask {
  promise: Promise<void>
  cancel(extraDelay?: number): void
  [key: string]: any
}

export interface PdfjsPageProxy {
  pageNumber: number
  rotate: number
  getViewport(params: {
    scale: number
    rotation?: number | undefined
    offsetX?: number | undefined
    offsetY?: number | undefined
    dontFlip?: boolean | undefined
  }): PdfjsPageViewport
  render(params: Record<string, any>): PdfjsRenderTask
  getTextContent(params?: Record<string, any>): Promise<{
    items: any[]
    styles: Record<string, any>
    lang: string | null
  }>
  cleanup(resetStats?: boolean): boolean
  [key: string]: any
}

export interface PdfjsDocumentProxy {
  numPages: number
  getPage(pageNumber: number): Promise<PdfjsPageProxy>
  getOutline(): Promise<any[] | null>
  getMetadata(): Promise<{ info: Record<string, any>; metadata: any; [key: string]: any }>
  getData(): Promise<Uint8Array>
  destroy(): Promise<void>
  [key: string]: any
}

export interface PdfjsDocumentLoadingTask {
  promise: Promise<PdfjsDocumentProxy>
  destroyed: boolean
  destroy(): Promise<void>
  [key: string]: any
}

export interface IsolatedPdfjsLib {
  readonly version: string
  readonly GlobalWorkerOptions: ReadonlyPdfjsWorkerOptions
  readonly getDocument: (src?: PdfjsDocumentSource) => PdfjsDocumentLoadingTask
  readonly [key: string]: any
}

export declare function loadPdfjs(): Promise<IsolatedPdfjsLib>
export declare function getDocument(src?: PdfjsDocumentSource): Promise<PdfjsDocumentLoadingTask>
