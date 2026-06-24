import { WebDavClient } from './lib/webdav.js'
import { S3Client } from './lib/s3.js'

let filenamePrefix = ''

const STORAGE_KEY = 'remoteStorageConfig'

const DEFAULT_CONFIG = {
  webdav: { enabled: false, url: '', username: '', password: '' },
  s3: {
    enabled: false,
    endpoint: '',
    region: 'us-east-1',
    bucket: '',
    accessKeyId: '',
    secretAccessKey: '',
    pathStyle: true,
  },
  paths: {
    markdownDir: 'src/zh/news',
    imageDir: 'src/.vuepress/public/assets/img',
  },
}

async function loadConfig() {
  const stored = await chrome.storage.local.get(STORAGE_KEY)
  const cfg = stored[STORAGE_KEY] || {}
  return {
    webdav: { ...DEFAULT_CONFIG.webdav, ...(cfg.webdav || {}) },
    s3: { ...DEFAULT_CONFIG.s3, ...(cfg.s3 || {}) },
    paths: { ...DEFAULT_CONFIG.paths, ...(cfg.paths || {}) },
  }
}

// 拼接路径段：去掉空段与多余斜杠，且不带前导斜杠。
function joinPath(...segments) {
  return segments
    .map((s) => String(s == null ? '' : s).replace(/^\/+|\/+$/g, ''))
    .filter(Boolean)
    .join('/')
}

const MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  bmp: 'image/bmp',
}

function mimeForExt(ext) {
  return MIME_BY_EXT[String(ext || '').toLowerCase()] || 'application/octet-stream'
}

function notify(title, message) {
  try {
    chrome.notifications.create({
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icon.png'),
      title,
      message,
    })
  } catch (e) {
    /* 通知不可用时忽略 */
  }
}

// 向弹窗广播上传进度（弹窗已关闭时静默失败）。
function reportProgress(done, total, message) {
  chrome.runtime
    .sendMessage({ action: 'uploadProgress', done, total, message })
    .catch(() => {})
}

// 核心：将 Markdown 文档与图片上传到所有已启用的存储目标。
async function handleUpload(payload) {
  const { category, filename, markdownDoc, images = [] } = payload || {}
  if (!filename) throw new Error('缺少文件名')

  const config = await loadConfig()
  const targets = []
  if (config.webdav.enabled) {
    targets.push({ type: 'WebDAV', client: new WebDavClient(config.webdav) })
  }
  if (config.s3.enabled) {
    targets.push({ type: 'S3', client: new S3Client(config.s3) })
  }
  if (targets.length === 0) {
    throw new Error('未启用任何远程存储，请先在「设置」中配置 WebDAV 或 S3')
  }

  const mdPath = joinPath(config.paths.markdownDir, `${filename}.md`)
  const total = images.length + 1
  let done = 0
  const failures = []

  // 1) 上传 Markdown 文档。
  const mdBytes = new TextEncoder().encode(markdownDoc || '')
  for (const target of targets) {
    await target.client.uploadFile(mdPath, mdBytes, 'text/markdown')
  }
  done++
  reportProgress(done, total, `已上传文档 ${filename}.md`)

  // 2) 逐张下载并上传图片。
  for (const img of images) {
    const ext = img.ext || 'png'
    const imgPath = joinPath(config.paths.imageDir, category, `${filename}-${img.index}.${ext}`)

    let bytes
    let contentType
    try {
      const resp = await fetch(img.url)
      if (!resp.ok) throw new Error(`下载失败 ${resp.status}`)
      bytes = new Uint8Array(await resp.arrayBuffer())
      contentType = resp.headers.get('content-type') || mimeForExt(ext)
    } catch (e) {
      failures.push(`图片 ${img.index} 下载失败: ${e.message}`)
      done++
      reportProgress(done, total, `图片 ${img.index} 下载失败`)
      continue
    }

    try {
      for (const target of targets) {
        await target.client.uploadFile(imgPath, bytes, contentType)
      }
    } catch (e) {
      failures.push(`图片 ${img.index} 上传失败: ${e.message}`)
    }
    done++
    reportProgress(done, total, `已上传图片 ${img.index + 1}/${images.length}`)
  }

  const targetNames = targets.map((t) => t.type).join('、')
  if (failures.length > 0) {
    notify('上传完成（部分失败）', `${filename}：${failures.length} 项失败 → ${targetNames}`)
  } else {
    notify('上传成功', `${filename} 已上传到 ${targetNames}`)
  }

  return {
    mdPath,
    imageCount: images.length,
    targets: targets.map((t) => t.type),
    failures,
  }
}

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'fetchMarkdownForPopup') {
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(
        tabs[0].id,
        { action: 'getMarkdown' },
        function (response) {
          if (response && response.markdown) {
            sendResponse({ markdown: response.markdown })
          }
        }
      )
    })
    return true // 保持sendResponse函数在异步响应后仍然有效
  } else if (request.action === 'downloadImages') {
    filenamePrefix = request.prefix
    // 发送请求给content以拿到本页面的图片
    chrome.tabs.query({ active: true, currentWindow: true }, function (tabs) {
      chrome.tabs.sendMessage(tabs[0].id, {
        action: 'downloadImagesFromContent',
      })
    })
  } else if (request.action === 'downloadImage' && request.url) {
    // 使用chrome.downloads API下载图片
    chrome.downloads.download({
      url: request.url,
      filename: `${filenamePrefix}/${filenamePrefix}-${request.index}.png`, // 你可以根据需要修改文件名的格式
      saveAs: false, // 这里设置为false表示不弹出另存为对话框，直接下载到默认位置
    })
  } else if (request.action === 'uploadArticle') {
    handleUpload(request.payload)
      .then((result) => sendResponse({ ok: true, result }))
      .catch((err) => sendResponse({ ok: false, error: err.message }))
    return true // 异步响应
  } else if (request.action === 'testWebdav') {
    Promise.resolve()
      .then(() => new WebDavClient(request.config).testConnection())
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }))
    return true
  } else if (request.action === 'testS3') {
    Promise.resolve()
      .then(() => new S3Client(request.config).testConnection())
      .then(() => sendResponse({ ok: true }))
      .catch((err) => sendResponse({ ok: false, error: err.message }))
    return true
  }
})
