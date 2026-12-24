# Spec — LIB / P2: repo `Hala-Games/Hala-Plugin`

**Task** HAL-1880. Nguồn: SRS mục 10 (PLG-01..09), FSD UC-05, UC-11..14, PRD F11, F12. Đọc `../P0/spike-result.md` trước.

## CLI `hala`

| Lệnh | Việc |
|---|---|
| `hala login [--device]` | OAuth PKCE loopback (mở trình duyệt); `--device` hoặc không có trình duyệt → device code. Token vào keychain (macOS Keychain, Windows Credential Manager, libsecret); không có thì `~/.hala/credentials` quyền 600 |
| `hala logout` | Thu hồi refresh token, xoá token cục bộ |
| `hala auth header` | In `{"Authorization":"Bearer …"}` ≤ 2 giây; tự làm mới; phải đăng nhập lại → thoát mã 2, in lỗi ra stderr |
| `hala status` | Tài khoản, cấp, plugin đã cài, lần đồng bộ cuối |
| `hala setup claude` | Ghi `extraKnownMarketplaces.hala` vào user settings Claude Code: `{source: "url", url: "https://library.halagames.com/claude/marketplace.json", headersHelper: "hala auth header"}`, bật auto-update (D-LIB-20; `claude plugin marketplace add` không nhận header). Sửa file JSON có sẵn, không ghi đè khoá khác. In hướng dẫn mở một phiên Claude Code để kho được đăng ký. Kiểm thêm: `autoUpdate` có tự gỡ plugin bị rút mà không cần `claude plugin marketplace update` không (HAL-1874 chưa kết luận); không thì `hala sync` gọi lệnh update |
| `hala setup codex` | Chạy `hala sync` lần đầu, đặt lịch mỗi giờ (launchd / systemd user / Task Scheduler) |
| `hala sync` | FSD UC-12 luồng Codex, sửa theo D-LIB-21: so catalog với `codex plugin list`, chạy `codex plugin add <name>@hala` cho plugin mới hoặc đổi version, `codex plugin remove <name>@hala` cho plugin không còn trong catalog. Không dùng `codex plugin marketplace upgrade` (chỉ cho kho Git) |
| `hala publish <thư mục>` | Đóng zip, kiểm trước (frontmatter, kích thước, mẫu secret), gửi `POST /library/proposals` |

Build: `bun build --compile` cho darwin-arm64, darwin-x64, linux-x64, windows-x64; npm `@halagames/library-cli`; `install.sh` phục vụ ở `library.halagames.com/install.sh`.

## Plugin nền `hala`

`plugins/hala/`: `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `.mcp.json` (Halagames MCP `https://mcp.halagames.com/mcp`), `scripts/` (không gói CLI 4 nền tảng, owner chốt 24/12/2026: `hala` và `hala.cmd` gọi CLI đã cài trên máy; `hala.mjs` dự phòng cho macOS và Linux, thêm lúc build), `skills/`:

| Skill | Việc |
|---|---|
| `hala-publish` | FSD UC-05: đưa skill hoặc bài lên Thư viện, hỏi kho và cấp, báo kết quả kiểm |
| `hala-skill-writer` | Giúp viết SKILL.md đúng BR-06 trước khi gửi |
| `hala-knowledge` | FSD UC-13: hỏi về quy trình, sản phẩm, quy ước công ty thì tìm Thư viện trước, trả lời kèm "Nguồn: <tiêu đề> (bản N)" |
| `hala-my-contributions` | Xem trạng thái đề xuất của mình, nhận xét admin, mở link sửa |

## CI

Tag `v*`: build 4 nền tảng, `claude plugin validate plugins/hala`, đóng zip plugin nền, gọi `POST /plugins/base/releases` với secret `LIBRARY_RELEASE_TOKEN`.
