# CLAUDE.md — Hala-Plugin

Hướng dẫn cho agent làm việc trong repo này. Tài liệu tiếng Việt; code, commit, PR tiếng Anh.

Repo này để public: không đưa spec, quyết định nội bộ hay skill của công ty vào đây. Spec và quyết định của epic LIB nằm ở repo `Hala-Games/Hala-Library` (`.wavefront/epics/LIB/P2/spec-hala-plugin.md`, `.wavefront/epics/LIB/P2/spec-distribution.md`, `.wavefront/epics/LIB/decisions.md`); đọc trước khi làm bất cứ task nào.

## Ràng buộc không được vi phạm (BB)

Chép nguyên văn vào mục BB của mọi task:

- Không chạy formatter toàn repo. Không --no-verify.
- Không sửa file của repo khác trong cùng task. Một task, một repo.
- Không chép secret, token hay dữ liệu thật. CI giữ khuôn đã cắt phút Actions.

## Lệnh kiểm

Lệnh khai ở `.wavefront/config.yaml` (`verify.*`) là nguồn duy nhất; CI `.github/workflows/verify.yml` gọi đúng các chuỗi đó. Đổi lệnh thì sửa cả hai chỗ trong cùng commit.

| Khoá | Lệnh |
| --- | --- |
| `verify.typecheck` | `bun run --filter '*' typecheck` |
| `verify.unit` | `bun run --filter '*' test:unit` |
| `verify.lint` | `bun run lint` |

## Quy ước repo

- Monorepo bun workspaces: `packages/cli` (gói `hala`, CLI), `plugins/hala` (plugin nền cho Claude Code và Codex).
- Nhánh `main` ổn định, `dev` tích hợp, nhánh việc `feat/`.
- Test: vitest. Unit `*.unit.test.ts`.
- `claude plugin validate plugins/hala` phải thoát 0.
- Issue trên Linear team Halagames (prefix `HAL`), nhãn `repo/hala-plugin`, epic code `LIB`.
- CI: `pull_request` không lọc nhánh, `push` chỉ `main`, `concurrency` huỷ run cũ.
