# Drogon

[English](../../README.md) · [Español](README.es.md) · [Français](README.fr.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Drogon é um fork do [Orca](https://github.com/stablyai/orca) para personalização e experimentação. Por enquanto, o objetivo é simples: adaptar o aplicativo existente e dar a ele a identidade Drogon.

## Escopo atual

Este fork se baseia nos espaços de trabalho, terminais, abas e fluxos de agentes do Orca. As personalizações estão em desenvolvimento; Drogon não é uma versão oficial do Orca.

Alguns nomes internos, comandos como `orca`, recursos gráficos e documentos técnicos ainda usam a identidade original. Essas referências refletem a implementação atual.

## Executar localmente

Use Node.js 24 e pnpm 12, conforme especificado em `package.json`.

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

A integração experimental de receitas usa um executável separado de `mentu-recipes`, disponível no `PATH`. As notas existentes do fork fazem referência à versão 0.3.0.

## Documentação

- [Guia de desenvolvimento](../../.github/CONTRIBUTING.md)
- [Notas de personalização](../../PRODUCT.md)
- [Aplicativo móvel](../../mobile/README.md)
- [Relay](../../cloud/README.md)

Os guias técnicos são herdados do Orca e ainda podem descrever seus serviços, infraestrutura e processo de publicação. Os downloads e canais da comunidade do projeto original pertencem ao Orca.

## Créditos e licença

Drogon se baseia no trabalho do [Orca e de seus colaboradores](https://github.com/stablyai/orca). Os avisos de copyright originais são preservados na [licença MIT](../../LICENSE).
