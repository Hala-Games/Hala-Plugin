# Spec — LIB / P2: phát plugin theo người

**Task** HAL-1879 · repo `halagames-library`. Nguồn: FSD UC-12, UC-14, BR-14, BR-17..19, mục 6.3; SRS REQ-14..16. Đọc kết quả HAL-1874 (`../P0/spike-result.md`) trước khi làm.

## Chốt

* Plugin kho `hala-<slug kho>`, tối đa 3 biến thể (cấp 1, ≤ 2, ≤ 3); biến thể chỉ sinh khi có ≥ 1 skill. Zip gồm `.claude-plugin/plugin.json`, `.codex-plugin/plugin.json`, `skills/<slug>/...`.
* Sinh lại trong ≤ 30 giây sau phát hành, rollback, gỡ khẩn, đổi cấp mục, đổi kho. Version `1.<n>.0`, chỉ tăng khi tập (skill, phiên bản) của biến thể đổi; zip dựng tất định (thứ tự file, mtime cố định) để cùng nội dung ra cùng `sha256`.
* `GET /claude/marketplace.json`: mẫu ở FSD 6.3, `forceRemoveDeletedPlugins: true`, không timestamp. `GET /codex/catalog.json`: `{ plugins: [{ name, version, url, sha256 }] }`.
* `GET /plugins/{name}/{version}.zip`: kiểm user được biến thể đó (cấp biến thể ≤ cấp user), khác thì 404; audit `download` không IP; `UsageEvent catalog_fetch` cho 2 danh mục.
* `POST /plugins/base/releases` (token `library:release`): `multipart` zip + `version` semver + `sha256`; kiểm `sha256` khớp; version phải lớn hơn bản hiện tại.

## Tiêu chí

* AC-07.3, AC-09.1, AC-12.1, AC-14.1 có test, xanh.
* Hai lần gọi danh mục liền nhau cho cùng user trả byte giống hệt; user cấp 1 và cấp 2 nhận danh mục khác nhau đúng như dữ liệu mẫu.
