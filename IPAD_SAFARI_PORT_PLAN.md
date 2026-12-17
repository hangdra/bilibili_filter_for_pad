# iPad 上运行「B站过滤器」：可行性与移植方案

- 日期：2026-12-15
- 目标：在 iPad 的 Safari 中继续使用本仓库的 Chrome MV3 扩展
- 当前状态：**未改动任何源码，也未生成 Xcode 工程**；本文件供你确认路线

## 0. 结论：不能“连上 iPad 后一键转换直接运行”

iPadOS 不允许直接加载未打包目录或 `.crx`，Safari 扩展必须是一个由 Xcode 构建、签名的原生 App 里内嵌的 Web Extension，然后：

1. 安装这个 App 到 iPad；
2. 在 iPad 的 Safari 设置里手动启用扩展，并授予 bilibili.com 的站点权限。

本机实际检查结果：

| 检查项 | 结果 |
| --- | --- |
| `xcodebuild` | 未安装 Xcode，仅 Command Line Tools |
| `xcrun safari-web-extension-converter` | 不存在（该工具随 Xcode 提供） |
| 通过 USB 连接的 iPad | 未检测到 |
| Apple 账号 / 签名 Team | 需要你本人登录，我不能代持凭据 |
| 现有扩展测试 | `node --test tests/shared.test.js`：22 项全部通过 |

因此本次没有执行“转换 + 安装”。下面方案 A 就是“连接 iPad 安装”的完整流程，但必须先装 Xcode 并登录 Apple 账号完成签名；这一步依赖你的设备和账号，无法由本会话代做。

---

## 1. 三条可选路线

| 路线 | 做法 | 需要 Xcode / 付费账号 | 稳定性 | 建议 |
| --- | --- | --- | --- | --- |
| **A. Safari 原生扩展** | Apple 转换器生成 Xcode 工程，签名安装到 iPad；长期可走 TestFlight / App Store | 需要 Xcode；长期使用建议付费开发者账号 | 最高，唯一长期方案 | **推荐** |
| **B. Orion 浏览器** | iPad 安装 Orion，开启 Chrome 扩展支持，从文件安装打包好的扩展 | 不需要 | Beta；MV3 后台、扩展线程稳定性有问题 | 适合零成本快速试验，不保证完整功能 |
| **C. 改写为用户脚本** | 把过滤逻辑改写成 userscript，用 Safari 的 Userscripts / Stay 等扩展运行 | 不需要 | 要重写后台、历史样本、统计等 | 不优先，工作量最大 |

> 说明：iPad 上的 Chrome 等第三方浏览器都使用 WebKit，不支持安装 Chrome 扩展；Safari 原生扩展是唯一“正常”的长期路线。Orion 是少数自己实现了 Chrome/Firefox 扩展支持的 iPad 浏览器。

---

## 2. 推荐路线 A：Safari 原生扩展

### 2.1 前置条件

- **Mac 上安装完整 Xcode**（App Store 下载），只装 Command Line Tools 不够；需要预留数十 GB 磁盘空间。
- **iPadOS 版本**：
  - 技术底线：**16.4+**。扩展使用 MV3 Service Worker，且通过 `importScripts('shared.js')` 加载共享代码；Safari 15.4–15.6 存在该调用失败的问题，Safari 16.4 才修复（[WebKit 16.4 说明](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/)）。
  - **推荐 18.4+**：扩展用到的 `alarms` API 在 iOS/iPadOS 18.4 才提供（[Apple 文档](https://developer.apple.com/documentation/webkit/wkwebextension/permission/alarms)），低于此版本的每日清理不会自动执行（当前代码有判空，不会崩溃）。
- **iPad 与 Mac 用数据线连接**，首次需要点“信任”；开启 iPad 的开发者模式。
- **Apple 账号**，二选一：

| | 免费 Personal Team | Apple Developer Program（US$99/年，以 Apple 官网为准） |
| --- | --- | --- |
| 真机有效期 | 安装后约 7 天，到期需重新签名安装 | 1 年 |
| 设备 / App 数量 | 有限（社区经验：每台设备最多 3 个 App） | 更多 |
| TestFlight / App Store | 不支持 | 支持 |
| 官方文档 | 真机测试要求加入开发者计划（[Running your Safari web extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)）；社区可用免费账号自签，但属于非官方支持 | 官方支持 |
| 适合 | 临时验证 | 长期自用或分享 |

> 只做验证时，也可以先在 Xcode 的 iPad 模拟器里跑，不需要付费账号；但模拟器不能替代真机验收。

### 2.2 转换与安装步骤（确认后执行）

```bash
# 1. 安装 Xcode 后，把命令行工具指向它
sudo xcode-select -s /Applications/Xcode.app/Contents/Developer
sudo xcodebuild -license accept

# 2. 查看转换器参数（不同 Xcode 版本选项略有差异）
xcrun safari-web-extension-converter --help

# 3. 生成 Xcode 工程
cd /Users/hangliu/Code/bili_filter_for_ipad
xcrun safari-web-extension-converter . \
  --project-location ./safari-project \
  --app-name BiliFilter \
  --bundle-identifier com.hangliu.bilifilter \
  --macos-only false
```

说明：

- `--macos-only false` 让较新的转换器同时生成 macOS + iOS 目标（参数来自 [Extension.js 的 Safari 构建文档](https://extension.js.org/docs/browsers/safari)）。如果你的 Xcode 版本不认识它，以 `xcrun safari-web-extension-converter --help` 为准。
- `--app-name` 建议用 ASCII（`BiliFilter`），避免 Xcode target 名称问题；`--bundle-identifier` 换成你自己的唯一反向域名。
- 转换器可能提示某些 manifest 键不支持；`minimum_chrome_version` 是 Chrome 专用键，可直接删除。
- 生成后打开 `safari-project/BiliFilter.xcodeproj`：

1. 选择 iOS target / scheme；
2. 在 **Signing & Capabilities** 里选择你的 Team（免费 Personal Team 或付费 Team），Bundle Identifier 改成唯一值；
3. Deployment Target 设为 16.4 或更高；
4. 连接 iPad，选择该 iPad 为运行目标，按 Run（⌘R）；
5. 若 iPad 提示开启开发者模式：设置 → 隐私与安全性 → 开发者模式，重启后生效；
6. 安装完成后，先在 iPad 上打开一次这个“壳” App；
7. 在 iPad 上启用扩展：**设置 → Safari → 扩展**（或 Safari → 更多菜单 → 扩展），打开 BiliFilter，并允许访问 `bilibili.com`。

### 2.3 长期使用方式

- **TestFlight（推荐个人长期使用）**：付费账号可上传构建，TestFlight 构建通常 90 天内有效，到期前重新上传即可，不需要每次连 Mac。App 仍需通过 App Store Connect 建一次记录。
- **App Store**：一次上架长期可用，需要 App 图标、隐私信息、App 审核；如果只是自己用，没必要走这一步。
- **免费账号**：每 7 天要重新从 Xcode 安装一次，适合验证，不适合日常长期使用。

### 2.4 分工：确认后我能做 / 需要你做

| 我能做 | 需要你做（涉及账号和硬件） |
| --- | --- |
| 预改 Safari 兼容问题（见第 3 节） | 安装 Xcode 并登录 Apple 账号 |
| 生成 Xcode 工程、跑转换器、写构建脚本 | 用数据线连接并信任 iPad、开启开发者模式 |
| 填写 Bundle ID / Team ID（Team ID 不是密码，可提供） | 在 Xcode 里点 Run 并完成首次安装 |
| 对照验收清单排查问题 | 在 iPad 设置中手动启用扩展 |
| 跑本地单元测试 | 决定用免费账号（7 天）还是付费账号 |

---

## 3. 代码审计：移植前需要处理或验证的点

已逐项检查 `manifest.json`、`background.js`、`content.js`、`options.js`、`popup.js` 及样式。

| 项目 | 当前情况 | Safari / iPad 差异 | 建议动作 |
| --- | --- | --- | --- |
| `chrome.*` 命名空间 | 全部使用 `chrome.*` | Safari 同时支持 `chrome.*` 和 `browser.*`（[Apple 兼容性文档](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility)） | 无需改命名空间 |
| MV3 Service Worker | `background.service_worker` + `importScripts('shared.js')` | 16.4 以下 `importScripts` 有已知问题 | 要求 iPadOS 16.4+；若必须支持更老系统，把 `shared.js` 合并进 `background.js` |
| `storage.local` 容量 | 权限只有 `storage`；历史样本上限 200,000 条 | Safari 默认仅 5 MB；实测样本大小：1 万条约 0.63 MB，5 万条约 3.15 MB，20 万条约 12.6 MB | **必须加 `unlimitedStorage` 权限**（Safari 16+ 不限容量） |
| `alarms` | 每日清理过期数据；回调式 `chrome.alarms.get(..., cb)` | 需要 iPadOS 18.4+；当前代码有 `chrome.alarms` 判空，低版本不会崩，但每日清理不生效 | 改为 Promise 写法并实测；低于 18.4 时在页面打开时补触发清理 |
| 打开设置页 | `chrome.runtime.openOptionsPage()`；失败则 `window.open(extensionUrl)` | `openOptionsPage` 在 iOS Safari 15+ 支持（[MDN](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/openOptionsPage)）；`window.open` 在 iOS 上可能被拦截 | 实测弹窗里的“过滤设置”按钮；必要时改由扩展内页面链接或 `tabs` API 打开 |
| 类型库拖拽 | 设置页支持 HTML5 拖放添加屏蔽类型 | iPad 触屏不支持桌面 HTML5 拖拽 | 已有“＋”按钮可点击添加、屏蔽栏可点击移除，基本功能可用；建议改提示文案并强化触摸操作 |
| CSV 导入 / 导出 | 导入用 `<input type=file>`；导出用 Blob + `<a download>` | 输入文件选单可用；扩展页面的下载行为在 iOS 上可能与桌面不同 | 真机验证；不行就改为 Web Share API 或展示可复制文本 |
| 弹窗 | 360px 固定宽度的 popup 双开关 | iOS 上扩展弹窗以浮层形式出现，行为需实测 | 真机验证；popup 异常时把开关入口补到设置页 |
| B 站页面结构 | 选择器针对桌面版 `.bili-video-card` 等 | 用 Mac / iPad UA 各请求一次 bilibili.com，返回的 HTML 中都有 `bili-video-card` 等桌面结构（仅 UA 探测，未在真机验证）；但 B 站仍可能按入口或宽度切到移动版 | iPad 上使用 Safari 的“请求桌面网站”；如被切到移动版则需要补移动版选择器 |
| `minimum_chrome_version` | 存在 | Chrome 专用，Safari 无用 | 删除 |
| 原生 iPad App | — | B 站 iPad 客户端是原生 App，浏览器扩展对其无效 | 只能打开 Safari 网页版使用 |
| App 图标 / 上架 | 已有 16/32/48/128 扩展图标 | 上架 App Store / TestFlight 需要壳 App 图标和隐私信息 | 上架时补 App Icon |

其余情况：

- 未使用 `fetch`、`XMLHttpRequest`、`eval`、内联脚本等常见受限能力；内容脚本、存储、消息通信和 `onChanged` 在 Safari 中都有对应支持。
- CSS 使用了 `:focus-visible`、`backdrop-filter`，未发现 `:has()`、`dvh` 等高风险特性；设置页有 880px / 560px 响应式断点，iPad 竖屏基本可用。
- 当前目录不是 git 仓库，正式改代码前建议先备份或初始化 git。

---

## 4. 真机验收清单（装好后逐项验证）

1. 设置中能启用扩展，Safari 地址栏/扩展菜单能看到它。
2. 打开 bilibili.com，视频屏蔽开关能隐藏/恢复符合条件的卡片。
3. 评论区关键词/表情屏蔽生效，次级回复开关生效。
4. 弹窗里两个开关能实时生效；“过滤设置”能打开。
5. 设置页能保存阈值、类型、关键词等；类型库用“＋”按钮可添加屏蔽。
6. 浏览一段时间后历史样本有增长；达到 10,000 条后组合屏蔽生效。
7. CSV 导入、导出可用。
8. （iPadOS 18.4+）等待/模拟每日清理，过期样本能自动清除。
9. 缩放、横竖屏、软键盘输入设置时无遮挡或无法点击的问题。
10. 后台被系统挂起后，重新打开 B 站页面，开关状态和样本仍正常。

---

## 5. 备选方案 B：Orion（零成本、先验证）

1. App Store 安装 **Orion Browser**（Kagi 出品）。
2. Orion 设置里开启 Chrome/Firefox 扩展支持（文档：[Orion iOS & iPadOS Web Extension Support](https://help.kagi.com/orion/browser-extensions/ios-ipados-extensions.html)）。
3. 扩展管理页右上角菜单 → Extensions → **＋ → Install from File**，安装本地打包的扩展文件（社区反馈用 `.crx` 或把 `.crx` 当 zip 安装可行，具体以 Orion 当前版本为准）。
4. 安装后在 Orion 中打开 bilibili.com 测试。

限制与风险：

- Orion 的扩展支持仍是 Beta；iOS 上扩展线程会被系统回收，MV3 Service Worker 的支持情况在社区里长期有争议，可能表现为扩展无法加载、后台不工作或样本/统计不完整。
- 这个扩展的过滤主体在 content script，理论上部分功能可能可用；但历史样本、开关同步、每日清理依赖后台，不能保证。
- 不需要 Xcode 和开发者账号，适合作为“先看能不能用”的试验，不适合承诺长期稳定。

如果确认走 B，我可以先做一份“Orion 试验包”（压缩扩展目录，必要时把后台逻辑降级为无 Service Worker 的版本），但它的优先级低于方案 A。

---

## 6. 方案 C 简述（不推荐）

把过滤逻辑改写成 userscript，用 Safari 里的 Userscripts / Stay 等脚本管理器运行。好处是不需要 Mac、Xcode、开发者账号；代价是扩展的后台任务、10,000 条历史样本校准、跨标签页同步、统计、CSV 导入导出、设置页都要重新设计和实现，等于重做一个轻量版。只有在你完全无法接触 Mac / Xcode、且 Orion 也失败时才建议考虑。

---

## 7. 需要你确认的问题

1. **iPad 的 iPadOS 版本是多少？**（决定能否用 `alarms`；低于 16.4 需要额外改后台加载方式）
2. **选哪条路线：A（Safari 原生）、B（Orion 试验）、C（userscript 重写）？**
3. 如果选 A：
   - 你是否愿意在这台 Mac 上安装 Xcode，并用数据线连接 iPad？
   - 你打算用免费 Personal Team（7 天要重装）还是付费 Apple Developer Program（可 TestFlight / App Store）？
   - 是否接受“每次重建/上架都要在 Xcode 里操作签名”的成本？
4. 是否同意我在你确认后先做这些兼容性改动：加 `unlimitedStorage`、删除 `minimum_chrome_version`、alarms 改 Promise 风格并补低版本兜底、补充 iOS 操作提示？这些改动不影响桌面 Chrome 版使用。
5. 你主要在 B 站网页版用，还是希望过滤 iPad 原生 App？原生 App 无法被任何浏览器扩展过滤。

**我的建议**：如果希望长期稳定使用，走 **A + 付费开发者账号的 TestFlight**；如果只想先零成本验证，走 **B**；确认后我先做第 3 节的兼容性修改和构建脚本，再按你的设备情况逐步执行。

---

## 参考

- [Running your Safari web extension](https://developer.apple.com/documentation/safariservices/running-your-safari-web-extension)
- [Packaging a web extension for Safari](https://developer.apple.com/documentation/safariservices/packaging-a-web-extension-for-safari)
- [Assessing your Safari web extension’s browser compatibility](https://developer.apple.com/documentation/safariservices/assessing-your-safari-web-extension-s-browser-compatibility)
- [WKWebExtension.Permission.alarms（iOS/iPadOS 18.4 引入）](https://developer.apple.com/documentation/webkit/wkwebextension/permission/alarms)
- [WebKit Features in Safari 16.4](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/)
- [MDN: runtime.openOptionsPage](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/runtime/openOptionsPage)
- [Orion iOS & iPadOS Web Extension Support](https://help.kagi.com/orion/browser-extensions/ios-ipados-extensions.html)
- [Extension.js: Building Safari extensions（含 `--macos-only false` 参数说明）](https://extension.js.org/docs/browsers/safari)
- [Apple Developer Program](https://developer.apple.com/programs/)
