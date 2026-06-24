var turndownPluginGfm = (function (exports) {
'use strict';

var highlightRegExp = /highlight-(?:text|source)-([a-z0-9]+)/;

function highlightedCodeBlock (turndownService) {
  turndownService.addRule('highlightedCodeBlock', {
    filter: function (node) {
      var firstChild = node.firstChild;
      return (
        node.nodeName === 'DIV' &&
        highlightRegExp.test(node.className) &&
        firstChild &&
        firstChild.nodeName === 'PRE'
      )
    },
    replacement: function (content, node, options) {
      var className = node.className || '';
      var language = (className.match(highlightRegExp) || [null, ''])[1];

      return (
        '\n\n' + options.fence + language + '\n' +
        node.firstChild.textContent +
        '\n' + options.fence + '\n\n'
      )
    }
  });
}

function strikethrough (turndownService) {
  turndownService.addRule('strikethrough', {
    filter: ['del', 's', 'strike'],
    replacement: function (content) {
      return '~' + content + '~'
    }
  });
}

// ===== 表格转换（增强版）=====
// 相比官方 turndown-plugin-gfm 做了如下增强，解决微信文章表格“失真”：
//   1) 没有 <th> 表头的表格也会转成 Markdown，首行作为表头；
//   2) 展开 colspan / rowspan 合并单元格：内容放在左上角，其余位置补空单元格，保证列对齐；
//   3) 单元格内转义 `|`、把换行压成 <br>，避免破坏表格结构；
//   4) 不再把无表头表格原样保留为 HTML。
// 整张表由单条规则直接从 DOM 网格生成，避免空单元格被 Turndown 当作 blank 跳过而错列。

// 从 <table> 提取每一行的单元格信息（含 span 与原始 HTML）。
function extractRows (table) {
  var out = [];
  var domRows = table.rows ? Array.prototype.slice.call(table.rows) : [];
  for (var r = 0; r < domRows.length; r++) {
    var domCells = domRows[r].cells
      ? Array.prototype.slice.call(domRows[r].cells)
      : [];
    var row = [];
    for (var k = 0; k < domCells.length; k++) {
      var c = domCells[k];
      row.push({
        rowspan: parseInt(c.getAttribute('rowspan'), 10) || 1,
        colspan: parseInt(c.getAttribute('colspan'), 10) || 1,
        html: c.innerHTML,
        isHeader: c.nodeName === 'TH'
      });
    }
    out.push(row);
  }
  return out;
}

// 将带 span 的行数据展开为规整的二维网格，并补齐空缺位置。
function buildMatrix (rows) {
  var matrix = [];
  for (var r = 0; r < rows.length; r++) {
    if (!matrix[r]) matrix[r] = [];
    var col = 0;
    for (var k = 0; k < rows[r].length; k++) {
      var c = rows[r][k];
      // 跳过已被上方 rowspan 占用的列
      while (matrix[r][col] !== undefined) col++;
      var rs = c.rowspan > 0 ? c.rowspan : 1;
      var cs = c.colspan > 0 ? c.colspan : 1;
      for (var i = 0; i < rs; i++) {
        for (var j = 0; j < cs; j++) {
          if (!matrix[r + i]) matrix[r + i] = [];
          matrix[r + i][col + j] = {
            html: (i === 0 && j === 0) ? c.html : '',
            origin: i === 0 && j === 0
          };
        }
      }
      col += cs;
    }
  }
  var colCount = 0;
  for (var a = 0; a < matrix.length; a++) {
    if (matrix[a] && matrix[a].length > colCount) colCount = matrix[a].length;
  }
  for (var b = 0; b < matrix.length; b++) {
    if (!matrix[b]) matrix[b] = [];
    for (var d = 0; d < colCount; d++) {
      if (matrix[b][d] === undefined) matrix[b][d] = { html: '', origin: false };
    }
  }
  return { matrix: matrix, colCount: colCount };
}

// 清洗单元格 Markdown：转义竖线、把换行压成 <br>、合并多余空白。
function sanitizeCell (md) {
  return (md == null ? '' : String(md))
    .replace(/\|/g, '\\|')
    .replace(/\s*\n+\s*/g, '<br>')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

// 由网格生成 GFM 表格文本。renderCell 负责把单元格 HTML 转成 Markdown。
function matrixToMarkdown (matrix, colCount, renderCell) {
  if (!colCount || !matrix.length) return '';
  function lineOf (row) {
    var parts = [];
    for (var c = 0; c < colCount; c++) parts.push(renderCell(row[c]));
    return '| ' + parts.join(' | ') + ' |';
  }
  var lines = [lineOf(matrix[0])];
  var sep = [];
  for (var s = 0; s < colCount; s++) sep.push('---');
  lines.push('| ' + sep.join(' | ') + ' |');
  for (var r = 1; r < matrix.length; r++) lines.push(lineOf(matrix[r]));
  return '\n\n' + lines.join('\n') + '\n\n';
}

function tables (turndownService) {
  turndownService.addRule('table', {
    filter: 'table',
    replacement: function (content, node) {
      try {
        var rows = extractRows(node);
        if (!rows.length) return '';
        var built = buildMatrix(rows);
        var md = matrixToMarkdown(built.matrix, built.colCount, function (cellInfo) {
          if (!cellInfo || !cellInfo.html) return '';
          // 重入调用：把单元格内部 HTML 转成 Markdown（粗体/链接等），再清洗成单行。
          return sanitizeCell(turndownService.turndown(cellInfo.html));
        });
        return md || ('\n\n' + node.outerHTML + '\n\n');
      } catch (e) {
        // 出错时保留原始 HTML，避免内容丢失。
        return '\n\n' + node.outerHTML + '\n\n';
      }
    }
  });
}

function taskListItems (turndownService) {
  turndownService.addRule('taskListItems', {
    filter: function (node) {
      return node.type === 'checkbox' && node.parentNode.nodeName === 'LI'
    },
    replacement: function (content, node) {
      return (node.checked ? '[x]' : '[ ]') + ' '
    }
  });
}

function gfm (turndownService) {
  turndownService.use([
    highlightedCodeBlock,
    strikethrough,
    tables,
    taskListItems
  ]);
}

exports.gfm = gfm;
exports.highlightedCodeBlock = highlightedCodeBlock;
exports.strikethrough = strikethrough;
exports.tables = tables;
exports.taskListItems = taskListItems;

return exports;

}({}));
