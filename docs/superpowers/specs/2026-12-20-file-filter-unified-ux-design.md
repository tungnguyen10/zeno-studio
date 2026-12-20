# Bộ lọc file: một luồng chung, tự nhận mọi đuôi RAW, ít thao tác hơn

Ngày: 2026-12-20 · Quy mô: dự án nhỏ · Phần nhận diện RAW (mục 1) đã được duyệt trước đó

## Bối cảnh và mục đích

Bộ lọc đang có ở hai nơi, cả hai đều được dùng thường xuyên:

- **Bộ lọc trong album:** `app/pages/studio/albums/[albumId]/filter.vue` và `app/pages/guest/albums/[albumId]/filter.vue`. Cả hai render `app/components/album/AlbumLocalFilter.vue` và dùng `app/composables/useLocalPhotoFilter.ts`. Danh sách ảnh lấy từ bản chọn đã chốt của album (manifest).
- **Công cụ độc lập:** `app/pages/tools/file-filter.vue`. Người dùng dán danh sách tên. Trang này dùng bộ code riêng: `matchLocalFiles`, `shared/domain/file-report.ts`, `shared/domain/file-copy.ts`, kèm logic chọn đích và copy riêng.

Người dùng muốn:

1. Khi lọc từ danh sách JPG, bộ lọc **tự tìm đúng file RAW cùng tên, bất kể đuôi gì**.
2. **Dễ hiểu hơn và ít thao tác hơn** ở cả hai nơi.

## Mục tiêu

- **Một luồng duy nhất** cho cả hai nơi. Chỉ khác ở nguồn danh sách tên: manifest của album, hoặc tên do người dùng dán vào.
- **Ít lần bấm nhất.** Trường hợp suôn sẻ (không thiếu, không trùng): lần thứ hai trở đi chỉ còn "Dùng lại thư mục", rồi "Copy".
- **Trùng tên:** xử lý cả loạt bằng một lựa chọn, không phải chọn từng ảnh.
- Mọi đuôi RAW đều được nhận, có cảnh báo khi gặp đuôi lạ.

## Không làm

- Không đổi API server, migration hay quyền truy cập. Server vẫn chỉ nhận các con số đếm qua `reportMatch`.
- Không đổi cách so khớp theo tên: bỏ đuôi, chuẩn hoá NFC, không phân biệt hoa thường.
- Không thêm dependency. IndexedDB dùng API gốc của trình duyệt.
- Không hỗ trợ trình duyệt không có File System Access. Giữ nguyên phần dự phòng: tải TXT và CSV.

## Tránh tuyệt đối

- **Không tự copy** khi người dùng chưa bấm Copy.
- **Không gửi tên file hay đường dẫn lên server** hoặc vào analytics.
- **Không copy nhầm file không phải ảnh** chỉ vì trùng tên: video, sidecar, file hệ thống, file thực thi.
- **Không mất kết quả cũ một cách âm thầm.** Nếu thư mục đã nhớ không còn dùng được, phải báo rõ rồi quay về nút chọn thư mục.

## Các cách đã cân nhắc

- **A. Sửa riêng từng trang:** nhanh lúc đầu, nhưng hai bộ code lệch dần, mỗi cải tiến phải làm hai lần, và người dùng phải học hai cách dùng.
- **B. Gộp về một luồng chung rồi tối ưu: đã chọn.** Trang `/tools` dùng chung composable và component với album. Đánh đổi mà người dùng đã chấp nhận: báo cáo CSV của `/tools` đổi sang định dạng album (`SELECTION_REPORT.csv`).
- **C. Viết lại thành wizard một màn hình:** phải làm lại toàn bộ giao diện và test. Phần lớn thao tác thừa đã được B xử lý, nên rủi ro này không đáng.

## Thiết kế

### 1. Nhận diện RAW (phần đã duyệt)

Thay đổi nằm trong `shared/domain/file-matching.ts`.

- **`KNOWN_RAW`** là danh sách đuôi RAW đã biết:
  - 9 đuôi hiện có: `cr2 cr3 nef arw raf dng orf rw2 pef`;
  - thêm: `raw rwl srw nrw crw 3fr fff iiq eip x3f erf kdc dcr mrw mos mef sr2 srf ari gpr cap bay rwz mdc`.
- **`NOT_RAW`** là các đuôi không bao giờ được coi là RAW:
  - ảnh thường: `jpg jpeg png gif webp heic heif hif avif tif tiff psd psb bmp`;
  - âm thanh và file phụ của máy: `wav mp3 m4a aae`;
  - video: `mov mp4 m4v avi mts m2ts mxf lrv 3gp`;
  - file sidecar của phần mềm chỉnh ảnh: `xmp thm pp3 dop cos acr on1 lrf`;
  - tài liệu, nén, tạm: `txt csv pdf json xml html md log ini db zip rar 7z bak tmp dat`;
  - file thực thi: `exe bat cmd com scr msi dmg app sh ps1 vbs js lnk`;
  - ngoài ra: file không có đuôi, file có tên bắt đầu bằng `.` hoặc `._`, `Thumbs.db` và `desktop.ini`.
- **Chế độ `raw`** nhận file có đuôi trong `KNOWN_RAW`, hoặc đuôi không nằm trong `NOT_RAW`. File thuộc trường hợp sau được gắn `unknownExtension: true`.
- **Chế độ `all`** nhận JPEG, cộng với mọi file mà chế độ `raw` nhận.
- **Chế độ `custom`** nhận đúng các đuôi người dùng gõ, trừ nhóm file thực thi.
- **Kiểu dữ liệu:** các mục `matched` và `ambiguous` có thêm trường `unknownExtension?: boolean`.

### 2. Gộp luồng

**Component chung.** `AlbumLocalFilter.vue` được tổng quát thành component chung, gọi tạm là `LocalPhotoFilter.vue` (tên do người làm quyết). Component có prop `mode: 'album' | 'standalone'`.

- **Khi `mode` là `album`:** giữ nguyên hành vi hiện tại. Manifest từ server, `reportMatch`, sự kiện analytics `context: 'album'`. Ghi `RETOUCH_NOTES.csv` và `SELECTION_REPORT.csv`.
- **Khi `mode` là `standalone`:**
  - Bước đầu là ô dán tên, giữ cách tách hiện tại theo xuống dòng, tab, dấu phẩy, chấm phẩy, và bỏ tên lặp.
  - Danh sách tên được đổi thành manifest tổng hợp, mỗi mục có dạng `{ photoId: String(index), originalFilename, notes: [] }`.
  - Không có `reportMatch`; analytics dùng `context: 'standalone'`.
  - Chỉ ghi và tải `SELECTION_REPORT.csv`, không có `RETOUCH_NOTES.csv`, vì ở chế độ này không có ghi chú.
- **Composable nhận manifest dạng reactive** (ref hoặc getter), để sửa danh sách tên thì so khớp lại ngay.

**Dọn code cũ.** `app/pages/tools/file-filter.vue` chỉ còn render header, footer, SEO và component chung. Các module chỉ trang cũ dùng thì xoá cùng test của chúng: `shared/domain/file-report.ts`, `shared/domain/file-copy.ts`, và phần dùng `matchLocalFiles` nếu không còn nơi nào gọi. Đoạn đọc `sessionStorage['zeno-filter-filenames']` với `?from=results` là code chết, vì không còn nơi nào ghi vào: xoá.

### 3. Tách "quét ổ đĩa" khỏi "so khớp"

- **Chỉ đọc lại ổ đĩa (scan) khi** chọn hoặc thả thư mục nguồn mới, hoặc bấm "Quét lại". Nút "Quét lại" đổi thành nút phụ nhỏ cạnh tên thư mục.
- **Chỉ so khớp lại tức thì, không quét lại, khi đổi:** danh sách tên, loại file, cách so khớp, đuôi tùy chỉnh, sidecar, giữ cấu trúc thư mục. Lựa chọn cho ảnh trùng tên được giữ lại nếu file đã chọn vẫn còn trong danh sách ứng viên.
- **Đổi thư mục đích:** không so khớp lại. Chỉ kiểm tra lại các file đã có ở đích (`inspectExisting`).
- **Tự so khớp:** khi đã có đủ danh sách tên và thư mục, so khớp chạy ngay. Bỏ hẳn nút "Xem kết quả so khớp" ở `/tools`. Khi đang gõ tên, so khớp chờ người dùng ngừng gõ khoảng 300ms mới chạy.

### 4. Nhớ thư mục nguồn

- **Lưu.** Sau mỗi lần chọn hoặc thả thư mục thành công, `FileSystemDirectoryHandle` được lưu vào IndexedDB (database `zeno-local-filter`). Khoá là `album:<albumId>` cho album, `standalone` cho `/tools`. Chỉ lưu handle; không lưu tên file hay kết quả.
- **Mở lại trang:** nếu có handle đã lưu, nút chính đổi thành **"Dùng lại thư mục ‹tên›"**, kèm link phụ "Chọn thư mục khác".
  - Bấm nút thì gọi `requestPermission({ mode })` ngay trong cú bấm đó. Nếu được cấp quyền thì quét luôn.
  - Nếu bị từ chối, hoặc thư mục không còn (`NotFoundError` hay lỗi tương tự), thì báo "Không mở lại được thư mục ‹tên›, hãy chọn lại", xoá handle đã lưu, rồi hiện nút chọn thư mục như bình thường.
- **Quên thư mục:** có link "Quên thư mục này" để xoá handle, dành cho máy dùng chung.
- **Nguồn chỉ đọc:** handle lưu kèm chế độ đã chọn (`read` hoặc `readwrite`), và lần dùng lại xin đúng chế độ đó.

### 5. Kéo thả thư mục

- **Bước chọn nguồn có vùng thả,** chỉ hiện khi trình duyệt có `DataTransferItem.prototype.getAsFileSystemHandle`. Thả một thư mục thì dùng thư mục đó làm nguồn: xin quyền theo chế độ hiện tại, rồi quét và lưu handle như mục 4.
- **Thả file thay vì thư mục:** báo "Hãy thả cả thư mục chứa ảnh gốc."
- **Trình duyệt không hỗ trợ:** không hiện vùng thả, chỉ giữ nút chọn.

### 6. Trùng tên: xử lý cả loạt

- **Khi có ảnh trùng tên,** phía trên danh sách hiện select **"Ưu tiên thư mục"**. Các lựa chọn là những thư mục cha xuất hiện trong ứng viên trùng tên, sắp theo số ảnh mà thư mục đó giải quyết được, giảm dần, kèm số ảnh, ví dụ "RAW/Ngay1 (28 ảnh)".
- **Chọn một thư mục:** mọi ảnh trùng tên có đúng một ứng viên nằm trong thư mục đó (kể cả thư mục con) được gán luôn. Ảnh còn lại vẫn chọn riêng như hiện nay.
- **"Bỏ qua tất cả ảnh còn lại":** đánh dấu `__skip__` cho mọi ảnh trùng tên chưa được chọn.
- **Logic là một hàm thuần** trong `shared/domain/`, ví dụ `resolveAmbiguousByFolder(ambiguous, folder)`, có unit test riêng.

### 7. Ảnh thiếu, đuôi lạ, và nút Copy

- **Bỏ ô tick "Tiếp tục mà không copy N ảnh thiếu".** Nút chính đổi nhãn theo tình huống:
  - "Copy 120 file";
  - "Copy 120 file · bỏ qua 3 ảnh thiếu".
- **Danh sách ảnh thiếu** vẫn hiện rõ, kèm nút "Copy danh sách" (lấy từ trang `/tools`) ở cả hai chế độ.
- **Khi có file đuôi lạ** (mục 1), hiện `UiNotice` dạng cảnh báo: "Có N file đuôi lạ sẽ được copy như RAW: .xyz (10), .abc (2). Kiểm tra lại nếu không phải ảnh RAW."
  - Mỗi dòng file đuôi lạ trong danh sách có nhãn "đuôi lạ".
  - Có thêm chip lọc "Đuôi lạ".
  - Cảnh báo không chặn việc copy.
- **Những điều vẫn chặn copy:** ảnh trùng tên chưa xử lý, xung đột tên đích, lỗi đường dẫn, và nguồn chỉ đọc mà đích lại nằm trong nguồn. Lý do chặn hiện ngay dưới nút, như hiện nay.
- **Danh sách xem trước:**
  - Nếu có vấn đề (thiếu, trùng tên, đuôi lạ), chip mặc định là **"Cần xem"**, gộp ba nhóm đó. Nếu không có vấn đề thì mặc định "Tất cả". Các chip khác giữ nguyên.
  - Phân trang 50 dòng giữ nguyên.
- **Thanh hành động dính đáy màn hình** khi đang ở bước xem trước: tóm tắt số liệu, nút Copy và lý do bị chặn. Nhờ vậy không phải cuộn xuống tìm nút.
  - Khi đang copy, thanh này hiện tiến độ và nút "Dừng".
  - Khi copy xong, hiện tóm tắt kết quả và nút "Thử lại file lỗi" nếu có.

### 8. Câu chữ và bố cục

- **Thứ tự các bước giống nhau ở cả hai nơi:**
  - (Chỉ ở `/tools`) Dán danh sách tên;
  - Chọn thư mục ảnh gốc;
  - Kiểm tra và Copy.
  Thư mục đích không còn là một bước riêng. Nó là một dòng "Lưu vào: RAW/SELECTED · Đổi", bấm "Đổi" thì mở các lựa chọn hiện có (tự động, đường dẫn con, thư mục khác). Mặc định vẫn là `SELECTED` trong thư mục nguồn.
- **Loại file:** nhãn đổi thành "RAW (mọi đuôi)". Phần "Tùy chọn nâng cao" vẫn gập sẵn. Các giá trị mặc định giữ như hiện nay: RAW, so theo tên gốc, không copy sidecar, không giữ cấu trúc thư mục.
- **Hướng dẫn "Cách dùng"** viết lại theo luồng mới và giữ ngắn gọn. Ở `/tools`, trạng thái mở hoặc gập vẫn nhớ qua `localStorage` như hiện nay.
- **Giữ nguyên:** design token, các primitive `Ui*`, vùng chạm tối thiểu 44px, focus hiển thị rõ, `role="status"` và `role="alert"` hiện có, `translate="no"` cho tên file.

### Test

- **Domain** (`tests/domain/`):
  - Nhận diện RAW, gồm `.raw`, `.RWL`, `.3fr` và đuôi bịa `.zzz` có cờ `unknownExtension`.
  - Loại đúng các file không phải RAW: `.MOV`, `.xmp`, `.tif`, `.txt`, `._IMG.CR3`, `.exe`.
  - Custom nhận `.raw`; file thực thi vẫn bị chặn.
  - `resolveAmbiguousByFolder`.
  - Đổi danh sách tên thành manifest tổng hợp.
  - Các test cũ của `file-matching` giữ nguyên và phải pass.
- **E2E** (`tests/e2e/album-local-filter.spec.ts`, `file-filter.spec.ts`, dùng kiểu mock `showDirectoryPicker` hiện có):
  - Ở `/tools`, tự so khớp khi đã có tên và thư mục, không có nút xem kết quả.
  - Đổi tùy chọn thì không gọi lại `entries()`.
  - Dùng lại thư mục đã nhớ (mock IndexedDB handle và `requestPermission`), và trường hợp bị từ chối thì quay về nút chọn.
  - Ưu tiên thư mục giải quyết được nhiều ảnh trùng tên cùng lúc.
  - Ảnh thiếu không cần ô tick, và nhãn nút đúng.
  - Hiện cảnh báo đuôi lạ.
  - Các test copy, đích và báo cáo hiện có vẫn pass, chỉ sửa selector hoặc câu chữ khi cần.
- **Quy trình cũ vẫn phải xanh:** `npm run typecheck`, `npm test`, và `npm run test:e2e -- --project=chromium`.

### 9. Quyết định bổ sung sau vòng review (quyết định của người viết, có thể sửa)

- **Đuôi bổ sung vào `NOT_RAW`.** Người review chỉ ra các file thường nằm cạnh ảnh mà không phải ảnh RAW. Đã thêm:
  - `hif` (HEIF của Canon);
  - âm thanh: `wav mp3 m4a`, ví dụ ghi âm ghi chú;
  - `aae` (file chỉnh sửa của iPhone);
  - file nén và file tạm: `zip rar 7z bak tmp dat`.
- **Nhiều file cùng tên khác đuôi (người dùng chọn):**
  - Nếu một ảnh có ít nhất một file đuôi trong `KNOWN_RAW`, thì các file đuôi lạ của ảnh đó **không được copy**. Chúng vẫn hiện trong cảnh báo đuôi lạ với nhãn "bỏ qua vì đã có RAW", và trong báo cáo với trạng thái `skipped` và lý do tương ứng.
  - Các đuôi `KNOWN_RAW` của cùng một ảnh vẫn copy hết, ví dụ CR3 + DNG thì copy cả hai.
  - File đuôi lạ chỉ được copy khi ảnh đó không có RAW quen thuộc nào.
  - Số trên nút "Copy N file" chỉ tính các file sẽ thực sự được copy.
  - Logic này nằm trong domain và có unit test.
- **Analytics và `reportMatch`:**
  - Chỉ gửi một lần sau mỗi lần quét ổ đĩa xong, không gửi mỗi lần so khớp lại.
  - Ở `/tools`, nếu lúc quét xong chưa có danh sách tên, thì gửi ở lần so khớp đầu tiên có danh sách sau lần quét đó.
  - `tests/e2e/analytics.spec.ts` kiểm tra đúng một sự kiện cho mỗi lần quét.
- **Đổi danh sách tên hoặc tùy chọn sau khi đã copy:**
  - Vẫn so khớp lại ngay.
  - Phần tóm tắt lần copy trước được giữ lại thành một dòng "Lần copy trước: …", kèm nút tải báo cáo của lần đó, cho đến khi copy lần mới.
  - Nút "Thử lại file lỗi" bị ẩn, vì danh sách cần copy đã thay đổi.
  - Trong lúc đang copy, các ô nhập vẫn bị khoá như hiện nay.

## Để người làm tự quyết

- Tên component và composable sau khi gộp, và cách tách file.
- Câu chữ cụ thể, vị trí và kiểu dáng của thanh dính đáy và vùng thả, trong khuôn khổ token hiện có.
- Cách đóng gói IndexedDB: một module nhỏ trong `app/services/local-filter/`.
- Thời gian chờ chính xác khi gõ tên.
- Thứ tự các đuôi trong cảnh báo đuôi lạ.
