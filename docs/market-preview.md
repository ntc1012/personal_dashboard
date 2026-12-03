# Preview module Thị trường

Nhánh: `feat/market-module`.

Mở `/demo/market` trên Vercel Preview để kiểm thử giao diện và các thao tác mô phỏng. Dữ liệu được ghi rõ DEMO và chỉ lưu trong trình duyệt của bản Preview. Không kết nối nguồn, không đặt lệnh chứng khoán thật và không cần migration để dùng demo.

Demo chỉ mở trên môi trường Vercel Preview. Vercel Production vẫn tắt demo. Các server action cho dữ liệu thật vẫn kiểm tra chủ tài khoản và MFA.

Trang `/market` là chế độ dữ liệu thật: cần đăng nhập, migration `supabase/migrations/20261202073650_market_module.sql`, cấu hình khóa server và nguồn dữ liệu. Migration chưa được áp dụng tự động trong lần tạo Preview này. Chỉ chạy migration mới trên database đã có J.A.R.V.I.S.; không chạy lại toàn bộ các migration cũ.

DNSE đang chờ kích hoạt từ phía nhà cung cấp. Adapter OHLC được chuẩn bị nhưng chưa được kiểm thử với khóa thật. Kiểu giá của nguồn hiện được ghi là chưa xác minh; không dùng làm giá khớp mô phỏng cho đến khi xác minh hoặc nhập nến thô rõ nguồn. Báo cáo tài chính, sự kiện và lịch phiên có đường nhập CSV / nguồn JSON chuẩn hóa riêng; khóa OHLC không tự bổ sung các tập dữ liệu này.

Giới hạn của bản Preview: chưa kiểm thử thao tác toàn luồng bằng trình duyệt tương tác; đã có kiểm thử miền, database cục bộ và render component. Chưa cài Python vnstock vì bước cài đặt phải được người dùng duyệt kế hoạch riêng.
