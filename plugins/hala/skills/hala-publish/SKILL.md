---
name: hala-publish
description: Gửi một skill hoặc một bài kiến thức lên Thư viện Hala để admin duyệt. Dùng khi người dùng nói "đưa skill này lên Thư viện", "đưa lên Library", "gửi bài này lên Thư viện", "đề xuất sửa skill X", hoặc "publish this skill to the Hala Library".
---

# Gửi lên Thư viện Hala

Mỗi lần gửi tạo một đề xuất. Admin duyệt xong thì mọi người mới thấy. Chỉ gửi khi người dùng đã đồng ý nội dung, kho và cấp.

## 1. Gom nội dung

- **Skill**: đọc cả thư mục có `SKILL.md`. Không gửi `.git`, `.DS_Store`.
- **Bài**: soạn markdown từ cuộc trò chuyện hoặc file người dùng chỉ. Cần tiêu đề (3–120 ký tự), tóm tắt (tối đa 300 ký tự), tối đa 10 tag, nội dung tối đa 200 KB.

## 2. Kiểm trước ở máy

Dừng lại và báo người dùng nếu có một trong các lỗi sau. Không tự xoá hay che nội dung của họ.

- `SKILL.md` không ở gốc, hoặc frontmatter thiếu `name` (`^[a-z][a-z0-9-]{1,63}$`) hay `description` (20–1.024 ký tự).
- Quá 200 file hoặc quá 5 MB; có symlink; có file ẩn ngoài `.claude-plugin`.
- Có secret: khoá API, private key, JWT, chuỗi gán mật khẩu. Nêu file và dòng, không chép lại giá trị.
- Có dữ liệu cá nhân: email ngoài công ty, số điện thoại, số CCCD, số thẻ.

## 3. Hỏi kho và cấp

1. Gọi `library_list_skills` để lấy danh sách kho ở `spaces`.
2. Hỏi người dùng chọn kho và cấp: 1 Chung, 2 Nội bộ, 3 Hạn chế. Cấp không được cao hơn cấp của họ.
3. Hỏi có ghi chú cho admin không.

Sửa một mục đã có thì bỏ qua kho và cấp: đề xuất giữ kho và cấp của mục đó.

## 4. Gửi

| Việc | Tool |
| --- | --- |
| Bài mới | `library_propose_doc` |
| Skill mới | `library_propose_skill`, `files` là đường dẫn tính từ thư mục skill và nội dung base64 |
| Sửa mục đã có | `library_propose_change` với `slug` và `note` nói đã sửa gì |

Tổng file quá 1 MB, hoặc tool trả `payload_too_large`, thì dùng CLI:

```sh
hala publish <thư mục> --space <kho> --clearance <1|2|3> --note "<ghi chú>"
hala publish <thư mục> --item <slug> --note "<ghi chú>"
```

Shell không tìm thấy lệnh `hala` thì thay nó bằng `sh <gốc plugin>/scripts/hala` (Windows: `<gốc plugin>\scripts\hala.cmd`); gốc plugin là hai cấp trên thư mục của skill này. CLI báo cần đăng nhập thì nhờ người dùng chạy `hala login`.

## 5. Báo kết quả

- `in_review`: đã gửi, đang chờ admin. Đưa `link` và các cảnh báo trong `check_report`.
- `blocked`: nêu từng lỗi trong `check_report` kèm file và dòng, đề nghị sửa rồi gửi lại.
- `clearance_above_user`: cấp cao hơn cấp của người dùng, hỏi lại cấp.
- `proposal_open`: họ đã có một đề xuất mở cho mục này. Dùng skill `hala-my-contributions` để xem.
- `space_archived`: kho đã lưu trữ, hỏi kho khác.
