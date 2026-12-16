# 🎤 Hướng Dẫn Sử Dụng Phần Mềm Karaoke Gia Đình

Phần mềm được thiết kế trọn gói 3 trong 1, tối ưu riêng cho **iPad**, **TV / Máy tính**, và **điện thoại** của mọi thành viên trong gia đình.

---

## 1. Cách chạy ngay tại nhà qua Wi-Fi (Miễn phí)

1. Mở thư mục `c:\laragon\www\karaoke`.
2. Nhấp đúp vào file **`start-karaoke.bat`** (hoặc chạy lệnh `npm start` trong Terminal).
3. Màn hình đen hiện ra sẽ báo 2 đường link:
   - **Trên máy tính / TV:** `http://localhost:3000`
   - **Trên iPad / Điện thoại (cùng Wi-Fi):** `http://192.168.x.x:3000`
4. Mở trên trình duyệt rồi bấm nút **📲 Kết nối QR** để lấy mã QR cho mọi người quét bằng Camera của iPad/điện thoại!

> **Lưu ý Windows Firewall (lần đầu):** Nếu iPad không vào được địa chỉ `192.168.x.x:3000`, hãy bấm **Allow access (Cho phép)** khi Windows Defender Firewall hỏi quyền cho Node.js, hoặc mở cổng TCP `3000` trên mạng Private (Wi-Fi gia đình).

---

## 2. Cài như ứng dụng thật trên iPad (Không cần App Store)

1. Mở link Karaoke bằng trình duyệt **Safari** trên iPad.
2. Bấm nút **Chia sẻ** (biểu tượng ô vuông có mũi tên hướng lên ở thanh trên cùng).
3. Chọn **"Thêm vào Màn hình chính"** (*Add to Home Screen*) → Bấm **Thêm**.
4. Từ giờ bạn chỉ cần chạm biểu tượng 🎤 **Karaoke Nhà** ngoài màn hình chính iPad để hát toàn màn hình!

---

## 3. Ba chế độ hát linh hoạt

- **🎤 Hát trên iPad:** Vừa phát video Karaoke vừa tìm kiếm, chọn bài, xem danh sách chờ ngay trên iPad (hoặc chiếu lên TV qua AirPlay / cáp HDMI).
- **📺 Màn hình TV:** Mở trên máy tính nối TV hoặc trình duyệt Smart TV — hiển thị toàn màn hình đẹp như phòng Karaoke, hiện sẵn mã QR góc màn hình và hiệu ứng cổ vũ (vỗ tay, thả tim, pháo hoa).
- **📱 Điều khiển TV:** Dùng iPad/điện thoại quét mã QR để tìm bài, chọn bài, ưu tiên bài lên đầu, qua bài, chỉnh âm lượng TV và bấm nút cổ vũ từ xa.

---

## 4. Thêm nhạc Karaoke Offline (Hát không cần mạng)

- Cách 1: Copy file `.mp4`, `.webm`, `.mkv`, `.mp3` vào thư mục `c:\laragon\www\karaoke\media\`.
- Cách 2: Mở ứng dụng → Chọn tab **💾 Nhạc Offline** → Bấm **⬆️ Tải bài hát lên** từ máy tính hoặc iPad.

---

## 5. Đưa lên mạng Online (Mang iPad đi đâu cũng hát được)

Dự án đã đóng gói sẵn `render.yaml` và `Dockerfile`. Cách nhanh nhất (miễn phí):
1. Đẩy thư mục dự án lên một kho **GitHub** (công khai hoặc riêng tư).
2. Vào [render.com](https://render.com) → Đăng nhập bằng GitHub → Chọn **New + → Blueprint** (hoặc **Web Service**) → Chọn kho dự án vừa tạo → Bấm **Deploy**.
3. Chờ ~2 phút bạn sẽ có đường link dạng `https://karaoke-gia-dinh.onrender.com` để mở trên iPad ở bất kỳ đâu!
4. Khi hát online, bấm **📲 Kết nối QR** → Đổi mã phòng `HOME` thành mã riêng của nhà bạn (VD: `NHATUI`) để không bị trùng phòng với người khác.
