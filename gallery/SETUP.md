# 작품 갤러리 — 강사용 5분 설정 가이드

이 폴더(`gallery/`)는 빌드 과정 없이 정적 파일(HTML/CSS/JS)만으로 동작하는 작품 갤러리 미니 앱입니다.
`config.js`를 채우기 전까지는 **데모 모드**로 샘플 작품 몇 개가 바로 보여서, Supabase 없이도 화면 구성을 먼저 확인할 수 있습니다.

## 0. 지금 바로 확인하기 (데모 모드)

아무 설정 없이 `index.html`을 열거나 배포만 해도 데모 모드로 완전히 동작합니다.
(로컬에서 열 때는 `file://`보다 `python3 -m http.server` 같은 간단한 로컬 서버로 여는 것을 권장합니다.)

## 1. Supabase 프로젝트 만들기 (2분)

1. https://supabase.com 접속 → 로그인(구글 계정 가능) → **New project**
2. 프로젝트 이름(예: `snui-gallery`), 데이터베이스 비밀번호(길고 새로운 것으로 정해 안전하게 보관), 리전은 **Northeast Asia (Seoul)** 선택 후 생성
3. 생성 완료까지 1~2분 대기

## 2. 테이블·정책 만들기 (1분)

1. 왼쪽 메뉴 **SQL Editor** 클릭 → **New query**
2. 이 폴더의 `schema.sql` 파일 내용을 전부 복사해서 붙여넣기
3. 우측 하단 **Run** 클릭 → 초록색 성공 메시지 확인
   - 작품(`apps`), 피드백(`feedback`), 비밀번호(`app_secrets`) 테이블과 등록 · 수정 · 삭제 · 좋아요 함수, RLS 정책이 한 번에 생성됩니다. 다시 실행해도 됩니다.

## 3. publishable(공개) 키 확인하기 (1분)

1. 왼쪽 메뉴 **Project Settings → API** 클릭
2. **Project URL** 복사 (예: `https://xxxxxxxx.supabase.co`)
3. **Project API keys** 항목에서 **publishable** 키(`sb_publishable_`로 시작) 복사 · 예전 anon 키는 2027년 초 폐지 예정
   - ⚠️ **service_role(secret) 키는 절대 복사하지 마세요.** 이 키는 서버 전용이며, 수강생 화면에 들어가면 누구나 데이터를 지울 수 있게 됩니다.

## 4. config.js 채우기 (1분)

`gallery/config.js` 파일을 열고 두 값을 채웁니다.

```js
window.APP_CONFIG = {
  SUPABASE_URL: "https://xxxxxxxx.supabase.co",
  SUPABASE_KEY: "여기에_anon_publishable_키_붙여넣기"
};
```

저장한 뒤 갤러리를 새로고침해 확인합니다. **샘플 작품이 사라지고 빈 갤러리가 보이면** 연결된 것입니다. 샘플 작품이 그대로 보이면 아직 연습 모드라, 올린 작품이 새로고침하면 사라집니다.

## 5. 배포하기

### 방법 A — GitHub Pages (이미 이 저장소를 쓰고 있다면 가장 간단)
1. `gallery/` 폴더가 포함된 채로 GitHub에 push (이 저장소는 맨 위 폴더를 Pages로 배포하므로 `gallery/index.html`이 그대로 노출됩니다)
2. 발급된 URL(`.../gallery/`)을 수강생들에게 공유

### 방법 B — Vercel
1. https://vercel.com 접속 → 저장소 Import (또는 `gallery/` 폴더만 별도 저장소로 분리해도 됨)
2. Root Directory를 `gallery`로 지정, 빌드 명령 없음(정적 파일 그대로 서빙)
3. Deploy → 발급된 URL을 수강생들에게 공유

두 방법 모두 **secret 키를 저장소에 넣지 않아도** 됩니다. `config.js`에 들어가는 키는 publishable(anon) 키이므로 공개되어도 구조적으로 안전합니다(작품 등록 · 수정 · 삭제는 4자리 비밀번호를 확인하는 함수로만, 좋아요도 함수로만 증가).

## 운영 수칙

- **개강 전 확인**: Supabase 무료 프로젝트는 7일간 활동이 없으면 일시정지됩니다. 강의 전날 Supabase 대시보드에서 상태를 보고, 멈춰 있으면 **Resume**을 누른 뒤 시험 작품을 하나 올리고 지워 봅니다.
- **비밀번호를 잊은 수강생**: 본인 작품이 맞는지 확인한 뒤, 임시 번호로 바꿔 줍니다. 작품과 좋아요, 피드백은 그대로 남습니다. Table Editor의 `apps`에서 그 작품의 `id`를 복사해 SQL Editor에서 아래를 실행합니다(잠금도 함께 풀립니다). 원래 비밀번호는 암호로 바뀌어 저장되므로 강사도 볼 수 없습니다.

  ```sql
  update public.app_secrets
     set pin_hash = extensions.crypt('임시번호4자리', extensions.gen_salt('bf', 8)),
         fail_count = 0, locked_until = null
   where app_id = '여기에_작품_id';
  ```

- **5번 틀려 잠겼을 때**: 10분 뒤 저절로 풀립니다. 바로 풀려면 `app_secrets`에서 그 줄의 `locked_until`을 비웁니다.
- **장애 시 폴백**: 갤러리가 열리지 않으면 "Zoom 채팅에 앱 주소를 남겨주세요"로 안내하고 강의를 계속합니다.
- **점검 포인트**: 산출물 제출 시점(1~5일차 배포 차시)마다 이 갤러리에 작품이 잘 올라왔는지 Supabase **Table Editor**에서 `apps` 테이블을 확인하면 됩니다. 별도의 강사 화면은 없어도 Table Editor가 그 역할을 합니다.
- **좋아요/피드백 모니터링**: `feedback` 테이블도 Table Editor에서 바로 확인 가능합니다. 금지어 필터를 통과한 표현이 있다면 `app.js`의 `BANNED_WORDS` 배열에 단어를 추가하면 됩니다.

## 수강생 작품 공개 동의 안내

- 이 갤러리는 닉네임·소개·앱 URL이 **누구나 볼 수 있게 공개**됩니다.
- **강의 시작 때 공개 범위를 안내**하고, 원하는 분만 올리게 합니다. 기관에 정해진 개인정보 처리 기준이 있으면 그 기준을 따릅니다. 예: "오늘 만든 앱을 원하는 분만 갤러리에 공유합니다. 실명 대신 닉네임을 사용해주세요."
- 게시는 수강생 본인이 폼에 직접 입력·제출하는 행위 자체가 공개 의사 표시이므로, 원치 않는 수강생은 제출하지 않으면 됩니다.
- 실명 대신 닉네임 사용을 권장합니다(제출 폼도 닉네임 입력으로 설계되어 있습니다).

## 금지어 목록 관리

`app.js` 상단의 `BANNED_WORDS` 배열이 금지어 목록입니다. 닉네임·한 줄 소개·피드백 등록 시 이 목록에 포함된 단어가 있으면 등록이 차단됩니다. 새로운 사례가 발견되면 배열에 문자열만 추가하면 됩니다(코드 구조 변경 불필요).

## 파일 구성

| 파일 | 역할 |
|---|---|
| `index.html` | 화면 구조 (갤러리/제출 2개 화면) |
| `style.css` | 디자인 (따뜻한 크림·골드 톤, `web/assets/style.css`와 같은 계열) |
| `app.js` | 데모/실제 모드 분기, 데이터 처리, 금지어 필터, 렌더링 |
| `config.js` | Supabase URL/publishable 키 (비어 있으면 데모 모드) |
| `schema.sql` | Supabase에 붙여넣을 테이블·RLS·함수 정의 (2027년판은 이 파일 하나면 됩니다) |
| `patch_*.sql` | 2026년 DB를 고칠 때 쓰던 기록. 새로 만들 때는 실행하지 않습니다 |
| `복붙_도우미.html` | schema.sql·config.js를 한 번에 복사할 수 있는 보조 페이지 |
| `SETUP.md` | 이 문서 |
