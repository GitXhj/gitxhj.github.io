const fs = require("fs-extra");
const path = require("path");
const matter = require("gray-matter");
const { marked } = require("marked");

const POSTS_DIR = "posts";
const OUTPUT_DIR = "posts-html";
const INDEX_FILE = "posts.json";
const TEMPLATE_PATH = "templates/post.html";

// ① 自动给 front matter 里未加引号的 title 加引号
function autoQuoteTitle(raw) {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return raw;
  const fm = m[1].replace(/^(\s*title:\s*)(.+)$/m, (line, key, value) => {
    const v = value.trim();
    if (/^["']/.test(v)) return line; // 已有引号，不动
    return `${key}"${v.replace(/"/g, '\\"')}"`;
  });
  return raw.replace(m[0], () => m[0].replace(m[1], () => fm));
}

// ② 统一的解析封装：失败则自动修复后重试
function parsePost(raw, file) {
  try {
    return matter(raw);
  } catch (err) {
    console.warn(`[WARN] ${file} front matter 解析失败，尝试自动修复: ${err.message}`);
    return matter(autoQuoteTitle(raw));
  }
}

// ③ 日期格式化：Date 对象 → ISO 字符串，避免模板里输出 "Tue Dec 15 2026..."
function formatDate(date) {
  if (!date) return "";
  if (date instanceof Date) return date.toISOString();
  return String(date);
}

async function build() {
  await fs.ensureDir(OUTPUT_DIR);

  let index = [];
  if (await fs.pathExists(INDEX_FILE)) {
    try {
      index = await fs.readJson(INDEX_FILE);
    } catch (err) {
      console.error("读取旧 index 失败，将创建新索引", err);
      index = [];
    }
  }

  const files = await fs.readdir(POSTS_DIR);
  const template = await fs.readFile(TEMPLATE_PATH, "utf-8");

  for (const file of files) {
    if (!file.endsWith(".md")) continue;

    const filePath = path.join(POSTS_DIR, file);
    const raw = await fs.readFile(filePath, "utf-8");

    let data, content;
    try {
      ({ data, content } = parsePost(raw, file));
    } catch (err) {
      console.error(`[ERROR] 跳过 ${file}: ${err.message}`);
      continue; // 不中断整个构建
    }

    const htmlContent = marked.parse(content);
    const dateStr = formatDate(data.date);

    const finalHtml = template
      .replace(/{{title}}/g, data.title || "")
      .replace(/{{date}}/g, dateStr)
      .replace(/{{content}}/g, htmlContent);

    const htmlFileName = file.replace(".md", ".html");
    const outputPath = path.join(OUTPUT_DIR, htmlFileName);
    await fs.writeFile(outputPath, finalHtml);

    const postPath = `posts-html/${htmlFileName}`;
    const newItem = { title: data.title, date: dateStr, path: postPath };
    const exists = index.find(item => item.path === postPath);

    if (exists) {
      Object.assign(exists, newItem); // 已存在则更新，而不是跳过
    } else {
      index.push(newItem);
    }
  }

  index.sort((a, b) => new Date(b.date) - new Date(a.date));
  await fs.writeFile(INDEX_FILE, JSON.stringify(index, null, 2));
  console.log("Build completed!");
}

build();
