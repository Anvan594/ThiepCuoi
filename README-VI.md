# Website thiệp cưới online + PostgreSQL + trang quản trị

## Chức năng
- Website thiệp cưới dùng giao diện HTML hiện tại.
- Lời chúc và xác nhận tham dự được lưu trên PostgreSQL, dùng chung cho mọi thiết bị.
- Trang quản trị tại `/admin`, đăng nhập bằng `ADMIN_USER` và `ADMIN_PASSWORD`.
- Tạo thiệp riêng theo tên khách mời. Hệ thống sinh link dạng `https://ten-mien/?to=TOKEN`.
- Khi mở link riêng, tên khách được tự điền vào ô “Tên của bạn” ở phần xác nhận tham dự và lời chúc.
- Quản trị xem danh sách link, RSVP, lời chúc; sao chép link và xóa dữ liệu.

## Chạy thử trên máy Windows
Cần Node.js 20+ và một PostgreSQL đang chạy.

1. Giải nén thư mục.
2. Mở CMD tại thư mục dự án.
3. Chạy `npm install`.
4. Sao chép `.env.example` thành `.env`, sửa `DATABASE_URL`, `ADMIN_PASSWORD`, `SESSION_SECRET`.
5. Chạy `npm start`.
6. Mở `http://localhost:3000` và trang quản trị `http://localhost:3000/admin`.

## Đưa lên Internet
Cần một dịch vụ chạy Node.js và một PostgreSQL có kết nối từ dịch vụ web. Có thể triển khai trên Render hoặc Railway:
1. Đưa toàn bộ thư mục này lên GitHub.
2. Tạo PostgreSQL database, lấy connection string.
3. Tạo Web Service từ repository, lệnh build `npm install`, lệnh start `npm start`.
4. Thêm biến môi trường `DATABASE_URL`, `ADMIN_USER`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `NODE_ENV=production`.
5. Gắn domain riêng nếu có. Link thiệp tạo trong admin sẽ tự dùng domain hiện tại.

## Lưu ý
- Không đưa file `.env` hoặc mật khẩu lên GitHub.
- Đổi mật khẩu admin và SESSION_SECRET trước khi chạy thật.
- Dùng HTTPS khi gửi thiệp công khai.
- File nhạc `1.mp3` và các ảnh bên ngoài cần được đặt đúng đường dẫn nếu muốn giữ nguyên nhạc/ảnh.
- Cần sao lưu PostgreSQL định kỳ.
