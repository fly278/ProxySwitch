# 更新日志 · Changelog

本项目的所有版本更新都记录在这里。每次更新都会**新增一个 Release**（不覆盖、不删除历史版本），历史版本的安装包保留在 [Releases](https://github.com/fly278/ProxySwitch/releases) 页面，可随时下载。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

## [v1.1.1] - 2027-01-01

新增「防断网保护」：没开 Clash Verge（比如关机前没退出、异常退出）时自动关闭失效的系统代理，软件和网站直接联网不受影响。

### 新增
- 防断网保护：Clash Verge 未运行（或核心未启动）但 Windows 系统代理仍指向 Clash 本地端口（如 `127.0.0.1:7897`）时，自动关闭失效的系统代理并刷新 WinINet 设置，恢复直连上网；其他代理软件（端口不匹配）的系统代理不会被改动
- Clash Verge 重新启动后自动恢复：Clash Verge 自己恢复系统代理时清除标记；若等待约 5 秒后仍未恢复且 Clash Verge 开启了系统代理，由 ProxySwitch 按之前保存的地址恢复
- 界面提示：防断网保护生效时，标题栏显示黄色「已切回直连」，侧边栏显示「Clash Verge 未运行 · 已自动关闭失效的系统代理，可正常直连上网」，并弹出一次提示
- README 新增常见问题「电脑关机 / 重启后，没开 Clash Verge 时上不了网怎么办？」

### 说明
- 建议同时开启侧边栏「开机自启（后台常驻）」，这样开机后即使还没打开 Clash Verge，ProxySwitch 也会自动处理残留的系统代理，直接联网

## [v1.1.0] - 2026-12-31

新增「国内直连 + 豁免」路由模式：大陆可直连的软件和网站直连，其余全部走代理，不用再单独写 Clash Verge 扩展脚本。

### 新增
- 新增第三种路由模式 **「国内直连 + 豁免」**（全新安装的默认模式）：在豁免项之后追加局域网地址、大陆可直连域名（`GEOSITE`：`private`、`cn`、`apple-cn`、`apple@cn`、`google@cn`、`microsoft@cn`、`category-games@cn`）和 `GEOIP,CN` 直连规则，其余流量 `MATCH,GLOBAL` 走代理；规则同样写入 `Merge.yaml` 并热重载 mihomo，即使没有任何豁免项也会保持生效
- 侧边栏路由模式改为三选一（国内直连 + 豁免 / 全局 + 豁免 / 订阅规则 + 豁免），中英文提示与状态同步更新
- 标题栏与侧边栏状态新增「分流规则已生效」「规则 · 国内直连+豁免」
- 更新 README 与界面截图（新增路由模式说明、规则示例和常见问题）

### 变更
- 全新安装的默认路由模式改为「国内直连 + 豁免」（已有配置保持原来的选择不变）
- 规则自检支持 `GEOSITE`、`GEOIP`、`DOMAIN`、`DOMAIN-KEYWORD`、`DOMAIN-REGEX`、`IP-CIDR6` 等规则类型，能正确识别 mihomo 返回的规则列表，不再对无法识别的规则类型反复重载
- 开发用截图种子脚本默认使用「国内直连 + 豁免」模式

### 修复
- 切换回「订阅规则 + 豁免」时，如果 `clash-verge.yaml` 里残留本程序之前生成的规则（例如旧的「全局 + 豁免」规则），会被误当成订阅规则使用；现在会自动识别并改用订阅配置里的原始规则

## [v1.0.2] - 2026-12-27

适配 Clash Verge 2.6.0，自动豁免关联进程，配置重载后更快切回规则模式。

### 新增
- 关联进程自动豁免：豁免软件时自动把同目录下正在运行的关联进程一起豁免（如抖音的 `douyin_tray.exe`、`douyin_guard.exe`），关闭豁免时一并移除；「+ 添加」程序时同样生效，并提示「已同时豁免 N 个关联进程」
- 自动发现 mihomo 命名管道：枚举 `\\.\pipe\` 下实际存在的 `verge-mihomo*` 管道（兼容 Clash Verge 2.6.0 服务模式的 `\\.\pipe\verge-mihomo-production-<hash>`），必要时回退到 `external-controller` TCP 端口
- 监听 Clash Verge 配置文件变化（`clash-verge.yaml` / `config.yaml`），配置重载后约 0.3 秒内切回规则模式（之前最长 2.5 秒）

### 变更
- 热重载 mihomo 改用配置内容（payload），不再受 Clash Verge 2.6.0 服务模式 `PUT /configs` 只能加载服务目录内文件的限制
- 重载时把 `external-controller-pipe` 固定为当前实际管道，避免 mihomo 重绑管道
- README 新增 Clash Verge 2.6.0 适配、关联进程自动豁免、快速切回规则模式说明及两个常见问题

### 修复
- 修复更新 Clash Verge 2.6.0 后 ProxySwitch 识别不到它、显示「Clash Verge 未运行」的问题
- 修复 `Merge.yaml` 写入后状态未及时保存，应用失败时下次可能误把程序自己的规则当成用户规则保留、导致规则重复的问题

## [v1.0.1] - 2026-12-26

关闭窗口后最小化到系统托盘 + 开机自启（后台常驻），让豁免规则在关闭窗口、重启电脑后依然持续生效。

### 新增
- 关闭窗口时最小化到系统托盘继续后台运行，豁免规则持续生效（首次最小化弹出气泡提示）
- 侧边栏「关闭窗口时最小化到托盘」开关（默认开启）：可随时关闭，关闭后关闭窗口即退出程序、托盘图标移除
- 侧边栏「开机自启（后台常驻）」开关（默认开启）：写入当前用户启动项，开机后以 `--hidden` 静默启动到托盘，不弹窗
- 托盘菜单：显示主窗口 / 重新应用规则 / 退出；左键单击托盘图标显示主窗口
- 再次运行程序会唤出已最小化的主窗口（单实例）
- 界面：侧边栏状态卡片新增开机自启开关与托盘提示（简体中文 / English）
- 文档：README 新增「托盘与开机自启」说明与常见问题

### 变更
- 仓库简介、README 开头、Release 说明统一为「我全都要」定位
- README 新增英文简介与 Star 引导；仓库新增 Topics

## [v1.0.0] - 2026-12-26

首个公开版本：按软件、按网站控制是否走代理的 Windows 桌面工具，专为 Clash Verge (Rev) 设计。

### 新增
- 自动扫描本机软件，每个软件一个「走代理 / 直连豁免」开关
- 手动添加程序：点击「添加」弹出文件资源管理器选择 `.exe`（支持多选）
- 网站豁免：添加域名（支持子域名 / IP），自动生成 `DOMAIN-SUFFIX` / `IP-CIDR` 直连规则
- 两种路由模式：**全局 + 豁免**（默认）与 **订阅规则 + 豁免**
- 规则写入 Clash Verge 全局扩展配置，换订阅不失效；每 2.5 秒自检并自动修复
- 浅色 / 深色 / 跟随系统主题，简体中文 / English

[v1.1.1]: https://github.com/fly278/ProxySwitch/releases/tag/v1.1.1
[v1.1.0]: https://github.com/fly278/ProxySwitch/releases/tag/v1.1.0
[v1.0.2]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.2
[v1.0.1]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.1
[v1.0.0]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.0
