# Tìm kiếm và nội dung cho studio Việt – Nhật

Ngày: 25/12/2026. Trạng thái: chủ dự án đã duyệt, kèm hai quyết định cùng ngày: bản Nhật mở cùng lúc, không chờ người ngoài duyệt; tạo album từ Drive đã chạy trên production.

Bản này thay Phase 1, 3 và 4 của [Master Plan V2](../../search-ai-visibility/master-plan-v2.md) về thứ tự, danh sách trang và ngôn ngữ. Các ràng buộc về riêng tư và trung thực trong kế hoạch đó vẫn giữ.

## Mục đích

Studio ảnh ở Việt Nam và Nhật mất nhiều thời gian vì khách chọn ảnh chậm: khách tả ảnh qua tin nhắn, studio đoán từng tấm. Khi họ tìm cách giải quyết chuyện này trên Google hoặc hỏi công cụ AI, họ cần gặp được một trang của Zeno trả lời đúng việc đang vướng và cho làm thử ngay.

Hiện site có 4 trang công khai, nên studio chưa biết tên Zeno gần như không có đường vào.

## Mục tiêu

- Mỗi nhu cầu chính của studio có một trang riêng, bằng tiếng Việt, Nhật và Anh.
- Google và công cụ AI đọc được đủ nội dung từ HTML server trả về, biết đúng ngôn ngữ và quan hệ giữa các bản.
- Người đọc đi từ trang nội dung tới tạo album hoặc lọc file bằng một lần bấm.
- Trang album của khách không tải thêm dữ liệu vì có các trang mới.

## Không làm

- CMS, trang quản trị bài viết, thêm dependency hay migration.
- Đổi ngôn ngữ mặc định: `/` vẫn là tiếng Anh.
- Trang riêng cho từng từ khóa gần giống nhau.
- Sự kiện GA4 mới. Chỉ bổ sung đường dẫn trang vào danh sách được phép.
- Dựng lại trang chủ hoặc viết trang giới thiệu riêng cho không gian studio.
- Thay đổi quyền truy cập hay `robots.txt` của trang riêng tư.

## Thế nào là hỏng dù vẫn chạy

- Trang nói Zeno làm được điều mà sản phẩm chưa làm được.
- Tiếng Nhật đọc như máy dịch.
- Có đánh giá, số liệu, tên khách hoặc so sánh không có căn cứ.
- Lộ token, tên file thật, ảnh khách thật trong nội dung hay ảnh chụp màn hình.

## Các cách đã cân nhắc

| Cách | Được | Mất |
| --- | --- | --- |
| A. Chỉ sửa kỹ thuật | Nhanh, ít rủi ro | Không có thêm đường vào cho người chưa biết Zeno |
| B. A + trang theo nhu cầu | Xử lý đúng chỗ thiếu, vừa sức | Ít câu hỏi được trả lời hơn C |
| **C. B + 5 bài hướng dẫn (đã chọn)** | Phủ nhiều câu hỏi nhất | Phải viết, duyệt và cập nhật nhiều bằng ba ngôn ngữ |

Chủ dự án chọn C. Vì C lớn, công việc chia ba đợt; mỗi đợt phát hành được riêng.

## Danh sách trang

Đường dẫn dùng chung cho mọi ngôn ngữ, bản Việt và Nhật thêm `/vi`, `/ja` như hiện nay.

| Đường dẫn | Người đọc đang cần | Nút chính |
| --- | --- | --- |
| `/features/photo-selection` | Cho khách chọn ảnh online thay vì tả qua tin nhắn | Tạo album |
| `/features/google-drive-gallery` | Ảnh đã ở Google Drive, muốn khách xem và chọn luôn | Tạo album |
| `/tools/file-filter` (đã có, viết thêm) | Có danh sách tên ảnh, cần lấy đúng file RAW/JPEG | Dùng công cụ ngay trên trang |
| `/guides` | Xem tất cả bài hướng dẫn | Mở bài |
| `/guides/share-google-drive-folder` | Chia sẻ thư mục Drive đúng cách và sửa lỗi không mở được | Tạo album |
| `/guides/ask-clients-to-pick-photos` | Nhờ khách chọn ảnh thế nào để nhanh xong: số lượng, hạn, tin nhắn mẫu, cách ghi chú | Tạo album |
| `/guides/find-raw-files-by-name` | Từ tên JPG tìm RAW: tên trùng, file thiếu, đổi tên | Mở công cụ lọc file |
| `/guides/finalize-photo-selection` | Rà và chốt danh sách, xử lý khi khách đổi ý, mở vòng chọn mới | Tạo album |
| `/guides/google-drive-vs-selection-album` | Khi nào chỉ cần gửi thư mục Drive, khi nào cần album chọn ảnh | Tạo album |

Để hai trang không giành nhau cùng một nhu cầu: trang `features` nói Zeno làm được gì và giới hạn ra sao; trang `guides` hướng dẫn làm xong một việc. Bài so sánh chỉ nói về việc dùng thư mục Drive trực tiếp, không nêu tên sản phẩm khác.

## Bố cục

Trang tính năng:

```
Tiêu đề: việc studio cần làm
Trả lời thẳng trong 2–3 câu            [Tạo album]
Ảnh chụp màn hình thật
Các bước
Giới hạn cần biết
Câu hỏi thường gặp
Bài liên quan
[Tạo album]
```

Bài hướng dẫn:

```
Hướng dẫn › Tên bài
Tiêu đề
Zeno Corp · Cập nhật ngày …
Trả lời ngắn trong 2–3 câu
Cần chuẩn bị
Bước 1, 2, 3… kèm ảnh khi cần
Lỗi hay gặp và cách sửa
Bài liên quan · [nút chính]
```

`/tools/file-filter` giữ nguyên công cụ ở trên cùng. Phần viết thêm nằm bên dưới: cách khớp tên, trình duyệt hỗ trợ, giới hạn, câu hỏi thường gặp. Phần này không được bị thanh nút copy cố định che mất.

Các trang dùng lại header, footer, token màu và component đang có, thiết kế cho điện thoại trước. Footer thêm link tới hai trang tính năng và `/guides`. Header giữ nguyên.

## Nội dung

- Viết theo từng thị trường, không dịch sát chữ. Bản Việt nhắc Zalo, bản Nhật nhắc LINE khi nói về gửi tin.
- Đoạn đầu trả lời được câu hỏi ngay cả khi bị trích riêng: nêu rõ Zeno Studio là gì và làm gì.
- Mọi khẳng định về sản phẩm phải đối chiếu với code hoặc thử thật. Các điểm bắt buộc nói rõ khi liên quan:
  - Thư mục Drive phải bật chia sẻ bằng liên kết; ai có link thư mục cũng xem được ảnh.
  - Ảnh trong thư mục con không được lấy. Mỗi album tối đa 10.000 ảnh.
  - Album có hạn 15 hoặc 30 ngày.
  - Mọi người mở cùng link dùng chung một danh sách chọn.
  - Link quản trị của album tạo nhanh bị mất thì không lấy lại được.
  - Quét và copy file cần Chrome hoặc Edge trên máy tính; file không được tải lên máy chủ.
- Giao diện Google Drive được nhắc tới phải kiểm lại tại thời điểm viết, bằng đúng ngôn ngữ của bản đó.
- Ảnh chụp màn hình lấy từ giao diện thật với ảnh demo đã có quyền dùng, mỗi ngôn ngữ một bộ, có alt, chú thích và kích thước cố định.
- Chưa có dữ liệu lượng tìm kiếm. Cách gọi trong tiêu đề tiếng Việt và Nhật chọn theo cách nói tự nhiên, rồi sửa khi Search Console có số liệu.

### Tiếng Nhật và việc mở trang

Ba ngôn ngữ mở cùng lúc; trang chưa đủ cả ba bản thì chưa phát hành. Trang chưa phát hành trả 404 và không xuất hiện trong sitemap, `hreflang`, `llms.txt` hay link nào.

Agent viết bản Nhật ở mức chuyên nghiệp, theo quyết định của chủ dự án:

- Viết thẳng bằng tiếng Nhật từ ý của trang, không dịch từng câu từ bản Việt hay Anh.
- Dùng một bảng thuật ngữ chung, khớp với chữ đang có trong `i18n/locales/ja`; tên nút phải đúng như trên giao diện.
- Giọng lịch sự です・ます, theo cách nói của studio ảnh Nhật.
- Soát lại một lượt riêng sau khi viết: nghĩa, thuật ngữ, độ tự nhiên và mọi khẳng định về sản phẩm.
- Ghi trong tài liệu tiến độ rằng bản Nhật chưa có người bản xứ đọc.

Khi `NUXT_PUBLIC_LOCALES` chỉ bật `vi`, các trang mới nằm ở đường dẫn không tiền tố như những trang hiện nay.

## Kỹ thuật

- `shared/site.ts` tiếp tục là danh sách trang duy nhất. Từ đó suy ra đường dẫn có ngôn ngữ, sitemap, `hreflang`, `llms.txt`, link liên quan và đường dẫn GA4. Đường dẫn không có trong danh sách trả 404.
- **Nội dung trang mới không nằm trong từ điển chung.** Từ điển hiện đi kèm mọi trang, kể cả album của khách. Nội dung đặt ở nơi riêng theo ngôn ngữ và trang, chỉ tải đúng bài đang mở. Phần viết thêm của trang lọc file cũng theo cách này.
- Nội dung là dữ liệu có cấu trúc trong repo, không có HTML tự do và không cần thư viện Markdown.
- Đổi ngôn ngữ trên trang mới phải đổi cả nội dung lẫn thẻ meta cùng lúc.
- Tiêu đề và mô tả riêng cho từng trang và ngôn ngữ. Tiêu đề trang chủ bản Việt và Nhật đưa việc studio cần làm lên trước tên Zeno.

Dữ liệu có cấu trúc, chỉ mô tả điều đang hiện trên trang:

| Trang | Loại |
| --- | --- |
| Trang chủ | Giữ như hiện nay |
| `/tools/file-filter` | `WebApplication` |
| `/features/*`, `/guides` | `BreadcrumbList` |
| `/guides/*` | `Article` (tác giả là tổ chức Zeno Corp, ngày đăng, ngày cập nhật) và `BreadcrumbList` |

Không hứa Google sẽ hiện kết quả dạng đặc biệt. `/create` là biểu mẫu, không cần thêm loại nào.

`llms.txt` liệt kê trang đã phát hành theo từng ngôn ngữ đang bật, gồm các bài hướng dẫn. Đây là phần bổ trợ; phần chính cho AI vẫn là nội dung rõ ràng trong HTML.

Sitemap thêm `lastmod` cho trang có ngày cập nhật thật. `/studio` bỏ khỏi sitemap vì là màn đăng nhập, nhưng vẫn cho index để người tìm tên Zeno mở được và vẫn có trong `llms.txt`.

## Ba đợt

| Đợt | Phạm vi | Xong khi |
| --- | --- | --- |
| 1. Nền | Danh sách trang có trạng thái phát hành, cách tải nội dung riêng, sitemap, `llms.txt`, dữ liệu có cấu trúc của trang lọc file, tiêu đề trang chủ | Trang hiện tại không đổi hành vi ngoài các điểm trên |
| 2. Trang theo nhu cầu | Hai trang tính năng, phần viết thêm của trang lọc file, link footer | Cả ba ngôn ngữ mở được, bản Nhật đã qua lượt soát riêng |
| 3. Hướng dẫn | `/guides` và 5 bài | Như đợt 2; mọi bước trong bài đã được làm thử |

## Kiểm tra

- Domain: đường dẫn không trùng, link liên quan trỏ tới trang có thật, trang đã phát hành có đủ nội dung ở cả ba ngôn ngữ và có ngày.
- Trình duyệt: HTML từ server có đúng một `h1`, canonical, `hreflang`, meta và dữ liệu có cấu trúc; trang chưa phát hành trả 404; đổi ngôn ngữ và quay lại hoạt động; bố cục ở 320, 390, 768 và 1440px.
- Dung lượng: dữ liệu của trang `/album/*` không chứa nội dung trang mới.
- Chạy lại typecheck, Vitest, build, E2E Chromium, E2E đa ngôn ngữ và analytics.

## Điều kiện trước khi đưa lên production

1. Kiểm nội dung [chính sách bảo mật](https://www.zenocorp.vn/privacy); tài liệu trong repo ghi trang này còn nội dung giữ chỗ.
2. Bản Nhật đã qua lượt soát riêng.

## Việc của chủ dự án

Xác minh `studio.zenocorp.vn` trong Google Search Console và Bing Webmaster Tools, gửi sitemap. Đây là bước cần quyền tên miền và tài khoản.

## Đo kết quả

Ghi lại số liệu Search Console trước đợt 2. Xem lại sau 28 và 90 ngày: lượt hiển thị và lượt bấm từ cụm tìm kiếm không có chữ “Zeno”, tách theo `/vi` và `/ja`; lượt vào trang mới rồi sang `/create`. Dựa vào đó để sửa tiêu đề hoặc chọn bài tiếp theo. Không đặt cam kết về thứ hạng hay việc AI nhắc tới Zeno.

## Để người làm quyết định

Tên file và cấu trúc dữ liệu nội dung, cách tải nội dung theo trang, cách chia component, câu chữ cuối cùng trong khuôn khổ trên, và cách chụp ảnh màn hình.
