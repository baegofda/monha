---
name: frontend-rules
description: 프론트엔드 코드(React, TypeScript, JSX, HTML, CSS, Tailwind CSS, Storybook)를 쓰거나 고치거나 리뷰할 때 따르는 코드 작성 규칙입니다. 이름 짓기, 문법과 선언, import 순서, 디렉터리 구조, 마크업과 접근성 규칙이 들어 있습니다.
---

# 프론트엔드 코드 규칙

프론트엔드 코드를 쓰거나 고치거나 리뷰하기 전에 아래 표에서 작업과 관련된 문서를 골라 Read로 읽습니다. 문서는 `${CLAUDE_SKILL_DIR}` 폴더에 있습니다. 전부 읽지 않고 관련된 문서만 읽습니다.

| 문서             | 읽는 때                                                                                 |
| ---------------- | --------------------------------------------------------------------------------------- |
| `react-jsx.md`   | 컴포넌트와 JSX를 다룰 때. props, Props Drilling, `useEffect`, 상태 값, key를 다룹니다.  |
| `naming.md`      | 상수, 함수, 타입, 컴포넌트, Boolean 값의 이름을 지을 때                                 |
| `typescript.md`  | 타입을 선언하거나 고칠 때. `interface`와 `type`, 타입 상속, 추론, 타입 좁히기를 다룹니다. |
| `declaration.md` | 변수, 상수, 함수, 파라미터를 선언하거나 데이터 요청 코드를 나눌 때                      |
| `syntax.md`      | 조건문, 비교, `return`, 삼항 연산자, 객체 접근, `export`를 쓸 때                        |
| `code-style.md`  | 들여쓰기, 세미콜론, 따옴표를 정할 때                                                    |
| `directory.md`   | 파일을 새로 만들거나 옮길 때. `core`, `domains`, `pages`의 구분과 폴더 구성을 다룹니다. |
| `import.md`      | import 문의 경로와 순서를 정할 때                                                       |
| `html.md`        | HTML 태그와 heading을 고를 때                                                           |
| `a11y.md`        | 이미지, 폼 레이블, 자동 재생, WAI-ARIA처럼 접근성과 관련된 마크업을 다룰 때             |
| `css.md`         | CSS와 Tailwind CSS 클래스를 쓸 때. 단위, 선언 순서, 간격, 선택자를 다룹니다.            |
| `storybook.md`   | Storybook 스토리 파일을 쓸 때                                                           |

컴포넌트를 다루는 작업이면 `react-jsx.md`, `naming.md`, `typescript.md`, `a11y.md`를 기본으로 읽습니다.

## 적용할 때 지키는 것

- 프로젝트의 `CLAUDE.md`, 프로젝트가 정한 규칙 문서, 린트와 포맷 설정이 이 문서들과 다르면 프로젝트가 정한 것을 따릅니다.
- 프로젝트가 쓰지 않는 기술의 문서는 적용하지 않습니다. Storybook이 없는 프로젝트에서 `storybook.md`를 따르지 않는 것이 그 예입니다.
- 이 문서들은 `[monha 프로젝트 설정]`이 알려 주는 규칙 문서와 똑같이 규칙 문서로 다룹니다.
- 보고에 읽은 문서나 기준으로 삼은 문서를 적을 때는 폴더 경로를 빼고 `frontend-rules/naming.md`처럼 적습니다.
- 이 문서들을 프로젝트 저장소에 복사해 넣지 않고, 프로젝트의 문서에 본문을 옮겨 적지 않습니다.
