---
name: "J.A.R.V.I.S."
description: "Bảng điều khiển cá nhân lấy cảm hứng Persona."
colors:
  dark-canvas: "#0a1424"
  dark-panel: "#101e31"
  dark-control: "#122236"
  dark-ink: "#ebf2fc"
  dark-muted: "#96a8c0"
  dark-line: "#223249"
  dark-accent: "#76e6ed"
  dark-accent-ink: "#08252c"
  light-canvas: "#f2f6fb"
  light-panel: "#ffffff"
  light-control: "#f3f7fc"
  light-ink: "#142c49"
  light-muted: "#526782"
  light-line: "#dce5ef"
  light-accent: "#087b86"
  hub-night-accent: "#81e7fa"
  hub-night-paper: "#effaff"
  hub-night-ink: "#082333"
  hub-night-mark: "#ff527d"
  hub-sunset-accent: "#ffc181"
  hub-sunset-paper: "#fff1dc"
  hub-sunset-ink: "#452027"
  hub-sunset-mark: "#dc7650"
  form-field: "#0a1729"
typography:
  display:
    fontFamily: "Barlow Condensed, sans-serif"
    fontWeight: 600
    fontSize: "clamp(2.5rem, 4.5vw, 4.5rem)"
    lineHeight: 1
    letterSpacing: "0.015em"
  body:
    fontFamily: "Be Vietnam Pro, Segoe UI, sans-serif"
    fontWeight: 400
  label:
    fontFamily: "JetBrains Mono, monospace"
    fontWeight: 400
rounded:
  tag: "4px"
  control: "5px"
  panel: "8px"
  dialog: "10px"
spacing:
  inline-gap: "8px"
  form-gap: "18px"
  grid-gap: "22px"
  dialog-inset: "25px"
components:
  button-primary:
    backgroundColor: "{colors.dark-accent}"
    textColor: "{colors.dark-accent-ink}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  button-secondary:
    backgroundColor: "{colors.dark-control}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.control}"
    padding: "10px 16px"
  field:
    backgroundColor: "{colors.form-field}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.control}"
    padding: "11px 12px"
  panel:
    backgroundColor: "{colors.dark-panel}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.panel}"
  dialog:
    backgroundColor: "{colors.dark-panel}"
    textColor: "{colors.dark-ink}"
    rounded: "{rounded.dialog}"
  hub-selection-night:
    backgroundColor: "{colors.hub-night-paper}"
    textColor: "{colors.hub-night-ink}"
  hub-selection-sunset:
    backgroundColor: "{colors.hub-sunset-paper}"
    textColor: "{colors.hub-sunset-ink}"
---

# Design System: J.A.R.V.I.S.

## Overview

**Creative North Star: "Bảng điều khiển cá nhân lấy cảm hứng Persona"**

Hub có chất điện ảnh nhờ nền chuyển sắc, bố cục nghiêng và tiêu đề lớn. Các màn hình thao tác dùng thẻ đặc, hàng dữ liệu và điều khiển rõ ràng. Nút chọn và thẻ giữ điểm nhấn kiểu menu game qua kiểu chữ, viền hoặc vạch màu.

**Key Characteristics:**

- Điện ảnh ở Hub, rõ ràng khi thao tác.
- Xanh đêm và Hoàng hôn là hai sắc của Hub.
- Phân lớp nhẹ, bóng rõ ở hộp thoại.

## Colors

- **Primary.** Xanh cyan dành cho thao tác chính, liên kết và trạng thái đang chọn trên nền tối. Chế độ sáng dùng xanh đậm với chữ trắng trên nút chính.
- **Neutral.** Nền ứng dụng, nền thẻ, nền điều khiển, chữ chính, chữ phụ và đường phân cách có vai trò riêng trong mỗi chế độ. Màu theo buổi hiện có thể ghi đè một số giá trị nền, chữ và accent.
- **Hub.** Xanh đêm dùng điểm nhấn xanh băng và vạch hồng. Hoàng hôn dùng điểm nhấn cam ấm. Mục đang chọn dùng một mảng sáng với chữ đậm màu.
- **Trạng thái.** Nhãn ưu tiên dùng cam, tím hoặc xanh dịu và luôn có chữ đi kèm.

## Typography

Barlow Condensed dùng cho tiêu đề và mục Hub lớn. Be Vietnam Pro dùng cho nội dung và điều khiển, với Segoe UI dự phòng. JetBrains Mono dùng cho chỉ số, nhãn ngắn và gợi ý phím ở Hub. Các màn hình thao tác giữ chữ thường cho nội dung dài và dùng chữ hoa ở tiêu đề Persona.

## Layout

Màn chào đặt tiêu đề và thao tác lệch trái trên nền toàn màn hình. Hai nút đứng cạnh nhau ở khung rộng và xếp dọc ở khung hẹp.

Hub đặt menu và thẻ xem trước cạnh nhau trên màn hình rộng. Dưới 700px, hai khối xếp dọc và giảm độ nghiêng. Không gian thao tác dùng thanh điều hướng bên và vùng nội dung có chiều rộng giới hạn. Hôm nay dùng hai cột khi có lịch và đủ chỗ, chuyển thành một cột trên màn hình hẹp. Hộp thu xuất hiện cạnh dưới, với kích thước phù hợp màn hình nhỏ.

## Elevation & Depth

Các thẻ thường phân lớp bằng nền và viền. Hộp thoại dùng bóng lớn, lớp nền tối làm mờ và bề mặt đặc để tách nội dung cần thao tác. Hub tạo chiều sâu bằng nền chuyển sắc, các mảng chéo và lớp chữ lớn. Phản hồi hover dùng nhịp ngắn, chuyển cảnh dùng nhịp dài hơn và có hỗ trợ chế độ giảm chuyển động.

## Shapes

Điều khiển có góc bo nhẹ. Thẻ và hộp thoại bo rộng hơn. Dáng cắt chéo và bố cục nghiêng nhận diện Hub, còn các hàng dữ liệu dùng cạnh thẳng để dễ đọc.

## Components

- **Nút.** Nút chính lấy màu accent, nút phụ lấy nền điều khiển và viền. Hover làm sáng nút chính hoặc đổi nền nút phụ. Giữ vòng focus khi dùng bàn phím.
- **Ô nhập.** Form xếp nhãn trên ô. Hộp thoại hiện dùng nền ô tối và chữ sáng.
- **Điều hướng.** Hub làm nổi mục chọn bằng chữ lớn và mảng nền xiên. Trong module, sidebar và bộ lọc dùng nền hoặc màu chữ để biểu thị mục chọn.
- **Nhãn trạng thái.** Giữ nhãn ngắn, có chữ và màu phụ trợ. Hàng công việc giữ tên, dự án và hạn ở vị trí ổn định.
- **Thẻ và hộp thoại.** Thẻ dữ liệu dùng nền đặc và viền. Hộp thoại tập trung vào một thao tác, có nút đóng và nền mờ phía sau.

## Do's and Don'ts

- Do giữ các mảng chéo, tiêu đề cô đọng và chuyển động chọn mục ở Hub.
- Do dùng nền đặc và phân cấp chữ nhất quán cho nội dung cần đọc hoặc nhập.
- Do ghi rõ trạng thái bằng chữ và giữ dấu focus nhìn thấy được.
- Don't đặt văn bản nhỏ trực tiếp trên vùng gradient nhiều biến thiên.
- Don't đưa chuyển cảnh dài vào thao tác lặp lại như đánh dấu xong, đổi bộ lọc hay sửa số lần tập.
