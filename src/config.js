/**
 * 配置：产品线定义、归因规则、预算与止损线。
 *
 * 配置里只有「机器算不出来的东西」——产品线叫什么、属于一次性还是经常性、
 * 一条注释用来说明它到底在干什么。数字一律进账本，不进配置。
 */

import fs from 'node:fs';
import path from 'node:path';

export const CONFIG_VERSION = 1;
export const DEFAULT_CONFIG_FILE = '.opc/config.json';
export const DEFAULT_LEDGER_FILE = '.opc/ledger.json';

export function emptyConfig() {
  return {
    version: CONFIG_VERSION,
    currency: 'CNY',
    // No invented targets: a cap comes from the person paying, not from a default.
    budget: { monthlyCap: null, dailyWarn: null },
    products: {
      unassigned: { label: '未归类', class: 'recurring', note: '还没归到产品线的调用' },
    },
    attribution: { sessions: {}, default: 'unassigned' },
  };
}

export function loadConfig(file) {
  if (!fs.existsSync(file)) {
    throw new Error(`找不到配置文件：${file}（先运行 opc init）`);
  }
  const config = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (config.version !== CONFIG_VERSION) {
    throw new Error(`配置 version 应为 ${CONFIG_VERSION}，实际 ${config.version}`);
  }
  config.budget = config.budget || {};
  config.products = config.products || {};
  config.attribution = config.attribution || { sessions: {}, default: 'unassigned' };
  return config;
}

export function saveConfig(file, config) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(config, null, 2) + '\n', 'utf8');
}

export function productMeta(config, id) {
  return config.products?.[id] || { label: id, class: 'recurring', note: '' };
}

/** 归因：先按会话 ID 精确匹配，再退回默认产品线 */
export function attribute(config, sessionId) {
  const map = config.attribution?.sessions || {};
  if (Object.prototype.hasOwnProperty.call(map, sessionId)) return map[sessionId];
  return config.attribution?.default || 'unassigned';
}
