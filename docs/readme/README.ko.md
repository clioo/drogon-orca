# Drogon

[English](../../README.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md) · [中文](README.zh-CN.md) · [日本語](README.ja.md)

Drogon은 개인적인 맞춤 설정과 실험을 위한 [Orca](https://github.com/stablyai/orca)의 포크입니다. 현재 목표는 기존 앱을 조정하고 Drogon의 이름과 브랜드를 적용하는 것입니다.

## 현재 범위

이 포크는 Orca의 기존 작업 공간, 터미널, 탭, 에이전트 워크플로를 기반으로 합니다. 맞춤 설정은 진행 중이며, Drogon은 Orca의 공식 릴리스가 아닙니다.

일부 내부 이름, `orca` 같은 명령어, 이미지 리소스, 기술 문서에는 여전히 원래 프로젝트의 이름이 남아 있습니다. 이는 현재 구현 상태를 반영합니다.

## 로컬 실행

`package.json`에 지정된 Node.js 24와 pnpm 12를 사용하세요.

```bash
git clone https://github.com/clioo/drogon.git
cd drogon
pnpm install
pnpm dev
```

실험적인 레시피 연동에는 `PATH`에 별도의 `mentu-recipes` 실행 파일이 필요합니다. 이 포크의 기존 메모는 버전 0.3.0을 참조합니다.

## 문서

- [개발 가이드](../../.github/CONTRIBUTING.md)
- [맞춤 설정 메모](../../PRODUCT.md)
- [모바일 앱](../../mobile/README.md)
- [릴레이](../../cloud/README.md)

기술 가이드는 Orca에서 가져왔으므로 Orca의 서비스, 인프라, 릴리스 절차를 설명할 수 있습니다. 원래 프로젝트의 다운로드와 커뮤니티 채널은 Orca에 속합니다.

## 크레딧 및 라이선스

Drogon은 [Orca와 기여자들](https://github.com/stablyai/orca)의 작업을 기반으로 합니다. 원래 저작권 고지는 [MIT 라이선스](../../LICENSE)에 보존되어 있습니다.
