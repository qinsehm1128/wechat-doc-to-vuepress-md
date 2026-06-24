// WebDAV 客户端：在扩展的后台 Service Worker 中向 WebDAV 服务器上传文件。
// 使用标准的 PUT / MKCOL / PROPFIND 方法，配合 HTTP Basic 认证。
export class WebDavClient {
  constructor({ url, username, password } = {}) {
    if (!url) {
      throw new Error('WebDAV 服务器地址未配置')
    }
    // 统一以 / 结尾，便于拼接相对路径。
    this.baseUrl = url.endsWith('/') ? url : url + '/'
    this.username = username || ''
    this.password = password || ''
  }

  authHeader() {
    if (!this.username && !this.password) return {}
    // btoa 仅支持 latin1，先做 UTF-8 编码再 base64，避免中文用户名/密码出错。
    const token = btoa(unescape(encodeURIComponent(`${this.username}:${this.password}`)))
    return { Authorization: `Basic ${token}` }
  }

  // 将仓库相对路径解析为完整 URL，并对每个路径段做编码（保留斜杠）。
  resolve(path) {
    const clean = String(path).replace(/^\/+/, '')
    const encoded = clean
      .split('/')
      .map((segment) => encodeURIComponent(segment))
      .join('/')
    return this.baseUrl + encoded
  }

  // 自顶向下逐级创建目录（WebDAV 要求父集合存在后才能 PUT 文件）。
  async ensureDir(dirPath) {
    const parts = String(dirPath).split('/').filter(Boolean)
    let current = ''
    for (const part of parts) {
      current += (current ? '/' : '') + part
      const url = this.resolve(current) + '/'
      try {
        const res = await fetch(url, {
          method: 'MKCOL',
          headers: this.authHeader(),
        })
        // 201 已创建；405/301/302 通常表示集合已存在；其它 <400 也视为成功。
        if (res.status >= 400 && res.status !== 405) {
          // 目录已存在的服务器实现各异，这里不抛错，交由后续 PUT 暴露真正的失败。
        }
      } catch (e) {
        // 网络错误时继续尝试 PUT，让 PUT 给出更明确的错误信息。
      }
    }
  }

  // 上传单个文件，必要时先创建其父目录。
  async uploadFile(path, body, contentType) {
    const dir = String(path).split('/').slice(0, -1).join('/')
    if (dir) await this.ensureDir(dir)

    const res = await fetch(this.resolve(path), {
      method: 'PUT',
      headers: {
        ...this.authHeader(),
        'Content-Type': contentType || 'application/octet-stream',
      },
      body,
    })

    if (!res.ok) {
      throw new Error(`WebDAV 上传失败 (${res.status} ${res.statusText}): ${path}`)
    }
    return { status: res.status, url: this.resolve(path) }
  }

  // 测试连接：对基地址发起 PROPFIND（Depth: 0）。
  async testConnection() {
    let res
    try {
      res = await fetch(this.baseUrl, {
        method: 'PROPFIND',
        headers: { ...this.authHeader(), Depth: '0' },
      })
    } catch (e) {
      throw new Error(`无法连接到服务器：${e.message}`)
    }
    if (res.status === 207 || res.ok) return true
    if (res.status === 401) throw new Error('认证失败：用户名或密码错误 (401)')
    if (res.status === 403) throw new Error('无权限访问该地址 (403)')
    if (res.status === 404) throw new Error('地址不存在 (404)，请检查 URL')
    throw new Error(`连接失败 (${res.status} ${res.statusText})`)
  }
}
