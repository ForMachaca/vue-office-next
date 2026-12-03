# 发布 `vue-office-pdf-isolated`

在仓库根目录执行以下命令：

```sh
cd core/packages/vue-pdf
npm pkg get name version
npm publish . --access public --registry=https://registry.npmjs.org
```

发布前请确认 `npm pkg get` 输出的包名为 `vue-office-pdf-isolated`。
请勿在 `core` 目录执行 `npm publish`，该目录对应的是 `vue-office` 包。
