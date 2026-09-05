# Drogon

[English](../../README.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md) · [中文](README.zh-CN.md) · [한국어](README.ko.md)

Drogon は、個人向けのカスタマイズと実験を目的とした [Orca](https://github.com/stablyai/orca) のフォークです。現時点での目標は、既存のアプリを調整し、Drogon の名前とブランドに変えていくことです。

## 現在の範囲

このフォークは、Orca の既存のワークスペース、ターミナル、タブ、エージェントのワークフローを基盤としています。カスタマイズは進行中であり、Drogon は Orca の公式リリースではありません。

一部の内部名称、`orca` などのコマンド、画像素材、技術文書には、元のプロジェクト名が残っています。これらは現在の実装を反映しています。

## ローカルで実行

`package.json` で指定されている Node.js 24 と pnpm 12 を使用してください。

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

実験的なレシピ連携には、`PATH` 上に独立した `mentu-recipes` 実行ファイルが必要です。このフォークの既存のメモでは、バージョン 0.3.0 を参照しています。

## ドキュメント

- [開発ガイド](../../.github/CONTRIBUTING.md)
- [カスタマイズのメモ](../../PRODUCT.md)
- [モバイルアプリ](../../mobile/README.md)
- [リレー](../../cloud/README.md)

技術ガイドは Orca から引き継いでおり、Orca のサービス、インフラ、リリース手順を説明している場合があります。元のプロジェクトのダウンロードやコミュニティの窓口は Orca のものです。

## クレジットとライセンス

Drogon は [Orca とその貢献者](https://github.com/stablyai/orca)の成果を基にしています。元の著作権表示は [MIT ライセンス](../../LICENSE)に保持されています。
