# Prompt dán vào Google AI Studio (mục Build) sau khi đưa app vào

Đây là web app gồm index.html và thư mục images/ (logo và ảnh minh họa phần Hướng dẫn, giữ nguyên đường dẫn images/...). Là web app HTML (vanilla JavaScript, không dùng framework) hạch toán bàn cắt ngành may. Toàn bộ phần tính toán (hàm search, step, order, solve, solveMany, reuseSolve, core, calc, autoBlock) đã được kiểm thử kỹ. HÃY GIỮ NGUYÊN logic tính toán, giao diện, phần Hướng dẫn, header, footer và các từ khóa SEO. Chỉ thêm các phần sau:

1. Bật Firebase: Authentication (đăng nhập Google) và Cloud Firestore.
2. Màn hình đăng nhập. Khi chưa đăng nhập vẫn dùng được như hiện nay (lưu localStorage, khóa `htbc2`).
3. Cấu trúc Firestore, mỗi người dùng một không gian riêng:
   users/{uid}/customers/{customerId}                    { name, createdAt }
   users/{uid}/customers/{customerId}/orders/{orderId}   { code, buyer, by, state (toàn bộ đối tượng S của app, dạng JSON), updatedAt }
4. Giao diện: danh sách khách hàng; trong mỗi khách hàng là danh sách mã hàng. Có thể tạo, mở, đổi tên, xóa (có popup xác nhận Xóa / Giữ lại giống nút xóa hiện có).
5. Lưu mã hàng đang mở: bấm nút "Lưu" và tự lưu sau khi ngừng thao tác 3 giây (không ghi sau mỗi ký tự). Hiện trạng thái "Đã lưu / Đang lưu / Lỗi".
6. Lần đầu đăng nhập, nếu trình duyệt còn dữ liệu cũ trong localStorage thì hỏi có muốn lưu thành một mã hàng trên tài khoản không.
7. Nút "Xuất JSON" và "Nhập JSON" cho mã hàng đang mở.
8. Luật bảo mật Firestore: chỉ cho người dùng đã đăng nhập đọc và ghi nhánh users/{uid}/** của chính mình, mọi thứ khác từ chối.
9. Giữ nguyên nút xuất Excel (đã có sẵn cách tải file bằng trình duyệt khi chạy ngoài claude.ai).

Sau khi làm xong, tự kiểm tra: tạo khách hàng và mã hàng, bấm Auto, lưu, tải lại trang thì dữ liệu còn nguyên và con số hạch toán không đổi.
