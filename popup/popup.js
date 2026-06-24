let markdown = ''
let frontmatterInfo = ''
let category = ''
let filename = ''

const categoryZh = {
  news: '新闻',
  activity: '活动',
  blog: '博客',
}

document.addEventListener('DOMContentLoaded', function () {
  chrome.runtime.sendMessage(
    { action: 'fetchMarkdownForPopup' },
    function (response) {
      if (response && response.markdown) {
        document.getElementById('markdownContent').textContent =
          response.markdown.markdownContent

        //保存以生成带 frontmatter 的 markdown
        markdown = response.markdown.markdownContent
        frontmatterInfo = response.markdown.frontmatterInfo
      }
    }
  )

  document
    .querySelector('.generate-btn')
    .addEventListener('click', generateFrontmatter)

  document.getElementById('img-download').addEventListener(
    'click',
    (function () {
      // 3秒内防重
      let clickable = true

      return function () {
        if (!clickable) return

        clickable = false
        this.classList.add('disabled')

        const filename = document.getElementById('filename').value || 'default'
        chrome.runtime.sendMessage({
          action: 'downloadImages',
          prefix: filename,
        })

        setTimeout(() => {
          clickable = true
          this.classList.remove('disabled')
        }, 3000)
      }
    })()
  )

  document.getElementById('md-download').addEventListener('click', function () {
    const content = document.getElementById('markdownContent').textContent
    const filename =
      document.getElementById('filename').value || 'default-filename' // 如果没有输入，则使用默认文件名

    // 创建一个blob对象，指定内容类型为markdown
    const blob = new Blob([content], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)

    chrome.downloads.download(
      {
        url: url,
        filename: `${filename}.md`,
        saveAs: false,
        conflictAction: 'uniquify', // 如果有重名的文件，则自动重命名
      },
      function () {
        // 下载完成后释放URL
        URL.revokeObjectURL(url)
      }
    )
  })

  // 打开设置页
  document.getElementById('open-options').addEventListener('click', function () {
    if (chrome.runtime.openOptionsPage) {
      chrome.runtime.openOptionsPage()
    } else {
      window.open(chrome.runtime.getURL('options/options.html'))
    }
  })

  // 上传到远程存储
  document.getElementById('remote-upload').addEventListener('click', handleRemoteUpload)

  // 接收后台广播的上传进度
  chrome.runtime.onMessage.addListener(function (msg) {
    if (msg && msg.action === 'uploadProgress') {
      setUploadStatus(`(${msg.done}/${msg.total}) ${msg.message}`, 'pending')
    }
  })
})

// 从输入框读取分类与文件名到全局变量。
function readInputs() {
  category = document.getElementById('category').value
  filename = document.getElementById('filename').value
}

// 构造 VuePress frontmatter 头部。
function buildFrontmatter() {
  const { title, author, date } = frontmatterInfo
  return `---
title: ${title}
author: ${author}
date: ${date}
cover: /assets/img/${category}/${filename}-0.png
head:
  - - meta
    - name: ${categoryZh[category]}
---

`
}

function generateFrontmatter() {
  readInputs()
  if (!frontmatterInfo) {
    setUploadStatus('未获取到文章信息，请在微信公众号文章页使用。', 'error')
    return
  }
  document.getElementById('markdownContent').textContent =
    buildFrontmatter() + convertToLocalImages()
}

// 由于微信文章中的图片不支持用URL预览，将md的图片替换为本地路径。搭配下载图片按钮，把图片放到对应位置即可展示。
function convertToLocalImages() {
  const imageRegex = /!\[.*?\]\((http.*?mmbiz_(\w+).*?)\)/g

  let index = 0
  const replacementFunction = (match, imageUrl, format) => {
    // 检查图片URL中的格式
    const extension = format || 'png'

    const localImagePath = `/assets/img/${category}/${filename}-${index}.${extension}`
    index++
    return `![](${localImagePath})`
  }

  // 替换Markdown中的图片URL为本地路径
  const newMarkdown = markdown.replace(imageRegex, replacementFunction)

  return newMarkdown
}

// 从原始 markdown 中提取图片列表，索引/扩展名与 convertToLocalImages 完全一致。
function buildImageList() {
  const imageRegex = /!\[.*?\]\((http.*?mmbiz_(\w+).*?)\)/g
  const images = []
  let match
  let index = 0
  while ((match = imageRegex.exec(markdown)) !== null) {
    images.push({ url: match[1], index, ext: match[2] || 'png' })
    index++
  }
  return images
}

// 构造用于上传的完整文档（含 frontmatter 与本地化图片路径）。
function buildDocForUpload() {
  const localized = convertToLocalImages()
  return frontmatterInfo ? buildFrontmatter() + localized : localized
}

function setUploadStatus(message, type) {
  const el = document.getElementById('uploadStatus')
  el.textContent = message || ''
  el.className = 'upload-status' + (type ? ' ' + type : '')
}

function handleRemoteUpload() {
  readInputs()
  if (!filename) {
    setUploadStatus('请先填写文件名后再上传。', 'error')
    return
  }

  const images = buildImageList()
  const markdownDoc = buildDocForUpload()
  const btn = this

  btn.classList.add('disabled')
  setUploadStatus('正在上传…', 'pending')

  chrome.runtime.sendMessage(
    {
      action: 'uploadArticle',
      payload: { category, filename, markdownDoc, images },
    },
    function (response) {
      btn.classList.remove('disabled')
      if (chrome.runtime.lastError) {
        setUploadStatus('上传失败: ' + chrome.runtime.lastError.message, 'error')
        return
      }
      if (response && response.ok) {
        const r = response.result
        if (r.failures && r.failures.length > 0) {
          setUploadStatus(
            `部分完成：${r.failures.length} 项失败 → ${r.targets.join('、')}`,
            'error'
          )
        } else {
          setUploadStatus(
            `✓ 上传成功：文档 + ${r.imageCount} 张图片 → ${r.targets.join('、')}`,
            'success'
          )
        }
      } else {
        setUploadStatus('上传失败: ' + (response ? response.error : '未知错误'), 'error')
      }
    }
  )
}
