# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Chủ tài khoản dùng J.A.R.V.I.S. như dashboard cá nhân. Khi mở ứng dụng, người dùng cần biết hôm nay có gì, dự án nào cần xử lý và tìm lại được nội dung đã lưu.

## Product Purpose

J.A.R.V.I.S. gom công việc, lịch đã kết nối, tín hiệu dự án và ghi chú cá nhân. Luồng sử dụng chính đi từ xem việc và cảnh báo đầu ngày, ghi nhanh trong ngày, đến chốt những việc đã xong và chọn việc chuyển sang ngày mai.

## Positioning

Trang Hôm nay tập trung vào những việc có thể xử lý, dựa trên dữ liệu cá nhân và nguồn đã kết nối. Hộp thu nhận link hoặc ghi chú trước khi người dùng quyết định phân loại. Khi tra cứu, mục tiêu là mở được đúng ghi chú hoặc nguồn gốc.

## Operating Context

- Trang Hôm nay có việc đến hạn, Cần xem và Chốt ngày. Lịch xuất hiện khi có nguồn Google Calendar đã kết nối.
- Dự án nhận dữ liệu từ GitHub và Vercel. Tốc độ cập nhật phụ thuộc nguồn và trạng thái đồng bộ thực tế.
- Rèn luyện có nhật ký và bộ đếm set bằng camera trong bản kiểm thử. Người dùng có thể thêm và sửa quy tắc bài tập, cũng như sửa buổi tập đã lưu.
- Giao diện dùng tiếng Việt. Ngày và hạn việc được tính theo UTC+7.

## Capabilities and Constraints

- Ưu tiên các phương án dùng được trong gói miễn phí.
- Hộp thu lưu ngay trên thiết bị. Đồng bộ giữa thiết bị còn phụ thuộc việc áp dụng migration Supabase.
- Video camera được xử lý trên thiết bị. Bộ đếm dựa trên mốc chuyển động và độ nhìn thấy của khớp. Người dùng xem lại và sửa kết quả.
- Trợ lý dùng nội dung từ nguồn ngoài để tra cứu. Nội dung nguồn ngoài không được kích hoạt thao tác ghi. Vault và biến môi trường có ranh giới truy cập riêng.
- Kho kỹ năng để lưu, tìm và tải lại SKILL.md là hướng đã thảo luận. Phạm vi triển khai chưa chốt.

## Brand Commitments

Tên sản phẩm là J.A.R.V.I.S. Người dùng muốn màn chào và Hub có cảm hứng từ chuyển động của Persona, với tài sản hình ảnh nguyên bản. Nhạc và video cá nhân do người dùng nạp cục bộ.

## Product Principles

- Tự lấy dữ liệu từ nguồn đã kết nối khi có thể để giảm nhập tay.
- Mỗi phần giúp người dùng quyết định một việc, làm xong một việc hoặc tìm lại thông tin.
- Cho thấy nguồn và độ mới khi trạng thái dữ liệu ảnh hưởng đến quyết định.
- Giữ thao tác hằng ngày nhanh, dễ đọc và có thể sửa khi dữ liệu bị ghi sai.
