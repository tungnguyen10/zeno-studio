# Tiến độ triển khai V1

## Analytics dashboards và GA4

Hai trang `/admin/analytics` (GA4 Data API, chỉ quản trị viên nền tảng) và `/studio/analytics` (workflow Neon, chỉ chủ studio) đã lên Production. Sau khi thử trên branch `analytics-migration-test-20261027`, Neon Production đã áp đủ 26 migration, runtime vẫn `NOBYPASSRLS NOCREATEROLE`, RLS bật và không được INSERT trực tiếp aggregate; schedule `album-expiry` đang bật lúc 02:00 UTC. Branch `backup-before-analytics-20261027` giữ điểm trước migration và tự hết hạn ngày 03/11. Vercel Production đã có numeric GA4 property ID, timezone và service account Viewer; tài khoản app đã xác minh đã được cấp `platform_admin`. Release `dpl_5Q39KFMPG8rY6jeGDR8kHuNyj2Bc` ngày 28/10 đã sửa báo cáo admin 502, bật GA4 mặc định toàn cầu không banner và bật lượt mở gallery theo studio. Smoke phiên Production: báo cáo admin tải thành công, dashboard studio hiển thị cờ bật, tag có một page view; chưa có album Production để đo lượt mở thực. Trang chính sách bảo mật ngoài repo vẫn chỉ có nội dung giữ chỗ; chủ dự án sẽ cập nhật.

Cập nhật: 2026-10-28. `Dev Neon` nghĩa là đã chạy trên nhánh development `codex-v1-dev`; **chưa phải nghiệm thu production**. App đã deploy lên [Production](https://studio.zenocorp.vn) với Drive tắt; smoke đọc đạt nhưng chưa nghiệm thu toàn bộ workflow. [Flow hiện tại](./core-workflow.md) kết thúc ở kết quả đã chốt và folder/báo cáo trên máy.

Gate mới nhất cho thay đổi analytics ngày 28/10: `npm run typecheck`, `npm run build` đạt; Vitest **196/196** với `--maxWorkers=4`, Chromium GA4 bật với script Google giả **30 đạt, 1 bỏ qua**, bài Local mặc định tắt **1 đạt**. Lượt Vitest chạy worker mặc định timeout ở bài auth không liên quan, sau đó toàn bộ suite đạt khi giới hạn worker. Bộ lọc file mới chỉ được kiểm bằng filesystem giả lập; chưa chạy copy trên ổ thật của macOS/Windows. Ngày 27/10, đủ **24 migration** đạt trên branch tạm từ Neon `production`, rồi áp lên branch `production`; Preview chưa migrate bản tải ảnh mới.

Đang tối ưu gallery Drive: trang đầu dùng 48 metadata ảnh, các trang sau 120; tải danh sách chọn song song và chỉ ưu tiên cao hai thumbnail đầu. Focus giữ skeleton tới khi ảnh nét giải mã xong, nạp trước một ảnh theo hướng duyệt; lỗi ảnh chuyển thẳng sang proxy/ảnh gốc. Benchmark Chromium với API chậm giả lập và JPEG ~108 KB cho thấy median thời gian hiện thumbnail đầu giảm từ **1427 xuống 851 ms trên mobile**, **1359 xuống 877 ms trên desktop** (3 lượt mỗi cấu hình); đây là phép đo toàn gallery với mạng giả lập, không phải Drive thật. `npm run test:drive-live` đạt với folder **326 ảnh**. Đo riêng ảnh Drive thật bằng Chromium, 5 lượt với 5 thumbnail và một ảnh Focus/lượt: mobile 150 ms, 1,6 Mbps có median ảnh đầu **1900 ms**, hàng 5 ảnh **2292 ms**, Focus **1643 ms**; desktop lần lượt **825/967/659 ms**, 30 request ảnh mỗi profile, không lỗi trong loạt này. Chromium chọn `w640` cho ô ảnh và `w1280` cho Focus trên Pixel 7; desktop chọn `w320` và `w960`. Một lượt đo bổ sung không hoàn thành và một lượt Focus mobile mất 8 giây, nên không dùng thời gian tuyệt đối làm ngưỡng CI. Thử `preconnect` tới Drive trước 350 ms không cải thiện ảnh đầu (**1905 ms mobile, 841 ms desktop**) nên chưa thêm vào app. Chưa có link khách thử nghiệm để chạy `npm run measure:gallery` đo cold/warm toàn trang với Drive thật.

| Task | Trạng thái | Đầu ra / phần chưa xong |
| --- | --- | --- |
| T00–T02 | Dev Neon | Spec Neon, Nuxt 4, TypeScript, Tailwind, Pinia, Vitest, Playwright, CI và lockfile. CI cần secret Neon test. |
| T03–T04 | Một phần | UI responsive cơ bản và domain rules có test; design system/a11y đầy đủ chưa kiểm. |
| T05–T07 | Production schema | Đủ 24 migration đã áp lên Neon `production` ngày 27/10 sau khi thử trên branch tạm; branch backup trước migration được giữ. Các luồng dữ liệu Production chưa qua HTTP smoke đầy đủ. |
| T08 | Dev Neon | Better Auth signup, verify, login, reset; mail transport trong bộ nhớ đạt. Chưa có SMTP thật. |
| T09 | Local | Tạo album guest không cần login, link quản trị bí mật, cookie, quản lý vòng đời, rate limit và claim vào studio sở hữu; RLS/HTTP và Chromium desktop/mobile test đạt. Link quản trị đứng trước link khách, mỗi link báo kết quả sao chép riêng và tự chọn sẵn link khi trình duyệt chặn clipboard. Chưa smoke trên Neon test/Preview. |
| T10 | Dev Neon | Mời, đổi vai trò, thu hồi thành viên và lời mời; HTTP + pooled test cũ. Flow mới không cho mời/đổi sang retoucher; thành viên retoucher cũ vẫn đọc album. Chưa chạy lại HTTP trên Neon. |
| T11–T13 | Một phần | API key Drive hợp lệ; folder công khai hiện trả 326 ảnh, ảnh gốc và thumbnail mẫu tải được. Chưa kiểm ảnh có resource key. |
| T14 | Một phần | Adapter Drive API chính thức; gallery ưu tiên thumbnail Drive trực tiếp đúng cỡ, guest/Studio có proxy dự phòng và Focus thử ảnh gốc khi cần. Đã tải ảnh Drive thật trong Chromium; giới hạn album nâng lên 10.000 ảnh; gallery khách/studio/kết quả phân trang cursor + virtualization (E2E giả lập 10.000 ảnh), 4 layout (hàng đều, lưới, so le, danh sách). Chưa đo toàn gallery với album Drive thật hoặc folder 1.000–10.000 ảnh. |
| T15–T16 | Chờ quyết định | Chỉ làm OAuth nếu T11–T13 cho thấy cần thiết. |
| T17–T19 | Một phần | Tạo album 307 ảnh, catalog, publish, cấp lại link khách từ danh sách và ảnh khách đã qua HTTP smoke trên Preview. Gate Drive mở ở local/Preview, Production vẫn khóa. Màn hình Tạo nhanh và trang quản trị khách đã có chia sẻ qua hệ thống và mã QR (xem mục Tạo và chia sẻ); Studio chưa có chia sẻ hệ thống. Chưa có mật khẩu album. |
| T20–T22 | Một phần | Danh sách album có tìm/lọc/sắp xếp, bảng desktop/thẻ mobile, sửa tên và cài đặt nháp, lưu trữ/khôi phục, xóa nháp. Đã kiểm local bằng PGlite và Chromium; migration 020 đã áp trên Neon dev. Settings nâng cao và nhắc hạn còn thiếu. |
| T23–T30 | Một phần | Link khách tự vào album (không nhập tên; mọi thiết bị dùng chung một danh sách chọn), catalog phân trang, bốn layout, Focus với swipe, chọn ảnh có giới hạn/version và polling 4 giây; thiếu password, zoom, filter/sort phong phú và bulk. |
| T31–T32 | Dev Neon | Ghi chú chung cho mỗi ảnh, lịch sử phiên bản, conflict; UI focus panel cơ bản. Bản nháp ghi chú chỉ giữ trong bộ nhớ, được lưu khi đóng ảnh, ẩn hoặc rời trang; nút Back đóng ảnh thay vì rời album. Mới kiểm thử cục bộ bằng Playwright với API giả lập, chưa kiểm tra trên thiết bị thật. |
| T33–T34 | Một phần | Danh sách chọn chung; studio chọn bộ cuối. Đã bỏ chế độ Individual/Voting và shortlist 2 vòng khỏi code (cột DB còn lại, chưa xóa). |
| T35–T37 | Dev Neon | Studio xem danh sách/phiếu, chốt snapshot bất biến; mở cycle mới kế thừa bộ chốt gần nhất và xem bộ cũ trong gallery studio. Test local và pooled Neon cho luồng gốc; thay đổi kế thừa đã kiểm local, chưa chạy lại pooled Neon. |
| T38–T42 | Local | Results khóa selection version khi tìm/lọc/xuất, có thumbnail và ghi chú; trang Filter Files của Studio và Tạo nhanh lấy manifest của đúng snapshot đã chốt, còn `/tools/file-filter` dùng chung giao diện `app/components/local-filter/` (nhớ thư mục nguồn bằng IndexedDB, kéo-thả thư mục, giải quyết hàng loạt file mơ hồ, nhận mọi đuôi RAW trừ loại không phải RAW và cảnh báo đuôi lạ). Browser quét metadata RAW, mặc định tạo `SELECTED` lúc xác nhận, hỗ trợ path con hoặc folder picker, xử lý mơ hồ/trùng tên, copy tuần tự và CSV báo cáo. Chưa nghiệm thu trên ổ thật macOS/Windows/Safari; cần chạy lại HTTP trên Neon test/Preview. |
| T43–T47 | Loại khỏi phạm vi | API/UI hậu kỳ, duyệt và bàn giao đã gỡ. Bảng và dữ liệu lịch sử được giữ; album `DELIVERED` cũ vẫn đọc kết quả và lọc file theo quyền. Không tạo `production_tasks` khi chốt mới và không ghi trạng thái “Đã lọc” trên server. |
| T48–T49 | Chưa làm | Analytics events, daily aggregation và North Star. |
| GA4 | Production, bật mặc định | Page view thủ công và 10 sự kiện workflow đã có; bản mới bỏ banner và lựa chọn consent cũ. Local/Preview mặc định tắt; Production có ID và cờ `true`. Web stream đã tắt Enhanced Measurement và 6 auto event, bật redaction email cùng 11 khóa truy vấn URL. Chromium local đạt 30/30 bài GA4 đang bật; Production xác nhận một page view được xếp vào dataLayer. Chủ dự án còn cần cập nhật chính sách bảo mật ngoài repo; DebugView và QA toàn bộ đường dẫn còn mở. Xem [checklist GA4](./vercel-deployment.md#google-analytics-4--chỉ-production). Không thay thế T48–T49. |
| T50 | Dev Neon | Neon Function + schedule trigger đã chạy thật trên dev, khóa album và xóa metadata sau 30 ngày. Không dùng Vercel Cron. |
| T51–T57 | Một phần | Error states, RLS tests, Chromium E2E và Nitro Vercel preset build Node 24 đã kiểm tại máy. Preview cũ đã qua HTTP đăng nhập/tạo/publish album 307 ảnh. Production `dpl_J1RzsoKExAMJBznEsdtDZkUXgxYF` Ready; `/`, `/create`, `/studio`, session auth trả 200 ở release đầu. Bản GA4 bật đã qua smoke `/` và luồng consent/page view; các endpoint còn lại chưa kiểm lại sau deploy mới. Chưa nối Git; SMTP, Safari/iOS/Android/Zalo WebView, gallery 1.000–3.000 ảnh, resource key và HTTP workflow Production còn thiếu. |
| Tải ảnh gốc Selection Island | Code Production, gate tắt | P1 tải một ảnh, P2 basket/bộ đã chọn/toàn album chia ZIP, P3 quyền theo album đã có API/UI và test local. Default tắt; `after_finalize` xét vòng hiện tại, bộ đã chọn sau chốt lấy snapshot Studio. Share mobile là hai bước; ZIP 50 ảnh/96 MiB, share 12 ảnh/48 MiB, vé 10 phút, rate 600 request/giờ/IP/album. SHA-256 Drive thật, ZIP và thu hồi quyền đạt trên branch test; kế hoạch 326 ảnh chia 49 phần. Preview/4G, ảnh lớn, fixture nhiều MIME/resource key và QA thiết bị còn thiếu; Production giữ `NUXT_DRIVE_VERIFIED=false`. |

## Gate hiện tại

Benchmark bộ lọc cục bộ trên dữ liệu giả lập trong Node 24 (không gồm I/O ổ đĩa): quét 1.000/3.000/10.000 entry lần lượt 12/35/119 ms, match 2/4/12 ms. Số đo này chỉ kiểm thuật toán và khả năng giữ UI phản hồi; throughput copy, exFAT, quyền ổ ngoài và ngắt thiết bị cần kiểm trực tiếp trên macOS/Windows 11 với Chrome/Edge trước khi gọi luồng file cục bộ là nghiệm thu đa nền tảng.

1. **Drive:** `NUXT_GOOGLE_API_KEY` đã là API key hợp lệ; `test:drive-live` hiện đạt với folder 326 ảnh, thumbnail mẫu và ảnh gốc của album lỗi tải được. HTTP local/Preview với 307 ảnh là kết quả trước thay đổi thumbnail. `NUXT_DRIVE_VERIFIED=true` ở local/Preview; Production giữ `false`. Cần đo toàn trang gallery, thử folder 1.000–3.000 ảnh và ảnh có resource key trước production. Backend unit/database test dùng adapter giả.
   **Download gốc:** `test:drive-download` đạt trên Neon test branch tạm đã migrate: 6 ảnh JPEG so SHA-256 Drive với tải đơn/ZIP, mặc định chặn, bật và thu hồi quyền; plan toàn bộ 326 ảnh thành 49 phần. `test:drive-http` cũ cũng đạt với 326 ảnh; branch test đã xóa sau khi thử. Folder chưa có PNG/HEIC, resource key, tên Unicode/trùng, hoặc fixture Drive 429. `measure:drive-downloads` đã đọc trực tiếp folder 326 ảnh với ngân sách 160 MiB: 1 ảnh **12.884.904 bytes/2,1 s**, 10 ảnh **127.366.498 bytes/21,9 s**, không lỗi Drive; kế hoạch tương ứng 1 và 2 phần, phần lớn nhất 90.405.059 bytes. Mốc 100 ảnh ước ~1,31 GB và bị ngân sách chặn; 1.000/3.000 ảnh thiếu fixture. Đây chỉ là baseline nguồn Drive (chạy cùng lúc với build), chưa đo Nitro/Vercel, RAM server, 4G/LCP hoặc function duration. Đo ZIP qua Vercel Preview, quota/429, file lớn và QA thiết bị thật vẫn chờ môi trường phù hợp. Link Drive công khai vẫn cho phép truy cập trực tiếp ngoài ZENO.
2. **Email:** cần SMTP thật để xác minh gửi/nhận email end to end.
3. **Dependency:** `npm audit --omit=dev` ngày 2026-10-14 còn 14 advisory (12 high, 2 critical). `npm audit fix --omit=dev` không giảm số lượng. Nguồn là `simple-git` trong `@nuxt/devtools`, `node-forge` trong `nitropack/listhen`, và `braces` trong `micromatch`; bản Nuxt mới nhất hiện là 4.6.1. `node-forge@1.4.0` và `braces@3.0.3` vẫn là bản npm mới nhất nhưng nằm trong affected range; `simple-git@4.0.2` đã vá nhưng vượt major range của `@nuxt/devtools`. `npm audit fix --force` đề xuất Nuxt 3.7.4 nên chưa áp vì phá vỡ mục tiêu Nuxt 4. Cần theo dõi bản vá upstream và kiểm lại trước release.
4. **Các task còn thiếu:** xem bảng trên. Production đã có deployment và GA4 bật theo yêu cầu chủ dự án; các gate Drive và nghiệm thu V1 vẫn cần hoàn thành theo checklist.


## GA4 zeno_v2 — triển khai 10/11/2026

Code P0 hoàn tất và đã kiểm chứng ngày 10/11/2026: `npm run typecheck`, `npm run build` đạt; Vitest 61 file/309 test đạt; `npm run test:e2e:analytics` Chromium 51 đạt, 1 bỏ qua; bài Local mặc định tắt không lỗi. Theo [plan thích ứng](./superpowers/plans/2026-11-10-adapt-ga4-event-tracking.md), taxonomy tại [event tracking](./analytics-event-tracking.md). Phạm vi: bổ sung funnel create/share/autosave/finalize, ID album giả danh, context môi trường/phiên bản, chống trùng, QA privacy và bộ lọc report Production. Giữ autosave và mốc chốt snapshot hiện có; không thêm upload trực tiếp hay nút khách xác nhận.

Chưa deploy bản này, chưa thay đổi cấu hình GA4/Vercel và chưa có evidence DebugView cho taxonomy mới. BigQuery/end-to-end theo album là P1; không thay thế trạng thái nghiệm thu Production ở các release trước.

## Homepage V4 và demo chọn ảnh — triển khai 23/11/2026

Theo [đặc tả homepage V4](./homepage-v4-spec.md). **Đã được thay** bằng trang chủ của V2 PR 3 (mục “Trang chủ” bên dưới): demo autoplay, chuyển layout và ZIP mẫu không còn. Phần dưới đây là ghi nhận tại thời điểm 23/11.

- **Hero và quy trình:** copy V4, một CTA chính `/create`, header "Trải nghiệm chọn ảnh" + "Đăng nhập" (`/studio`), container 48/32/24/16px theo breakpoint 1100/760/350, headline dùng container units. Bốn bước quy trình dùng chung `WORKFLOW_STEPS` (JSON-LD và `llms.txt` theo nội dung mới). Phần "Dành cho ai", FAQ và CTA cuối trang giữ nguyên.
- **Demo:** dựng bằng DOM thay cho Canvas của prototype (theo mục 7.2), dùng lại `BrandLogo`, `GalleryLayoutSwitch`, `PhotoTile`, `SelectionIsland` và `gallery-layout.ts`. Màn hình được layout ở 390×720 rồi scale vào khung tối đa 350px. Autoplay và chế độ tự chọn dùng chung reducer `app/lib/homepage-demo/selection.ts`; storyboard 18 giây chỉ điều phối action và cuộn, tọa độ cuộn/chạm tính từ card thật. Một vòng `requestAnimationFrame`, dừng khi tab ẩn hoặc khung hiện dưới 65%; reduced motion hiện ảnh tĩnh ở mốc 15,9 s.
- **Tự chọn ảnh:** chọn/bỏ chọn, lọc, trạng thái rỗng, bốn layout, preview (Esc, giữ focus, trả focus về ảnh), Làm lại, ZIP `.webp` tạo trong trình duyệt. State chỉ nằm trong bộ nhớ trang, không gọi API, không ghi `zeno-gallery-layout`.
- **Asset:** 24 WebP (171.534 byte) trích từ prototype, khớp SHA-256 trong `public/images/demo/provenance.json` (nguồn Unsplash qua Nestrovix/lumiere-studio).
- **Thay đổi component sản phẩm:** `SelectionIsland` thêm hai prop tùy chọn `compactFilter` và `downloadDisabled`; mặc định giữ nguyên hành vi trang album.

Kiểm chứng tại máy: Vitest 62 file/330 test, `npm run typecheck`, `npm run build` đạt; `tests/e2e/homepage-demo.spec.ts` 16/16 trên Chromium và mobile-chrome (Pixel 7); toàn bộ E2E Chromium 139 đạt, 51 bỏ qua theo cấu hình analytics. Chưa chạy WebKit, Safari iOS/Chrome Android thật, chưa đo Lighthouse/FPS và chưa audit accessibility toàn diện. Nút tim trong khung điện thoại đo được khoảng 37 CSS px ở viewport 390px do scale (đạt mức 24px của WCAG 2.5.8, dưới 44px); cần kiểm lại trên thiết bị thật.

## Nền đa ngôn ngữ (V2, PR 1) — 24/12/2026

Theo [đặc tả V2](./superpowers/specs/2026-12-23-v2-i18n-ui-design.md) và [plan](./superpowers/plans/2026-12-23-i18n-foundation.md). Đã có trên branch `feat/i18n-foundation`, chưa deploy; chưa đặt `NUXT_PUBLIC_LOCALES` trên Vercel.

- **Đã chạy được:** quy tắc chọn ngôn ngữ, từ điển en/vi/ja, đường dẫn `/vi` và `/ja` cho `/`, `/create`, `/tools/file-filter`, bộ chọn và gợi ý ngôn ngữ, cookie studio/khách, `hreflang` và sitemap, định dạng ngày/số theo ngôn ngữ. Không đặt biến thì chạy `vi`.
- **Chưa dịch (tại PR 1):** nội dung trang, tiêu đề/mô tả trang, lỗi API, `llms.txt` và gallery khách. Ở PR 1 mới dịch header, footer, bộ chọn và gợi ý; trang chủ được dịch ở PR 3. Tiếng Nhật chưa có người duyệt.

Kiểm chứng tại máy ngày 24/12: `npm ci`, `npm run typecheck`, `npm run build` đạt; Vitest 70 file/418 test đạt; E2E Chromium 216 đạt, 51 bỏ qua; `test:e2e:i18n` Chromium 36/36; `test:e2e:analytics` 51 đạt, 1 bỏ qua. Build `node-server` chạy với biến không đặt, `en,vi,ja` và `en,vi` trả đúng `lang`, chuyển hướng và 404.

- **Sửa sau review cuối:** từ điển của ngôn ngữ đầu tiên đi kèm payload nên hydrate không tải thêm file (đã kiểm trên build `node-server` bằng Chromium và WebKit); bấm chuột vào bộ chọn rồi nhấn Esc trên WebKit chỉ đóng danh sách; điều hướng phía client không còn tích lũy listener cookie; lựa chọn đã bị thay thế mà tải lỗi không còn báo lỗi. Chưa thử trên Safari thật.
- Kiểm chứng lại ngày 24/12: `npm run typecheck`, `npm run build` đạt; Vitest 70 file/418 test; E2E Chromium 219 đạt, 51 bỏ qua; `test:e2e:analytics` 51 đạt, 1 bỏ qua; `test:e2e:i18n` Chromium và WebKit 74/74 (37 mỗi trình duyệt). **Chưa rõ nguyên nhân:** 2 lượt i18n đầy đủ trong lúc sửa mỗi lượt trượt một bài Chromium khác nhau (`stays in place on private pages…` và `keeps the query and hash`), đều vì danh sách ngôn ngữ đóng hoặc không mở. Sau đó 11 lượt liên tiếp đạt, gồm 3 lượt xóa cache rồi build trước như CI; không ghi được trace của lần trượt.
- **Hiệu năng:** benchmark gallery (dev server, mạng giả lập, median 3 lượt) ảnh đầu mobile 867 → 872 ms, desktop 841 → 843 ms; số request và byte ảnh không đổi. JavaScript tải ban đầu (entry và import tĩnh, gzip) tăng từ 89.920 lên 113.861 byte (+23,9 kB), kể cả khi chỉ bật `vi`; riêng file entry 34.023 → 57.154 byte. Số JS đo lại sau các sửa trên; benchmark gallery chưa đo lại.
- Chưa chạy: `mobile-chrome`, kiểm trên thiết bị thật và các bài live Neon/Drive.

## Màn studio đa ngôn ngữ (V2, PR 5) — 24/12/2026

Trên branch `feat/v2-studio-screens`, chưa deploy. Danh sách album theo việc cần làm, trang album mới, đăng nhập, đặt lại mật khẩu, lời mời, thành viên, thống kê studio và toàn nền tảng, email xác minh và đặt lại mật khẩu (tiêu đề, HTML và bản chữ) đã có en/vi/ja. Cột ghi chú trong thống kê studio đếm mọi ghi chú của album. `page_title` gửi GA4 giữ nguyên tiếng Việt. Test không gửi email thật; chưa kiểm tra email trên SMTP và hộp thư thật.

## Tạo và chia sẻ (V2, PR 3) — 24/12/2026

Theo [plan](./superpowers/plans/2026-12-24-create-and-share.md), Task 2–3, trên branch `feat/v2-create-share`, chưa deploy.

- **Đã chạy được:** Tạo nhanh đã dịch en/vi/ja và giải thích lỗi Drive ngay dưới ô link. Màn hình tạo xong đặt link quản trị bí mật trước, rồi lời nhắn gửi khách: chọn ngôn ngữ lời nhắn riêng với ngôn ngữ trang, sửa được, gửi bằng bảng chia sẻ của hệ thống (không có thì sao chép), chỉ sao chép link, mã QR vẽ ngay trong trình duyệt. Trang quản trị khách dùng cùng phần này và đã dịch phần phía trên workspace.
- **Khác khung thiết kế:** chưa có dải ảnh của album trên màn hình tạo xong (API tạo album không trả ảnh).
- **Chưa làm:** dùng `ShareMessage` ở Studio (PR 5). Bảng chia sẻ hệ thống chưa thử trên thiết bị thật; tiếng Nhật chưa có người duyệt.

Kiểm chứng tại máy ngày 24/12: `npm run typecheck`, `npm run build` đạt; Vitest 74 file/493 test; E2E Chromium 241 đạt, 51 bỏ qua; `test:e2e:i18n` Chromium và WebKit 186/186; `test:e2e:analytics` 51 đạt, 1 bỏ qua; `album-link` và `guest-album` trên WebKit 38/38. Chưa chạy `mobile-chrome`, phần E2E còn lại trên WebKit và các bài live Neon/Drive.

## Khách chọn ảnh (V2, PR 4) — 25/12/2026

- Lưới ảnh tràn màn hình trên điện thoại, thanh dưới hiện ảnh vừa chọn và tiến độ; khung ghi chú có gợi ý bấm nhanh.
- Trang "Ảnh đã chọn": xem lại, sửa ghi chú, bỏ ảnh và hoàn tác; khách mở tin nhắn soạn sẵn để báo studio đã chọn xong.
- Giỏ tải ảnh chỉ bị xóa khi khách mất quyền tải; vé hết hạn hoặc danh sách đổi thì giữ ảnh đã tick và lập lại kế hoạch tải.
- Chưa thử trên iPhone, Android, Zalo và LINE thật.
## Trang chủ (V2, PR 3) — 24/12/2026

Theo [plan](./superpowers/plans/2026-12-24-create-and-share.md), Task 4–6, và khung `Home`/`HomePhone` đã duyệt, trên branch `feat/v2-create-share`, chưa deploy.

- **Đã chạy được (en/vi/ja, kể cả tiêu đề, mô tả, JSON-LD và `llms.txt`):** hero có ô dán link Drive và album mẫu chọn thử; phần kể chuyện năm cảnh theo ba tấm khách vừa chọn (4 giây mỗi cảnh, chỉ chạy khi đang hiển thị, dừng/phát/chọn cảnh; giảm chuyển động thì đứng ở cảnh bốn; không có JavaScript thì là danh sách năm bước); hai cách bắt đầu; FAQ; dải ảnh có tim và nút tạo album. Link dán ở trang chủ chỉ giữ trong bộ nhớ trang.
- **Đã bỏ:** demo autoplay V4, chuyển layout, ZIP mẫu, các mục “Quy trình” và “Dành cho ai”.
- **Cũng sửa:** lời nhắn gửi khách ở Studio theo ngôn ngữ giao diện đang dùng.
- **Chưa làm:** tiếng Nhật và tiếng Anh cần người đọc thành thạo duyệt; chưa thử thiết bị thật, Safari thật và trình đọc màn hình.

Kiểm chứng tại máy ngày 24/12: `npm run typecheck`, `npm run build` đạt; Vitest 79 file/514 test (hai bài domain từng quá giờ khi máy tải cao, chạy lại đạt); E2E Chromium 302 đạt, 51 bỏ qua; `test:e2e:i18n` Chromium và WebKit 250/250; `test:e2e:analytics` 51 đạt, 1 bỏ qua; `drive-link` và `guest-album` trên WebKit 31/31, `homepage-demo` trên WebKit đạt. Chưa chạy `mobile-chrome`, phần E2E còn lại trên WebKit và các bài live Neon/Drive. So với `origin/main` (viewport 1440, JS gzip): JavaScript trang chủ 224.248 → 215.952 byte sau khi cuộn hết trang; ảnh 171.534 → 263.498 byte (hai ảnh hero cỡ lớn), số file ảnh 24 → 10.
## Chốt có xác nhận và màn kết quả (V2, PR 6) — 24/12/2026

Theo [plan](./superpowers/plans/2026-12-24-results-and-filter.md), Task 1, trên branch `feat/v2-results`, chưa deploy.

- **Đã chạy được:** Studio và trang quản trị khách hỏi lại trước khi chốt, gửi kèm số ảnh đã xác nhận; nếu khách vừa đổi số ảnh đã chọn thì không chốt (`selection.changed`), tải lại album và báo lý do. Màn kết quả mở ở ảnh có ghi chú, hiện ảnh Drive cho cả album khách, cuộn theo trang và đã có en/vi/ja.
- **Sửa sau review:** so cả phiên bản danh sách của khách (`selection_lists.version`), nên khách đổi một ảnh lấy một ảnh khác cũng không chốt được; phần Studio tự thêm/bỏ được giữ lại qua lần tải lại và đối chiếu với lựa chọn mới.
- **Khác khung thiết kế:** hộp xác nhận có nút × của `UiModal`; đầu trang kết quả chưa có menu cài đặt album.

## Bộ lọc file đa ngôn ngữ (V2, PR 6, Task 2) — 24/12/2026

Theo [plan](./superpowers/plans/2026-12-24-results-and-filter.md), Task 2, trên branch `feat/v2-file-filter`, chưa deploy.

- **Đã chạy được:** `/tools/file-filter` và hai trang lọc file của album đã dịch en/vi/ja. Thông báo, cảnh báo quét và xung đột đích đổi theo ngôn ngữ đang chọn mà không mất danh sách tên, kết quả quét hay lựa chọn. Lỗi của trình duyệt hiện thành câu theo ngôn ngữ, không còn chữ gốc của trình duyệt (kể cả trong cột `reason`). Báo cáo giữ nguyên tên file, cột và giá trị `status`; `reason` theo ngôn ngữ lúc dựng báo cáo, báo cáo của lượt copy đã xong không đổi khi đổi ngôn ngữ. Trên `/tools/file-filter`, gợi ý ngôn ngữ nằm dưới header để không che nút Copy.
- **Chưa làm:** tiếng Nhật chưa có người duyệt; chưa chạy copy trên ổ thật (chỉ filesystem giả lập).

Kiểm chứng tại máy ngày 24/12: `npm run typecheck`, `npm run build` đạt; Vitest 82 file/565 test; E2E Chromium 337 đạt, 51 bỏ qua; `test:e2e:i18n` Chromium và WebKit 270 đạt, 2 bỏ qua; `test:e2e:analytics` 51 đạt, 1 bỏ qua. Chưa chạy `mobile-chrome` và các bài live Neon/Drive.

## Trang tìm kiếm và bài hướng dẫn — 25/12/2026

Theo [spec](./superpowers/specs/2026-12-25-search-content-design.md) và [plan](./superpowers/plans/2026-12-25-search-content.md), trên branch `feat/search-content`, chưa deploy.

- **Đã chạy được (en/vi/ja):** `/features/photo-selection`, `/features/google-drive-gallery`, `/guides` và năm bài hướng dẫn; phần giải thích cách khớp file ở `/tools/file-filter`; ảnh chụp màn hình thật theo từng ngôn ngữ; tin nhắn mẫu có nút sao chép; breadcrumb và dữ liệu có cấu trúc `BreadcrumbList`/`Article`. Sitemap có 33 URL. `/studio` không còn trong sitemap.
- **Dung lượng (bản build, gzip, so với `main`):** trang album khách thêm 0,2 KB HTML và 1,8 KB JavaScript, không chứa chữ của các trang này; trang chủ thêm 0,3 KB và 1,9 KB; `/tools/file-filter` thêm 2,4 KB và 5,7 KB.
- **Sửa sau review:** nội dung nói đúng mặc định tải ảnh gốc (album mới **bật** tải từng ảnh và ảnh đã chọn), hạn album, việc xóa 30 ngày sau khi hết hạn và việc màn kết quả chỉ hiện phiên bản mới nhất; `tests/domain/content-facts.test.ts` giữ các điểm này khớp với migration và tên nút.
- **Chưa làm:** chưa có người Nhật đọc duyệt bản tiếng Nhật; chưa đo Lighthouse, chưa thử thiết bị thật và trình đọc màn hình. Việc của chủ dự án trước và sau khi deploy nằm ở [vercel-deployment.md](./vercel-deployment.md#trang-tìm-kiếm-và-bài-hướng-dẫn).
- **Có sẵn từ trước:** ở màn 320px với cỡ chữ 200%, thanh đầu trang rộng hơn màn hình trên mọi trang công khai.

Kiểm chứng tại máy ngày 25/12, sau khi sửa theo review: `npm run typecheck`, `npm run build` đạt; Vitest 89 file/595 test; E2E Chromium 417 đạt, 51 bỏ qua; `test:e2e:i18n` Chromium 219 đạt; WebKit 215 đạt, 3 bỏ qua, 1 lỗi (bài test bảng so sánh bấm phím quá sớm; đã sửa test, chạy lại 20/20); `test:e2e:analytics` 51 đạt, 1 bỏ qua. Chưa chạy `mobile-chrome` và các bài live Neon/Drive.
