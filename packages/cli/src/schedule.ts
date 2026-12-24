import { join } from "node:path";

import { CliError, type Context } from "./context.ts";
import { writeFileAtomic } from "./files.ts";

const LABEL = "com.halagames.hala.sync";

/** Runs `hala sync` every hour, as the user. Running it again replaces the schedule. */
export async function scheduleSync(ctx: Context): Promise<void> {
  if (ctx.platform === "darwin") await launchd(ctx);
  else if (ctx.platform === "win32") await taskScheduler(ctx);
  else await systemd(ctx);
  ctx.out(ctx.t("scheduled"));
}

async function mustRun(ctx: Context, command: string, args: string[]): Promise<void> {
  if ((await ctx.run(command, args)).code !== 0) throw new CliError(ctx.t("scheduleFailed", { command }));
}

// launchd and systemd start a job with a short PATH, on which `codex` is not found.

async function launchd(ctx: Context): Promise<void> {
  const text = (value: string) =>
    `<string>${value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;")}</string>`;
  const path = join(ctx.home, "Library", "LaunchAgents", `${LABEL}.plist`);
  await writeFileAtomic(
    path,
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key>${text(LABEL)}
  <key>ProgramArguments</key><array>${[...ctx.self, "sync"].map(text).join("")}</array>
  <key>EnvironmentVariables</key><dict><key>PATH</key>${text(ctx.env.PATH ?? "")}</dict>
  <key>StartInterval</key><integer>3600</integer>
</dict>
</plist>
`,
  );
  const domain = `gui/${process.getuid?.()}`;
  // Fails when there is no old one.
  await ctx.run("launchctl", ["bootout", `${domain}/${LABEL}`]);
  await mustRun(ctx, "launchctl", ["bootstrap", domain, path]);
}

async function systemd(ctx: Context): Promise<void> {
  const quote = (value: string) => `"${value.replace(/["\\]/g, "\\$&").replaceAll("%", "%%")}"`;
  const folder = join(ctx.env.XDG_CONFIG_HOME || join(ctx.home, ".config"), "systemd", "user");
  await writeFileAtomic(
    join(folder, "hala-sync.service"),
    `[Unit]
Description=Hala Library sync

[Service]
Type=oneshot
Environment=${quote(`PATH=${ctx.env.PATH ?? ""}`)}
ExecStart=${[...ctx.self, "sync"].map(quote).join(" ")}
`,
  );
  await writeFileAtomic(
    join(folder, "hala-sync.timer"),
    `[Unit]
Description=Hala Library sync every hour

[Timer]
OnActiveSec=1h
OnUnitActiveSec=1h

[Install]
WantedBy=timers.target
`,
  );
  await mustRun(ctx, "systemctl", ["--user", "daemon-reload"]);
  await mustRun(ctx, "systemctl", ["--user", "enable", "--now", "hala-sync.timer"]);
}

const taskScheduler = (ctx: Context) =>
  mustRun(ctx, "schtasks", [
    "/Create",
    "/F",
    "/SC",
    "HOURLY",
    "/TN",
    "Hala Library sync",
    "/TR",
    `${ctx.self.map((part) => `"${part}"`).join(" ")} sync`,
  ]);
