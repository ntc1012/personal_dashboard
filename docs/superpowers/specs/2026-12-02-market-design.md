# Module Thị trường — thiết kế triển khai

Nguồn yêu cầu: `D:/Spec module Thị trường – J.A.R.V.I.S (1).pdf`, 18 trang. Người dùng yêu cầu triển khai hoàn thiện, nguồn miễn phí và công bố rõ giới hạn.

## Phương án

Mở rộng ứng dụng Next.js/Supabase hiện có, không dựng một ứng dụng hay dịch vụ Python riêng. Bốn màn hình trong `/market`: Tổng quan, Chi tiết mã, Danh mục mô phỏng, Nhật ký. Backtest và bộ lọc là công cụ trong module. Điều hướng giữ thế giới Persona, trang thao tác dùng nền đặc và chữ dễ đọc theo DESIGN.md.

Không chọn iframe dashboard ngoài vì không kiểm soát được snapshot, sổ giao dịch và quyền riêng tư. Không lấy dữ liệu trực tiếp từ trình duyệt: mọi nguồn đi qua server, lưu phiên bản trong database và dùng lại cache.

## Dữ liệu và ranh giới

- Namespace `market_*`, không trùng `news_items` của tin bảo mật. Giá, lịch phiên, tài chính, sự kiện và tin là dữ liệu dùng chung chỉ server ghi; watchlist, sổ giao dịch, nhật ký, cảnh báo và backtest là dữ liệu riêng của chủ tài khoản. RLS giữ cả kiểm tra owner và MFA của ứng dụng.
- Nến EOD theo ngày Việt Nam; lưu nguồn, phiên bản, thời điểm lấy và loại giá. Không suy diễn giá thô khi nguồn chỉ cung cấp giá điều chỉnh hoặc chưa xác minh.
- Miễn phí không đồng nghĩa có quyền gọi mọi endpoint công khai. Chỉ bật adapter khi xác minh hợp đồng và khả năng truy cập; CSV có kiểm tra định dạng là đường nhập hoạt động độc lập. Dữ liệu giả chỉ ở `/demo/market`.
- Sổ giao dịch bất biến: sửa thêm bút toán thay thế; hoàn tác tạo dấu hủy có phiên bản. Ghi bằng RPC với khóa giao dịch để chặn bán âm, rút quá số dư và đua đồng thời.
- Tiền VND là số nguyên; tính toán bằng BigInt, không dùng số thực cho tiền. Tiền bán và cổ phiếu mua chờ thanh toán theo lịch phiên. Tài sản ròng gồm tiền/cổ phiếu chờ về và quyền phải thu; tài sản khả dụng hiển thị riêng.
- Snapshot backtest đóng băng toàn bộ đầu vào, tham số, phiên bản quy tắc và engine. Tài chính chỉ được dùng sau công bố. Không nhìn trước; tín hiệu đóng cửa khớp đầu phiên sau.
- Hai chế độ backtest tách biệt: giá thô + sự kiện; giá điều chỉnh không áp lại sự kiện. Thiếu dữ liệu/quy tắc chưa đối chiếu được ghi trong kết quả.

## Đồng bộ và vận hành

Job dùng khóa, giới hạn request, retry có hạn, lưu lỗi và giữ dữ liệu tốt gần nhất. Đọc module không kích hoạt API ngoài. Cảnh báo lỗi đồng bộ đi riêng với đánh giá cảnh báo sau đồng bộ thành công; các thông báo có khóa chống trùng và nút đã xem. Cron EOD tách khỏi daily sáng. Supabase Realtime hoặc làm mới sau thao tác dùng cache DB; không nhân bản polling nguồn theo tab.

## Nghiệm thu

Kiểm thử ví dụ tiền/phí/thuế tính tay, T+2 qua ngày nghỉ, cổ tức chờ nhận, idempotency, RLS và MFA, snapshot, chỉ báo, CSV, nguồn lỗi, kiểm tra type và build. Kiểm tra màn rộng/hẹp, bàn phím, trạng thái rỗng/lỗi. Tài liệu chỉ rõ các bước cấu hình nguồn và migration còn cần thực hiện. Không tuyên bố dữ liệu live hoặc đã deploy nếu chưa xác minh được.
