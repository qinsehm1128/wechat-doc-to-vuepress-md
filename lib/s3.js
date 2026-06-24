// 兼容 S3 协议的最小客户端，使用 AWS Signature V4 签名（基于 Web Crypto）。
// 适用于 AWS S3、MinIO、Cloudflare R2、Backblaze B2 等兼容服务。
const encoder = new TextEncoder()

function toHex(buffer) {
  const bytes = new Uint8Array(buffer)
  let out = ''
  for (let i = 0; i < bytes.length; i++) {
    out += bytes[i].toString(16).padStart(2, '0')
  }
  return out
}

async function sha256Hex(data) {
  const buf = typeof data === 'string' ? encoder.encode(data) : data
  const digest = await crypto.subtle.digest('SHA-256', buf)
  return toHex(digest)
}

async function hmac(key, data) {
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    key,
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  )
  const sig = await crypto.subtle.sign('HMAC', cryptoKey, encoder.encode(data))
  return new Uint8Array(sig)
}

async function deriveSigningKey(secret, dateStamp, region, service) {
  const kDate = await hmac(encoder.encode('AWS4' + secret), dateStamp)
  const kRegion = await hmac(kDate, region)
  const kService = await hmac(kRegion, service)
  return hmac(kService, 'aws4_request')
}

// 对对象 Key 做路径编码：逐段编码，保留斜杠。
function encodeKey(key) {
  return String(key)
    .replace(/^\/+/, '')
    .split('/')
    .map((segment) => encodeURIComponent(segment))
    .join('/')
}

// 返回 SigV4 所需的两种时间格式。
function amzDates() {
  const iso = new Date().toISOString() // 2026-06-24T12:34:56.789Z
  const amzDate = iso.replace(/[:-]|\.\d{3}/g, '') // 20260624T123456Z
  const dateStamp = amzDate.slice(0, 8) // 20260624
  return { amzDate, dateStamp }
}

export class S3Client {
  constructor({ endpoint, region, bucket, accessKeyId, secretAccessKey, pathStyle } = {}) {
    if (!endpoint) throw new Error('S3 Endpoint 未配置')
    if (!bucket) throw new Error('S3 Bucket 未配置')
    if (!accessKeyId || !secretAccessKey) throw new Error('S3 Access Key / Secret Key 未配置')

    let u
    try {
      u = new URL(endpoint)
    } catch (e) {
      throw new Error('S3 Endpoint 格式不正确，需以 http(s):// 开头')
    }
    this.protocol = u.protocol
    this.endpointHost = u.host // 含端口
    this.region = region || 'us-east-1'
    this.bucket = bucket
    this.accessKeyId = accessKeyId
    this.secretAccessKey = secretAccessKey
    // 默认 path-style，兼容 MinIO 等自建服务；AWS / R2 可关闭使用虚拟主机风格。
    this.pathStyle = pathStyle !== false
  }

  // 根据 path-style / virtual-hosted 计算请求的 host 与 path。
  // key 为空时表示针对 Bucket 本身的操作（如连接测试的 HEAD Bucket）。
  buildTarget(key) {
    const encodedKey = encodeKey(key)
    if (this.pathStyle) {
      const path = encodedKey ? `/${this.bucket}/${encodedKey}` : `/${this.bucket}`
      return { host: this.endpointHost, path }
    }
    return {
      host: `${this.bucket}.${this.endpointHost}`,
      path: `/${encodedKey}`,
    }
  }

  async signedFetch(method, key, body, contentType) {
    const { host, path } = this.buildTarget(key)
    const { amzDate, dateStamp } = amzDates()
    const payloadHash = await sha256Hex(body || '')

    // 参与签名的请求头（host 由浏览器自动设置，但必须纳入签名）。
    const signHeaders = {
      host,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    }
    if (contentType) signHeaders['content-type'] = contentType

    const sortedNames = Object.keys(signHeaders).sort()
    const canonicalHeaders = sortedNames.map((h) => `${h}:${signHeaders[h]}\n`).join('')
    const signedHeaders = sortedNames.join(';')

    const canonicalRequest = [
      method,
      path,
      '', // canonical query string（本客户端不使用查询参数）
      canonicalHeaders,
      signedHeaders,
      payloadHash,
    ].join('\n')

    const scope = `${dateStamp}/${this.region}/s3/aws4_request`
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      await sha256Hex(canonicalRequest),
    ].join('\n')

    const signingKey = await deriveSigningKey(this.secretAccessKey, dateStamp, this.region, 's3')
    const signature = toHex(await hmac(signingKey, stringToSign))
    const authorization =
      `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`

    // Host 是浏览器禁止手动设置的请求头，发送时不再带上（它会自动匹配 URL）。
    const fetchHeaders = {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    }
    if (contentType) fetchHeaders['Content-Type'] = contentType

    const url = `${this.protocol}//${host}${path}`
    return fetch(url, { method, headers: fetchHeaders, body: body || undefined })
  }

  // 上传单个对象。
  async uploadFile(key, body, contentType) {
    const res = await this.signedFetch('PUT', key, body, contentType)
    if (!res.ok) {
      let detail = ''
      try {
        detail = (await res.text()).slice(0, 300)
      } catch (e) {
        /* 忽略读取错误 */
      }
      throw new Error(`S3 上传失败 (${res.status} ${res.statusText}): ${key} ${detail}`)
    }
    const { host, path } = this.buildTarget(key)
    return { status: res.status, url: `${this.protocol}//${host}${path}` }
  }

  // 测试连接：对 Bucket 根发起 HEAD，验证凭证与 Bucket 可用性。
  async testConnection() {
    let res
    try {
      res = await this.signedFetch('HEAD', '', null, null)
    } catch (e) {
      throw new Error(`无法连接到服务器：${e.message}`)
    }
    if (res.ok) return true
    if (res.status === 403) throw new Error('认证失败或无权访问该 Bucket (403)，请检查 Access Key / Secret')
    if (res.status === 404) throw new Error('Bucket 不存在 (404)')
    if (res.status === 400 || res.status === 301) throw new Error('请求被拒绝，可能是 Region 配置不正确')
    throw new Error(`连接失败 (${res.status} ${res.statusText})`)
  }
}
