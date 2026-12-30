# Edit published album Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho studio đổi ngày hết hạn và giới hạn khi khách đang chọn ảnh.

**Architecture:** Mở rộng PATCH và hộp thoại chung. Khóa cùng danh sách với thao tác chọn ảnh. Trang khách đã đọc lại cài đặt qua refreshAlbumState.

**Tech Stack:** Nuxt 4, Vue 3, PostgreSQL, Vitest/PGlite, Playwright.

**Spec:** [Thiết kế](../specs/2026-12-29-edit-published-album-design.md)

## Global Constraints

- Giữ quyền album.settings, RLS, link, lựa chọn, ghi chú và phiên bản chốt.
- Chỉ mở rộng PUBLISHED còn hạn. Giữ nháp 15/30 ngày, các trạng thái khác và quản trị tạo nhanh.
- Dùng vi/en/ja, không thêm thư viện.

## Review Focus

1. Đổi tên riêng giữ nguyên thời điểm hết hạn đến mili giây.
2. Ngày không tồn tại hoặc đã qua ở Việt Nam bị từ chối.
3. Khách chọn thêm trong khi lưu không thể vượt trần mới.
4. Vòng mở lại chỉ đếm danh sách chung hiện tại.
5. Lỗi tải hoặc phản hồi muộn không ghi đè form album khác.

### Task 1: PATCH và quy tắc đồng thời

**Files:** server/api/studio/[studioId]/albums/[albumId].patch.ts, server/albums/{album,selection}.ts, server/studios/error.ts, server/utils/{studio-api,api-error}.ts, shared/domain/{error-codes,album-expiry}.ts, i18n/locales/{vi,en,ja}/errors.json.
**Interfaces:** updateStudioAlbum nhận thêm expiresOn?: string (YYYY-MM-DD), limit?: SelectionLimit. Lỗi 409 trả data.code = album.limitBelowSelected và data.selectedCount. Dùng vietnamDate(date: Date): string cho cả hai phía.

- [ ] Thêm vào tests/api/studio-album-management.test.ts và tests/db/{album,selection-flow}.test.ts các ca quyền, trạng thái, ngày, đổi riêng tên, vòng mở lại và 5 chế độ. Với 2 ảnh, kiểm tra `expect(error).toMatchObject({ statusCode: 409, selectedCount: 2 })` cho trần 1, đối chiếu cả tên và hạn sau rollback. Cho phép 2, 3 và tăng tiếp. Kiểm tra hai thứ tự chọn/lưu và đọc lại cài đặt sau khóa.
- [ ] Chạy `npx vitest run tests/api/studio-album-management.test.ts tests/db/{album,selection-flow}.test.ts`, xác nhận PATCH từ chối trường mới.
- [ ] Kiểm tra ngày thật, từ hôm nay, không trộn expiresInDays. Lưu 23:59:59.999+07:00 khi có ngày mới. Kiểm tra quyền, trạng thái dưới khóa album, khóa danh sách shared của vòng OPEN trước khi đếm và so trần. setPhotoSelection đọc giới hạn sau khóa danh sách. Chỉ truyền số đếm an toàn qua lỗi, dịch mã mới.
- [ ] Chạy lại lệnh trên đến khi xanh và commit riêng thay đổi backend cùng kiểm thử.

### Task 2: Hộp thoại và đồng bộ

**Files:** app/components/studio/AlbumEditDialog.vue, i18n/locales/{vi,en,ja}/studio.json, tests/e2e/{studio-album-management,gallery}.spec.ts.
**Interfaces:** GET workspace cung cấp expiresAt, selectedCount, settings. Dùng PATCH ở Task 1, giữ sự kiện changed để tải lại danh sách hoặc chi tiết.

- [ ] Thêm kịch bản từ cả hai trang, màn hẹp và rộng. Kiểm tra `await expect(dialog.locator('input[type=date]')).toHaveValue('2099-01-01')` với hạn 2099-01-01T00:00:00Z. Kiểm tra tải lỗi/thử lại, đổi album khi đang tải, giảm dưới số đã chọn, 409 cập nhật số đếm và giữ form, lưu thành công, khách nhận trần mới qua polling.
- [ ] Chạy `npx playwright test --project=chromium tests/e2e/{studio-album-management,gallery}.spec.ts`, xác nhận thiếu ô ngày.
- [ ] Tải workspace khi mở, bỏ phản hồi cũ, khóa lưu khi chưa sẵn sàng. Dùng ô ngày, số đã chọn và năm chế độ có sẵn. Chỉ gửi cài đặt đã đổi cho PUBLISHED. Dịch nhãn và lỗi.
- [ ] Chạy lại Playwright, `npm run typecheck`, `npm test` và `npm run test:e2e:i18n -- --project=chromium` tuần tự. Xác nhận các ca liên quan xanh, kiểm tra diff và commit riêng giao diện cùng kiểm thử.
