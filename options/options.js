// 远程存储设置页：读写 chrome.storage.local，并通过后台进行连接测试。
const STORAGE_KEY = 'remoteStorageConfig'

const DEFAULTS = {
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

const $ = (id) => document.getElementById(id)

function setStatus(el, message, type) {
  el.textContent = message || ''
  el.className = 'inline-status' + (type ? ' ' + type : '')
}

// 将存储中的配置回填到表单。
async function loadConfig() {
  const stored = await chrome.storage.local.get(STORAGE_KEY)
  const cfg = stored[STORAGE_KEY] || {}
  const webdav = { ...DEFAULTS.webdav, ...(cfg.webdav || {}) }
  const s3 = { ...DEFAULTS.s3, ...(cfg.s3 || {}) }
  const paths = { ...DEFAULTS.paths, ...(cfg.paths || {}) }

  $('webdav-enabled').checked = webdav.enabled
  $('webdav-url').value = webdav.url
  $('webdav-username').value = webdav.username
  $('webdav-password').value = webdav.password

  $('s3-enabled').checked = s3.enabled
  $('s3-endpoint').value = s3.endpoint
  $('s3-region').value = s3.region
  $('s3-bucket').value = s3.bucket
  $('s3-access-key').value = s3.accessKeyId
  $('s3-secret-key').value = s3.secretAccessKey
  $('s3-path-style').checked = s3.pathStyle

  $('path-md').value = paths.markdownDir
  $('path-img').value = paths.imageDir
}

// 从表单收集配置对象。
function collectConfig() {
  return {
    webdav: {
      enabled: $('webdav-enabled').checked,
      url: $('webdav-url').value.trim(),
      username: $('webdav-username').value,
      password: $('webdav-password').value,
    },
    s3: {
      enabled: $('s3-enabled').checked,
      endpoint: $('s3-endpoint').value.trim(),
      region: $('s3-region').value.trim() || 'us-east-1',
      bucket: $('s3-bucket').value.trim(),
      accessKeyId: $('s3-access-key').value.trim(),
      secretAccessKey: $('s3-secret-key').value,
      pathStyle: $('s3-path-style').checked,
    },
    paths: {
      markdownDir: $('path-md').value.trim() || DEFAULTS.paths.markdownDir,
      imageDir: $('path-img').value.trim() || DEFAULTS.paths.imageDir,
    },
  }
}

async function saveConfig() {
  await chrome.storage.local.set({ [STORAGE_KEY]: collectConfig() })
  setStatus($('save-status'), '✓ 设置已保存', 'success')
  setTimeout(() => setStatus($('save-status'), ''), 2500)
}

// 通过后台 Service Worker 进行连接测试（后台具备跨域权限）。
function testConnection(action, configKey, statusEl) {
  const cfg = collectConfig()[configKey]
  setStatus(statusEl, '正在测试…', 'pending')
  chrome.runtime.sendMessage({ action, config: cfg }, (response) => {
    if (chrome.runtime.lastError) {
      setStatus(statusEl, '✗ ' + chrome.runtime.lastError.message, 'error')
      return
    }
    if (response && response.ok) {
      setStatus(statusEl, '✓ 连接成功', 'success')
    } else {
      setStatus(statusEl, '✗ ' + (response ? response.error : '连接失败'), 'error')
    }
  })
}

document.addEventListener('DOMContentLoaded', () => {
  loadConfig()
  $('save').addEventListener('click', saveConfig)
  $('test-webdav').addEventListener('click', () =>
    testConnection('testWebdav', 'webdav', $('webdav-status'))
  )
  $('test-s3').addEventListener('click', () =>
    testConnection('testS3', 's3', $('s3-status'))
  )
})
