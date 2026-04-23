# Google Ads YouTube Batch Uploader

一个面向 `ads.google.com` 页面场景的 Chrome 扩展，用来批量选择 YouTube 视频素材。

它的工作方式不是调用 Google Ads API，而是在页面里模拟人工操作流程：打开媒体选择器、切到 YouTube 搜索、逐条填入链接、选择结果，并在最后统一保存。

## 适用场景

- 需要在 Google Ads 中连续添加多条 YouTube 视频素材
- 想减少重复的“点开选择器 -> 粘贴链接 -> 选择结果”操作
- 页面结构有轻微变动时，希望还能通过自定义选择器继续使用

## 功能特性

- 支持一次粘贴多条 YouTube 链接
- 按顺序逐条处理链接
- 支持自动保存或手动保存
- 支持中途停止任务
- 显示最近 12 条运行日志
- 支持在设置页自定义关键 CSS 选择器
- 支持调整每条任务之间的执行间隔
- 支持配置每次输入链接后的等待时间

## 项目结构

```text
.
├── manifest.json      # Chrome Extension Manifest V3 配置
├── background.js      # 批处理任务调度、状态维护、消息转发
├── content.js         # 注入 Google Ads 页面，执行实际 DOM 自动化
├── popup.html         # Side Panel 界面
├── popup.js           # 面板交互逻辑
├── options.html       # 设置页
├── options.js         # 选择器与间隔配置逻辑
├── popup.css          # 面板样式
├── options.css        # 设置页样式
├── assets/            # logo 资源
└── icons/             # 扩展图标
```

## 安装方式

1. 打开 Chrome，进入 `chrome://extensions/`
2. 打开右上角“开发者模式”
3. 点击“加载已解压的扩展程序”
4. 选择当前项目目录：
   `/Users/qiancong/Documents/ai-coding/uac-ad-upload-tool`

安装完成后，扩展会出现在浏览器工具栏中，并可在 Google Ads 页面通过 Side Panel 使用。

## 使用方法

1. 打开 `https://ads.google.com/` 中需要添加视频素材的页面
2. 点击扩展图标，打开侧边面板
3. 在 `YouTube 链接` 文本框中粘贴多个链接
4. 每行输入 1 条链接，支持以下域名
   - `youtube.com`
   - `www.youtube.com`
   - `youtu.be`
5. 根据需要决定是否开启 `自动保存`
6. 点击 `开始`
7. 观察状态、进度和运行日志
8. 如需终止任务，点击 `停止`

## 自动保存说明

- 开启 `自动保存`：
  所有链接处理完成后，扩展会尝试自动点击页面中的保存按钮
- 关闭 `自动保存`：
  扩展只负责把视频逐条选好，最后由你手动点击页面保存

这在你想先人工检查一次素材选择结果时会很有用。

## 设置页说明

扩展提供了一个 `options` 设置页，可以调整以下内容：

- `intervalMs`
  每条链接之间的处理间隔，默认 `600ms`，允许范围 `100ms - 5000ms`
- `inputWaitSeconds`
  每次输入 YouTube 链接后的等待时间，默认 `1.3s`，允许范围 `0s - 10s`
- `videoSection`
  视频区域容器选择器
- `addAssetButton`
  打开媒体选择器的按钮选择器
- `youtubeTab`
  “搜索 YouTube”标签选择器
- `youtubeInput`
  YouTube 链接输入框选择器
- `searchResultItem`
  搜索结果项选择器
- `saveButton`
  最终保存按钮选择器

当 Google Ads 页面结构变化，默认选择器失效时，可以在这里微调。

## 工作原理

扩展主要由两部分组成：

- `background.js`
  负责维护每个标签页的批处理任务状态、接收面板消息、串行调度每条链接的处理流程
- `content.js`
  负责在 Google Ads 页面中查找元素、输入 YouTube 链接、点击搜索结果，以及最终点击保存按钮

整体流程如下：

1. Side Panel 收集链接和开关状态
2. `background.js` 创建当前标签页任务
3. 按顺序向 `content.js` 发送 `PROCESS_LINK`
4. `content.js` 在页面中执行自动化操作
5. 所有链接完成后，根据配置决定是否执行 `FINALIZE_SAVE`

## 当前限制

- 仅支持在 `https://ads.google.com/*` 页面运行
- 强依赖页面 DOM 结构，Google Ads 改版后可能需要调整选择器
- 只接受合法的 YouTube 链接，其他 URL 会被过滤
- 这是页面自动化方案，不保证适用于所有 Ads 页面语言、布局或实验版本
- 如果页面加载较慢，可能需要适当增大 `intervalMs`
- 如果 YouTube 搜索结果出现较慢，可以适当增大 `inputWaitSeconds`

## 开发与调试

这是一个纯前端 Chrome 扩展项目，不依赖构建工具。

本地调试方式：

1. 修改代码后回到 `chrome://extensions/`
2. 点击该扩展卡片上的刷新按钮
3. 重新打开 Google Ads 页面或侧边面板进行验证
4. 如需查看报错，可打开：
   - 扩展的 service worker 控制台
   - 当前 Ads 页面的 DevTools Console

## 权限说明

扩展当前使用了以下权限：

- `activeTab`
- `storage`
- `scripting`
- `tabs`
- `sidePanel`

Host 权限：

- `https://ads.google.com/*`

这些权限用于读取当前标签页、注入内容脚本、保存用户配置，以及在 Google Ads 页面中执行自动化操作。

## 注意事项

- 请在自己的可控测试环境中先验证流程，再用于正式广告账户
- 请确认你的使用方式符合 Google Ads 平台规则与账号安全要求
- 若页面出现弹窗、遮罩、权限提示或网络波动，自动化流程可能被打断

## License

本项目使用 `MIT` 协议，详见 `LICENSE`。

## 发布说明

正式发布说明见 `RELEASE.md`，适合在打包、交付或准备上架前作为版本说明基础。
