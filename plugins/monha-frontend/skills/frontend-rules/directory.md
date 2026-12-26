---
description: 디렉터리 구조 규칙
alwaysApply: true
---

# 디렉터리 구조 규칙

## 최상위 구분

`src/`는 역할에 따라 `core`, `domains`, `pages`로 나눕니다.

```
src/
├── core/       ← 도메인을 모르는 공용 코드
├── domains/    ← 도메인마다 나눈 코드
└── pages/      ← 라우트와 연결되는 페이지
```

- `core`는 `domains`의 컴포넌트, 훅, 유틸을 가져오지 않습니다. `core/api/queryKeys`가 도메인의 요청 파라미터 타입을 가져오는 것은 예외입니다.
- `pages`의 페이지는 도메인의 컨테이너를 불러 그리기만 합니다. 데이터와 상태는 컨테이너가 다룹니다.

```tsx
// 나쁨
const OrdersPage = () => {
  const { data } = useOrdersQuery();

  return <OrderList orders={data} />;
};

// 좋음
const OrdersPage = () => {
  return <OrdersContainer />;
};
```

## core

```
src/core/
├── api/
│   ├── config.ts       ← Axios 인스턴스와 인터셉터
│   ├── constants/      ← 기본 주소
│   ├── types/
│   ├── urls/           ← 도메인별 요청 경로, index.ts에서 API_URL로 묶음
│   └── queryKeys/      ← 도메인별 쿼리 키, index.ts에서 QUERY_KEYS로 묶음
├── components/         ← 공용 컴포넌트
├── constants/
├── hooks/
├── lib/                ← 외부 라이브러리 설정
├── mocks/              ← 모킹과 테스트 보조 파일
├── styles/
├── templates/          ← 레이아웃처럼 여러 컴포넌트를 조합한 것
├── types/
└── utils/
```

필요한 폴더만 만듭니다. 비어 있는 폴더를 미리 만들지 않습니다.

## domains

도메인은 요청을 다루는 `api`와 화면을 다루는 `libraries`로 나눕니다.

```
src/domains/[domain]/
├── api/
│   ├── constants/index.ts
│   ├── types/index.ts
│   ├── requests/index.ts     ← 요청 함수
│   ├── queries/index.ts      ← 조회 훅
│   └── mutations/index.ts    ← 변경 훅
└── libraries/
    ├── [feature]/
    │   ├── container/        ← 데이터와 상태를 읽어 아래로 내려 주는 컴포넌트
    │   ├── components/
    │   ├── hooks/
    │   │   └── effects/      ← useEffect를 쓰는 훅
    │   ├── constants/
    │   ├── types/
    │   └── utils/
    └── shared/               ← 같은 도메인의 여러 feature가 함께 쓰는 것
```

- 목록과 상세처럼 화면이 다르면 `[feature]`를 나눕니다.
- 한 feature에서만 쓰는 코드는 그 feature에 두고, 두 곳 이상에서 쓰게 되면 `shared`로, 여러 도메인에서 쓰게 되면 `core`로 옮깁니다.

## 컴포넌트 폴더

타입, 상수, 하위 컴포넌트처럼 함께 두는 파일이 생기면 폴더로 만들고, 컴포넌트 파일 하나뿐이면 폴더를 만들지 않습니다.

```
components/
├── SingleComponent.tsx
└── ComponentWithFiles/
    ├── ComponentWithFiles.tsx
    ├── ChildComponent.tsx
    ├── constants.ts
    ├── index.ts
    └── types.ts
```

폴더로 만든 컴포넌트는 `index.ts`에서 밖에서 쓰는 것을 다시 내보냅니다. 폴더 밖에서는 폴더 경로로 가져오고, 같은 폴더 안에서는 순환 참조가 생기지 않도록 파일을 바로 가져옵니다. `index.ts`에서 다시 내보낼 때는 상대 경로를 씁니다.

```typescript
// components/ComponentWithFiles/index.ts
export { default as ComponentWithFiles } from './ComponentWithFiles';
export * from './types';
```

```typescript
// 나쁨
import ComponentWithFiles from '@/core/components/ComponentWithFiles/ComponentWithFiles';

// 좋음
import { ComponentWithFiles } from '@/core/components/ComponentWithFiles';
```

## 이미지

이미지는 `public/images/`에 두고 `/images/`로 시작하는 주소로 씁니다.

```tsx
<img alt='' src='/images/arrow-down.svg' />
```

## 파일 분리

컴포넌트 파일 안에 타입, 상수, 유틸, 커스텀 훅을 선언하지 않고 파일을 나눕니다.

| 항목                 | 위치                                             |
| -------------------- | ------------------------------------------------ |
| Props와 타입         | 같은 폴더의 `types.ts`                           |
| 컴포넌트의 상수      | 같은 폴더의 `constants.ts`                       |
| 여러 곳에서 쓰는 상수 | `constants/`                                     |
| 유틸 함수            | `utils/getXxx.ts`                                |
| 커스텀 훅            | `hooks/useXxx.ts`                                |
| `useEffect` 로직     | `hooks/effects/useXxxEffect.ts`                  |
| 요청 함수            | `api/requests/`                                  |
