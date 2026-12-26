import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 把 Phaser 4.3.0 尚未合入的两项运行时补丁固化到 ESM 运行时包：
 * - P-001：`WebGLFramebufferWrapper` 构造期 `createResource()` 抛错前释放已创建的颜色纹理与缓冲；
 * - P-003：`ImageFile.onProcess` 在 `revokeObjectURL` 与 `onProcessComplete` 前调用 `img.decode()` 后台异步解码。
 *
 * 依赖固定在 phaser@4.3.0；升级 Phaser 后先核对上游源码与下面的锚点再更新脚本。
 * 脚本由 postinstall、predev 和 prebuild 自动执行，重复运行会直接跳过。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const phaserDir = path.join(root, 'node_modules', 'phaser');
const target = path.join(phaserDir, 'dist', 'phaser.esm.js');
const EXPECTED_VERSION = '4.3.0';

const fail = (message: string): never => {
  console.error(`Phaser 运行时补丁失败：${message}`);
  process.exit(1);
};

if (!fs.existsSync(target)) fail(`找不到 ${target}，请先安装依赖`);
const pkg = JSON.parse(fs.readFileSync(path.join(phaserDir, 'package.json'), 'utf8')) as { version?: string };
const version = pkg.version ?? '未知';
if (version !== EXPECTED_VERSION) {
  fail(`补丁按 ${EXPECTED_VERSION} 编写，当前安装的是 ${version}；升级 Phaser 后请先核对 docs/patches.md 的补丁锚点`);
}

let source = fs.readFileSync(target, 'utf8');
let patched = false;

const replaceOnce = (label: string, needle: string, replacement: string): void => {
  // Phaser 的 dist 混用 LF/CRLF；两种换行都试一次，按原文件的写法替换。
  for (const [from, to] of [
    [needle, replacement],
    [needle.replace(/\n/g, '\r\n'), replacement.replace(/\n/g, '\r\n')],
  ] as const) {
    const first = source.indexOf(from);
    if (first < 0) continue;
    if (source.indexOf(from, first + from.length) >= 0) fail(`${label}的补丁锚点不唯一`);
    source = source.slice(0, first) + to + source.slice(first + from.length);
    patched = true;
    return;
  }
  fail(`找不到${label}的补丁锚点`);
};

if (!source.includes('清理尚未登记到 renderer 的失败 framebuffer')) {
  replaceOnce('绘图缓冲创建失败清理',
    `        if (this.attachments[0])
        {
            this.renderTexture = this.attachments[0].texture;
        }

        this.createResource();`,
    `        if (this.attachments[0])
        {
            this.renderTexture = this.attachments[0].texture;
        }

        try
        {
            this.createResource();
        }
        catch (error)
        {
            // 清理尚未登记到 renderer 的失败 framebuffer，包括其颜色纹理。
            this.destroy();
            throw error;
        }`);
}

if (!source.includes('P-003：图片上传 WebGL 前先走浏览器后台异步解码')) {
  replaceOnce('图片后台异步解码',
    `        this.data.onload = function ()
        {
            File.revokeObjectURL(_this.data);

            _this.onProcessComplete();
        };

        this.data.onerror = function ()
        {
            File.revokeObjectURL(_this.data);

            _this.onProcessError();
        };

        File.createObjectURL(this.data, this.xhrLoader.response, 'image/png');`,
    `        this.data.onload = function ()
        {
            // P-003：图片上传 WebGL 前先走浏览器后台异步解码，防 iOS WebKit 在 gl.texImage2D 主线程硬解压卡帧。
            var img = _this.data;
            var done = function ()
            {
                if (img)
                {
                    File.revokeObjectURL(img);
                }
                if (_this.data === img)
                {
                    _this.onProcessComplete();
                }
            };

            if (img && typeof img.decode === 'function')
            {
                img.decode().then(done, done);
            }
            else
            {
                done();
            }
        };

        this.data.onerror = function ()
        {
            File.revokeObjectURL(_this.data);

            _this.onProcessError();
        };

        File.createObjectURL(this.data, this.xhrLoader.response, 'image/png');`);
}

if (!patched) {
  console.log('Phaser 4.3.0 绘图缓冲失败清理与图片后台异步解码补丁已在位');
  process.exit(0);
}

// 并行测试会同时执行本脚本，先写进程独占的临时文件再原子替换，避免读到写了一半的包。
const temporary = `${target}.${process.pid}.tmp`;
fs.writeFileSync(temporary, source);
fs.renameSync(temporary, target);
console.log('Phaser 4.3.0 绘图缓冲失败清理与图片后台异步解码补丁已就绪');
