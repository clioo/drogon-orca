# Drogon

[English](../../README.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Drogon 是 [Orca](https://github.com/stablyai/orca) 的一个分支，用于个性化定制和实验。目前的目标很简单：调整现有应用，逐步采用 Drogon 的名称和品牌。

## 当前范围

本分支基于 Orca 现有的工作区、终端、标签页和智能体工作流。定制仍在进行中；Drogon 并非 Orca 的官方版本。

部分内部名称、`orca` 等命令、图像资源和技术文档仍沿用原项目的名称。这些引用反映了当前的实现情况。

## 本地运行

请使用 `package.json` 中指定的 Node.js 24 和 pnpm 12。

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

实验性的配方集成需要独立的 `mentu-recipes` 可执行文件，并将其加入 `PATH`。本分支现有的说明参考的是 0.3.0 版本。

## 文档

- [开发指南](../../.github/CONTRIBUTING.md)
- [定制说明](../../PRODUCT.md)
- [移动应用](../../mobile/README.md)
- [中继服务](../../cloud/README.md)

技术指南继承自 Orca，可能仍在描述其服务、基础设施和发布流程。原项目的下载链接和社区渠道属于 Orca。

## 致谢与许可证

Drogon 基于 [Orca 及其贡献者](https://github.com/stablyai/orca)的工作。原始版权声明保留在 [MIT 许可证](../../LICENSE)中。
