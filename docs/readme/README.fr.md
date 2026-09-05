# Drogon

[English](../../README.md) · [Español](README.es.md) · [Português](README.pt.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md) · [한국어](README.ko.md)

Drogon est un fork d'[Orca](https://github.com/stablyai/orca) destiné à la personnalisation et à l'expérimentation. Pour le moment, l'objectif est simple : adapter l'application existante et lui donner l'identité Drogon.

## Périmètre actuel

Ce fork s'appuie sur les espaces de travail, les terminaux, les onglets et les workflows d'agents d'Orca. Les personnalisations sont en cours ; Drogon n'est pas une version officielle d'Orca.

Certains noms internes, des commandes comme `orca`, des ressources graphiques et des documents techniques conservent encore l'identité d'origine. Ces références reflètent l'implémentation actuelle.

## Exécution locale

Utilisez Node.js 24 et pnpm 12, comme indiqué dans `package.json`.

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

L'intégration expérimentale des recettes utilise un exécutable distinct `mentu-recipes`, disponible dans le `PATH`. Les notes existantes du fork font référence à la version 0.3.0.

## Documentation

- [Guide de développement](../../.github/CONTRIBUTING.md)
- [Notes de personnalisation](../../PRODUCT.md)
- [Application mobile](../../mobile/README.md)
- [Relais](../../cloud/README.md)

Les guides techniques sont hérités d'Orca et peuvent encore décrire ses services, son infrastructure et son processus de publication. Les téléchargements et les canaux communautaires du projet d'origine appartiennent à Orca.

## Crédits et licence

Drogon s'appuie sur le travail d'[Orca et de ses contributeurs](https://github.com/stablyai/orca). Les mentions de copyright d'origine sont conservées dans la [licence MIT](../../LICENSE).
