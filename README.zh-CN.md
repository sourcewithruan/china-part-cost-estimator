# 中国定制零件成本估算

读 STEP 或 DXF 图纸，估算一个定制零件在中国做要多少钱，送到您手里要多少钱。[English](README.md)

结果是估价，不是报价。7.1.1 是预发布版，有 [14 条已知问题](#已知问题)，另有一些小问题。

<a href="docs/cost-page-zh.gif"><picture><source media="(prefers-reduced-motion: reduce) and (max-width: 639px)" srcset="docs/cost-page-zh-still.png" width="100%"><source media="(prefers-reduced-motion: reduce)" srcset="docs/cost-page-zh-still.png"><source media="(max-width: 639px)" srcset="docs/cost-page-zh.gif" width="100%"><img align="right" width="310" src="docs/cost-page-zh.gif" alt="算价网页的录屏。把 enclosure.step 拖进网页，出来图形，再选材料、表面处理、数量、目的地和运输。网页显示做 50 套时每套送到 $21.50，区间 $14.63 到 $32.40，运费前 $4.94。"></picture></a>

**例子：** 一个折弯的铝外壳，喷粉，做 50 件。估算的工厂价每件 **$4.94**。用快递送到美国门口，每件 **$21.50**，这个价的区间是 $14.63 到 $32.40。

两个价之间差的是运费 $12.32、进口关税 $3.83 和清关费 $0.41。零件是为这个例子虚构的，运费按 DHL 公开价算，没有打折。[命令和结果](#用法)

- **图纸会不会传出去？** 程序和网页不会传。它们不联网，只在您的电脑上读文件。您接到程序上的 AI 软件怎么处理图纸，要看它自己的规定。
- **准不准？** 和 [44 个真实价](#准不准)比过，一半的估算差在 1.36 倍以内，41 个真实价落在估算的区间里。铣削和多数其他工艺只作参考。这个工具用公开的报价和付款记录考过，还没有用工厂给我们自己图纸的报价考过。
- **谁做的？** [Ruan](https://sourcewithruan.com/?utm_source=github&utm_medium=referral&utm_campaign=part-cost-estimator)。Ruan 帮人在中国做小批量，并收费。

**试一下：** 从[发布页](https://github.com/sourcewithruan/china-part-cost-estimator/releases/tag/v7.1.1)下载 `china-part-cost-estimator.zip`，解压，用浏览器打开 `part-cost-estimate.html`，把 `examples/enclosure/enclosure.step` 或您自己的图纸拖进去。不用安装。

<br clear="right">

## 现状

| 项目 | 7.1.1 的情况 |
|---|---|
| 版本 | 7.1.1，预发布 |
| 外部用户 | 还没有已知的 |
| 拿什么考过 | 这个工具用公开的报价和付款记录考过，还没有用工厂给我们自己图纸的报价考过。见[准不准](#准不准) |
| 已知问题 | 14 条有没关的 issue，小的另有一张单子，见[已知问题](#已知问题) |
| 试过的环境 | Windows 11，Node.js 24（命令行和 MCP 服务也试过 22），Microsoft Edge。Ubuntu 24.04：只跑过自动测试，网页没有人看过 |

## 功能

程序按公开价估算成本，并排出小批量的交货日期。它在您自己的电脑上运行，有四种用法：命令行、给 AI 用的 MCP 服务、技能包、三个离线网页。

| 函数 | 输入 | 结果 |
|---|---|---|
| `read_part_file` | STEP 或 DXF 文件 | 零件、工艺、板厚、折弯、孔、展开尺寸、体积 |
| `estimate_cost` | 图纸或尺寸，材料、表面处理、数量、目的地、运输 | 线上平台和工厂两种单价，各带区间；运费、关税、第一单的一次性费用；最没把握的数，以及该问谁 |
| `plan_schedule` | 要货日期、工艺、打样轮数、目的地、运输 | 每一步的日期，通常几号到、留余量几号到，哪些改法能抢回时间 |
| `list_assumptions` | `cost` 或 `schedule`，可以只要一组或几个编号 | 存着的每个费率和工期，带区间和依据；加上 `"detail": "detailed"` 还有来源和日期 |

工艺：钣金、CNC 铣削和车削、3D 打印、真空复模、铝模注塑、激光切塑料和木板。数量：1 到 1,000 套。费率背后的公开价，约一半是 10 到 100 件，其余多数更少。

不读 PDF 图纸，也读不出 STEP 里的公差、螺纹和文字说明。

单位：毫米和英寸的 STEP、DXF 都能读。DXF 没写单位时，程序按大小判断，并在提醒里写明。请求里的尺寸用毫米，写别的单位会拒绝，并给出换算好的数。算价网页两种都能填。项目记录里每个尺寸可以有自己的单位：mm、cm、m、in、ft、mil 或 um。没写单位的按毫米算。

`plan_schedule` 按找工厂下单来排，包括找供应商的时间。在线上平台下单的，请写 `"order_style": "instant_quote_site"`。在[第 24 条](known-faults/24-schedule-does-not-name-the-way-of-ordering/)的例子里，时间从 134 天变成 69 天。

## 下载

在 [7.1.1 的发布页](https://github.com/sourcewithruan/china-part-cost-estimator/releases/tag/v7.1.1)下载。仓库里是源码和解开的技能包，其他做好的文件只在发布页。

| 文件 | 内容 |
|---|---|
| `china-part-cost-estimator.zip` | 命令行 `ruan.mjs`、MCP 服务 `ruan-mcp.mjs`、三个网页、JSON Schema、示例、许可证 |
| `estimate-part-cost-china.zip` | 算价的技能包，带程序 |
| `plan-china-delivery-dates.zip` | 排日期的技能包，带程序 |
| `check-china-factory-order.zip` | 一份核对清单，没有程序：询价、报价、付款、验货、发货、报关 |

程序要 [Node.js](https://nodejs.org/) 22 以上，网页只要浏览器。

把仓库克隆下来，不用构建就能跑命令行：

```
node skills/estimate-part-cost-china/scripts/ruan.mjs estimate_cost examples/enclosure/01-estimate_cost.request.json --format md --lang zh
```

`npm ci` 加 `npm run build` 会在仓库最上层做出 `ruan.mjs`、`ruan-mcp.mjs` 和三个网页。

## 用法

**网页。** 双击打开，右上角可以换成中文。网页禁止了一切联网，图纸不会离开您的电脑。`part-cost-estimate.html` 算价（钣金、铣削、车削、3D 打印），`delivery-date-planner.html` 排日期，`decision-map.html` 记录规格里哪些问题定了、哪些没定。

**命令行。** 例子：铝 5052 折弯外壳，喷粉，50 件，快递到美国。把 `china-part-cost-estimator.zip` 解压，在解压出来的文件夹里把下面的内容存成 `request.json`：

```json
{
  "parts": [
    { "file": "examples/enclosure/enclosure.step", "material": "AL_5052", "finish": "powder_coat" }
  ],
  "quantities": [50],
  "destination": "US",
  "freight": "courier"
}
```

```
node ruan.mjs estimate_cost request.json --format md --lang zh
```

7.1.1 的结果，第一段：

```text
**线上平台每套 $17.70（区间 $11.68 到 $26.08，整单 $885）；工厂每套 $21.50（区间 $14.63 到 $32.40，整单 $1,075）。** 50 套，送到美国，走快递。这是按公开价估算的，不是报价。
```

每个价里有 $12.32 是运费：8 公斤的 DHL 公开价，加燃油附加费，没有打折。有货代报价时，写 `"freight": { "mode": "courier", "quoted_usd": 300, "quote_includes": "freight_only" }`。做预算请看第一行里的区间。「如果每个费率都往坏处走」是把所有费率最坏的值加在一起。

想看某个费率的来源：把 `{ "tool": "cost", "ids": ["dUSalum"], "detail": "detailed" }` 存成 `rate.json`，运行 `node ruan.mjs list_assumptions rate.json`，结果里有网址和读取日期。算价网页的「费率和来源」里也有。

**MCP 服务。** 把下面这段加进 AI 软件的 MCP 设置，路径换成您电脑上的完整路径。它只读请求里写到的文件，不写文件，不联网。

```json
{
  "mcpServers": {
    "china-part-cost-estimator": {
      "command": "node",
      "args": ["/full/path/to/ruan-mcp.mjs"]
    }
  }
}
```

**技能包。** 解压到 AI 软件的技能文件夹，文件夹名不要改。克隆了仓库的，直接复制 `skills/` 里的文件夹。Claude Code 是 `.claude/skills/`，Codex 等是 `.agents/skills/`。

## 准不准

- 这个工具用公开的报价和付款记录考过，还没有用工厂给我们自己图纸的报价考过。
- 考题是 44 个做程序的人没看过的真实价，来自公开的报价和付款记录，其中有店家自己公布的例价：典型误差 1.36 倍，也就是一半的估算差在 1.36 倍以内；41 个落在给出的区间里。分开看：钣金 28 个，1.36 倍；平台铣削 8 个，1.25 倍；工厂铣削 5 个，1.77 倍；3D 打印 3 个，1.06 倍。同一批价考过好几版，每次都知道结果，所以只能说明新版没有变差，不是新的证据。7.1.0 和 7.1.1 对这批价算出来的结果和 7.0.0 完全一样。
- 另有 132 个公开价，来自 24 个网站，其中 24 个没有用来定费率，全部落在区间里。钣金 1.05 到 1.10 倍，铣削 1.65 到 1.89 倍，真空复模 2.73 倍。这组数偏乐观，因为钣金的价和定费率的价来自同样的网站。
- 区间很宽。不算运费，高的一头和低的一头相比：钣金约 4 到 5 倍，铣削约 10 倍，工厂做的 3D 打印约 15 倍，激光切塑料最多 24 倍。
- 铣削、车削、复模、注塑、激光切塑料，还有工厂做的 3D 打印，只作参考：和公开价比，典型误差有 1.5 倍以上，或者没有留下能考它的价。结果开头会写明。
- 算价用 286 个数：145 个来自公开网页，12 个是这里用公开价算出来的，58 个有一部分是猜的，40 个是猜的，31 个是固定值，其中 27 个密度没有写来源。公开价的散布一共有 13 个系数，这 12 个都是；第 13 个是线上平台的真空复模，有一部分是猜的，算在 58 个里。`list_assumptions` 把 145 个和 12 个合在一起，都算有来源。排日期用 84 个数：52 个来自公开网页，18 个有一部分是猜的，14 个是猜的。
- 还没有一张订单照 `plan_schedule` 排的日期走到收货。
- 核对清单 `check-china-factory-order` 考过一次，AI 用了它，答得没有比不用更好。考得不多，每题每个模型两份答卷。

## 已知问题

有 14 条还没修，每条一个 issue，标签是 [`known-fault`](https://github.com/sourcewithruan/china-part-cost-estimator/issues?q=is%3Aopen+label%3Aknown-fault)。7.1.0 改好了 7.0.0 的 20 条，7.1.1 只改了文字和打包。这 14 条里，6 条是 7.1.0 带来的，第 26 条里有一种情况也是，其余 7.0.0 里也有。重现用的文件在 [`known-faults/`](known-faults/)，那里还列了没有建 issue 的其他已知问题。会算错价的例子：

- 折弯线画成一个矩形，放在 `WINDOW`、`CUTOUTS` 这类图层上，四个角又没有对上切角时，会同时当成开口切掉。请把折弯线放到名为 `BEND` 的图层。
- 在 `BEND_HOLES`、`BEND_CUT` 这类图层上，从一边直通另一边、又不是折弯的线会算成折弯，例如板的中心线、切断线。请写明图层：`"dxf_layers": {"BEND_HOLES": "cut"}`。
- 折弯线和外轮廓在同一个图层时，折起来的盘上的孔和窗口会变成另外的零件。请把折弯线放到单独的图层。
- 折弯图层上画的箭头、角度圆弧和单独的窗口线，会算成折弯。请写明 `bends`。窗口请画成闭合图形，放在 `CUT` 图层，不然不算进价格。
- 项目记录里两个尺寸数字一样，一个写英寸，一个没写单位，会当成同一个尺寸，用排在前面的，也不提醒。每个尺寸都请写单位。

每个钣金件，都请拿结果里的折弯数和开口数，和图纸对一遍。

**7.0.0 存过的文件：** 项目里有英寸或厘米的尺寸时，请从原来的项目文件重新做一份。7.0.0 的网页把这些数字当成毫米存了，新版看不出来。

## 反馈

- [读错图纸或算错价](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=wrong-result.yml)
- [拿到了真实报价，想比一比](https://github.com/sourcewithruan/china-part-cost-estimator/issues/new?template=real-quotation.yml)。这是最有用的反馈。

issue 是公开的。请先删掉姓名、地址、电话、邮箱和订单号。中文、英文都可以。

## 谁在维护

[Ruan](https://sourcewithruan.com/?utm_source=github&utm_medium=referral&utm_campaign=part-cost-estimator) 维护这个仓库。链接里带一个标记，Ruan 会知道访问来自这个页面。Ruan 也做代找工厂的服务，并收费。程序不推荐供应商，也不会把任何内容发给 Ruan。

相关的仓库：[china-factory-rfq-kit](https://github.com/sourcewithruan/china-factory-rfq-kit)（中英文询价表格）和 [run-china-custom-order](https://github.com/sourcewithruan/run-china-custom-order)（一张订单的五个步骤）。

## 许可证

代码和费率表用 [MIT](LICENSE)。`check-china-factory-order` 的文字用 [CC BY 4.0](licenses/CC-BY-4.0.txt)。读 STEP 的部分是 Open CASCADE Technology，LGPL 2.1。其他来源见 [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md)。Ruan 的名称和标志不在许可范围内。
