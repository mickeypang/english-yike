# 英语一刻

每天一篇工作英语短文，用听、读、说、写四种方式各练一遍，生词按记忆规律安排复习。
内置弱电施工与维护、外贸两个方向各 10 篇课文。纯前端网页，不需要服务器，学习记录保存在浏览器本地。

## 在这台 Mac 上打开

```
node tools/serve.mjs
```

然后用浏览器打开 http://localhost:8321/ 。

让同一个 Wi-Fi 下的手机也能打开（录音功能除外，浏览器只允许 https 网页使用麦克风）：

```
node tools/serve.mjs --lan
```

终端会打印出手机上要输入的地址。

## 目录

| 目录 | 内容 |
|---|---|
| `site/` | 网站本身。把这个目录原样放到任何静态网页托管服务上即可 |
| `content/lessons/` | 课文源文件，每篇一个 txt |
| `content/abbr.txt` | 缩写词表（FOB、PoE 等），优先于通用词典 |
| `tools/` | 生成数据和音频的脚本 |
| `devtest/` | 浏览器自动测试，仅开发时用 |

## 修改或新增课文

课文格式见 `content/lessons/` 里的任意一篇：开头是标题等信息，`== text` 下面每句两行（英文、中文），
`== terms` 下面每行一个术语（`英文 = 中文`，变形用 `|` 分隔）。改完之后重新生成：

```
node tools/build-content.mjs                    # 课文数据，并检查格式
node tools/build-dict.mjs <ecdict.csv 的路径>     # 词典（只有课文用到新词或改了缩写表时才需要）
uv run --no-project --python 3.12 --with kokoro-onnx==0.6.1 python -I tools/build-audio.py \
    <kokoro-v1.0.onnx 的路径> <voices-v1.0.bin 的路径>   # 音频（只生成有变化的）
```

词典数据来自开源项目 [ECDICT](https://github.com/skywind3000/ECDICT)（MIT 许可），`ecdict.csv` 需要自行下载。

音频由开源语音模型 [Kokoro](https://huggingface.co/hexgrad/Kokoro-82M)（Apache 2.0 许可）合成，两个模型文件从
[kokoro-onnx 的发布页](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0)下载；转成 AAC 用的是 macOS 自带的 `afconvert`。
课文里的 `voice:` 写的是 Kokoro 的声音名：`a` 开头是美音，`b` 开头是英音。

不要改用 macOS 自带的 `say` 命令来合成：系统语音的许可只允许个人使用，不允许公开发布。

## 测试

先启动 `node tools/serve.mjs`，然后：

```
cd devtest
npm install && npx playwright install chromium webkit
node smoke.mjs chromium    # 走完一整天的练习流程并截图
node smoke.mjs webkit      # 同样的流程，用 Safari 的内核
node offline.mjs           # 下载全部内容后断网，检查仍能使用
```
