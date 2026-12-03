# vue-office-pdf-isolated

[English](https://github.com/ForMachaca/vue-office-next/blob/master/core/packages/vue-pdf/README.md) | 中文

内置包内私有 PDF.js 运行时的 Vue 3 PDF 预览组件。

## 运行时边界

- 使用 `PDF.js 5.7.284` legacy 构建及其匹配的 module worker。
- 仅在组件开始预览 PDF 或调用 `loadPdfjs()`/`getDocument()` 时才按需加载 PDF.js。
- 不会读取或覆盖 `window`/`globalThis.pdfjsLib` 或 `globalThis.pdfjsWorker`，包括 PDF.js 回退到主线程运行 worker 的场景。
- 将 PDF.js 模块、worker、CMap、标准字体和 WASM 全部打包在组件包内，默认不依赖任何公网 CDN。

## 使用方式

默认入口使用现代构建，除非通过 `options` 或 `staticFileUrl` 显式覆盖，否则会自动基于包相对路径解析内置的 CMap、标准字体和 WASM 资源：

```ts
import VueOfficePdf from 'vue-office-pdf-isolated'

app.component('VueOfficePdf', VueOfficePdf)
```

对于较旧的 Chromium 内核浏览器（Chromium 80 及以上，详见下方兼容说明），请使用独立的 `compat` 入口：

```ts
import VueOfficePdf from 'vue-office-pdf-isolated/compat'

app.component('VueOfficePdf', VueOfficePdf)
```

随包 Worker 和运行时资源在 Vite（含默认依赖预构建，无需配置 `optimizeDeps.exclude`，以及生产构建）、webpack 5，以及直接按包目录提供静态服务的浏览器原生 ESM 环境下可自动解析。纯 Rollup 4 与 esbuild 可直接打包本包的 ESM 入口而无需额外解析插件，但默认不会自动搬运 `new URL(..., import.meta.url)` 引用的静态资源——需借助资源插件，或将包内 `lib/compat/assets` 目录按对应相对路径一并部署到构建产物旁，确保运行时生成的 Worker 与资源 URL 可正常加载。本包面向浏览器运行时；若在 Node.js 中调用 PDF.js 子入口，需自行提供 PDF.js 依赖的浏览器全局对象（如 `DOMMatrix`、`ImageData`、`Path2D`，例如通过 `@napi-rs/canvas`），且加载随包 `file://` 资源时：默认子入口（`vue-office-pdf-isolated/pdfjs`）可提供自定义 `BinaryDataFactory` 或支持 `file://` 的 `fetch`，而 `compat` 子入口（`vue-office-pdf-isolated/compat/pdfjs`）会强制使用内置 `BinaryDataFactory`，需提供支持 `file://` 的 `fetch` 实现。

组件支持 `src`、`requestOptions`、`staticFileUrl`、`options`、`defaultScale` 属性，支持 `rendered`/`error` 事件，并暴露 `numPages`、`currentPage`、`userScale`、`rotation`、`setScale`、`getScale`、`setRotation`、`getRotation`、`scrollToPage`、`setCurrentPage`、`rerender` 和 `save`。`setCurrentPage(page)` 不滚动地更新 `currentPage`，并清除 `scrollToPage` 留下的跳页定位；之后 `currentPage` 仍会随滚动与重排自动更新，适用于目标页已在视口内的场景。每份文档的 `rendered` 事件仅触发一次，只要有已渲染页面进入可见区域就会立即触发（包括未发生滚动或缩放、预览容器直接进入视口的场景）。

需要时可通过 `options` 覆盖 PDF.js 的文档加载选项：

```vue
<VueOfficePdf
  :src="url"
  :options="{ wasmUrl: '/pdfjs/wasm/' }"
  @rendered="handleRendered"
  @error="handleError"
/>
```

对于默认入口，任何自定义的 `wasmUrl` / `cMapUrl` / `standardFontDataUrl` 目录都必须提供来自 `pdfjs-dist@5.7.284` 的对应资源。未覆盖、回退到包内副本的资源会在主线程以 `useWorkerFetch: false` 方式加载；若希望保留 PDF.js 的默认加载行为，需同时传入这三个目录或提供自定义的 `BinaryDataFactory`。仅当 PDF.js 主动请求标准字体数据时（例如设置了 `useSystemFonts: false`）才会使用内置标准字体；其余非嵌入字体会回退到系统本地安装的字体。

在 `useWorkerFetch: false` 模式下（默认入口使用内置资源以及 `compat` 入口），PDF.js 会跳过 ICC 色彩管理（qcms），改用对应的替代色彩空间渲染 ICC 颜色。本包仅分发该模式下 PDF.js 会加载的 CMap、标准字体及 JBIG2/OpenJPEG WASM 文件；这两个 WASM 解码器用于 JBIG2、CCITT 传真和 JPEG 2000 图像，依赖 WebAssembly SIMD（Chromium 91+）。`compat` 入口另外分发面向 Chromium 80 转译的 PDF.js `*_nowasm_fallback.js` 解码器，在 WASM 解码不可用时（Chromium 80–90、`useWasm: false` 或 CSP 禁止 WebAssembly）直接通过随包资源 URL 导入。默认入口在无 WebAssembly 模式下仍需自定义 `wasmUrl` 目录并提供 `*_nowasm_fallback.js` 文件。

`compat` 入口的主模块与 `pdf.worker.legacy.min.js` 均面向 Chromium 80（`es2020`、`chrome80`）构建，Chromium 80–101 的宿主侧无需额外转译 `compat` 入口，也无需手动补齐 PDF.js 主线程 polyfill。在懒加载 PDF.js 时，`compat` 入口会仅在原生缺失时按需补齐 `Object.hasOwn`、`Array`/`String`/`TypedArray.prototype.at`、`Array`/`TypedArray.prototype.findLast` 与 `String.prototype.replaceAll`，并在内置 PDF.js chunk 内部提供模块私有的 `structuredClone` 兜底实现（不写入 `globalThis.structuredClone`）；PDF.js 主线程回退模式同样加载 `pdf.worker.legacy.min.js`。`compat` 入口与默认入口共用 CMap、WASM 和标准字体资源，按自身相对路径解析且不依赖公网 CDN，同时会强制覆盖 `cMapUrl`、`standardFontDataUrl`、`wasmUrl`、`useWorkerFetch` 和 `BinaryDataFactory` 选项以维持自包含边界。

可通过 CSS 自定义属性 `--vue-office-pdf-bg` 自定义预览器背景色（默认为 `#f2f3f5`）。

## 直接使用内置 PDF.js API

如果业务侧除了 `<VueOfficePdf>` 预览组件外，还需要直接操作 PDF（如提取文本、读取目录大纲/元数据、生成缩略图等），又不想重复打包第二份 `pdfjs-dist`，可以使用包内受控的异步 API。它按需懒加载，并与组件共享同一份私有 PDF.js chunk、worker 和随包资源：

```ts
// 从不含 Vue 依赖的子路径导入：
import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/pdfjs'
// 或从 compat / 组件入口导入：
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/compat/pdfjs'
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated'
// import { loadPdfjs, getDocument } from 'vue-office-pdf-isolated/compat'

const loadingTask = await getDocument('/files/report.pdf')
const pdf = await loadingTask.promise
const outline = await pdf.getOutline()

const pdfjs = await loadPdfjs()
const customTask = pdfjs.getDocument({ url: '/files/report.pdf', withCredentials: true })
```

- `loadPdfjs()` 返回随包内置 `pdfjs-dist@5.7.284` 运行时的只读冻结外观对象，其中 `GlobalWorkerOptions` 为只读（禁止篡改 `workerSrc`，避免影响 `<VueOfficePdf>` 组件）。
- `getDocument(src)` 与 `pdfjs.getDocument(src)` 均接受标准 PDF.js 文档入参和 `DataView`，也支持基于共享缓冲区的视图。两个方法都会自动接入随包的 CMap、标准字体和 WASM 配置（默认入口支持按需覆盖，`compat` 入口强制使用自包含资源）。
- 所暴露的 PDF.js 底层 API 随本包内置的 `pdfjs-dist` 版本演进。
- 在 `compat` 入口下，Chromium 80 兼容覆盖 `<VueOfficePdf>` 预览渲染及核心文档/页面能力（`getDocument`、`getPage`、`render`、`getTextContent`、`getOutline`、`getMetadata`、`getData`）；通过 `loadPdfjs()` 透出的 PDF.js 可选交互层（如 `TextLayerImages`、`AnnotationLayer`、`AnnotationEditorLayer`）沿用 PDF.js 自身的浏览器 API 要求（例如 `WeakRef` 需 Chromium 84+、`Element.prototype.replaceChildren` 需 Chromium 86+）。

不支持 Vue 2 以及 CommonJS/UMD 构建。
