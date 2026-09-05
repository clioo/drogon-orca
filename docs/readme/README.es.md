# Drogon

[English](../../README.md) · [Français](README.fr.md) · [Português](README.pt.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Drogon es un fork de [Orca](https://github.com/stablyai/orca) para personalizarlo y experimentar. Por ahora, el objetivo es sencillo: adaptar la aplicación existente y darle la identidad de Drogon.

## Alcance actual

Este fork parte de los espacios de trabajo, terminales, pestañas y flujos de agentes de Orca. Las personalizaciones están en desarrollo; Drogon no es una versión oficial de Orca.

Algunos nombres internos, comandos como `orca`, recursos gráficos y documentos técnicos todavía usan la identidad original. Esas referencias reflejan la implementación actual.

## Ejecutar localmente

Usa Node.js 24 y pnpm 12, según lo especificado en `package.json`.

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

La integración experimental de recetas utiliza un ejecutable independiente de `mentu-recipes` disponible en `PATH`. Las notas existentes del fork hacen referencia a la versión 0.3.0.

## Documentación

- [Guía de desarrollo](../../.github/CONTRIBUTING.md)
- [Notas de personalización](../../PRODUCT.md)
- [Aplicación móvil](../../mobile/README.md)
- [Relay](../../cloud/README.md)

Las guías técnicas se heredan de Orca y pueden seguir describiendo sus servicios, infraestructura y proceso de publicación. Las descargas y los canales de comunidad del proyecto original pertenecen a Orca.

## Créditos y licencia

Drogon se basa en el trabajo de [Orca y sus colaboradores](https://github.com/stablyai/orca). Los avisos de copyright originales se conservan en la [licencia MIT](../../LICENSE).
