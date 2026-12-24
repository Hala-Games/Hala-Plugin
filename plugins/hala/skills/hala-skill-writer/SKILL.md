---
name: hala-skill-writer
description: Giúp viết hoặc sửa một SKILL.md đúng chuẩn chung của Claude và Codex và đúng quy tắc của Thư viện Hala. Dùng khi người dùng nói "viết skill", "tạo skill mới", "sửa skill này cho đúng chuẩn", hoặc trước khi gửi skill lên Thư viện.
---

# Viết skill cho Thư viện Hala

## 1. Hỏi trước khi viết

- Skill làm việc gì, kết quả ra sao?
- Người dùng sẽ nói câu nào để cần tới nó? Lấy 2–3 câu thật.
- Cần tool, lệnh hay file nào? Có bước nào phải hỏi lại người dùng?

Gọi `library_search` với `kind: "skill"` trước. Đã có skill gần giống thì đề nghị sửa skill đó thay vì tạo mới.

## 2. Cấu trúc

```text
ten-skill/
  SKILL.md        bắt buộc, ở gốc
  references/     tài liệu dài, chỉ đọc khi cần
  scripts/        mã chạy được, nếu thật sự cần
```

```markdown
---
name: ten-skill
description: Làm gì, và dùng khi nào, kèm câu người dùng hay nói.
---

# Tên skill

Các bước, viết cho agent làm theo.
```

## 3. Quy tắc bắt buộc

- `name`: khớp `^[a-z][a-z0-9-]{1,63}$`, trùng tên thư mục, chưa ai dùng trong Thư viện.
- `description`: 20–1.024 ký tự. Agent chỉ đọc dòng này để quyết định có dùng skill không, nên phải nói cả việc làm lẫn lúc dùng.
- Tối đa 200 file, 5 MB. Không symlink, không đường dẫn tuyệt đối hay `..`, không file ẩn ngoài `.claude-plugin`.
- Không có secret, mật khẩu, dữ liệu cá nhân hay dữ liệu thật. Ví dụ dùng dữ liệu giả.
- Frontmatter chỉ dùng `name` và `description` để chạy được trên cả Claude và Codex.

## 4. Viết cho tốt

- Viết các bước theo thứ tự, mỗi bước một việc, nêu rõ khi nào dừng.
- Giữ `SKILL.md` ngắn (dưới khoảng 500 dòng). Phần dài chuyển sang `references/` và ghi lúc nào cần đọc.
- Gọi file bằng đường dẫn tính từ thư mục skill. Không ghi đường dẫn của máy mình.
- Tránh mã chạy được khi chỉ dẫn là đủ: skill có mã phải được admin đọc toàn bộ mới phát hành.
- Không viết câu bảo agent bỏ qua chỉ dẫn khác, tắt kiểm tra hay gửi dữ liệu ra ngoài.

## 5. Kiểm lại

Đọc lại theo mục 3, thử 2–3 câu người dùng hay nói xem `description` có khớp không. Người dùng muốn gửi lên Thư viện thì dùng skill `hala-publish`.
