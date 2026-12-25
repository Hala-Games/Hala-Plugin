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

Với skill, chạy lệnh kiểm trước. Lệnh không cần đăng nhập và không gửi gì đi:

```sh
hala check <thư mục>
```

Thoát 0 là không có lỗi chặn. Thoát 1 kèm danh sách `file:dòng` là các chỗ phải sửa. Lệnh in ra cách dùng thay vì kết quả nghĩa là bản `hala` cũ, chưa có `check`: tự đọc hết các file theo danh sách dưới. Bài thì luôn tự đọc.

Dừng lại và báo người dùng nếu có một trong các lỗi sau. Không tự xoá hay che nội dung của họ. File do chính bạn vừa viết cho họ thì sửa rồi kiểm lại.

- `SKILL.md` không ở gốc, hoặc frontmatter thiếu `name` (`^[a-z][a-z0-9-]{1,63}$`) hay `description` (20–1.024 ký tự).
- Quá 200 file hoặc quá 5 MB; có symlink; có file ẩn ngoài `.claude-plugin`.
- Có secret: khoá API, private key, JWT, chuỗi gán mật khẩu. Nêu file và dòng, không chép lại giá trị.
- Có dữ liệu cá nhân: email ngoài công ty (kể cả `@example.com`), số điện thoại, số CCCD, số thẻ. Dữ liệu giả đúng dạng cũng bị chặn, ví dụ 12 chữ số bắt đầu bằng 0.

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

Gửi skill qua tool nghĩa là bạn phải tự viết lại mọi file thành base64, nên chỉ dùng khi tổng file dưới khoảng 20 KB. Lớn hơn, hoặc tool trả `payload_too_large`, thì dùng CLI:

```sh
hala publish <thư mục> --space <kho> --clearance <1|2|3> --note "<ghi chú>"
hala publish <thư mục> --item <slug> --note "<ghi chú>"
```

Shell không tìm thấy lệnh `hala` thì thay nó bằng `sh <gốc plugin>/scripts/hala` (Windows: `<gốc plugin>\scripts\hala.cmd`); gốc plugin là hai cấp trên thư mục của skill này. CLI báo cần đăng nhập thì nhờ người dùng chạy `hala login`.

Đang chạy trên máy khác máy của người dùng (phiên cloud) thì không đăng nhập hộ họ. Nén thư mục thành zip có `SKILL.md` ở gốc, đưa file cho họ và chỉ chỗ gửi: Thư viện trên hub › **Gửi đề xuất** › **Skill**, kèm kho, cấp và ghi chú đã chốt.

## 5. Báo kết quả

- `in_review`: đã gửi, đang chờ admin. Đưa `link` và các cảnh báo trong `check_report`.
- `blocked`: nêu từng lỗi trong `check_report` kèm file và dòng, đề nghị sửa rồi gửi lại.
- `clearance_above_user`: cấp cao hơn cấp của người dùng, hỏi lại cấp.
- `proposal_open`: họ đã có một đề xuất mở cho mục này. Dùng skill `hala-my-contributions` để xem.
- `space_archived`: kho đã lưu trữ, hỏi kho khác.
