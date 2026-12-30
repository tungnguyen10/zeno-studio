# Sửa album đang nhận lựa chọn

Studio cần đổi hạn và số ảnh được chọn sau khi gửi link mà vẫn giữ nguyên lựa chọn, ghi chú, phiên bản đã chốt và link khách.

## Phương án

Người dùng chọn A. Chặn lưu khi trần mới thấp hơn số ảnh đã chọn để khách không phải bỏ ảnh. Phương án B cho phép lưu ngay nhưng buộc khách bỏ bớt ảnh mới chốt được.

## Thiết kế đề xuất

Dùng chung hộp thoại Edit album từ danh sách và trang chi tiết studio. Với album PUBLISHED còn hạn, điền sẵn tên, ngày hết hạn và giới hạn hiện tại. Hiện số ảnh đã chọn. Giữ năm chế độ giới hạn. Áp dụng A cho tối đa, chính xác và cận trên của khoảng. Tối thiểu và không giới hạn không có trần.

Cho chọn ngày cụ thể từ hôm nay, hết hạn vào cuối ngày theo giờ Việt Nam. Nếu không sửa ngày, giữ nguyên thời điểm hết hạn. Giữ cách tính 15/30 ngày cho bản nháp và hành vi hiện tại cho các trạng thái khác. Trang quản trị tạo nhanh nằm ngoài phạm vi.

## Lưu và kiểm thử

PATCH hiện tại kiểm tra quyền album.settings và trạng thái trong giao dịch. Đồng bộ thao tác sửa với thao tác chọn ảnh trên cùng danh sách chung của vòng đang mở. Đọc lại số ảnh sau khi khóa và kiểm tra giới hạn mới nhất khi khách chọn. Nếu trần quá thấp, trả lỗi 409 kèm số ảnh hiện tại, giữ form mở và không lưu bất kỳ trường nào. Cập nhật dữ liệu studio sau khi lưu và đảm bảo khách đang mở album nhận giới hạn mới.

Kiểm thử giảm dưới, bằng và trên số đã chọn, tăng trần, đổi chế độ, chọn đồng thời, sửa riêng tên, đổi hạn, quyền và trạng thái. Kiểm tra hai điểm mở hộp thoại, thông báo lỗi và bản dịch vi/en/ja.
