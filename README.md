# 微信文章转 vuepress-md 文档

## 简介 📖

🚀 此 Chrome 扩展专为将微信公众号文章无缝转换成 VuePress 支持的 Markdown 格式而设计。它不仅自动化生成 Frontmatter 头部，还能下载文档和相关图片，极大简化了整个转换流程。虽然主要为 [dromara 官网](https://github.com/dromara/dromara.github.io) 定制，也欢迎广泛用于各种微信公众号文章的转换工作，即便可能需要微调 frontmatter 或图片路径。请随意 fork 并按需调整！

📦 与 mdnice 编辑器完美兼容，确保表格、代码块和标题等 Markdown 元素无损转换。

🖼️ 对于微信公众号的图片，由于存在版权问题通常不能在其他地方直接引用。通过此插件，您可以将图片下载到本地，无障碍展示。

## 安装指南 📦

### 从 Chrome 应用商店安装

您可以方便地从 Chrome 应用商店安装此扩展程序：

- 直接访问 [微信文章转 vuepress-md 文档](https://chromewebstore.google.com/detail/%E5%BE%AE%E4%BF%A1%E6%96%87%E7%AB%A0%E8%BD%ACvuepress-md%E6%96%87%E6%A1%A3/blapejlcolppjekempmodkbofkkgmaop?hl=zh-CN&utm_source=ext_sidebar) 安装。
- 或者，在 Chrome 应用商店搜索“微信文章转 vuepress-md 文档”。

### 通过 GitHub 仓库手动安装

如果您希望手动安装扩展程序，可以按照以下步骤操作：

1. 克隆扩展程序仓库到本地：

   ```bash
   git clone https://github.com/Cicici-Shi/wechat-doc-to-vuepress-md.git
   ```

2. 在本地文件系统中，找到克隆的仓库文件夹。

3. 在 Chrome 浏览器中，打开“扩展程序”页面（通过地址栏输入 `chrome://extensions/`）。

4. 启用页面右上角的“开发者模式”。

5. 点击“加载已解压的扩展程序”，并选择克隆的仓库文件夹。

6. 扩展程序现在应该已经添加到您的浏览器中。在“扩展程序”页面，找到您的扩展程序。

7. 点击扩展程序旁边的“固定”图标，将其固定到工具栏上。

现在，您应该能看到扩展程序的图标显示在 Chrome 工具栏上，点击即可使用。

## 使用指南 🛠️

![例图](https://raw.githubusercontent.com/Cicici-Shi/wechat-doc-to-vuepress-md/main/example.png)

1. **生成 Frontmatter：**
   从扩展的弹出界面中，选择文章分类，并为您的 Markdown 文件及图片前缀输入文件名。点击“生成 Frontmatter”，Markdown 文件头部信息将自动填充。

2. **下载 Markdown 文档：**
   点击“下载文档”，立即下载转换好的 Markdown 文档。
   对于 dromara 官网，下载后，直接将文件放入`src/zh/news`目录。

3. **下载文章图片：**
   “下载图片”功能允许您下载文章中全部图片，内部命名规则为输入的文件名加上序号。所有图片默认归类到单个文件夹，之后，您只需在这个文件夹中全选复制并粘贴到本地即可。
   在 dromara 官网中，简单将整个文件夹内容复制到`src/.vuepress/public/assets/img/news`路径即可。

## 上传到远程存储 ☁️

除了下载到本地，您还可以将解析后的文档和图片一键上传到 **WebDAV** 或 **S3（兼容）** 存储。

### 配置存储

1. 点击扩展弹窗中的 **“⚙ 设置”** 按钮，打开设置页。
2. 按需启用并填写：
   - **WebDAV：** 服务器地址、用户名、密码（支持 Nextcloud、坚果云等）。
   - **S3（兼容）：** Endpoint、Bucket、Region、Access Key / Secret Key。自建 MinIO 等服务请勾选 **Path-Style**；AWS S3 / Cloudflare R2 可关闭。
3. **上传路径**（带默认值，可按项目结构调整）：
   - **Markdown 目录：** 文档上传到「目录/文件名.md」，默认 `src/zh/news`。
   - **图片目录：** 图片上传到「目录/分类/文件名-序号.扩展名」，默认 `src/.vuepress/public/assets/img`。请确保该目录在网站中对应 `/assets/img` 访问路径，文档中的图片引用才能正确显示。
4. 点击 **“测试连接”** 验证配置，再点击 **“保存设置”**。

> 凭证仅保存在浏览器本地（`chrome.storage.local`），不会上传到任何第三方。

### 上传文章

在微信公众号文章页打开弹窗，填写文件名（建议先点击“生成 Frontmatter”），然后点击 **“上传到远程存储”**。扩展会自动：

- 将带 frontmatter、且图片路径已本地化的 Markdown 文档上传到 Markdown 目录；
- 下载文章中的全部图片并上传到图片目录，命名与文档内的引用保持一致。

若同时启用了 WebDAV 和 S3，会一并上传到两者。上传进度与结果会显示在弹窗底部，完成后还会弹出系统通知。

## 注意事项 ⚠️

- 🔄 如果新文章包含之前文章已用过的图片，请优先复用旧链接，以节省存储空间并减轻克隆或部署的负担。
- 🖼️ 封面图片默认选用第一张图片，您也可以自行选择其他图片作为封面。
- 📊 表格转换基于增强后的 GFM 规则：无表头的表格会以首行作表头、合并单元格（colspan/rowspan）会展开补齐以保证列对齐、单元格内的 `|` 与换行会被转义为 `\|` 与 `<br>`。受 Markdown 表格能力所限，合并单元格只能展开为普通单元格（内容置于左上角，其余留空）。
