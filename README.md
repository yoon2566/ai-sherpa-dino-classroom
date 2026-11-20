# 공룡게임 만들기 (고학년)

초등 고학년이 프롬프트(AI에게 하는 말)로 공룡 달리기 게임을 고치고 꾸며서 나만의 게임을 만드는 수업 사이트예요.
누구나 가져가서 자기 Cloudflare 계정에 올려 쓸 수 있어요.

- 운영 예시: https://ai-sherpa-dino-classroom.yoon2566.workers.dev
- 짝꿍 사이트(저학년): https://github.com/yoon2566/ai-sherpa-dino-grade1

## 들어 있는 것

- `classroom-entry.mjs`와 `*.mjs`: 서버 코드
- `.classroom-build/`: 배포용 화면 파일 (빌드 결과가 이미 들어 있어요)
- `build-classroom.cjs`: 화면 파일을 다시 만드는 빌드 스크립트
- `*-schema.sql`: 데이터베이스 표 만드는 파일
- `wrangler.classroom.jsonc`: Cloudflare 설정
- `verify-*`: 개발 중에 쓴 검사 스크립트

## 내 계정에 올리기 (Cloudflare)

준비물: Node.js 22 이상, Cloudflare 계정, OpenRouter 키

1. 로그인
   ```
   npx wrangler@4 login
   ```
2. 데이터베이스 2개 만들기
   ```
   npx wrangler@4 d1 create my-dino-classroom-data
   npx wrangler@4 d1 create my-dino-artworks
   ```
3. `wrangler.classroom.jsonc` 고치기
   - `name`을 원하는 주소 이름으로, `account_id`를 내 계정 ID로 바꿔요.
   - `CLASSROOM_DB`, `ARTWORK_DB`에 위에서 나온 `database_id`를 넣어요.
   - `OTHER_CLASSROOM_DB`와 `OTHER_CLASSROOM_ORIGIN`은 저학년 사이트와 수업 코드를 함께 쓰려고 넣은 설정이에요. 혼자 쓸 거면 지워요.
4. 표 만들기: `classroom-*.sql`은 `CLASSROOM_DB`에, `board-*.sql`은 `ARTWORK_DB`에 적용해요. `classroom-schema.sql`, `board-schema.sql`을 먼저 넣고 나머지를 넣어요.
   ```
   npx wrangler@4 d1 execute CLASSROOM_DB --remote --file classroom-schema.sql -c wrangler.classroom.jsonc
   npx wrangler@4 d1 execute ARTWORK_DB --remote --file board-schema.sql -c wrangler.classroom.jsonc
   ```
5. 비밀값 넣기
   ```
   npx wrangler@4 secret put SHERPA_OPENROUTER_KEY -c wrangler.classroom.jsonc
   npx wrangler@4 secret put TEACHER_PASSWORD_HASH -c wrangler.classroom.jsonc
   ```
   `SHERPA_OPENROUTER_KEY`는 프롬프트로 게임을 고치는 AI에 쓰는 OpenRouter 키예요.
   `TEACHER_PASSWORD_HASH`는 선생님 비밀번호를 바꾼 값이에요. 아래 명령의 `내비밀번호`를 바꿔 실행하고, 나온 한 줄을 그대로 넣어요.
   ```
   node -e "const c=require('crypto'),p=process.argv[1],s=c.randomBytes(16).toString('hex'),i=100000;console.log(JSON.stringify({salt:s,iterations:i,hash:c.pbkdf2Sync(p,Buffer.from(s,'hex'),i,32,'sha256').toString('hex')}))" 내비밀번호
   ```
6. 배포 (화면을 고쳤다면 먼저 `node build-classroom.cjs`)
   ```
   npx wrangler@4 deploy -c wrangler.classroom.jsonc
   ```

## 쓰는 법

- 선생님: 첫 화면 오른쪽 아래 "선생님" → 비밀번호 → 수업 만들기 → 6자리 수업 코드를 학생에게 알려 줘요.
- 학생: 수업 코드로 들어가서 활동해요. 만든 작품은 게시판에 올려 반 친구들과 볼 수 있어요.

## 알아 둘 것

- 이 저장소는 운영 중인 사이트의 코드를 그대로 올린 것이라, 개발 중에 쓴 검사 스크립트와 작업 기록도 함께 들어 있어요. 배포에는 필요 없어요.
- 설정 파일의 `account_id`, `database_id`, 이름은 원래 운영 사이트 값이에요. 꼭 내 값으로 바꾼 뒤 배포하세요.
- 새 계정에 처음부터 배포하는 과정은 따로 시험해 보지 않았어요. 막히는 곳이 있으면 이슈로 알려 주세요.
- AI 사용료는 넣은 키의 계정에서 나가요.
- 운영 키, 비밀번호, 학생 작품, 데이터베이스 내용은 들어 있지 않아요.

## 라이선스

MIT 라이선스예요. 학교 수업은 물론 상업적 용도까지 누구나 자유롭게 쓰고, 고치고, 다시 배포할 수 있어요. 저작권 표시와 라이선스 문구만 함께 남겨 주세요. 자세한 내용은 [LICENSE](LICENSE)를 보세요.

함께 들어 있는 외부 코드는 각자의 라이선스를 따라요.
- `vendor/qrcode-generator/`: qrcode-generator, MIT
- `vendor/t-rex-runner/`: [wayou/t-rex-runner](https://github.com/wayou/t-rex-runner), BSD-3-Clause (Chromium 공룡 게임 기반). 자세한 출처는 `게임_출처와라이선스.txt`를 보세요.
