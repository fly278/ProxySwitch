# ProxySwitch · 代理开关

一个为 **Clash Verge (Rev)** 设计的 Windows 桌面小工具：**按软件、按网站**控制流量是否走代理。

**我全都要：既要通过代理才能正常使用的软件和网站，也要原本就能使用的软件和网站不会受代理影响而无法正常使用。**

开着代理时，有些软件和网站（比如抖音、网银、教务系统）反而会卡顿、地区不对甚至打不开。ProxySwitch 给每个软件、每个网站一个独立开关：需要代理的照常走代理，原本能用的直连（豁免代理），两边互不影响。规则写在 Clash Verge 的**全局扩展配置**里，**换订阅、订阅自动更新都不会失效**。

![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Platform](https://img.shields.io/badge/platform-Windows%2010%2F11%20x64-0078D6.svg)
![Electron](https://img.shields.io/badge/Electron-45-47848F.svg)

> **English** · ProxySwitch is a Windows desktop tool for [Clash Verge Rev](https://github.com/clash-verge-rev/clash-verge-rev) that toggles proxy bypass **per app and per domain**: apps and websites that need the proxy keep using it, while apps and websites that work better direct stay direct. Rules are written to Clash Verge's global merge config, so they survive subscription changes. UI supports 简体中文 / English.

如果这个项目对你有帮助，欢迎点个 ⭐ **Star** 支持一下，也欢迎提 Issue 反馈问题或建议。

## 前置准备（必看）

使用 ProxySwitch 前，你需要准备两样东西：

### 1. Clash Verge Rev（必需，免费开源）

ProxySwitch 依赖 Clash Verge Rev 的配置目录和 mihomo 内核，请先安装并运行它。

- **官方下载（GitHub Releases）**：<https://github.com/clash-verge-rev/clash-verge-rev/releases/latest>
- Windows 用户下载 `Clash.Verge_<版本>_x64-setup.exe`（当前最新 v2.6.0，约 58 MB）；如果系统缺少 WebView2 导致界面空白，可下载 `Clash.Verge_<版本>_x64_fixed_webview2-setup.exe`。
- 安装后打开 Clash Verge，导入你的订阅并选择一个节点，确认代理可用。

### 2. 代理订阅（自备）

ProxySwitch 本身**不提供、不销售任何节点或订阅链接**，你需要有自己的 Clash 订阅（机场或自建）。

**怎么选订阅**

- 必须支持 **Clash / mihomo 订阅格式**（导入后是 YAML 配置）。
- 看每 GB 单价，而不是只看总价；先月付试用，稳定后再考虑长期。
- 常用地区（香港 / 日本 / 新加坡 / 美国）节点是否齐全，是否支持流媒体 / AI 服务。
- 尽量选运营时间较长、口碑可查的服务商，避免一次性大额充值。

**一次性（不限时 / 买断）订阅**

- 特点：一次付费买一个流量包（如 100GB / 300GB），流量**不过期、用完为止**，不按月清零；适合用量少、偶尔用或作为备用线路。
- 注意：单价通常比月付高；「永久」只代表流量不过期，不代表服务商永久运营，建议先小额试水。
- 参考价格（2026 年 12 月检索，仅供参考）：月付入门约 ¥7–¥20 / 月；一次性不限时流量包约 ¥99–¥150 / 100GB，以商家页面为准。

**第三方对比参考**（非本项目推荐，均为第三方站点，可能含推广链接，请自行判断风险）：

- 机长X · 按量计费 / 不限时机场对比：<https://jichangx.blog/recommend/pay-as-you-go/>
- 梯子网 · 性价比机场对比：<https://tiziwang.blog/best-value/>
- 便宜机场推荐（月付 / 流量包对比）：<https://pianyijichang.net/pianyi-jichang-tuijian/>
- 二毛 · 2026 年机场推荐与 VPN 评测：<https://www.ermao.net/posts/vpn/>

> 以上仅为第三方信息汇总，本项目与任何订阅服务商无关联、无推广关系，也不对其稳定性、安全性或合法性作任何保证。

## 界面预览

> 以下截图使用演示数据（示例程序与示例域名），不含任何个人信息。

**软件页 · 浅色 · 简体中文**

![软件页 浅色 中文](docs/screenshots/apps-light-zh.png)

**软件页 · 深色 · 简体中文**

![软件页 深色 中文](docs/screenshots/apps-dark-zh.png)

**软件页 · 深色 · English**

![软件页 深色 English](docs/screenshots/apps-dark-en.png)

**网站页 · 浅色 · 简体中文**

![网站页 浅色 中文](docs/screenshots/sites-light-zh.png)

## 功能特性

- **自动扫描本机软件**：读取开始菜单快捷方式、注册表卸载项、正在运行的窗口程序和 App Paths，列出可执行程序并显示图标、进程名和路径。
- **每个软件一个开关**：开启 = 该软件直连（豁免代理），关闭 = 走代理（默认）。
- **手动添加程序**：软件页顶部点击「添加」，弹出文件资源管理器选择 `.exe`（支持多选），添加后自动设为直连并加入列表。
- **关联进程自动豁免**：豁免某个软件时，自动把同目录下正在运行的关联进程一起豁免（例如抖音的 `douyin_tray.exe`、`douyin_guard.exe`，微信的 `WeixinExt.exe`），关闭豁免时一并移除，避免「主程序直连了、托盘/后台进程还在走代理」。
- **网站豁免**：手动添加域名（`douyin.com`、`https://www.bilibili.com`、`*.example.com`、IP 均可），自动生成 `DOMAIN-SUFFIX` / `IP-CIDR` 直连规则，可单独开关或删除。
- **三种路由模式**（侧边栏切换）：
  - **国内直连 + 豁免**（默认）：大陆可直连的软件和网站直连（局域网、`GEOSITE` 的 cn / Apple / Google / 微软 / 国服游戏等、`GEOIP,CN`），豁免项同样直连，其余全部走代理（`MATCH,GLOBAL`）；不需要再单独配置 Clash Verge 扩展脚本。
  - **全局 + 豁免**：除豁免项外全部走代理（`豁免项 → DIRECT`，其余 `MATCH,GLOBAL`），效果等同于全局模式，只是豁免项直连。
  - **订阅规则 + 豁免**：保留订阅自带的分流规则，只把豁免项插到规则最前面。
- **换订阅不失效**：规则写入 Clash Verge 的全局扩展配置 `profiles/Merge.yaml`，对所有订阅生效；程序每 2.5 秒自检并监听 Clash Verge 配置变化，配置被重新生成或覆盖后约 0.3 秒内自动修复。
- **防断网保护**：Clash Verge 未运行（例如关机前没退出、异常退出）但 Windows 系统代理仍指向 Clash 本地端口时，自动关闭失效的系统代理，软件和网站直接联网不受影响；Clash Verge 重新启动后自动恢复（若 Clash Verge 没有自己恢复且它开启了系统代理，会按之前保存的地址恢复）。其他代理软件的系统代理不会被改动。
- **兼容 Clash Verge 2.6.0**：自动发现 Clash Verge 服务模式/侧载模式的 mihomo 命名管道（如 `\\.\pipe\verge-mihomo-production-<hash>`），并通过配置内容热重载，不受新版服务模式路径限制影响。
- **托盘常驻 + 开机自启**：侧边栏可分别开关「关闭窗口时最小化到托盘」和「开机自启（后台常驻）」（均默认开启）。关闭窗口后程序留在系统托盘继续在后台运行，豁免规则持续生效；开机后静默启动到托盘，不弹窗。右键托盘图标可显示主窗口、重新应用规则或彻底退出。
- **界面**：浅色 / 深色 / 跟随系统，简体中文 / English，标题栏实时显示「豁免已生效 / 等待生效 / Clash Verge 未运行」。

## 下载与安装

### 方式一：直接下载（推荐）

1. 打开 [Releases 页面](https://github.com/fly278/ProxySwitch/releases/latest)。
2. 下载最新版本的 `ProxySwitch-v1.1.0-win-x64.zip`。
3. 解压到任意目录（例如 `D:\Apps\ProxySwitch`）。
4. 双击运行 `ProxySwitch.exe` 即可，无需安装。关闭窗口后程序会留在系统托盘继续运行。

> 系统要求：Windows 10 / 11（64 位），已安装并运行 [Clash Verge Rev](https://github.com/clash-verge-rev/clash-verge-rev/releases/latest)（2.x 版本，使用 mihomo 内核），并自备可用的代理订阅——详见上方 [前置准备](#前置准备必看)。
>
> 首次运行会扫描本机软件，大约需要几秒钟；之后会使用缓存并自动刷新。

### 方式二：从源码运行 / 构建

需要 Node.js 18+：

```bash
git clone https://github.com/fly278/ProxySwitch.git
cd ProxySwitch
npm install
npm start        # 开发运行
npm run dist     # 打包到 dist/ProxySwitch-win32-x64
```

## 使用方法

### 1. 给软件开关豁免

1. 打开 ProxySwitch，在「软件」页找到目标软件（可用顶部搜索框按名称或进程名筛选）。
2. 点击该行任意位置或右侧开关：开关变为绿色「直连」即表示该软件**不走代理**；关闭则恢复「走代理」。
3. 状态栏会显示「豁免已生效」，Clash Verge 的规则会立即热重载，无需重启。
4. 如果该软件有同目录下正在运行的关联进程（例如抖音的 `douyin_tray.exe`、`douyin_guard.exe`），会一并自动豁免并提示「已同时豁免 N 个关联进程」；关闭该软件豁免时，这些自动添加的关联进程也会一并移除。

### 2. 手动添加程序

如果某个程序没被扫描到（例如绿色版、便携版）：

1. 点击软件页顶部的「**+ 添加**」。
2. 在弹出的文件资源管理器中选择程序的 `.exe`（可多选）。
3. 选中的程序会自动加入列表并设为「直连」；同目录下正在运行的关联进程也会一并加入豁免。

### 3. 添加不走代理的网站

1. 切换到「网站」页。
2. 在输入框输入域名（例如 `douyin.com`）或直接粘贴网址（例如 `https://www.bilibili.com/video/xxx`），点击「添加」。
3. 程序会自动提取域名并生成 `DOMAIN-SUFFIX,<域名>,DIRECT` 规则（IP 则生成 `IP-CIDR` 规则），对该域名及其子域名生效。
4. 每个网站可以单独开关或删除。

### 4. 选择路由模式

侧边栏状态卡片中的「路由模式」：

| 模式 | 效果 | 适用场景 |
| --- | --- | --- |
| **国内直连 + 豁免**（默认） | 豁免项直连，大陆可直连的软件和网站也直连（局域网、`GEOSITE` 的 cn / Apple / Google / 微软 / 国服游戏与 Steam 国内 CDN 等、`GEOIP,CN`），其余全部走代理（`MATCH,GLOBAL`） | 不想折腾规则：国内网站/软件直连更流畅，国外网站/软件一律走代理 |
| **全局 + 豁免** | 除豁免项外，全部流量走代理（`豁免项 → DIRECT`，其余 `MATCH,GLOBAL`） | 平时用「全局」模式，只想让个别软件/网站直连 |
| **订阅规则 + 豁免** | 保留订阅自带的分流规则，只把豁免项插到最前面 | 平时用「规则」模式，想额外豁免个别软件/网站 |

> 为了让规则生效，程序会把 Clash 的运行模式切到「规则」模式（侧边栏会显示「规则 · 国内直连+豁免」「规则 · 全局+豁免」或「规则 · 订阅规则+豁免」）。如果你在 Clash Verge 里手动切回「全局」，程序会在约 2.5 秒内自动切回规则模式，保证规则继续有效。

### 5. 主题与语言

- 标题栏右侧可切换 **跟随系统 / 浅色 / 深色**。
- 点击 **EN / 中文** 切换界面语言（简体中文 / English）。

### 6. 状态与重新应用

- 标题栏状态胶囊：**豁免已生效 / 分流规则已生效**（绿色）、**等待生效**（黄色）、**已切回直连**（黄色，Clash Verge 未运行时已自动关闭失效的系统代理）、**Clash Verge 未运行**（红色）。
- 侧边栏状态卡片显示 Clash Verge 运行状态、当前模式、TUN 状态、豁免数量，以及「重新应用」按钮（手动强制重新写入并热重载）。
- 如果 Clash Verge 没在运行，设置会先保存，等 Clash Verge 启动后自动生效。

### 7. 托盘与开机自启

侧边栏状态卡片中有两个开关，都可以随时手动切换：

| 开关 | 默认 | 开启时 | 关闭时 |
| --- | --- | --- | --- |
| **关闭窗口时最小化到托盘** | 开启 | 点击窗口右上角关闭按钮，程序最小化到系统托盘（任务栏右下角图标）继续在后台运行，豁免规则持续生效；首次最小化会弹出一次气泡提示 | 关闭窗口即退出程序（后台自检停止），行为与普通桌面软件一致 |
| **开机自启（后台常驻）** | 开启 | 写入当前用户启动项（`HKCU\Software\Microsoft\Windows\CurrentVersion\Run`），开机登录后以 `--hidden` 参数静默启动到托盘，不弹出窗口 | 删除启动项，开机后不再自动运行 |

- **托盘菜单**：左键单击托盘图标显示主窗口；右键可选择「显示主窗口 / 重新应用规则 / 退出」。
- **彻底退出**：在托盘图标右键菜单点击「退出」（或在任务管理器中结束进程）。退出后已经写入 Clash 的豁免规则仍然保留并继续生效，但程序不再在后台自检修复；Clash Verge 重启、切换 TUN、更新订阅或电脑重启后，需要程序再次运行才能自动恢复规则。
- 关闭「关闭窗口时最小化到托盘」后，托盘图标会随之移除；重新开启即可恢复。

## 工作原理

1. 程序状态保存在 `%APPDATA%\ProxySwitch\state.json`（豁免的软件、网站、路由模式、主题/语言等）。
2. 每次开关变化或切换路由模式时：
   - **国内直连 + 豁免**：把 `豁免项 + 大陆直连规则 + MATCH,GLOBAL` 写入 Clash Verge 的全局扩展配置 `%APPDATA%\io.github.clash-verge-rev.clash-verge-rev\profiles\Merge.yaml` 的 `rules` 字段；再读取 Clash Verge 生成的运行时配置 `clash-verge.yaml`，替换 `rules` 并设置 `mode: rule`，写入 `clash-verge-proxyswitch.yaml`，通过 mihomo 的命名管道 API 执行 `PUT /configs`（以配置内容 payload 热重载，兼容 Clash Verge 2.6.0 服务模式的路径限制）。
   - **全局 + 豁免**：把 `豁免项 + MATCH,GLOBAL` 写入 `Merge.yaml` 的 `rules` 字段，再以同样的方式热重载运行时配置。
   - **订阅规则 + 豁免**：清掉 Merge.yaml 里程序写入的 `rules`（保留用户自己的规则），读取订阅规则（当前订阅 profile 或 `clash-verge.yaml`），把 `豁免项 + 订阅规则` 写入运行时配置并热重载。
   - 命名管道自动发现：从 `config.yaml` / `clash-verge.yaml` 读取 `external-controller-pipe`，并枚举 `\\.\pipe\` 下实际存在的 `verge-mihomo*` 管道（如 `\\.\pipe\verge-mihomo-production-<hash>`），必要时回退到 `external-controller` TCP 端口。
3. 后台每 2.5 秒自检一次，同时监听 Clash Verge 目录的配置文件变化（`clash-verge.yaml` / `config.yaml` 变化后约 0.3 秒内触发一次检查）：
   - Clash Verge 重新生成配置（如切换 TUN、订阅自动更新）导致模式回到全局 → 自动切回规则模式；
   - 规则丢失或被覆盖 → 重新写入并热重载；
   - 「国内直连 + 豁免」下即使没有任何豁免项，也会保持大陆直连规则 + `MATCH,GLOBAL` 生效；
   - 「全局 + 豁免」下没有任何豁免项时 → 恢复原来的模式（全局）并移除程序写入的规则；
   - 「订阅规则 + 豁免」下没有豁免项时 → 保持规则模式、使用订阅规则。
4. 首次应用前会把原始的 `Merge.yaml` 和 `clash-verge.yaml` 备份到 `%APPDATA%\ProxySwitch\backup\`。
5. 关闭窗口时程序隐藏到系统托盘继续运行（侧边栏「关闭窗口时最小化到托盘」可关闭此行为，关闭后关闭窗口即退出）；开启「开机自启」后会在 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 写入启动项（`ProxySwitch.exe --hidden`），开机后静默启动到托盘。

### 规则示例

```yaml
# Merge.yaml（国内直连 + 豁免模式）
rules:
  - PROCESS-NAME,douyin.exe,DIRECT        # 豁免项
  - PROCESS-NAME,Weixin.exe,DIRECT
  - DOMAIN-SUFFIX,douyin.com,DIRECT
  - DOMAIN-SUFFIX,local,DIRECT            # 局域网 / 本机
  - IP-CIDR,192.168.0.0/16,DIRECT,no-resolve
  - GEOSITE,private,DIRECT
  - GEOSITE,cn,DIRECT                     # 大陆域名总表
  - GEOSITE,apple-cn,DIRECT               # Apple 国内 CDN / 服务
  - GEOSITE,apple@cn,DIRECT
  - GEOSITE,google@cn,DIRECT              # Google 国内可直连服务（字体、下载等）
  - GEOSITE,microsoft@cn,DIRECT           # 微软国内 CDN / 更新 / Office 下载
  - GEOSITE,category-games@cn,DIRECT      # 国服游戏与 Steam 国内 CDN
  - GEOIP,CN,DIRECT                       # 解析到大陆 IP 的域名 / 地址
  - MATCH,GLOBAL                          # 其余全部走代理
```

- `PROCESS-NAME,<进程名>,DIRECT`：按进程名匹配（不区分大小写），mihomo 在 Windows 上会按连接反查所属进程，系统代理模式和 TUN 模式都有效。
- `DOMAIN-SUFFIX,<域名>,DIRECT`：匹配该域名及其所有子域名。
- `GEOSITE,<分类>,DIRECT` / `GEOIP,CN,DIRECT`：按 mihomo 的 geosite / geoip 数据匹配大陆可直连的域名和 IP（Clash Verge Rev 自带并会自动更新这些数据）。
- `MATCH,GLOBAL`：其余流量交给 `GLOBAL` 代理组，跟随你在 Clash Verge 里选的节点。

## 常见问题

**Q：支持哪些代理软件？**
A：目前只支持 **Clash Verge Rev（mihomo 内核）**。它依赖 Clash Verge 的配置目录、mihomo 的规则语法（`PROCESS-NAME` / `DOMAIN-SUFFIX` / `MATCH,GLOBAL`）以及 mihomo 的命名管道控制 API。其他客户端（v2rayN、sing-box 等）配置格式和接口不同，暂不支持。

**Q：为什么程序会把 Clash 切到「规则」模式？**
A：mihomo 在「全局」模式下会忽略所有规则，豁免规则无法生效。程序切到规则模式，并用 `MATCH,GLOBAL` 兜底，效果和全局模式一致，只是豁免项直连。

**Q：换了订阅会失效吗？**
A：「国内直连 + 豁免」和「全局 + 豁免」的规则写在全局 `Merge.yaml` 里，对所有订阅生效；「订阅规则 + 豁免」会在每次配置重载后自动把豁免项插到新订阅规则前面。订阅更新、切换订阅后程序都会自动重新应用。

**Q：「国内直连 + 豁免」具体哪些走直连、哪些走代理？**
A：豁免项、局域网地址、`GEOSITE` 中标记为大陆可直连的域名（`cn`、`apple-cn`、`apple@cn`、`google@cn`、`microsoft@cn`、`category-games@cn`，涵盖常见国内网站/应用、Apple/微软/Google 国内服务、国服游戏与 Steam 国内 CDN）以及解析到大陆 IP 的域名（`GEOIP,CN`）直连；其余流量（Google、YouTube、Telegram、GitHub 等）一律交给 `GLOBAL` 代理组走代理。分类数据来自 mihomo 的 geosite.dat / Country.mmdb，Clash Verge Rev 自带并会自动更新。

**Q：电脑关机 / 重启后，没开 Clash Verge 时上不了网？**
A：这是 Clash Verge Rev 在 Windows 上的已知问题：关机时 Clash Verge 被系统直接结束，来不及关闭 Windows 的「使用代理服务器」设置；开机后系统代理仍指向没有运行的 `127.0.0.1:7897`，所以浏览器等软件都连不上网，打开 Clash Verge 后才恢复。v1.1.1 起 ProxySwitch 提供**防断网保护**：检测到 Clash Verge 未运行、而系统代理仍指向 Clash 本地端口时，会自动关闭失效的系统代理并刷新系统设置，软件和网站直接联网不受影响；Clash Verge 再次启动后自动恢复系统代理。建议同时在侧边栏开启「开机自启（后台常驻）」，这样开机后 ProxySwitch 会在后台自动处理残留的系统代理，无需手动打开任何软件。另外也可以在 Clash Verge 设置中开启开机自启，或关机前先从托盘退出 Clash Verge。

**Q：需要开启 TUN 模式吗？**
A：不需要。系统代理模式下 `PROCESS-NAME` 规则同样有效（mihomo 会按本地连接反查进程）；开启 TUN 模式也可以正常工作。

**Q：关闭窗口或退出程序后，豁免还会生效吗？**
A：默认情况下关闭窗口不会退出程序——它会留在系统托盘继续后台运行，豁免规则持续生效并自动修复（可在侧边栏关闭「关闭窗口时最小化到托盘」，关闭后关闭窗口即退出）。只有通过托盘菜单「退出」、关闭托盘常驻后关闭窗口或结束进程才是真正退出：已经写入 Clash 的规则仍保留在 mihomo 内存和 `Merge.yaml` 中，豁免继续有效；但后台自检停止，Clash Verge 重启、切换 TUN、更新订阅或电脑重启后规则可能被重置，需要重新运行 ProxySwitch。开启「开机自启（后台常驻）」（默认开启）后，开机即自动在后台运行，无需手动打开。

**Q：怎么完全卸载 / 恢复原状？**
A：先把所有软件和网站的开关关掉（程序会自动恢复原来的模式并清理规则），在侧边栏关闭「开机自启（后台常驻）」（或删除注册表 `HKCU\Software\Microsoft\Windows\CurrentVersion\Run` 下的 `electron.app.ProxySwitch` 项），然后从托盘菜单退出程序，删除程序目录和 `%APPDATA%\ProxySwitch` 即可。如需手动恢复 Clash Verge 配置，可用 `%APPDATA%\ProxySwitch\backup\` 里的备份覆盖 `profiles\Merge.yaml` 和 `clash-verge.yaml`。

**Q：程序会上传我的数据吗？**
A：不会。程序完全本地运行，不联网、不收集任何信息；所有配置只保存在本机 `%APPDATA%\ProxySwitch\state.json`。

**Q：为什么个别软件豁免后还是走了代理？**
A：多数情况是该软件还有**辅助进程**在联网（例如抖音的 `douyin_tray.exe`、`douyin_guard.exe`，微信的 `WeixinExt.exe`，Steam 的 `steamwebhelper.exe`）。v1.0.2 起，豁免软件时会自动把同目录下正在运行的关联进程一起豁免；如果某个辅助进程不在同目录或当时没运行，可以在「软件」页用「+ 添加」手动把它加进来。另外确认 Clash Verge 正在运行且标题栏显示「豁免已生效」。

**Q：更新 Clash Verge 后 ProxySwitch 识别不到它 / 显示「Clash Verge 未运行」？**
A：Clash Verge 2.6.0 起改用服务模式运行 mihomo，命名管道名变成 `\\.\pipe\verge-mihomo-production-<hash>`，并且限制了 `PUT /configs` 只能加载服务目录内的配置文件。v1.0.2 已适配：自动枚举并连接实际的 mihomo 管道，改用配置内容（payload）热重载，不再受路径限制影响。如果仍显示未运行，请确认 Clash Verge 已启动并稍等 2–3 秒，或点击「重新应用」。

**Q：Microsoft Store 显示「初始化失败」/ 其他 UWP 应用连不上网？**
A：这是 Windows 对 UWP 应用（AppContainer）的回环隔离导致的：系统代理指向 `127.0.0.1:7897`，但 UWP 应用默认不能连接本机回环地址，请求根本到不了 Clash，和 ProxySwitch 的豁免规则无关。以管理员身份运行 PowerShell，给商店添加回环豁免即可：

```powershell
CheckNetIsolation.exe LoopbackExempt -a -n=Microsoft.WindowsStore_8wekyb3d8bbwe
CheckNetIsolation.exe LoopbackExempt -a -n=Microsoft.StorePurchaseApp_8wekyb3d8bbwe
```

然后完全关闭并重新打开 Microsoft Store。之后商店的流量会经过 Clash 并命中 `PROCESS-NAME,WinStore.App.exe,DIRECT` 规则直连（可在 ProxySwitch 里把 `WinStore.App.exe`、`StoreDesktopExtension.exe`、`WindowsPackageManagerServer.exe` 加入豁免）。如需撤销豁免：`CheckNetIsolation.exe LoopbackExempt -d -n=Microsoft.WindowsStore_8wekyb3d8bbwe`。

**Q：豁免软件偶尔会卡一下 / 偶尔短暂走代理？**
A：Clash Verge 更新订阅或重新应用配置时会重载 mihomo，所有连接会短暂中断；重载后 Clash Verge 会按自己的 `config.yaml` 恢复「全局」模式，ProxySwitch 需要再切回「规则」模式。v1.0.2 起会监听 Clash Verge 配置文件变化，重载后约 0.3 秒内切回规则模式（之前最长 2.5 秒）。也可以在 Clash Verge 里把订阅自动更新间隔调长（如 1440 分钟）来减少重载次数。

## 更新日志

所有版本的历史记录见 [CHANGELOG.md](CHANGELOG.md)，每个版本的安装包都保留在 [Releases](https://github.com/fly278/ProxySwitch/releases) 页面（新版本只新增、不覆盖旧版本）。

| 版本 | 日期 | 主要内容 |
| --- | --- | --- |
| [v1.1.1](https://github.com/fly278/ProxySwitch/releases/tag/v1.1.1) | 2027-01-01 | 防断网保护：未开 Clash Verge 时自动关闭失效的系统代理、恢复直连 |
| [v1.1.0](https://github.com/fly278/ProxySwitch/releases/tag/v1.1.0) | 2026-12-31 | 新增「国内直连 + 豁免」路由模式（默认）：大陆可直连的软件和网站直连、其余全部走代理 |
| [v1.0.2](https://github.com/fly278/ProxySwitch/releases/tag/v1.0.2) | 2026-12-27 | 适配 Clash Verge 2.6.0、关联进程自动豁免、配置重载后快速切回规则模式 |
| [v1.0.1](https://github.com/fly278/ProxySwitch/releases/tag/v1.0.1) | 2026-12-26 | 关闭窗口最小化到托盘、开机自启（后台常驻） |
| [v1.0.0](https://github.com/fly278/ProxySwitch/releases/tag/v1.0.0) | 2026-12-26 | 首个公开版本：按软件 / 按网站代理开关 |

## 项目结构

```
ProxySwitch/
├─ src/
│  ├─ main.js              # Electron 主进程（窗口、托盘、开机自启、IPC、图标提取、定时器、配置监听、关联进程）
│  ├─ preload.js           # 预加载脚本（contextBridge）
│  ├─ lib/
│  │  ├─ clash.js          # Clash Verge / mihomo 集成（Merge.yaml、运行时配置、命名管道 API）
│  │  ├─ engine.js         # 应用 / 自愈 / 恢复逻辑
│  │  ├─ scanner.js        # 软件扫描与过滤
│  │  ├─ scan.ps1          # PowerShell 扫描脚本
│  │  └─ store.js          # 状态持久化
│  └─ renderer/            # 界面（HTML / CSS / i18n / JS）
├─ assets/                 # 应用图标
├─ scripts/                # 图标生成与开发测试脚本
├─ docs/screenshots/       # 界面截图
├─ CHANGELOG.md            # 更新日志（所有版本的新增 / 变更 / 修复）
├─ package.json
└─ LICENSE
```

## 技术栈

- [Electron](https://www.electronjs.org/) 45（Windows x64）
- [yaml](https://www.npmjs.com/package/yaml)（读写 Clash Verge 的 YAML 配置）
- PowerShell（扫描本机软件）
- mihomo 命名管道 API（`PUT /configs`、`PATCH /configs`、`GET /rules`、`GET /configs`）

## 许可证

[MIT](LICENSE)
