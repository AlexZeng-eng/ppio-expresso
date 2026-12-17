#!/usr/bin/env node

/**
 * PPIO 产业政策信息流 — Step 2: Curate
 * Runs each raw news item through the PPIO signal detection system.
 * Routes items into lane:attend or lane:silent. lane:skip items are dropped.
 *
 * Uses latest available OpenAI-compatible models to classify items.
 * Falls back to rule-based classification if API is unavailable.
 *
 * Input:  data/raw-items.json + pipeline/config.json
 * Output: data/curated-items.json
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const CONFIG_PATH = resolve(ROOT, 'pipeline', 'config.json');
const IN_PATH = resolve(ROOT, 'data', 'raw-items.json');
const OUT_PATH = resolve(ROOT, 'data', 'curated-items.json');

// ---- DeepSeek API config ---------------------------------------------------

const DEEPSEEK_API_KEY = process.env.PPIO_DEEPSEEK_API_KEY || '';
const DEEPSEEK_BASE_URL = process.env.PPIO_DEEPSEEK_BASE_URL || 'https://apiproxy.paigod.work/v1';
// Model name in the proxy: deepseek/deepseek-v4-pro
const DEEPSEEK_MODEL = process.env.PPIO_DEEPSEEK_MODEL || 'deepseek/deepseek-v4.1-flash-1214';
const BACKUP_MODELS = (process.env.PPIO_BACKUP_MODELS || 'openai/gpt-6.3-astra,google/gemini-4-argon-es,anthropic/claude-sonnet-5-5-cc')
  .split(',').map(s => s.trim()).filter(Boolean);

// ---- helpers ---------------------------------------------------------------

function loadJSON(path) {
  return JSON.parse(readFileSync(path, 'utf-8'));
}

async function callLLM(messages, { maxTokens = 1024, temperature = 0.3, validate } = {}) {
  if (!DEEPSEEK_API_KEY) {
    throw new Error('PPIO_DEEPSEEK_API_KEY not set');
  }
  const models = [DEEPSEEK_MODEL, ...BACKUP_MODELS];
  let lastError;
  const tried = [];

  for (const model of models) {
    try {
      const resp = await fetch(`${DEEPSEEK_BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${DEEPSEEK_API_KEY}`
        },
        body: JSON.stringify({ model, messages, max_tokens: maxTokens, temperature })
      });
      if (!resp.ok) {
        const errBody = await resp.text();
        console.warn(`    ⚠ ${model}: HTTP ${resp.status} — 尝试下一个模型`);
        tried.push(`${model}(HTTP${resp.status})`);
        continue; // try next model
      }
      const data = await resp.json();
      const content = data.choices[0].message.content;
      // 调用方提供 validate 时，解析失败也触发 fallback
      if (validate) {
        try {
          const validated = validate(content);
          console.log(`    ✓ 模型: ${model}`);
          return validated;
        } catch (validationErr) {
          console.warn(`    ⚠ ${model}: 返回内容无效 (${validationErr.message.slice(0,40)}) — 尝试下一个模型`);
          tried.push(`${model}(invalid)`);
          continue;
        }
      }
      console.log(`    ✓ 模型: ${model}`);
      return content;
    } catch (err) {
      console.warn(`    ⚠ ${model}: ${err.message.slice(0,60)} — 尝试下一个模型`);
      tried.push(`${model}(${err.message.slice(0,30)})`);
      lastError = err;
    }
  }
  throw lastError || new Error(`所有模型不可用: ${tried.join(', ')}`);
}

// ---- signal detection prompts ----------------------------------------------

function buildSystemPrompt(config) {
  const charter = config.charter;
  const signals = charter.signal_tags;
  const compass = charter.compass_questions;
  const routing = charter.routing;

  const signalList = Object.entries(signals)
    .map(([id, s]) => `${s.emoji} ${s.label}: ${s.trigger}`)
    .join('\n');

  const compassList = Object.entries(compass)
    .map(([id, c]) => `${id}: ${c.question}`)
    .join('\n');

  return `你是 PPIO 产业政策信息流 信息策展人。PPIO 是一家边缘云分布式算力平台公司，正在准备香港 IPO。

你的任务是：阅读下面每条新闻，判断它是否触发 PPIO 信号标签，并路由到正确的处理车道。

## PPIO 关注焦点 (Compass Questions)
${compassList}

## 信号标签体系
${signalList}

## 三车道路由规则
- lane:attend = 触发 🏛️📜⚔️ 任一 → 深度处理（完整摘要 + PPIO信号速读）
- lane:silent = 触发 💰🌏🔬 任一但未触发 attend 信号 → 感知处理（一句话摘要）
- lane:skip = 无信号触发 → 不入库

例外（全部 lane:attend）：
- 国常会/中央/部委级政策全部 lane:attend，is_deep_read:true（指中央部委自身印发的政策/数据/署名文章；省级政府与部委的例行工作会谈、签约、座谈会若无AI/算力实质内容则 lane:skip）
- 习近平/李强/政治局常委调研或讲话涉及AI/算力，全部 lane:attend，is_deep_read:true
- 习近平出席世界人工智能大会(WAIC)/AI全球治理会议，全部 lane:attend，is_deep_read:true — 最高规格战略意志信号
- 上海AI服务贸易/出海政策（算力境外调用、模型产品出口、模速空间、浦东AI创新应用先导区），全部 lane:attend，is_deep_read:true — 与PPIO Modelhub海外算力叙事直接相关
- 部委官方数据发布（如智能算力规模/上架率/用电量等），全部 lane:attend，is_deep_read:true — 不是快讯
- 无问芯穹及 AI Infra 主要竞品（硅基流动/优刻得/七牛云/字节AI基建/阿里云/华为/阶跃星辰/智谱）的融资、产品、战略、收购动态，全部 lane:attend
- 美国数据中心抗议/反AI基建信号 — 海外基建阻力，lane:attend
- 模型发布或开源（如 GLM/DeepSeek/通义千问/Pangu 等新版本、开源框架、推理优化）— 影响推理需求格局，lane:attend
- AI 模型出口管制/限制（如 Anthropic/OpenAI 模型访问管制）— 中美技术摩擦信号，lane:attend
- 边缘算力/分布式算力赛道的融资事件（不论金额），lane:attend
- 纯小额融资（<1亿元）且非边缘算力赛道，才降级为 lane:silent

## 深度阅读判定
- 深度阅读(is_deep_read:true)：政策原文、竞品深度分析、行业研究报告、海外监管原文、技术架构深度、模型发布/开源
- 快讯(is_deep_read:false)：人事变动、纯股价/涨跌分析、日程预告

## 输出格式（JSON，严格遵循）
对每条新闻返回：
{
  "id": "raw-xxx",
  "lane": "attend" | "silent" | "skip",
  "signals": ["🏛️"],           // 触发的信号 emoji 列表
  "category": "政策",           // 内容分类，必须从以下枚举中选一个：政策|竞品|监管|资本|海外|技术|治理
  "is_deep_read": true,        // 是否深度阅读
  "compass_triggered": ["c1"], // 触发的 Compass Question
  "summary_cn": "...",         // lane:attend 250-300字，分两段：①事件本身（须嵌入至少1个量化数据） ②对PPIO的具体影响（结合边缘云/分布式算力/港股IPO背景）；lane:silent ≤80字
  "ppio_signal": {             // 仅 lane:attend
    "positive": "...",
    "risk": "...",
    "beneficiaries": "...",     // 行业层面受益方（具体企业类型+举例，如"国产芯片厂商(海光/寒武纪)、AI应用企业"）
    "pressure_parties": "..."   // 行业层面承压方（具体企业类型+举例，如"依赖海外芯片的算力集成商、传统云厂商"）
  }
}

重要：ppio_signal 仅在 lane:attend 时填写。lane:silent 时 ppio_signal 为 null。
beneficiaries/pressure_parties 要具体到企业类型并举例，不要泛泛而谈"相关企业"。
注意：如果内容是早报/晚报/日报汇编形式（标题含【早报】【晚报】等），或正文明显是旧日期内容的转发，直接 lane:skip。`;
}

function buildItemPrompt(item) {
  const isEnglish = /[a-z]{4,}/.test(item.title) && !/[一-鿿]/.test(item.title);
  const langNote = isEnglish ? '\n注意：这是英文内容，summary_cn 必须用中文撰写，不要直译标题，要提炼核心信息。' : '';
  return `请分析以下新闻：${langNote}
---
标题: ${item.title}
来源: ${item.source}
分类(初始): ${item.category}
发布时间: ${item.published}
内容: ${item.body_snippet}
---
返回 JSON（不要 markdown 代码块，直接返回 JSON 对象）。`;
}

// ---- category normalization ------------------------------------------------

const VALID_CATEGORIES = ['政策', '竞品', '监管', '资本', '海外', '技术', '治理'];

// 保底回捞: AI 分类偏保守时，从 silent 里把高价值信号升级为 attend
// 触发条件: attend 数 < 3；升级上限: 补到至少 3 条
const PROMOTE_PATTERNS = [
  /模型.*出口管制|出口管制.*模型|Mythos.*暂停|Fable.*管制|Anthropic.*出口|Anthropic.*暂停/,
  /开源.*(DeepSeek|DSpark|推理框架|GLM|通义|Pangu)|DeepSeek.*开源|GLM.*5.*发布/,
  /万亿参数|5万张.*国产算力|国产算力卡.*训练|全流程.*训练/,
  /边缘算力.*融资|边缘.*算力.*融资|单笔.*最大.*融资.*算力|算力.*最大.*融资/,
  /硅基流动|无问芯穹|优刻得|七牛云/,
  /openPangu|华为.*算力|阿里云.*千问.*发布/,
];

function promoteUnderservedAttend(items) {
  const attendCount = items.filter(i => i.lane === 'attend').length;
  if (attendCount >= 3) return; // 够了，不需要回捞

  const silentItems = items.filter(i => i.lane === 'silent');
  let promoted = 0;
  for (const item of silentItems) {
    if (attendCount + promoted >= 3) break;
    const text = (item.title || '') + ' ' + (item.summary_cn || '') + ' ' + (item.body_snippet || '');
    if (PROMOTE_PATTERNS.some(re => re.test(text))) {
      item.lane = 'attend';
      item.is_deep_read = true;
      if (!item.ppio_signal) item.ppio_signal = { positive: '（待补充）', risk: '（待补充）', beneficiaries: '（待补充）', pressure_parties: '（待补充）' };
      promoted++;
    }
  }
  if (promoted > 0) {
    console.log(`  ↻ 保底回捞: attend 不足，从 silent 升级 ${promoted} 条高价值信号为 attend`);
  }
}

function normalizeCategory(cat) {
  if (!cat) return '政策';
  if (VALID_CATEGORIES.includes(cat)) return cat;
  // Fuzzy map common AI variants
  if (/竞品|竞争|对手|competitor/i.test(cat)) return '竞品';
  if (/监管|合规|审查|备案|牌照/i.test(cat)) return '监管';
  if (/资本|融资|IPO|上市|估值/i.test(cat)) return '资本';
  if (/海外|国际|美国|欧盟|overseas/i.test(cat)) return '海外';
  if (/技术|算力|模型|推理|架构/i.test(cat)) return '技术';
  if (/治理|伦理|安全|governance/i.test(cat)) return '治理';
  if (/政策|政府|部委|国务院|发改委|工信部/i.test(cat)) return '政策';
  return '政策'; // default
}

// ---- rule-based fallback ---------------------------------------------------

function ruleBasedClassify(item, config) {
  const title = item.title + ' ' + (item.body_snippet || '');
  const category = item.category || '';
  const signals = [];
  const compasses = [];

  // 省级政府例行会谈/座谈/会见/签约，若无 AI/算力/科技 实质内容 → 直接 skip
  // （避免 Google News 蹭"部委/央企"关键词的无关地方新闻被当作政策信号）
  if (/省政府|省人民|省委/.test(title) && /会谈|座谈|会见|签约|合作交流/.test(title) && !/人工智能|AI|算力|大模型|数字经济|数据要素|未来产业|具身智能|科技|创新|产业/.test(title)) {
    return { lane: 'skip', signals: ['—'], category: '政策', is_deep_read: false, compass_triggered: ['c1'], summary_cn: '', ppio_signal: null, _classified_by: 'rule' };
  }

  // Keyword-based signal detection
  const rules = [
    { regex: /国常会|国务院|中央|部委|立法|指导意见|行动计划/, signal: '🏛️', compass: 'c1' },
    { regex: /AI.*法|安全审查|牌照|CSRC|VIE|备案|合规/, signal: '📜', compass: 'c1' },
    { regex: /无问芯穹|融资.*亿|红杉|投后估值|智能体.*平台/, signal: '⚔️', compass: 'c2' },
    { regex: /融资|IPO|SPAC|估值|上市/, signal: '💰', compass: 'c2' },
    { regex: /美国.*AI|参议院|欧盟.*AI|EU.*Act|出口管制/, signal: '🌏', compass: 'c3' },
    { regex: /算力|推理|Agent.*harness|模型.*突破|架构.*创新/, signal: '🔬', compass: 'c3' },
  ];

  for (const rule of rules) {
    if (rule.regex.test(title) && !signals.includes(rule.signal)) {
      signals.push(rule.signal);
    }
    if (!compasses.includes(rule.compass)) {
      compasses.push(rule.compass);
    }
  }

  // Routing
  const attendTriggers = config.charter.routing.attend_signals;
  const silentTriggers = config.charter.routing.silent_signals;
  const isAttend = signals.some(s => attendTriggers.includes(s));
  const isSilent = signals.some(s => silentTriggers.includes(s));

  let lane = 'skip';
  if (isAttend) lane = 'attend';
  else if (isSilent) lane = 'silent';

  // Exceptions
  if (/国常会|国务院常务会议|国务院.*AI|国务院.*算力/.test(title)) lane = 'attend';
  if (/数字中国.*算力|数字基础设施.*超前|新兴支柱产业|新兴产业.*全链条|数智化.*算力/.test(title)) lane = 'attend';
  if (/习近平.*人工智能|习近平.*算力|习近平.*数字经济|习近平.*未来产业|习近平.*具身智能/.test(title)) lane = 'attend';
  // WAIC/习近平主旨讲话 — 最高规格战略意志信号
  if (/习近平.*人工智能大会|习近平.*WAIC|世界人工智能大会.*主旨|世界人工智能大会.*开幕|WAIC.*算力|WAIC.*大模型/.test(title)) lane = 'attend';
  if (/政治局.*集体学习.*人工智能|政治局.*集体学习.*算力|政治局.*集体学习.*未来产业/.test(title)) lane = 'attend';
  if (/李强.*人工智能|李强.*算力|总理.*算力/.test(title)) lane = 'attend';
  if (/政治局.*人工智能|政治局.*算力|政治局常委.*AI/.test(title)) lane = 'attend';
  if (/无问芯穹|AI.*Infra/.test(title)) lane = 'attend';
  // 阶跃星辰/智谱收购 — 竞品重大动态
  if (/阶跃星辰|Step.*AOS|STEPX|智谱.*收购|智谱.*中科加禾/.test(title)) lane = 'attend';
  // 美国数据中心抗议 — 反AI基建信号
  if (/数据中心.*抗议|数据中心.*反对|data center.*protest|data center.*backlash/.test(title)) lane = 'attend';
  // 工信部AI+软件行动方案 / 官方数据发布
  if (/工信部.*软件.*行动|工信部.*技术市场|工信部.*算力.*规模|智能算力.*EFLOPS|上架率/.test(title)) lane = 'attend';
  // 部委重大政策
  if (/工信部.*算力|算力银行|算力.*补贴|算力.*门槛/.test(title)) lane = 'attend';
  if (/发改委.*算力|发改委.*AI|发改委.*数字经济/.test(title)) lane = 'attend';
  if (/对外投资.*规定|对外投资.*新规|对外投资.*监管|837号令/.test(title)) lane = 'attend';
  if (/VIE.*审查|VIE.*备案|境外上市.*新规|港交所.*科技/.test(title)) lane = 'attend';
  if (/人工智能.*立法|AI.*立法|司法部.*人工智能/.test(title)) lane = 'attend';
  // 竞品重大动态
  if (/字节.*算力|字节.*AI基础设施|阿里云.*千问|硅基流动.*融资|无问芯穹.*融资/.test(title)) lane = 'attend';
  // 电网/能耗 影响算力扩容
  if (/电网.*算力|算力.*电网|电力.*数据中心|能耗.*AI/.test(title)) lane = 'attend';
  // 模型层出口管制 — 中美技术摩擦新战线
  if (/模型.*出口管制|模型.*暂停.*访问|Anthropic.*暂停|Mythos.*暂停|AI模型.*限制/.test(title)) lane = 'attend';
  // 模型发布 — 开源/能力跃迁影响推理需求格局
  if (/智谱.*开源|GLM.*5|智谱.*发布|DeepSeek.*开源|通义千问.*开源|大模型.*开源/.test(title)) lane = 'attend';
  // 公司参与的政策 — MAAS/AI中能站/算力补贴白名单/AI安全专项整治/信通院标准
  if (/工信部.*MAAS|MAAS.*平台.*政策|AI.*中能站|人工智能.*中能站/.test(title)) lane = 'attend';
  if (/算力补贴.*白名单|白名单.*算力|算力.*补贴.*门槛|自建集群.*算力/.test(title)) lane = 'attend';
  if (/人工智能.*安全.*专项整治|AI.*安全.*专项整治|安全.*专项整治.*人工智能/.test(title)) lane = 'attend';
  if (/信通院.*智能体.*标准|智能体.*运行能力.*标准|智能体.*能力要求/.test(title)) lane = 'attend';
  // NVDB/闭源模型工具安全检测 — 工信部漏洞平台通报
  if (/NVDB.*通报|NVDB.*风险提示|工信部.*网络安全.*平台.*AI|Claude Code.*后门|AI编程工具.*后门|闭源.*后门|闭源模型.*安全|AI工具.*安全后门|安全后门.*AI/.test(title)) lane = 'attend';
  // 高端GPU供应链波动 — 供给紧张/缺货（不追价格）
  if (/B300.*供货|B300.*紧缺|B300.*交期|GB300.*供应|GPU.*缺货|GPU.*供应链.*波动|高端算力.*短缺|算力.*供给.*紧张/.test(title)) lane = 'attend';
  // 上海AI服务贸易/出海 — 算力境外调用、模型出口、模速空间、浦东先导区（Modelhub叙事直接相关）
  if (/服务贸易.*人工智能|人工智能.*服务贸易|算力.*境外调用|大模型.*境外调用|模型.*产品出口|模速空间|人工智能.*创新应用先导区/.test(title)) lane = 'attend';

  const isDeep = /政策原文|国务院|国常会|立法|招股书|深度分析|研究报告|政治局.*集体学习|习近平.*讲话/.test(title);

  return {
    lane,
    signals: signals.length ? signals : ['—'],
    category: normalizeCategory(category),
    is_deep_read: isDeep,
    compass_triggered: compasses.length ? compasses : ['c1'],
    summary_cn: lane === 'attend'
      ? title.replace(/^.+?[：:]/,'').slice(0, 300)
      : title.slice(0, 80),
    ppio_signal: lane === 'attend' ? {
      positive: '（待 AI 填写）',
      risk: '（待 AI 填写）',
      beneficiaries: '（待 AI 填写）',
      pressure_parties: '（待 AI 填写）'
    } : null,
    _classified_by: 'rule'
  };
}

// ---- main ------------------------------------------------------------------

async function main() {
  console.log('━━━ PPIO 产业政策信息流: Step 2 — Curate ━━━');

  const config = loadJSON(CONFIG_PATH);
  const raw = loadJSON(IN_PATH);
  const items = raw.items || [];

  console.log(`  Input: ${items.length} raw items`);

  // Try DeepSeek API first, fall back to rule-based
  let useAI = false;
  if (DEEPSEEK_API_KEY) {
    try {
      console.log('  Using AI for signal classification...');

      // Batch items in groups of 5 to keep prompts manageable
      const curated = [];
      const batchSize = 5;

      for (let i = 0; i < items.length; i += batchSize) {
        const batch = items.slice(i, i + batchSize);
        const batchPrompt = batch.map(item => buildItemPrompt(item)).join('\n---\n');
        const systemPrompt = buildSystemPrompt(config);

        // JSON 解析作为 validate 传入：解析失败也自动 fallback 到下一个模型
        let parsed;
        try {
          parsed = await callLLM([
            { role: 'system', content: systemPrompt },
            { role: 'user', content: `请分析以下 ${batch.length} 条新闻，对每条返回一个 JSON 对象（放在数组中）：\n\n${batchPrompt}\n\n返回 JSON 数组，不要 markdown 代码块。` }
          ], {
            maxTokens: 4096, temperature: 0.3,
            validate: (content) => {
              const cleaned = content.replace(/```json\s*|```\s*/g, '').trim();
              const arr = JSON.parse(cleaned);
              if (!Array.isArray(arr)) throw new Error('Response not a JSON array');
              return arr;
            }
          });
        } catch (err) {
          console.warn(`    ⚠ Batch ${Math.floor(i/batchSize) + 1} 所有模型解析失败，使用规则分类: ${err.message.slice(0,40)}`);
          parsed = batch.map(item => ruleBasedClassify(item, config));
        }

        // Merge with original item data, normalize category
        const enriched = batch.map((item, idx) => {
          const cls = parsed[idx] || ruleBasedClassify(item, config);
          return { ...item, ...cls, category: normalizeCategory(cls.category) };
        });

        curated.push(...enriched);
        console.log(`    Batch ${Math.floor(i/batchSize) + 1}/${Math.ceil(items.length/batchSize)} complete`);
      }

      useAI = true;
      console.log(`  ✓ AI-classified ${curated.length} items`);

      // Filter out lane:skip items
      const filtered = curated.filter(item => item.lane !== 'skip');

      // 保底回捞: attend 过少时，从 silent 里按关键词升级几条关键信号为 attend
      promoteUnderservedAttend(filtered);
      console.log(`  After filtering: ${filtered.length} items (${filtered.filter(i => i.lane === 'attend').length} attend, ${filtered.filter(i => i.lane === 'silent').length} silent)`);

      const output = {
        generated_at: new Date().toISOString(),
        week: raw.week,
        classifier: 'deepseek-v4-pro',
        total_raw: items.length,
        total_curated: filtered.length,
        attend_count: filtered.filter(i => i.lane === 'attend').length,
        silent_count: filtered.filter(i => i.lane === 'silent').length,
        items: filtered
      };

      writeFileSync(OUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
      console.log(`  ✓ Wrote → ${OUT_PATH}`);
      return;
    } catch (err) {
      console.warn(`  ⚠ DeepSeek API unavailable (${err.message}), using rule-based fallback`);
    }
  } else {
    console.log('  No API key set, using rule-based classification');
  }

  // Rule-based fallback
  const curated = items
    .map(item => ({ ...item, ...ruleBasedClassify(item, config) }))
    .filter(item => item.lane !== 'skip');

  const output = {
    generated_at: new Date().toISOString(),
    week: raw.week,
    classifier: 'rule-based',
    total_raw: items.length,
    total_curated: curated.length,
    attend_count: curated.filter(i => i.lane === 'attend').length,
    silent_count: curated.filter(i => i.lane === 'silent').length,
    items: curated
  };

  writeFileSync(OUT_PATH, JSON.stringify(output, null, 2), 'utf-8');
  console.log(`  ✓ Wrote ${curated.length} curated items → ${OUT_PATH}`);
  console.log(`    attend: ${output.attend_count}, silent: ${output.silent_count}`);
}

main().catch(err => { console.error(err); process.exit(1); });

