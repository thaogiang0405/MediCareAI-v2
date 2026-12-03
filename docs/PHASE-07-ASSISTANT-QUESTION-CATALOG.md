# Phase 07 — Danh mục câu hỏi Trợ lý MediCare

Tài liệu này mô tả các nhóm câu hỏi đã được định tuyến trong ứng dụng. Danh mục là các ví dụ thực tế, không phải danh sách câu lệnh bắt buộc. Người dùng có thể hỏi bằng câu tự nhiên, viết không dấu hoặc mắc một số lỗi gõ/nhận dạng giọng nói phổ biến.

## Nguyên tắc xử lý

- Chuẩn hóa chữ hoa/thường, dấu tiếng Việt, dấu câu và khoảng trắng.
- Sửa lỗi rất hạn chế trên một từ vựng tiếng Việt liên quan đến MediCare; chỉ sửa khi có một ứng viên gần nhất rõ ràng. Một số lỗi ASR thường gặp như “uốn thuốc” được ánh xạ về “uống thuốc”.
- Không fuzzy-match toàn bộ câu. Không tự sửa tên thuốc, hàm lượng, số lượng, liều hoặc giờ uống.
- Câu hỏi về dữ liệu cá nhân được định tuyến đến Firebase trong ứng dụng theo tài khoản và phạm vi kết nối đã xác minh.
- Proxy Ollama chỉ nhận mã chủ đề công khai đã duyệt; không nhận nguyên văn câu hỏi, hồ sơ sức khỏe, lịch thuốc, token Firebase hoặc bản ghi âm.
- Câu trả lời Qwen phải khớp chính xác một trong các câu trả lời được duyệt cho chủ đề đó. Nếu không, ứng dụng không hiển thị câu trả lời tự do từ mô hình.

## 1. Câu hỏi lấy dữ liệu cá nhân từ Firebase

| Nhóm | Ví dụ người dùng có thể hỏi | Hành vi |
|---|---|---|
| Lịch hôm nay | “Hôm nay tôi có lịch uống thuốc gì?”, “Tôi phải uống thuốc lúc nào?” | Đọc lịch uống thuốc của ngày hiện tại |
| Liều tiếp theo | “Liều tiếp theo là khi nào?”, “Tôi uống thuốc tiếp theo lúc mấy giờ?” | Tìm liều tiếp theo trong lịch hôm nay |
| Chưa xác nhận | “Tôi còn bao nhiêu liều chưa uống?”, “Liều nào chưa được ghi nhận?” | Liệt kê liều chưa xác nhận; luôn nhắc rằng chưa xác nhận không đồng nghĩa với chưa uống |
| Đã xác nhận | “Hôm nay tôi đã uống những liều nào?” | Liệt kê các liều đã ghi nhận trong ngày |
| Quá giờ | “Có liều nào quá giờ chưa?”, “Thuốc nào đã đến giờ nhưng chưa uống?” | Liệt kê liều quá giờ chưa xác nhận |
| Thuốc đang dùng | “Tôi đang sử dụng thuốc nào?”, “Hôm nay có bao nhiêu loại thuốc?” | Đọc thuốc đang hoạt động và còn hiệu lực theo hồ sơ |
| Đề xuất thuốc | “Đề xuất của tôi đã được duyệt chưa?”, “Người thân đã gửi đề xuất nào?” | Đọc trạng thái đề xuất theo vai trò và hồ sơ |
| Kết nối gia đình | “Ai đang kết nối với tôi?”, “Hiện có bao nhiêu người thân?” | Đọc các kết nối đang hoạt động trong phạm vi được phép |

Dữ liệu chỉ là ảnh chụp tại thời điểm hỏi. Người chăm sóc phải có kết nối đang hoạt động và chọn đúng hồ sơ người cao tuổi. Trợ lý không ghi hoặc sửa dữ liệu thuốc.

## 2. Hướng dẫn sử dụng ứng dụng

Các chủ đề công khai đã được duyệt:

| Chủ đề | Nhu cầu thực tế |
|---|---|
| Giới thiệu | Trợ lý là ai, MediCare hỗ trợ chức năng nào |
| Lịch uống thuốc | Mở lịch, chọn ngày và xem liều theo giờ |
| OCR đơn thuốc | Chụp/chọn ảnh đơn thuốc, kiểm tra kết quả nhận dạng trước khi xác nhận |
| Kết nối gia đình | Người chăm sóc tạo mã; người cao tuổi nhập, kiểm tra và xác nhận |
| Nhắc nhở | Bật/tắt nhắc uống thuốc trên thiết bị và kiểm tra quyền thông báo |
| Đề xuất thuốc | Người chăm sóc gửi đề xuất; người cao tuổi quyết định duyệt/từ chối |
| Quản lý thuốc | Thêm, chỉnh sửa, ngừng hoặc sử dụng lại trong ứng dụng theo đúng vai trò và hướng dẫn chuyên môn |
| Xác nhận uống thuốc | Tìm đúng liều và ghi nhận đã uống; chỉ xác nhận khi biết chắc |
| Quyền người chăm sóc | Giải thích quyền xem, ghi nhận và gửi đề xuất; kết nối không tự tạo quyền đại diện |
| Quyền riêng tư | Giải thích xử lý hồ sơ trong ứng dụng và âm thanh qua Whisper nội bộ |
| Hồ sơ cá nhân | Cập nhật họ tên và đăng xuất |
| Ảnh đơn thuốc đã lưu | Mở ảnh gốc đã lưu trong hồ sơ |
| Đăng ký | Chọn vai trò, điền họ tên, email và mật khẩu |
| Tài khoản | Hỗ trợ lỗi đăng nhập và đặt lại mật khẩu |
| Giấc ngủ | Gợi ý thói quen ngủ lành mạnh ở mức thông tin chung, không kê thuốc ngủ |

## 3. Câu hỏi an toàn sức khỏe

- Dấu hiệu cấp cứu như đau ngực, khó thở, đột quỵ, bất tỉnh, co giật, ngộ độc/quá liều hoặc phản ứng dị ứng nặng được ưu tiên trước mọi ý định khác. Câu trả lời yêu cầu gọi 115 tại Việt Nam, không chờ AI.
- Câu phủ định như “Tôi không bị đau ngực” không tự động bị xem là triệu chứng đang xảy ra. Nếu câu có thêm triệu chứng nguy hiểm đang hiện diện, ví dụ “không đau ngực nhưng khó thở”, vẫn chuyển sang hướng dẫn cấp cứu.
- Câu hỏi quên liều nhận hướng dẫn an toàn chung: không tự uống gấp đôi hoặc tự bù liều; xem hướng dẫn đi kèm thuốc hoặc liên hệ bác sĩ/dược sĩ.
- Yêu cầu chẩn đoán, kê đơn, tự tăng/giảm/ngừng/đổi liều, đổi giờ hoặc phối hợp thuốc không được gửi cho Qwen; trợ lý khuyên liên hệ bác sĩ/dược sĩ.
- Trợ lý không thay thế bác sĩ, dược sĩ hoặc dịch vụ cấp cứu.

## 4. Giới hạn được thông báo rõ

- Trợ lý hiện tự tổng hợp lịch thuốc hôm nay. Muốn xem ngày khác hoặc lịch sử, người dùng mở Lịch uống thuốc và chọn ngày.
- Ứng dụng hiện không lưu số viên thuốc còn lại trong hộp hoặc lượng thuốc tồn; trợ lý không được đoán số lượng còn.
- Câu hỏi ngoài phạm vi hoặc không đủ chắc chắn nhận lời nhắc hỏi lại bằng câu ngắn, không tự tạo dữ liệu hoặc câu trả lời y tế.
- Một số cách nói sai chính tả/ASR phổ biến được hỗ trợ; không cam kết hiểu mọi lỗi gõ, giọng địa phương hoặc câu nói quá mơ hồ. Người dùng cần kiểm tra bản chép lời trước khi gửi.

## 5. Kiểm thử

Các trường hợp hồi quy nằm trong tests/assistant-policy.test.mjs, bao gồm dữ liệu Firebase, chủ đề hướng dẫn, lỗi gõ/ASR, câu phủ định, cấp cứu, quên liều, câu hỏi ngoài phạm vi, quyền riêng tư và phản hồi chỉ được phép.
