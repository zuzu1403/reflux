# Reflux

**Trình phát nhạc YouTube Music native trên desktop — xây dựng bằng Tauri v2, Rust, Svelte 5, Tailwind CSS và lõi phát âm thanh `libmpv` (nhẹ, mượt, không Electron, không quảng cáo).**

---

## 1. Giới thiệu

**Reflux** kết nối trực tiếp với API nội bộ của YouTube Music và xử lý phát nhạc thông qua thư viện `libmpv` gốc trên máy tính. Nhờ không nhúng trình duyệt Chromium/Electron hay chạy máy chủ trung gian, ứng dụng giữ được dung lượng gọn nhẹ, tốc độ khởi động nhanh và chất lượng âm thanh sạch, không bị chèn quảng cáo.

---

## 2. Ghi nhận dự án gốc (Upstream Attribution)

**Reflux** được phát triển dựa trên mã nguồn mở **[LiMusic](https://github.com/SimoHypers/limusic)** của tác giả **SimoHypers**, phát hành theo giấy phép **GNU General Public License v3.0 (GPL-3.0)**.

- Toàn bộ thông báo bản quyền gốc của **SimoHypers** và các bên thứ ba được giữ nguyên vẹn trong mã nguồn và tại [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
- Mã nguồn chỉnh sửa và phát triển tiếp của Reflux tiếp tục được phân phối tuân thủ đầy đủ các điều khoản của giấy phép **GPL-3.0**.

---

## 3. Các thay đổi & tính năng nổi bật của Reflux

- **Giao diện Glassmorphism & Bento hiện đại:** Tinh chỉnh xuyên suốt các trang **Trang chủ**, **Thư viện**, **Tìm kiếm**, **Thống kê** và cửa sổ **Cài đặt** với hiệu ứng chuyển động mượt mà (`cubic-bezier(0.22, 1, 0.36, 1)`), hỗ trợ hài hòa cả **Light Mode** và **Dark Mode**.
- **Equalizer 10 dải tần & Vocal Cut thời gian thực:** Tùy chỉnh âm thanh chi tiết qua `libmpv`, chế độ tách lời hát (*Vocal Cut*), điều chỉnh tốc độ – cao độ – phòng vang và hẹn giờ tắt nhạc.
- **Lời bài hát song ngữ & Full Lyrics toàn màn hình:** Hỗ trợ nhiều nguồn lời đồng bộ, bật/tắt song ngữ tinh gọn và trình xem lời toàn màn hình.
- **Thống kê lịch sử nghe nhạc trực quan:** Lưu và thống kê hoàn toàn trên thiết bị người dùng với biểu đồ cột hoạt động, biểu đồ Donut tương tác phân loại kiểu người nghe và lưới nhiệt 24×7 theo từng khung giờ.
- **Tối ưu hiệu năng đa thiết bị:** Vận hành mượt mà từ máy cấu hình thấp (card onboard, RAM hạn chế) với chế độ **Siêu nhẹ** (`data-perf="low"`), tự giảm tải khi thu xuống khay hệ thống và phản hồi điều khiển tức thì.
- **Tự động cập nhật:** Kiểm tra và cập nhật phiên bản mới trực tiếp từ **GitHub Releases**.

---

## 4. Giấy phép GPL-3.0 & Miễn trừ trách nhiệm

### Giấy phép (GPL-3.0)

Dự án này được cấp phép theo **GNU General Public License v3.0 (GPL-3.0)**. Xem toàn văn giấy phép tại tệp [LICENSE](LICENSE) và các ghi nhận thư viện/mô hình bên thứ ba tại [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Bạn được tự do sử dụng, nghiên cứu, sửa đổi và phân phối lại phần mềm với điều kiện mọi phiên bản sửa đổi hoặc phân phối lại phải giữ nguyên thông báo bản quyền, nêu rõ các thay đổi và tiếp tục được phát hành dưới cùng giấy phép **GPL-3.0**.

### Miễn trừ trách nhiệm (Disclaimer)

- Phần mềm được cung cấp **nguyên trạng ("AS IS")**, **không kèm bất kỳ bảo hành nào** (kể cả bảo hành ngầm định về khả năng thương mại hoặc sự phù hợp cho một mục đích cụ thể) theo quy định tại Mục 15 và Mục 16 của giấy phép GPL-3.0.
- Dự án này **không liên kết, không được tài trợ, không được ủy quyền hay xác nhận** bởi YouTube, Google LLC hoặc bất kỳ công ty con/liên kết nào của họ. Mọi nhãn hiệu, tên dịch vụ và quyền sở hữu trí tuệ được đề cập thuộc về chủ sở hữu hợp pháp tương ứng.
