# Quyết định — Epic LIB

Đã chốt. Worker không mở lại; cần đổi thì báo PM.

| Mã | Quyết định | Nguồn |
|---|---|---|
| D-LIB-01 | Library nằm ngoài game, dùng chung toàn công ty; kho (Space) chỉ để xếp chủ đề, không mang quyền | Owner 21/12 17:27 |
| D-LIB-02 | 3 cấp mật trên user và trên mục: 1 Chung, 2 Nội bộ, 3 Hạn chế. User thấy mục có cấp ≤ cấp mình. Mặc định 1 | Owner 22/12 |
| D-LIB-03 | Mục vượt cấp hoặc đã gỡ trả 404 ở mọi API và tool; không lộ tên, slug, số đếm, đoạn trích | FSD BR-02 |
| D-LIB-04 | Vai trò Thư viện tách khỏi cấp: `member` (đọc, tải, gửi đề xuất) và `admin` (thêm duyệt, quản lý kho, nhật ký). Quản trị nền tảng luôn là `admin`. Gán ở Quản trị › Người dùng (chỉ quản trị nền tảng) | PRD, FSD UC-01 |
| D-LIB-05 | Header identity mới: `x-hala-clearance` (`1`/`2`/`3`), `x-hala-library-role` (`member`/`admin`), khai trong `IDENTITY_HEADERS` là `clearance`, `libraryRole` | PM 22/12 |
| D-LIB-06 | Manifest v2 thêm `scope: 'game' \| 'platform'`, mặc định `game`. Product `platform` không bật/tắt theo game và không nhận `x-hala-game-id` | Owner chọn cách A 22/12 |
| D-LIB-07 | Entitlement của Library: `library.read`, `library.propose` (mọi user đăng nhập), `library.review`, `library.manage` (`libraryRole = admin`). Binding platform không có `game_id` | SRS mục 6 |
| D-LIB-08 | Tool MCP của product platform công bố `<slug>_<tool>`, không có tham số `game`; chỉ hiện khi grant OAuth có ô "Thư viện" (mặc định bật ở màn đồng ý) | FSD 6.2 |
| D-LIB-09 | CLI dùng OAuth của hub: client công khai `hala-cli`, PKCE loopback, device code dự phòng, audience `https://library.halagames.com`, scope `library:read library:write` | PRD D2 |
| D-LIB-10 | CI của `hala-plugin` dùng token dịch vụ scope `library:release` | FSD UC-14 |
| D-LIB-11 | Khoá tài khoản thu hồi mọi token audience `library` ngay | SRS Q3, owner 22/12 |
| D-LIB-12 | Claude Code: danh mục URL theo người + nguồn `archive` có `sha256` + `headersHelper` gọi `hala auth header`. Codex: `hala sync` ghi danh mục cục bộ. Desktop thường: nếu không nhận danh mục theo người thì dùng MCP là đủ | Owner 21–22/12 |
| D-LIB-13 | Repo mới `Hala-Games/Hala-Library` (khuôn halagames-config) và `Hala-Games/Hala-Plugin`; tên app k8s và chart helm giữ `halagames-library` | Owner 22/12 (tên repo owner đặt khi tạo) |
| D-LIB-14 | Có ≥ 2 admin hoạt động thì không ai duyệt đề xuất của mình; có 1 admin thì được, gắn `self_approved` + nhãn "Tự duyệt" | PRD D-quyết định |
| D-LIB-15 | Skill "có mã" (BR-07) chỉ phát hành khi admin tick "Đã đọc toàn bộ mã" | PRD |
| D-LIB-16 | Gỡ khẩn là hành động riêng, lý do ≥ 10 ký tự, mail người góp và mọi admin | PRD |
| D-LIB-17 | Kiến thức pha 1 viết trong Library; trường `source`, `source_ref` chừa cho đồng bộ Notion, Drive, repo sau này | Owner 21/12 |
| D-LIB-18 | Ghi `UsageEvent` từ P1 (tool call, tìm, xem, tải, lấy danh mục), không lưu nội dung, câu tìm, đối số, IP; màn Thống kê M-13 làm ở P3 | Owner 22/12 10:43 |
| D-LIB-19 | Kết quả HAL-1874 (`P0/spike-result.md`): Claude Code nhận danh mục URL theo người; Claude Desktop thường chỉ nhận kho Git, không header → Desktop dùng MCP, không phát plugin cho Desktop | HAL-1874 22/12 |
| D-LIB-20 | `hala setup claude` ghi `extraKnownMarketplaces` (nguồn `url` + `headersHelper`) vào user settings, không dùng `claude plugin marketplace add`. Danh mục và zip cùng origin `https://library.halagames.com` | HAL-1874 22/12 |
| D-LIB-21 | Thu hồi: user mất quyền vẫn nhận `200` với danh mục đã rút gọn (rỗng nếu không còn biến thể nào); `401` chỉ khi token sai hoặc hết hạn, và khi đó client giữ bản cũ. Codex: `hala sync` gọi `codex plugin add` / `codex plugin remove`, không dựa vào sửa danh mục hay `marketplace upgrade` | HAL-1874 22/12 |
