# 수업 코드 검사 로컬 검증

상위 작업 루트에서 PowerShell로 실행한다. 기존 node_modules의 Wrangler/Playwright를 사용한다.
`wrangler.local.json`과 `local-worker.mjs`는 테스트 전용이며 배포하지 않는다.
실제 classroom-worker와 D1/DO를 로컬로 실행하되, 모델 응답만 모의 응답으로 바꾼다. 외부 fetch는 차단한다.
테스트용 세션은 알려진 가짜 값이며 운영 인증과 무관하다. 운영 키는 필요 없다.

```powershell
node .\wt-code-gate\build-classroom.cjs
& .\wt-code-gate\tests-code-gate\setup.ps1
.\node_modules\.bin\wrangler.cmd dev --local --config .\wt-code-gate\tests-code-gate\wrangler.local.json --persist-to .\wt-code-gate\.wrangler\code-gate-state --port 8796 --inspector-port 9296
```

다른 PowerShell에서 `node .\wt-code-gate\tests-code-gate\browser.cjs` 실행.
결과/캡처는 `screenshots/code-gate/`, 로컬 DB는 `wt-code-gate/.wrangler/code-gate-state/`.
종료 후 로컬 서버는 Ctrl+C로 닫는다. Chrome 설치 경로는 테스트 파일에 명시되어 있다.

서버 단위 검사: `node .\wt-code-gate\verify-code-gate.mjs`.
기존 회귀 검사는 wt-code-gate에서 `node verify-game-generation.cjs`, `node verify-prompt-conversion.mjs`, `node verify-rate-limit.mjs`, `node verify-storage-cleanup.cjs`.

새 worktree의 core.autocrlf 변환으로 빌드가 `Lesson runtime anchor missing`에서 실패할 수 있다. 이번에는 운영 src를 변경하지 않고, 새 worktree의 미수정 추적 파일만 src의 실제 바이트로 복사해 기존 LF/CRLF를 보존했다. 관련 없는 빌드 로직은 수정하지 않았다.
