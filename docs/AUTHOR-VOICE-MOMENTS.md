# 给XXX的三处原声

这些位置只播放作者提供的真实录音。当前空配置不创建音频、不下载文件、不展示空按钮，也不使用合成语音。

## 素材准备

建议录三段，安静房间里对手机正常说话即可。保留自然的停顿。无需提前配乐，小岛会在播放时自动调低背景音乐。

| 位置 | 建议时长 | 内容方向 |
| --- | --- | --- |
| arrival | 5–12 秒 | XXX，欢迎来到这座给你的小岛；请她慢慢逛。 |
| letter | 20–60 秒 | 生日信里最想亲口说的几句话。 |
| epilogue | 8–20 秒 | 热闹之后的一句祝福或告别。 |

每段需要录音文件和与实际录音一致的字幕。MP3、M4A 均可，建议单声道 AAC/MP3 96–128 kbps。不要把“参考文案”当成已录好的内容。

把文件放进 `public/manor-v1/voice/` 后，在 `src/manor-v1/author-content.json` 配置。例如实际文件名为 `letter.m4a` 时：

```json
"voiceMoments": {
  "arrival": {"src": "", "text": ""},
  "letter": {
    "src": "/manor-v1/voice/letter.m4a",
    "text": "这里填写实际录音的逐字字幕。"
  },
  "epilogue": {"src": "", "text": ""}
}
```

录音和字幕均填写后才启用。仅允许本站 HTTP/HTTPS 资源；外部链接、无字幕或待填写字幕不启用。文件按需加载，未播放时不影响首载。

## 接入接口

```js
import {VoiceMoments} from './VoiceMoments.js';
this.voice = new VoiceMoments(this);
```

- `voice.controls('letter')`：返回可插入面板的播放、暂停、重听、停止和字幕 HTML；无素材时返回空字符串。使用现有 `.manor-actions` 按钮和 `.manor-letter` 排版。
- `voice.action(action, id)`：在 Game 动作分发最前调用，返回 true 表示已处理。`data-action` 为 `voice-toggle`、`voice-replay`、`voice-stop`。
- `voice.play(moment)`：从头播放。仅在对应 owner 下允许：arrival→play、letter→letter、epilogue→epilogue。新播放先停止旧录音。
- `voice.suspend()`：暂停并保留播放位置。游戏暂停时调用。
- `voice.resume(moment)`：只在明确用户操作下调用。切回前台或 Game.resume 时不要自动调用。
- `voice.update()`：放在 Game.update 最前，早于 cinematic/orientation 的提前 return；检查静音、音量、后台、方向和场景归属。变化会暂停或停止，不会自动恢复。
- `voice.stop()`：结束播放并释放媒体资源；结束或关闭专属字幕区时可显式调用。
- `voice.dispose()`：销毁时停止并移除事件监听。

入岛录音须在邀请 CG 结束之后触发，避免重叠。首次自动欢迎可以在既有开始手势后尝试播放；浏览器不允许自动播放时，保留字幕按钮供用户点击。生日信和尾声建议先显示字幕按钮，让她自行点开。

## 声音和中断

播放真正开始后，`ManorMusic.setDucked(true)` 将背景音乐压到用户当前音量的 25%。结束、暂停、离场、失败均恢复；不修改已保存音量、静音和用户暂停偏好。录音音量同时受当前音乐音量和主音量影响。

切后台、窗口失焦、游戏暂停、方向切换、静音都会暂停。回到前台仍保持暂停，由她点“继续听”。离开所属场景则停止。素材错误或等待 15 秒无进展会释放媒体、恢复背景音乐并提示重试。

`test/voice-moments.mjs` 验证空槽不请求、独占播放、后台/暂停、失效回调、主静音、离场和音乐压低恢复。真实录音提交后仍需检查实际字幕、音量、浏览器解码与听感。
