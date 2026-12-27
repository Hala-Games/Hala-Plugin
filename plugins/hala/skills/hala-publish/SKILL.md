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

Shell không tìm thấy lệnh `hala` thì thay nó bằng `sh <gốc plugin>/scripts/hala` (Windows: `<gốc plugin>\scripts\hala.cmd`); gốc plugin là hai cấp trên thư mục của skill này.

Thoát 0 là không có lỗi chặn. Thoát 1 kèm danh sách `file:dòng` là các chỗ phải sửa. Không chạy được `hala`, hoặc lệnh in ra cách dùng thay vì kết quả (bản cũ, chưa có `check`): tự đọc hết các file theo danh sách dưới. Bài thì luôn tự đọc.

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

Bài thì gọi tool: bài mới dùng `library_propose_doc`, sửa bài đã có dùng `library_propose_change` với `slug` và `note` nói đã sửa gì.

Skill thì gửi bằng link tải lên một lần. Người dùng không phải đăng nhập gì thêm.

1. Nén thư mục vào một thư mục tạm, `SKILL.md` nằm ở gốc zip. Ghi lại đường dẫn zip được in ra.

   ```sh
   zip="$(mktemp -d)/skill.zip"
   (cd "<thư mục>" && zip -qrD "$zip" . -x .git '.git/*' '*/.git/*' .DS_Store '*/.DS_Store') && echo "$zip"
   ```

   Máy không có `zip`:

   ```sh
   python3 -c 'import shutil, sys, tempfile; t = tempfile.mkdtemp(); shutil.copytree(sys.argv[1], t + "/skill", ignore=shutil.ignore_patterns(".git", ".DS_Store")); print(shutil.make_archive(t + "/skill", "zip", t + "/skill")); shutil.rmtree(t + "/skill")' "<thư mục>"
   ```

   Windows (PowerShell). Không dùng `Compress-Archive`: bản cũ ghi đường dẫn bằng `\`.

   ```powershell
   $zip = Join-Path $env:TEMP "skill-$(New-Guid).zip"
   tar.exe -a -c -f $zip -C "<thư mục>" --exclude .git --exclude .DS_Store (Get-ChildItem -Name "<thư mục>"); $zip
   ```

2. Người dùng đã đồng ý nội dung, kho và cấp thì mới gọi `library_create_upload`. Gọi khi zip đã sẵn sàng, ngay trước bước 3: link chỉ sống 10 phút và dùng một lần.
   - Skill mới: `space`, `clearance`, và `note` nếu có.
   - Sửa skill đã có: `slug` và `note` nói đã sửa gì, không truyền `space` hay `clearance`.

   Zip lớn hơn `max_bytes` thì dừng và báo người dùng.

3. Tải zip lên `upload_url` vừa nhận:

   ```sh
   curl -w "\n%{http_code}\n" -X POST -H "Content-Type: application/zip" --data-binary @<zip> "<upload_url>"
   ```

   Windows: gọi `curl.exe`, vì `curl` trong PowerShell có thể là lệnh khác, và đặt `"@<zip>"` trong dấu nháy:

   ```powershell
   curl.exe -w "\n%{http_code}\n" -X POST -H "Content-Type: application/zip" --data-binary "@<zip>" "<upload_url>"
   ```

4. Dòng cuối in ra là mã HTTP; `curl` vẫn thoát 0 khi mã là 4xx hay 5xx. Mã 2xx thì đọc `status` trong JSON trả về rồi báo theo mục 5. Xong thì xoá zip tạm.

Ai có `upload_url` cũng gửi được dưới tên người dùng. Không in nó ra cho người dùng, không ghi vào file.

Tải lên lỗi:

- 404 `upload_not_found`: link hết hạn hoặc đã dùng. Gọi `library_list_my_contributions` trước. Đề xuất đã có ở đó thì báo kết quả, không gửi lại. Chưa có thì lấy link mới và tải lại, tối đa 1 lần.
- Mất kết nối giữa chừng, hết giờ hoặc lỗi 5xx: cũng gọi `library_list_my_contributions` trước khi gửi lại bằng bất cứ đường nào, để không tạo hai đề xuất.
- Không gọi được `library_list_my_contributions`: chưa biết đề xuất đã có hay chưa, nên không tự gửi lại. Sang đường dự phòng 3, và dặn người dùng xem https://hub.halagames.com/library/my trước: đã có đề xuất này ở đó thì không gửi nữa.

### Đường dự phòng

Lấy đường đầu tiên hợp với tình huống:

1. Chat không chạy được lệnh và tổng file dưới khoảng 20 KB: `library_propose_skill` cho skill mới, `library_propose_change` với `slug` và `note` cho skill đã có. `files` là đường dẫn tính từ thư mục skill và nội dung base64.
2. Không có tool `library_create_upload`: dùng CLI, gọi `hala` như ở mục 2.

   ```sh
   hala publish <thư mục> --space <kho> --clearance <1|2|3> --note "<ghi chú>"
   hala publish <thư mục> --item <slug> --note "<ghi chú>"
   ```

   CLI báo cần đăng nhập thì nhờ người dùng chạy `hala login`. Đang chạy trên máy khác máy của người dùng (phiên cloud) thì không đăng nhập hộ họ, sang đường 3. CLI báo không kết nối được máy chủ thì kiểm đề xuất như ở "Tải lên lỗi"; chưa có, hoặc không kiểm được, thì sang đường 3.
3. Còn lại, kể cả khi mạng chặn `api.halagames.com` (CLI cũng gọi máy chủ này): đưa zip cho người dùng, kèm kho, cấp và ghi chú đã chốt, và chỗ gửi: https://hub.halagames.com/library/propose › **Skill**. Sửa skill đã có thì gửi ở https://hub.halagames.com/library/items/<slug>/propose. Chat không tạo được zip thì nhờ họ tự nén thư mục, `SKILL.md` ở gốc.

## 5. Báo kết quả

- `in_review`: đã gửi, đang chờ admin. Đưa `link` và các cảnh báo trong `check_report`.
- `blocked`: nêu từng lỗi trong `check_report` kèm file và dòng, đề nghị sửa rồi gửi lại.
- `clearance_above_user`: cấp cao hơn cấp của người dùng, hỏi lại cấp.
- `proposal_open`: họ đã có một đề xuất mở cho mục này. Dùng skill `hala-my-contributions` để xem.
- `space_archived`: kho đã lưu trữ, hỏi kho khác.
