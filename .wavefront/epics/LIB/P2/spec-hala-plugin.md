# Spec — LIB / P2: repo `hala-plugin`

**Task** HAL-1880. Nguồn: SRS mục 10 (PLG-01..09), FSD UC-05, UC-11..14, PRD F11, F12. Đọc `../P0/spike-result.md` trước.

## CLI `hala`

| Lệnh | Việc |
|---|---|
| `hala login [--device]` | OAuth PKCE loopback (mở trình duyệt); `--device` hoặc không có trình duyệt → device code. Token vào keychain (macOS Keychain, Windows Credential Manager, libsecret); không có thì `~/.hala/credentials` quyền 600 |
| `hala logout` | Thu hồi refresh token, xoá token cục bộ |
| `hala auth header` | In `{"Authorization":"Bearer …"}` ≤ 2 giây; tự làm mới; phải đăng nhập lại → thoát mã 2, in lỗi ra stderr |
| `hala status` | Tài khoản, cấp, plugin đã cài, lần đồng bộ cuối |
| `hala setup claude` | Ghi user settings Claude Code: danh mục `https://library.halagames.com/claude/marketplace.json` + `headersHelper: "hala auth header"`, bật auto-update. Sửa file JSON có sẵn, không ghi đè khoá khác |
| `hala setup codex` | Chạy `hala sync` lần đầu, đặt lịch mỗi giờ (launchd / systemd user / Task Scheduler) |
| `hala sync` | FSD UC-12 luồng Codex |
| `hala publish <thư mục>` | Đóng zip, kiểm trước (frontmatter, kích thước, mẫu secret), gửi `POST /library/proposals` |

Build: `bun build --compile` cho darwin-arm64, darwin-x64, linux-x64, windows-x64; npm `@halagames/library-cli`; `install.sh` phục vụ ở `library.halagames.com/install.sh`.

## Plugin nền `hala`

`plugins/hala/`: `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.mcp.json` (Halagames MCP `https://mcp.halagames.com/mcp`), `scripts/` (CLI theo nền tảng), `skills/`:

| Skill | Việc |
|---|---|
| `hala-publish` | FSD UC-05: đưa skill hoặc bài lên Thư viện, hỏi kho và cấp, báo kết quả kiểm |
| `hala-skill-writer` | Giúp viết SKILL.md đúng BR-06 trước khi gửi |
| `hala-knowledge` | FSD UC-13: hỏi về quy trình, sản phẩm, quy ước công ty thì tìm Thư viện trước, trả lời kèm "Nguồn: <tiêu đề> (bản N)" |
| `hala-my-contributions` | Xem trạng thái đề xuất của mình, nhận xét admin, mở link sửa |

## CI

Tag `v*`: build 4 nền tảng, `claude plugin validate plugins/hala`, đóng zip plugin nền, gọi `POST /plugins/base/releases` với secret `LIBRARY_RELEASE_TOKEN`.
