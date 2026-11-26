# 你画我猜

2–8 人联机画图猜词。房主创建房间并分享短码，玩家输入一次即可加入。房主可以在开局前设置每位画手的一轮时长，默认 2 分钟，也可使用内置词库、自选词库或 DeepSeek 生成的主题词库。全员猜中或倒计时结束时，所有玩家都会看到本轮答案提示。

## 开发

使用 Node.js 22.12+ 的 LTS 版本和 pnpm 10.14.0。在本目录运行下面的命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm typecheck
pnpm test
pnpm build
pnpm preview
```

`pnpm build` 先检查 TypeScript，再生成可直接打开和分享的 `dist/index.html`。开发时修改 `src` 下的源码。

## GitHub Pages

推送到 `main` 后，GitHub Actions 会安装锁定的依赖，运行回归测试并构建项目，再部署 `dist`。也可以在 Actions 中手动运行 **Deploy GitHub Pages**。

[打开你画我猜](https://wrxx97.github.io/draw-and-guess/)

## 源码结构

| 路径 | 用途 |
| --- | --- |
| `src/components` | React 界面、画板和主题词库弹窗 |
| `src/game` | 游戏规则、Zustand 房间状态和 Zod 联机消息校验 |
| `src/network` | PeerJS 信令连接、房间码和点对点传输 |
| `src/ai` | DeepSeek 提示语、请求限制和词库校验 |
| `*.test.ts` | Vitest 回归测试 |

房间连接依赖免费的 PeerJS Cloud 信令和 Cloudflare STUN。局域网及公网的连接结果取决于两端网络。房主留在页面上时，对局由房主浏览器运行。

画手可撤销或重做整笔绘画、擦除和清空操作，画板会同步给同局玩家。画板可用 Ctrl/⌘+Z 撤销，Ctrl/⌘+Shift+Z 重做。

DeepSeek 词库可选。房主在「AI 主题词库」里填写 Token、主题和难度，审阅生成结果后用于下一局。勾选「记住 Token」会将 Token 保存在当前浏览器，可以用「清除 Token」移除。成功生成的词库按主题和难度保存最近 20 份。再次使用同一主题和难度时可直接载入缓存，「重新生成」会发出新请求并使用房主的 DeepSeek API 额度。
