# 作品试用指南

每一项都能直接体验。选一条具体操作，再看结果和复现代码。所有作品均使用了 AI 辅助开发，表中列出了验证范围。

| 现场问题 | 动手试一次 | 核查依据 |
| --- | --- | --- |
| [Foldwell](https://foldwell-paper-lab.huafeihua560.chatgpt.site/#x=63&y=88&z=32&stock=0.25&gap=1&style=sleeve&paper=A5&count=100&sample=10&height=3.2&set=4) 100 张卡怎么分给四个人 | 在三盒与四盒之间切换，看看为什么都只用六张 A5 纸。第 5 页放进了两片盒底 | [几何测试](Foldwell) 独立读回 19 份 PDF 共 61 页。实际纸张还需试折 |
| [Slipcut](https://slipcut-captions.huafeihua560.chatgpt.site/#word) 时间正确，为什么字幕还会错 | 听第 2 句，用半速定位，手动改词并另存。也能[批量检查](https://slipcut-captions.huafeihua560.chatgpt.site/#queue) | [逐条记录](Slipcut/words) 40 位独立朗读者。改一个词的 480 条录音中，干净环境找准 387 条，加噪后 169 条。[看一次误判](https://slipcut-captions.huafeihua560.chatgpt.site/#exception) |
| [Jetloom 9](https://jetloom-nine.huafeihua560.chatgpt.site/lab.html#finish) 胜负是哪一刻改变的 | 只改一次按键时长，再看终点和倒数三道门 | [独立项目](https://github.com/Aura417786/jetloom) 包含逐帧复算、测试、展台手册和工具使用说明 |
| [PlotDuet](https://plotduet-listen.huafeihua560.chatgpt.site/) 只靠声音能找到曲线交叉点吗 | 先听两条发电量曲线，再用键盘核对相邻年份 | [能源数据与声音映射](PlotDuet) 可复算，尚未进行真人听辨实验 |
| [OncePress](https://oncepress-trace-lab.huafeihua560.chatgpt.site/#lock) 失败的重试有没有花掉额度 | 切换丢请求和丢回执，在[单笔账本](https://oncepress-trace-lab.huafeihua560.chatgpt.site/watch.html)点开每个操作 | [72 次初测和 250 次对照](OncePress)。写入受阻时，先查能找回已提交的 10 笔，无法找回从未提交的 10 笔。追踪来自本地 Sentry SDK |
| [Showback](https://showback-review.huafeihua560.chatgpt.site/) 让手语公告先接受盲读 | [三份练习回信](https://showback-review.huafeihua560.chatgpt.site/#compare) 切到 A 检查分歧，切到 C 仅凭标记回看 | [33 项测试与复核路径](Showback) 上游响应为模拟，未评价真实手语 |
| [Prop Relay](https://prop-relay-stage.huafeihua560.chatgpt.site/) 两家剧院如何凑齐一台戏的道具 | 预算设为 50 美元，授权查询第二家库存，摆放并查收据 | [双站实验](PropRelay) 可查看交换的数据和失败记录，未通过完整的主办方公网测试 |
| [TinyDelta](https://tiny-delta-desk.huafeihua560.chatgpt.site/#proofread) 纸飞机的折边差了几倍 | 找出多出的 0，在第四组试试文字完全相同的两张图，再用[图片放大镜](https://tiny-delta-desk.huafeihua560.chatgpt.site/)找正负号 | [源码与复测](TinyDelta) 含 26 项测试和 12 对不同角度、裁切及尺寸的 PDF 行定位记录。尚无学生实地验证 |

[返回英文首页](README.md) · [各独立源包的校验值](SOURCES.md)
