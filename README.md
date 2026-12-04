# 운정진로성장연구원

이양순 원장 공식 홈페이지입니다. 정적 페이지는 GitHub Pages에 호스팅하고, 게시판 반응은 전용 Cloudflare Worker 및 D1에 저장합니다.

## 게시글 등록

신규 글의 제목(HTML h2), 사진, 본문을 검토한 HTML 조각으로 준비합니다. `node scripts/register-board-post.mjs <카테고리> <게시글-ID> <본문.html>`를 실행하면 한국 시간 기준으로 발행일을 붙여 게시글과 메인 목록을 함께 갱신합니다. 예를 들어 카테고리는 `counseling-3` 또는 `still-active`입니다.

HTML을 직접 편집하는 경우 해당 카테고리 HTML의 `data-category-board` 컨테이너 안에 다음과 같은 섹션을 마지막에 추가합니다.

```html
<section class="board-post" data-post-id="unique-post-slug" data-published="2026-12-04">
  <h2>게시글 제목</h2>
  <img src="assets/post-photo.jpg" alt="사진 설명">
  <p>게시글 본문</p>
</section>
```

날짜는 홈페이지 발행일을 사용합니다. 같은 날짜에 여러 글을 발행하면 HTML에서 나중에 추가한 글이 먼저 나옵니다. 협업 링크와 반응을 유지하려면 발행 후 게시글 ID를 그대로 유지합니다.
사진에 학생 얼굴, 교복, 명찰, 학교나 위치를 식별할 수 있는 단서가 있으면 비식별 처리한 뒤 올립니다. 상담 사례의 정확한 상담일, 학교, 학년, 가족 상황과 같이 조합하면 학생을 특정할 수 있는 정보와 해당 정보가 남은 원문 링크를 제외합니다.

`node scripts/build-board-index.mjs`로 메인 목록, 글별 검색 페이지, 카테고리 링크와 사이트맵을 갱신합니다. 본문·사진과 생성 결과를 함께 커밋합니다. 원래 게시글 주소와 댓글·좋아요는 계속 사용할 수 있습니다. `node scripts/build-board-index.mjs --check`로 목록을 검증할 수 있습니다.

## 별도 무료 반응 저장소 배포

Cloudflare 대시보드에서 Workers Free 계정인지 확인하고 이 홈페이지에만 사용할 D1 데이터베이스 `ujcc2017-board`를 새로 만듭니다. 기존 서비스의 데이터베이스 또는 Worker를 선택하지 않습니다. Wrangler 4에서 아래 작업을 수행합니다.

1. `board-worker/wrangler.example.jsonc`를 `board-worker/wrangler.local.jsonc`로 복사하고 새 데이터베이스 ID를 입력합니다.
2. `wrangler d1 execute ujcc2017-board --remote --file board-worker/schema.sql --config board-worker/wrangler.local.jsonc`로 새 데이터베이스에 스키마를 적용합니다.
3. `wrangler deploy --config board-worker/wrangler.local.jsonc`로 배포합니다.
4. `wrangler secret put BOARD_SECRET --config board-worker/wrangler.local.jsonc` 및 `wrangler secret put ADMIN_TOKEN --config board-worker/wrangler.local.jsonc`로 각기 다른 무작위 비밀값을 설정합니다. 관리자 키는 비밀번호 관리자에 저장합니다.
5. 배포된 HTTPS Worker URL을 `assets/board-config.mjs`의 `apiBase`에 지정해 게시합니다. 게시판 API를 같은 도메인에서 라우팅할 때는 빈 값으로 둡니다.

`/board-admin.html`에서 공개 댓글을 조회하고 필요할 때 삭제할 수 있습니다. 방문자 댓글은 링크, 광고 문구, 욕설, 전화번호 등 개인 식별 정보의 자동 필터를 통과하면 즉시 공개됩니다. 좋아요는 브라우저의 익명 방문자 ID 기준으로 글마다 한 번 집계됩니다. 공용 네트워크의 과도한 요청은 일시 제한합니다. 제한에는 원본 IP 대신 짧은 시간 창에 종속된 키 기반 해시를 저장합니다.

신규 게시글의 사진과 사진 설명은 본문 하단에 배치합니다.
