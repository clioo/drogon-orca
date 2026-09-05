# Drogon

[Español](docs/readme/README.es.md) · [Français](docs/readme/README.fr.md) · [Português](docs/readme/README.pt.md) · [中文](docs/readme/README.zh-CN.md) · [日本語](docs/readme/README.ja.md) · [한국어](docs/readme/README.ko.md)

Drogon is a fork of [Orca](https://github.com/stablyai/orca) for personal customization and experimentation. For now, the goal is simple: adapt the existing application and give it the Drogon identity.

## Current scope

This fork builds on Orca's existing workspaces, terminals, tabs, and agent workflows. Customizations are in progress; Drogon is not an official Orca release.

Some internal names, commands such as `orca`, assets, and technical documentation still use the upstream identity. Those references reflect the current implementation.

## Run locally

Use Node.js 24 and pnpm 12, as specified in `package.json`.

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

The experimental recipe integration uses a separate `mentu-recipes` executable on `PATH`. The existing fork notes reference version 0.3.0.

## Documentation

- [Development guide](.github/CONTRIBUTING.md)
- [Customization notes](PRODUCT.md)
- [Mobile app](mobile/README.md)
- [Relay](cloud/README.md)

The technical guides are inherited from Orca and may still describe its services, infrastructure, and release process. Upstream downloads and community channels belong to Orca.

## Credits and license

Drogon builds on the work of [Orca and its contributors](https://github.com/stablyai/orca). The original copyright notices are preserved in the [MIT license](LICENSE).
