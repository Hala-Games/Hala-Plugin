# Nghiệm thu — LIB / P2: CLI `hala` và plugin nền (HAL-1880)

Spec: `../spec-hala-plugin.md`. Test nằm ở `packages/cli`, chạy bằng `verify.unit`.

| AC | Bằng chứng | Còn phải làm |
| --- | --- | --- |
| AC-11.1 | `sync.unit.test.ts`, nhóm `hala setup claude (AC-11.1)`. Dạng khai kho trong settings đã đạt ở `../../P0/spike-result.md` S1 | Kịch bản A |
| AC-11.2 | `auth.unit.test.ts`, nhóm `hala auth header (AC-11.2)` | Không |
| AC-12.1 | `sync.unit.test.ts`, test `AC-12.1: …`. Chạy thêm với codex-cli 0.180.0 thật, `HOME` riêng, danh mục giả ngày 24/12/2026: hạ cấp thì skill cũ biến khỏi `codex debug prompt-input` | Không |
| AC-14.1 | `scripts/release.unit.test.ts`, nhóm `the release of the base plugin (AC-14.1)`. `scripts/build.ts` đã chạy trên máy, ra đủ 4 nền tảng | Kịch bản B |
| AC-05.1 | Phía server do HAL-1877 làm. Ở đây chỉ có skill `hala-publish` và `.mcp.json` | Kịch bản C |

Ảnh: để sau khi studio lên test.

## Kịch bản kiểm trên môi trường test

**A. Claude Code, máy macOS chưa có gì**

1. Cài CLI, chạy `hala login`, rồi `hala setup claude`.
2. Mở một phiên Claude Code mới, gõ `/plugin`, chọn kho `hala`.
3. Đạt khi danh sách có `hala` và các `hala-<kho>` đúng cấp của tài khoản.
4. Cài một `hala-<kho>`, hạ cấp tài khoản, mở lại Claude Code hai lần, **không** chạy `hala sync`. Ghi lại plugin có tự gỡ không.

**B. Phát bản**

1. Đặt secret `LIBRARY_RELEASE_TOKEN`, đẩy tag `v0.2.0`.
2. Trong 5 phút, `hala sync` phải báo `hala 0.2.0`.

**C. Claude Desktop**

1. Gắn kết nối `https://mcp.halagames.com/mcp`, chọn "Thư viện" ở màn đồng ý.
2. Nhờ gửi một bài khoảng 5 KB vào một kho.
3. Đạt khi tool trả `in_review` và đề xuất hiện ở Hàng duyệt với kênh `mcp`.

## Chỗ khác spec, hoặc spec chưa nói

- **CLI trong `scripts/` của plugin nền là một file JavaScript chạy bằng Node**, không phải 4 file nhị phân. Mỗi file nén còn 39–56 MB, tổng khoảng 190 MB, trong khi API phát bản nhận tối đa 50 MB.
- **`install.sh` tải file nhị phân từ npm.** Repo là nội bộ nên GitHub Release không tải ẩn danh được. Mỗi nền tảng có một gói `@halagames/library-cli-<nền tảng>`; owner phát 5 gói `npm/*.tgz` của bản phát hành. Route `/install.sh` của Library chưa có, cần một task ở repo Hala-Library.
- **`hala status` không có tên tài khoản**, chỉ có vai trò và cấp: chưa API nào cho token Library biết token là của ai.
- **`autoUpdate` tự gỡ plugin: chưa thử bằng phiên tương tác.** Đọc mã Claude Code 2.1.285 thì mỗi lần mở phiên tương tác đều gỡ plugin không còn trong danh mục đã lưu, và `autoUpdate` làm mới danh mục lúc khởi động. Để chắc, `hala sync` vẫn gọi `claude plugin marketplace update hala`, nhưng `hala setup claude` không đặt lịch. Bước A.4 trả lời câu này.
- **Bản npm trên Windows lưu token ở file** trong thư mục người dùng: Node không gọi được Credential Manager. File `.exe` thì dùng Credential Manager.
- **Làm mới token có thể lâu hơn 2 giây khi mạng chậm.** Refresh token chỉ dùng được một lần, bỏ giữa chừng là mất phiên đăng nhập. Token còn hạn thì trả ngay, không gọi mạng.
- Kho Codex trong `~/.agents/plugins/marketplace.json` đã có tên riêng thì CLI giữ tên đó và gọi `codex plugin add <tên>@<tên kho>`.
