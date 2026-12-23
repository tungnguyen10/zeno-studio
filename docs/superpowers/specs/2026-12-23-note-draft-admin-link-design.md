# V2 phần 1: không mất ghi chú, không bỏ sót link quản trị

Ngày: 2026-12-23 · Quy mô: nhỏ · Trạng thái: đã duyệt 2026-12-23 · Nhánh gốc: `main` (`c202ee4`)

## Bối cảnh và mục đích

Đây là phần đầu của đợt cải tiến V2, làm trước phần đa ngôn ngữ. Khách không được mất ghi chú đã gõ. Người tạo album nhanh phải thấy link quản trị trước khi gửi link cho khách.

Các lỗi dưới đây tìm được khi đọc code, chưa tái hiện trên trình duyệt. Phần lớn nằm trong `app/pages/album/[albumId].vue`:

| Tình huống | Hiện tại |
| --- | --- |
| Rời trang trong 800 ms sau khi gõ | Lượt lưu bị hủy, mất chữ |
| Hai thiết bị cùng sửa | Bản trên server ghi đè chữ đang gõ |
| Bỏ tim ngay sau khi gõ | Ghi chú không còn được coi là "chưa lưu" nên không được gửi |
| Gõ thêm trong lúc chờ lưu để chuyển ảnh | Chỉ lưu bản trước đó, phần gõ thêm bị xóa khi ảnh mới mở |
| Studio chốt album khi khách đang gõ | Khi trạng thái mới được tải về, khung ghi chú biến mất cùng bản nháp |
| Bấm Back khi đang xem ảnh lớn | Rời album thay vì đóng ảnh |
| Tạo nhanh xong trên điện thoại | Link khách nằm trên link quản trị |

## Mục tiêu

- Chữ đã gõ chỉ mất khi khách chủ động bỏ, hoặc khi trình duyệt bị đóng đột ngột.
- Khi xung đột, khách thấy cả hai bản và tự chọn.
- Link quản trị luôn đứng trước link khách.

## Không làm

- Chưa làm đa ngôn ngữ. Chữ mới viết bằng tiếng Việt như app hiện tại.
- Không lưu bản nháp xuống bộ nhớ của thiết bị.
- Không thêm migration, dependency hay sự kiện GA4. Không thiết kế lại gallery.

## Tránh tuyệt đối

- Không tự ghi đè khi có xung đột.
- Không báo "Đã lưu" khi server chưa xác nhận.
- Không đưa token hoặc nội dung ghi chú vào URL, log hay analytics.
- Không nói link quản trị "đã lưu an toàn" chỉ vì đã sao chép.

## Các cách đã cân nhắc

- **A. Vá trong trang gallery:** ít thay đổi nhất, nhưng trang đã 750 dòng, logic khó test riêng và phần đa ngôn ngữ sẽ phải sửa lại.
- **B. Tách phần ghi chú ra riêng (đã chọn):** test được mạng chậm và xung đột mà không cần trình duyệt. Đổi lại phải sửa nhiều code hơn.
- **C. Lưu nháp trên thiết bị:** chịu được cả khi app bị đóng đột ngột, nhưng để lộ ghi chú trên máy dùng chung. Bị loại theo kế hoạch V2.

Link quản trị chỉ có một cách hợp lý: đổi thứ tự và đánh số bước. Không khóa bước 2, vì bấm sao chép không chứng minh link đã được lưu.

## Thiết kế ghi chú

### Các phần

- `app/composables/useNoteDraft.ts`: giữ bản nháp, hẹn giờ lưu và xử lý xung đột. Hàm tải và lưu được truyền từ ngoài vào để test.
- `app/components/album/PhotoNotePanel.vue`: ô nhập, trạng thái, khung xung đột và các nút.
- Trang gallery chỉ nối hai phần này với ảnh đang mở, tim, nút Back và việc rời trang.

Mỗi lúc chỉ có **một** bản nháp, gắn với album, vòng chọn và ảnh. Phải xử lý xong bản nháp mới sang ảnh khác, nên không cần danh sách nháp nhiều ảnh.

### Lưu

- Vẫn tự lưu sau 800 ms ngừng gõ. Mỗi lúc chỉ có một yêu cầu đang chạy.
- Khi đóng ảnh hoặc chuyển ảnh: chờ yêu cầu đang chạy, rồi lưu tiếp đến khi bản mới nhất được xác nhận.
- Khi lưu lỗi: khách ở lại ảnh, chữ còn nguyên, có nút **Thử lại**, **Sao chép** và **Bỏ thay đổi**. Thông báo này không tự biến mất sau 4 giây.
- Nếu server báo xung đột nhưng nội dung trên server trùng với bản vừa gửi thì coi là đã lưu. Trường hợp này xảy ra khi lần gửi trước đã thành công nhưng mất phản hồi.

### Xung đột

```
Ghi chú này vừa được sửa ở thiết bị khác
Bản của bạn:      "Xóa mụn, làm sáng da"
Bản trên máy kia: "Xóa mụn"
[Dùng bản của tôi]  [Dùng bản kia]
```

Tự lưu tạm dừng cho đến khi khách chọn. "Dùng bản của tôi" lưu dựa trên phiên bản mới nhất của server. Nếu lại có thay đổi thì hỏi lại.

### Bỏ tim

Tim đổi ngay. Trong hàng đợi, ghi chú được lưu trước rồi mới gửi lệnh bỏ chọn, vì server từ chối ghi chú của ảnh chưa chọn. Nếu ghi chú lưu lỗi hoặc xung đột, lệnh bỏ chọn không được gửi, tim trở lại trạng thái đã chọn và khách thấy lý do.

### Rời trang và nút Back

- **Trang bị ẩn hoặc đóng:** gửi ngay bản mới nhất bằng yêu cầu có `keepalive`. Đây là nỗ lực tối đa, không bảo đảm thành công.
- **Đóng tab hoặc tải lại:** trình duyệt chỉ cảnh báo khi còn chữ chưa lưu.
- **Chuyển trang trong app:** chờ lưu. Nếu lỗi thì hỏi khách ở lại hay rời đi.
- **Back khi đang xem ảnh:** lưu rồi đóng ảnh, giữ nguyên vị trí cuộn. Nếu lưu lỗi thì ảnh vẫn mở và lần Back sau vẫn hoạt động như vậy.
- Cả lượt xem ảnh chỉ tạo một mục lịch sử, dù khách lướt bao nhiêu ảnh. Đóng bằng ✕ hoặc Esc cũng dọn mục đó. URL và token không đổi.

### Album đã chốt hoặc sang vòng mới

- Trình duyệt gửi thêm `expectedCycle` khi lưu. Nếu khác vòng hiện tại, server trả `status: 'stale_cycle'` và không ghi gì.
- `expectedCycle` không bắt buộc, để trang đang mở từ bản cũ vẫn lưu được. Nếu có thì phải là số nguyên dương, sai thì trả 400.
- Khi album đã chốt, sang vòng mới hoặc ảnh bị bỏ chọn ở máy khác, khung ghi chú vẫn hiện bản nháp ở dạng chỉ đọc, có **Sao chép** và **Bỏ bản nháp**. Bản nháp không tự chuyển sang vòng mới.

## Thiết kế link quản trị

```
✓ Đã tạo album "Mai & Quang"
1. Lưu link quản trị bí mật   [Sao chép]
   Mất link này là không lấy lại được
2. Gửi link cho khách         [Sao chép]
```

- Áp dụng cho `app/pages/create.vue`. Thứ tự này đúng cả trên điện thoại, desktop và khi dùng bàn phím.
- Trang `/guest/albums/[albumId]` cũng đưa link quản trị lên trước link khách.
- Mỗi link có phản hồi riêng, đặt cạnh nút của nó.
- Khi trình duyệt chặn sao chép, link hiện đầy đủ và được bôi đen để chép tay.
- Giữ tên hai nút sao chép hiện tại và sự kiện `album_shared`, chỉ gửi khi sao chép link khách thành công.

## Kiểm thử

Viết test tái hiện lỗi trước khi sửa.

- **`tests/domain/`:** gõ trong lúc đang lưu, lưu lỗi rồi thử lại, xung đột và hai lựa chọn, xung đột giả do mất phản hồi, đổi vòng, phản hồi về muộn của ảnh cũ.
- **`tests/db/selection-flow.test.ts`:** sai `expectedCycle` thì không ghi, thiếu `expectedCycle` thì vẫn lưu như cũ.
- **`tests/api/`:** `expectedCycle` không hợp lệ trả 400.
- **`tests/e2e/`:** T03 (Back sau 300 ms, chuyển ảnh khi mạng chậm), T04 (hai thiết bị), bỏ tim sau khi gõ, chốt album khi đang gõ, thứ tự link ở 360 px, clipboard bị chặn.
- Sửa test trong `analytics.spec.ts` đang chờ câu "Đã tải bản mới" khi xung đột.
- Chạy `npm run typecheck`, `npm test`, `npm run build` và E2E Chromium. Chạy riêng các ca Back và rời trang trên WebKit. iPhone và Android thật cần kiểm tra tay.

## Phát hành và hoàn tác

Không có thay đổi dữ liệu nên có thể quay về bản trước ngay. Ghi chú và link quản trị nên là hai PR riêng.

## Để người triển khai quyết định

Tên hàm và kiểu dữ liệu, cách ghi lịch sử trình duyệt cùng Vue Router, bố cục chi tiết của khung ghi chú theo component `ui/` có sẵn.
