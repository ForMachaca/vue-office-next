# vue-office-pdf-isolated

[English](./README.md) | 中文

内置包内私有 PDF.js 运行时的 Vue 3 PDF 预览组件。

## 运行时边界

- 使用 `PDF.js 5.7.284` legacy 构建及其匹配的 module worker。
- 仅在组件开始预览 PDF 时才按需加载 PDF.js。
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

组件支持 `src`、`requestOptions`、`staticFileUrl`、`options`、`defaultScale` 属性，支持 `rendered`/`error` 事件，并暴露 `numPages`、`currentPage`、`userScale`、`rotation`、`setScale`、`getScale`、`setRotation`、`getRotation`、`scrollToPage`、`rerender` 和 `save`。每份文档的 `rendered` 事件仅触发一次，只要有已渲染页面进入可见区域就会立即触发（包括未发生滚动或缩放、预览容器直接进入视口的场景）。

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

在 `useWorkerFetch: false` 模式下（默认入口使用内置资源以及 `compat` 入口），PDF.js 会跳过 ICC 色彩管理（qcms），改用对应的替代色彩空间渲染 ICC 颜色。本包仅分发该模式下 PDF.js 会加载的 CMap、标准字体及 JBIG2/OpenJPEG WASM 文件；无 WebAssembly 的 JS 回退模式（`useWasm: false` 或 CSP 禁止 WebAssembly）需要自定义 `wasmUrl` 目录并提供 `*_nowasm_fallback.js` 文件，因此 `compat` 入口不支持该模式。

`compat` 入口的主模块按 Chromium 102 构建，并加载 `pdf.worker.legacy.min.js`（面向 Chromium 80 转译且内置 `Object.hasOwn`、`at`、`String.prototype.replaceAll` polyfill 的 PDF.js worker）；PDF.js 主线程回退模式同样加载该文件。在低于 Chromium 102 的浏览器上，宿主需要按自身目标版本转译 `compat` 入口，并提供 PDF.js 在主线程使用的 API（`structuredClone`、`Object.hasOwn`、`Array.prototype.at` / `findLast`、`String.prototype.replaceAll`）。`compat` 入口与默认入口共用 CMap、WASM 和标准字体资源，按自身相对路径解析且不依赖公网 CDN，同时会强制覆盖 `cMapUrl`、`standardFontDataUrl`、`wasmUrl`、`useWorkerFetch` 和 `BinaryDataFactory` 选项以维持自包含边界。

可通过 CSS 自定义属性 `--vue-office-pdf-bg` 自定义预览器背景色（默认为 `#f2f3f5`）。

不支持 Vue 2 以及 CommonJS/UMD 构建。

## 发布

在仓库根目录执行以下命令：

```sh
cd core/packages/vue-pdf
npm pkg get name version
npm publish . --access public --registry=https://registry.npmjs.org
```

发布前请确认 `npm pkg get` 输出的包名为 `vue-office-pdf-isolated`。
请勿在 `core` 目录执行 `npm publish`，该目录对应的是 `vue-office` 包。
