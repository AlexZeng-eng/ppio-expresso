# 月报（Monthly Edition）

`monthly.html` 是当前月的 PPIO 产业政策信息流月报；`data/monthly-2026-12.json` 是内容源。

## 当前版本

- 期号：2026-12
- 覆盖：2026-12-01 — 2026-12-15（截至 12 月 15 日）
- 条目：15 条（深度 10 条、lane:attend 10 条、lane:silent 5 条）
- 主线：算力网进入建设实施 + 国产 Token 工厂降本竞速 + 大模型 IPO 窗口 + 美欧监管收紧

## 生成

```bash
node pipeline/05-monthly.mjs
# 或指定数据文件
node pipeline/05-monthly.mjs --data=data/monthly-2026-12.json
```

输出：`monthly.html`（当前月）。脚本复用 `index.html` 里的 `<style>`，保证和日报视觉一致；不要手改 `monthly.html`，改 JSON 后重新运行。

## 下一个月

1. 复制 `data/monthly-2026-12.json` 为 `data/monthly-2027-01.json`。
2. 修改 `id`、`title`、`hero_title`、`period`、`cutoff`、`updated_at`、`mainline`、`items`、`speed_read`、`competitor_updates`。
3. 运行 `node pipeline/05-monthly.mjs --data=data/monthly-2027-01.json`。
4. 更新 `monthly.html` 的导航/归档链接（如需要）；当前 `monthly.html` 始终指向最新一期。

## 链接位置

- `pipeline/04-render.mjs` 的 `renderHeader()` 和 archive header 已加入 `monthly.html` 链接；下一次日报渲染会自动带出。
- 当前 `index.html` / `archive.html` 的头部已手工加上「月报」链接。
- GitHub Pages 入口：https://alexzeng-eng.github.io/ppio-expresso/monthly.html

## 注意

- 月报不替代日报；条目为月度筛选与重新撰写的 PPIO 信号，原始日报仍保留在 `reports/` 与 `archive.html`。
- 月报的 `speed_read` 和逐条 `ppio_signal` 只覆盖 lane:attend 条目；lane:silent 条目保留摘要与信号标签。
- 月报数据结构沿用日报的字段（title/url/source/date/category/signals/deep），并增加 `lane`、`ppio_signal`（positive/risk/watch/action）、`related`。
