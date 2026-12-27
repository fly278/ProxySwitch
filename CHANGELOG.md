# 更新日志 · Changelog

本项目的所有版本更新都记录在这里。每次更新都会**新增一个 Release**（不覆盖、不删除历史版本），历史版本的安装包保留在 [Releases](https://github.com/fly278/ProxySwitch/releases) 页面，可随时下载。

格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [语义化版本](https://semver.org/lang/zh-CN/)。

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

[v1.0.2]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.2
[v1.0.1]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.1
[v1.0.0]: https://github.com/fly278/ProxySwitch/releases/tag/v1.0.0
