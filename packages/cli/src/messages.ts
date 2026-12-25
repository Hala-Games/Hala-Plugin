import type { RunResult } from "./context.ts";

const en = {
  usage: `usage: hala <command>

  login [--device]       log in with your hub account
  logout                 log out and delete the tokens on this machine
  auth header            print the Authorization header as JSON
  status                 account, plugins and last sync
  setup claude           add the Library to Claude Code
  setup codex            sync now, then every hour
  sync                   bring the plugins up to date
  check <folder>         check a skill before you publish it, no login needed
  publish <folder> --space <space> --clearance <1|2|3> [--note <text>]
  publish <folder> --item <skill> [--note <text>]
                         propose a skill, or a change to one
  --version`,
  loginRequired: "You need to log in again. Run: hala login",
  windowsProgram: "This copy of hala cannot use the Windows Credential Manager, so it does nothing. Install the program for Windows:\nnpm i -g @halagames/library-cli --include=optional",
  headerLate: "The token was not ready in time. Try again in a moment.",
  refreshFailed: "Could not renew the login. Check the connection and try again.",
  keychainUnreadable: "The keychain of this machine did not answer. Unlock it and try again, or run: hala login",
  logoutNotCleared: "You are logged out on this machine, but the old tokens could not be deleted from the keychain. hala will not use them. Unlock the keychain, then run `hala logout` again.",
  network: "Could not reach {host}. Check the connection and try again.",
  serverError: "{host} answered {status}. Try again later.",
  loginOpen: "Opening the browser to log in. If it does not open, visit:\n{url}",
  loginDevice: "Visit {url}\nand enter the code: {code}",
  loginDone: "Logged in.",
  loginDenied: "The request was denied.",
  loginExpired: "The login request expired. Run the command again.",
  loginFailed: "Login failed ({reason}).",
  loginPage: "You are logged in. You can close this page.",
  loginPageFailed: "Login failed. Go back to the terminal.",
  logoutDone: "Logged out.",
  logoutNotRevoked: "The hub could not be told, so it still lists this login. Remove “CLI hala” under Account › Connected apps.",
  notLoggedIn: "You are not logged in.",
  statusAccount: "Account: {name}, {role}",
  statusClearance: "Clearance: {clearance}",
  statusPlugins: "{client} plugins: {plugins}",
  statusLastSync: "Last sync: {time}",
  statusLastError: "Last sync had errors:",
  none: "none",
  never: "never",
  roleMember: "member",
  roleAdmin: "admin",
  clearance1: "1 General",
  clearance2: "2 Internal",
  clearance3: "3 Restricted",
  busy: "Another hala command is running. Try again in a moment.",
  jsonInvalid: "{path} is not valid JSON. Fix it, then run the command again. Nothing was changed.",
  claudeReady: "Added the Library to {path}.\n\nNext:\n1. Open a new Claude Code session, so that it registers the marketplace.\n2. Run /plugin, choose the marketplace “hala” and install “hala” and the spaces you need.\nUpdates are automatic after that.",
  notOnPath: "Warning: `hala` is not on PATH. Claude Code runs `hala auth header`, so add its folder to PATH.",
  catalogInvalid: "The Library sent a catalog that hala cannot read. Nothing was changed.",
  syncDownload: "{name} {version}: could not download it ({reason}). The old version stays.",
  syncSha: "{name} {version}: sha256 does not match. The old version stays.",
  syncArchive: "{name} {version}: the archive is not valid. The old version stays.",
  syncCodex: "{name}: `codex plugin {action}` failed. The next sync tries again.",
  syncCodexMissing: "`codex` was not found. Install Codex, then run: hala sync",
  syncClaude: "`claude plugin marketplace update hala` failed. The next sync tries again.",
  syncNothing: "Neither Codex nor Claude Code is set up. Run: hala setup claude, or hala setup codex",
  syncAdded: "installed {name} {version}",
  syncRemoved: "removed {name}",
  syncDone: "Up to date.",
  scheduled: "hala sync runs every hour.",
  scheduleFailed: "Could not schedule the hourly sync ({command}). Run `hala sync` yourself to update.",
  publishFolder: "{path} is not a folder.",
  publishSpace: "Say where it goes: --space <space> --clearance <1|2|3>",
  publishClearance: "--clearance is 1, 2 or 3.",
  publishBlocked: "Not sent. Fix these first:",
  publishFindings: "The Library's checks:",
  publishSent: "Sent. Status: {status}\n{link}",
  findSkillMissing: "SKILL.md is missing at the root of the folder",
  findFrontmatter: "the frontmatter is missing or is not valid YAML",
  findName: "`name` must match ^[a-z][a-z0-9-]{1,63}$",
  findDescription: "`description` must have 20 to 1024 characters, it has {length}",
  findTooLarge: "the folder is over 5 MB",
  findTooMany: "the folder has over 200 files",
  findHidden: "hidden files are not allowed",
  findSymlink: "symbolic links are not allowed",
  findSecret: "looks like a secret ({kind})",
  findPersonal: "looks like personal data ({kind})",
  checkFailed: "Fix these before you publish:",
  checkPassed: "Nothing here would block the proposal ({count} files).",
  api_clearance_above_user: "The clearance is above yours.",
  api_proposal_open: "You already have an open proposal for this skill, or 20 open ones.",
  api_proposal_stale: "The skill has a newer version. Start again from it.",
  api_space_archived: "This space is archived.",
  api_payload_too_large: "The skill is too large.",
  api_not_found: "The space or the skill was not found.",
  api_forbidden: "Your account may not do this.",
  api_other: "The Library refused it: {code}{fields}",
};

const vi: Record<keyof typeof en, string> = {
  usage: `cách dùng: hala <lệnh>

  login [--device]       đăng nhập bằng tài khoản hub
  logout                 đăng xuất và xoá token trên máy này
  auth header            in header Authorization dạng JSON
  status                 tài khoản, plugin và lần đồng bộ cuối
  setup claude           thêm Thư viện vào Claude Code
  setup codex            đồng bộ ngay, sau đó mỗi giờ
  sync                   cập nhật các plugin
  check <thư mục>        kiểm skill trước khi gửi, không cần đăng nhập
  publish <thư mục> --space <kho> --clearance <1|2|3> [--note <ghi chú>]
  publish <thư mục> --item <skill> [--note <ghi chú>]
                         đề xuất skill mới, hoặc đề xuất sửa skill
  --version`,
  loginRequired: "Cần đăng nhập lại. Chạy: hala login",
  windowsProgram: "Bản hala này không dùng được Windows Credential Manager nên không chạy. Hãy cài bản cho Windows:\nnpm i -g @halagames/library-cli --include=optional",
  headerLate: "Chưa lấy được token kịp thời gian. Thử lại sau ít giây.",
  refreshFailed: "Không làm mới được phiên đăng nhập. Kiểm tra mạng rồi thử lại.",
  keychainUnreadable: "Keychain của máy không trả lời. Mở khoá rồi thử lại, hoặc chạy: hala login",
  logoutNotCleared: "Đã đăng xuất trên máy này, nhưng chưa xoá được token cũ khỏi keychain. hala sẽ không dùng chúng. Hãy mở khoá keychain rồi chạy lại `hala logout`.",
  network: "Không kết nối được {host}. Kiểm tra mạng rồi thử lại.",
  serverError: "{host} trả lỗi {status}. Thử lại sau.",
  loginOpen: "Đang mở trình duyệt để đăng nhập. Nếu không tự mở, vào:\n{url}",
  loginDevice: "Vào {url}\nvà nhập mã: {code}",
  loginDone: "Đã đăng nhập.",
  loginDenied: "Yêu cầu bị từ chối.",
  loginExpired: "Yêu cầu đăng nhập đã hết hạn. Chạy lại lệnh.",
  loginFailed: "Đăng nhập không thành công ({reason}).",
  loginPage: "Đã đăng nhập. Bạn có thể đóng trang này.",
  loginPageFailed: "Đăng nhập không thành công. Quay lại terminal.",
  logoutDone: "Đã đăng xuất.",
  logoutNotRevoked: "Không báo được cho hub nên phiên này vẫn còn ở đó. Hãy gỡ “CLI hala” ở Tài khoản › Ứng dụng đã kết nối.",
  notLoggedIn: "Bạn chưa đăng nhập.",
  statusAccount: "Tài khoản: {name}, {role}",
  statusClearance: "Cấp mật: {clearance}",
  statusPlugins: "Plugin {client}: {plugins}",
  statusLastSync: "Đồng bộ lần cuối: {time}",
  statusLastError: "Lần đồng bộ cuối có lỗi:",
  none: "chưa có",
  never: "chưa lần nào",
  roleMember: "thành viên",
  roleAdmin: "quản trị",
  clearance1: "1 Chung",
  clearance2: "2 Nội bộ",
  clearance3: "3 Hạn chế",
  busy: "Một lệnh hala khác đang chạy. Thử lại sau ít phút.",
  jsonInvalid: "{path} không phải JSON hợp lệ. Sửa file rồi chạy lại lệnh. Chưa có gì thay đổi.",
  claudeReady: "Đã thêm Thư viện vào {path}.\n\nTiếp theo:\n1. Mở một phiên Claude Code mới để kho được đăng ký.\n2. Chạy /plugin, chọn kho “hala”, cài “hala” và các kho bạn cần.\nSau đó plugin tự cập nhật.",
  notOnPath: "Lưu ý: `hala` chưa có trong PATH. Claude Code gọi `hala auth header`, nên hãy thêm thư mục chứa nó vào PATH.",
  catalogInvalid: "Thư viện trả về danh mục mà hala không đọc được. Chưa có gì thay đổi.",
  syncDownload: "{name} {version}: không tải được ({reason}). Giữ bản cũ.",
  syncSha: "{name} {version}: sha256 không khớp. Giữ bản cũ.",
  syncArchive: "{name} {version}: file zip không hợp lệ. Giữ bản cũ.",
  syncCodex: "{name}: `codex plugin {action}` lỗi. Lần đồng bộ sau sẽ thử lại.",
  syncCodexMissing: "Không tìm thấy `codex`. Cài Codex rồi chạy: hala sync",
  syncClaude: "`claude plugin marketplace update hala` lỗi. Lần đồng bộ sau sẽ thử lại.",
  syncNothing: "Chưa thiết lập Codex hay Claude Code. Chạy: hala setup claude, hoặc hala setup codex",
  syncAdded: "đã cài {name} {version}",
  syncRemoved: "đã gỡ {name}",
  syncDone: "Đã cập nhật.",
  scheduled: "hala sync chạy mỗi giờ.",
  scheduleFailed: "Không đặt được lịch đồng bộ mỗi giờ ({command}). Hãy tự chạy `hala sync` khi cần cập nhật.",
  publishFolder: "{path} không phải thư mục.",
  publishSpace: "Hãy chọn chỗ đặt: --space <kho> --clearance <1|2|3>",
  publishClearance: "--clearance là 1, 2 hoặc 3.",
  publishBlocked: "Chưa gửi. Cần sửa trước:",
  publishFindings: "Kết quả kiểm của Thư viện:",
  publishSent: "Đã gửi. Trạng thái: {status}\n{link}",
  findSkillMissing: "thiếu SKILL.md ở gốc thư mục",
  findFrontmatter: "thiếu frontmatter hoặc frontmatter không phải YAML hợp lệ",
  findName: "`name` phải theo mẫu ^[a-z][a-z0-9-]{1,63}$",
  findDescription: "`description` phải dài 20 đến 1024 ký tự, hiện có {length}",
  findTooLarge: "thư mục vượt 5 MB",
  findTooMany: "thư mục có hơn 200 file",
  findHidden: "không nhận file ẩn",
  findSymlink: "không nhận symlink",
  findSecret: "giống secret ({kind})",
  findPersonal: "giống dữ liệu cá nhân ({kind})",
  checkFailed: "Cần sửa trước khi gửi:",
  checkPassed: "Không có gì khiến đề xuất bị chặn ({count} file).",
  api_clearance_above_user: "Cấp đề xuất cao hơn cấp của bạn.",
  api_proposal_open: "Bạn đã có một đề xuất mở cho skill này, hoặc đã đủ 20 đề xuất mở.",
  api_proposal_stale: "Skill đã có bản mới hơn. Hãy sửa lại từ bản đó.",
  api_space_archived: "Kho này đã lưu trữ.",
  api_payload_too_large: "Skill quá lớn.",
  api_not_found: "Không tìm thấy kho hoặc skill.",
  api_forbidden: "Tài khoản của bạn không được làm việc này.",
  api_other: "Thư viện từ chối: {code}{fields}",
};

export const MESSAGES = { en, vi };
export type Locale = keyof typeof MESSAGES;
export type MessageKey = keyof typeof en;

export const translator =
  (locale: Locale) =>
  (key: MessageKey, params: Record<string, string | number> = {}): string =>
    MESSAGES[locale][key].replace(/\{(\w+)\}/g, (placeholder, name) => String(params[name] ?? placeholder));

/** The language of the machine: Vietnamese, or English for every other one. */
export async function readLocale(
  env: NodeJS.ProcessEnv,
  platform: NodeJS.Platform,
  run: (command: string, args: string[], options: { timeoutMs: number }) => Promise<RunResult>,
): Promise<Locale> {
  let name = [env.LC_ALL, env.LC_MESSAGES, env.LANG].find((value) => value && !/^(C|POSIX)\b/.test(value));
  // Not every terminal on macOS sets LANG, and launchd never does.
  if (!name && platform === "darwin") {
    name = (await run("defaults", ["read", "-g", "AppleLocale"], { timeoutMs: 1000 })).stdout.trim();
  }
  name ||= Intl.DateTimeFormat().resolvedOptions().locale;
  return /^vi\b|^vi_/i.test(name) ? "vi" : "en";
}
