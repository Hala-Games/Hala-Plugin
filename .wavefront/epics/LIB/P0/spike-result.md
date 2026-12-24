# HAL-1874: kết quả thử danh mục plugin theo người

Chạy ngày 22/12/2026 trên Mac của owner. Claude Code 2.1.354, codex-cli 0.179.0. Chỉ dùng dữ liệu giả, token ngẫu nhiên hết hạn sau 1 giờ và không có token nào trong log. Server thử và tunnel đã tắt sau khi chạy.

| Ca | Client | Kết quả | Tóm tắt |
|---|---|---|---|
| S1 | Claude Code | **Đạt** | Token `a` thấy đúng 1 plugin của kho, cài được, skill trả lời `hala-demo-1 ok`. Phải khai kho trong settings, không dùng được `marketplace add <url>` |
| S2 | Claude Code | **Đạt** | Đổi sang token `b`, chạy `marketplace update`: thấy và cài được `hala-demo-2` |
| S3 | Claude Code | **Đạt** | Đổi lại `a`, chạy `marketplace update`: phiên kế tiếp tự gỡ `hala-demo-2` |
| S4 | Claude Code | **Đạt** | Zip lệch 1 bit bị từ chối vì sai `sha256` |
| S5 | Claude Desktop | **Không hỗ trợ** | Chỉ nhận kho Git, không có chỗ nhập header. Desktop dùng MCP (D-LIB-12) |
| S6 | Codex | **Đạt một phần** | Skill hiện sau `codex plugin add`. Xoá mục khỏi danh mục **không** làm skill biến mất; phải chạy `codex plugin remove` |

## Cách dựng

- `server.ts` (bun, `127.0.0.1:18741`): `/marketplace.json` và 2 zip đều đòi `Authorization: Bearer`. Không có token hoặc token sai: 401. Token `a` tải zip của `hala-demo-2`: 404.
- HTTPS qua cloudflared quick tunnel (địa chỉ tạm `*.trycloudflare.com`).
- `headers.sh` là `headersHelper`; người dùng hiện tại nằm trong `state/user`.
- Cấu hình tách riêng: `CLAUDE_CONFIG_DIR=cc/`; Codex dùng `HOME=cxhome/`, `CODEX_HOME=cxhome/.codex`. Không sửa cấu hình plugin thật của owner.

`cc/settings.json`:

```json
{"extraKnownMarketplaces":{"hala-spike":{"source":{"source":"url","url":"https://<tunnel>/marketplace.json","headersHelper":"<spike>/headers.sh"}}}}
```

## S1

```text
$ claude plugin marketplace update hala-spike
✔ Successfully updated marketplace: hala-spike
$ claude plugin install hala-demo-1@hala-spike
✔ Successfully installed plugin: hala-demo-1@hala-spike (scope: user)
$ claude plugin install hala-demo-2@hala-spike
✘ Plugin "hala-demo-2" not found in marketplace "hala-spike"
phiên mới: plugins=['hala-demo-1'] skills=['hala-demo-1:hala-demo-1']
$ claude --setting-sources "" --plugin-dir <bản đã cài ở S1> -p "/hala-demo-1:hala-demo-1"
hala-demo-1 ok
```

- Kho khai trong settings chỉ được đăng ký khi mở một phiên. Trước đó `install` và `update` báo không tìm thấy.
- Cấu hình tách riêng không có đăng nhập. Vì vậy lượt gọi skill thật dùng đăng nhập của owner và nạp bản đã cài qua `--plugin-dir`, chỉ cho lượt đó. Việc phiên trong cấu hình tách riêng nạp skill được kiểm bằng sự kiện `init`.

## S2

```text
$ claude plugin marketplace update hala-spike        (helper trả token b)
$ claude plugin install hala-demo-2@hala-spike
✔ Successfully installed plugin: hala-demo-2@hala-spike (scope: user)
phiên mới: plugins=['hala-demo-1','hala-demo-2']
server: GET /marketplace.json user=b -> 200 plugins=hala-demo-1,hala-demo-2
server: GET /hala-demo-2.zip user=b -> 200
```

## S3

`forceRemoveDeletedPlugins: true` nằm ở cấp gốc của `marketplace.json`.

```text
$ claude plugin marketplace update hala-spike        (helper trả token a)
ngay sau update: đã cài = hala-demo-1, hala-demo-2
phiên kế tiếp:   plugins=['hala-demo-1'], đã cài = hala-demo-1
```

## S4

Gỡ plugin, bỏ cache cục bộ để buộc tải lại, server lật 1 bit của zip và giữ nguyên `sha256`.

```text
$ claude plugin install hala-demo-1@hala-spike
✘ Plugin archive integrity check failed for https://<tunnel>/hala-demo-1.zip:
  expected sha256 f75fd570…, got 4c058715…. The archive was not installed.
Đối chứng, trả lại zip đúng: ✔ Successfully installed
```

## S5: không hỗ trợ

Owner thử tay trên Claude Desktop bằng tài khoản claude.ai thường (ảnh chụp owner 22/12 15:33).

- Hộp thoại thêm marketplace chỉ có một ô URL: "A GitHub owner/repo or a Git repository URL". Không có chỗ nhập header.
- Nhập URL của tunnel thì báo lỗi:

```text
This host isn't supported. Use github.com, gitlab.com, bitbucket.org, or a GitHub Enterprise or GitLab instance configured by your organization.
```

- Không thấy `hala-demo-1`. Log server không có yêu cầu nào trong lúc owner thử.
- Kết luận: Claude Desktop dùng MCP (D-LIB-12).

## S6

```text
~/.agents/plugins/marketplace.json có 2 mục, source local "./plugins/<tên>"
$ codex plugin marketplace upgrade    -> No configured Git marketplaces to upgrade.
$ codex plugin list                   -> 2 plugin, "not installed"; chưa có skill
$ codex plugin add hala-demo-1@hala-spike ; codex plugin add hala-demo-2@hala-spike
skill model thấy: hala-demo-1, hala-demo-2

Xoá mục hala-demo-2 khỏi danh mục:
$ codex plugin list                   -> chỉ còn hala-demo-1
skill model thấy: hala-demo-1, hala-demo-2      (còn nguyên, kể cả sau khi mở phiên mới và xoá thư mục nguồn)
$ codex plugin remove hala-demo-2@hala-spike
skill model thấy: hala-demo-1
```

"Skill model thấy" lấy từ `codex debug prompt-input`. Chưa gọi model Codex thật.

## Khác spec

1. `claude plugin marketplace add <url>` không có tuỳ chọn header hay `headersHelper`. Phải ghi `extraKnownMarketplaces` vào settings, rồi mở một phiên.
2. `headersHelper` của kho chỉ chạy khi URL là `https://`. Nguồn `archive` bắt buộc `https://` và cấm localhost (docs Claude Code).
3. Header của kho chỉ gửi kèm khi zip cùng scheme, host và port với `marketplace.json` (docs). Zip phải cùng origin với API Library.
4. `codex plugin marketplace upgrade` chỉ làm mới kho Git, không có tác dụng với danh mục cục bộ.

## Ảnh hưởng tới P2

- `hala` CLI phải tự ghi `extraKnownMarketplaces` cho Claude Code.
- Với Codex, CLI phải tự chạy `codex plugin add` và `codex plugin remove`; chỉ sửa danh mục thì không thu hồi được skill.
- Khi token sai (401), Claude Code báo lỗi cập nhật nhưng **giữ nguyên plugin đã cài**. Muốn thu hồi thì API phải trả 200 với danh mục đã rút gọn, không trả 401.
- Chưa kết luận: `autoUpdate: true` có tự gỡ plugin mà không cần lệnh `update` hay không. Docs ghi auto-update chạy nền sau khi khởi động; cần thử lại bằng phiên tương tác (giao cho HAL-1880).
