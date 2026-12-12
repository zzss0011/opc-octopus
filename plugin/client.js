/**
 * opc-octopus 客户端：把账本挂在输入框下面。
 *
 * 设计目标只有一个——「看得见」：
 * 不点菜单、不开面板，输入框正下方常驻一行：本月花了多少、今天多少、还能撑几天。
 * 点一下展开明细（产品线排行 + 告警），再点收起。
 *
 * 数据来自宿主插件注册的同源只读接口 GET /plugins/opc/status。
 * 插件没注册（或 .opc 不存在）时显示一行可操作的提示，而不是空白。
 */

window.__ModuleLoader__.load({
  id: 'opc-octopus',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const isZh = () => {
      const lang = (navigator.language || document.documentElement.lang || 'zh').toLowerCase();
      return lang.startsWith('zh');
    };

    const money = value => {
      const n = Number(value) || 0;
      if (n > 0 && n < 1) return '< ¥1';
      return `¥${n.toFixed(2)}`;
    };

    const days = value => {
      if (value == null || !Number.isFinite(Number(value))) return '—';
      const n = Number(value);
      return n >= 100 ? '100+' : n.toFixed(1);
    };

    function useSnapshot() {
      const [state, setState] = React.useState({ loading: true, data: null, error: '' });
      React.useEffect(() => {
        let alive = true;
        let timer = null;
        const load = async () => {
          try {
            const res = await fetch('/plugins/opc/status', { headers: { accept: 'application/json' } });
            const body = await res.json().catch(() => ({}));
            if (!alive) return;
            if (body && body.ok) setState({ loading: false, data: body, error: '' });
            else setState({ loading: false, data: null, error: (body && body.error) || `HTTP ${res.status}` });
          } catch (error) {
            if (alive) setState({ loading: false, data: null, error: String(error && error.message ? error.message : error) });
          }
        };
        load();
        timer = setInterval(load, 60_000);
        return () => {
          alive = false;
          if (timer) clearInterval(timer);
        };
      }, []);
      return state;
    }

    function Bar({ ratio, color }) {
      return h('span', {
        style: {
          display: 'inline-block', width: 64, height: 6, borderRadius: 3,
          background: 'var(--dsw-alias-border-l1, #e5e5e5)', overflow: 'hidden', verticalAlign: 'middle',
        },
      }, h('span', {
        style: {
          display: 'block', width: `${Math.max(2, Math.min(100, ratio * 100))}%`, height: '100%',
          background: color || 'var(--dsw-alias-brand-primary, #247bbf)',
        },
      }));
    }

    function Panel({ data }) {
      const zh = isZh();
      const cap = Number(data.monthlyCap) || 0;
      const used = cap ? Math.min(1, data.monthCost / cap) : 0;
      const products = (data.products || []).slice(0, 6);
      const max = products.reduce((m, p) => Math.max(m, p.cost), 0) || 1;
      const label = p => (zh ? p.label : p.labelEn || p.label);

      return h('div', {
        style: {
          margin: '6px 0 2px', padding: '10px 12px', borderRadius: 10,
          border: '1px solid var(--dsw-alias-border-l1, #e5e5e5)',
          background: 'var(--dsw-alias-bg-layer-1, #fafafa)',
          color: 'var(--dsw-alias-label-primary, #111)',
          fontSize: 12, lineHeight: 1.6,
        },
      }, [
        h('div', { key: 'head', style: { display: 'flex', justifyContent: 'space-between', marginBottom: 6 } }, [
          h('strong', { key: 't' }, zh ? '本月预算' : 'Monthly budget'),
          h('span', { key: 'v', style: { color: 'var(--dsw-alias-label-secondary, #666)' } },
            cap ? `${money(data.monthCost)} / ${money(cap)}` : money(data.monthCost)),
        ]),
        h('div', { key: 'bar', style: { marginBottom: 8 } }, [
          Bar({ key: 'b', ratio: used, color: used >= 0.8 ? 'var(--dsw-alias-state-warn-primary, #d97706)' : undefined }),
          h('span', { key: 'p', style: { marginLeft: 8, color: 'var(--dsw-alias-label-secondary, #666)' } }, `${Math.round(used * 100)}%`),
        ]),
        h('div', { key: 'today', style: { marginBottom: 6 } },
          `${zh ? '今天' : 'Today'} ${money(data.todayCost)} · ${zh ? '余额' : 'Balance'} ${data.balance == null ? (zh ? '未填' : 'not set') : money(data.balance)} · ${zh ? '还能撑' : 'runway'} ${days(data.daysLeft)} ${zh ? '天' : 'days'}`),
        ...(data.warnings || []).map((w, i) => h('div', {
          key: `w${i}`,
          style: { color: 'var(--dsw-alias-state-error-primary, #dc2626)', marginBottom: 2 },
        }, `⚠ ${w}`)),
        h('div', { key: 'plist', style: { marginTop: 8 } }, [
          h('div', { key: 'h', style: { color: 'var(--dsw-alias-label-secondary, #666)', marginBottom: 2 } }, zh ? '产品线' : 'Product lines'),
          ...products.map((p, i) => h('div', {
            key: `p${i}`, style: { display: 'flex', alignItems: 'center', gap: 8, padding: '1px 0' },
          }, [
            h('span', { key: 'n', style: { width: 72, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } }, label(p)),
            Bar({ key: 'b', ratio: p.cost / max }),
            h('span', { key: 'c', style: { marginLeft: 'auto', color: 'var(--dsw-alias-label-secondary, #666)' } }, money(p.cost)),
          ])),
        ]),
        h('div', { key: 'foot', style: { marginTop: 8, color: 'var(--dsw-alias-label-secondary, #666)' } },
          zh ? '完整月报：让助手调用 opc_report，或运行 opc report' : 'Full letter: ask for opc_report, or run opc report'),
      ]);
    }

    function Chip() {
      const zh = isZh();
      const { loading, data, error } = useSnapshot();
      const [open, setOpen] = React.useState(false);

      const wrap = children => h('div', {
        style: { padding: '0 4px 4px', fontSize: 12, color: 'var(--dsw-alias-label-secondary, #666)' },
      }, children);

      if (error) {
        const reason = String(error).replace(/\s+/g, ' ').trim().slice(0, 60);
        const needAuth = /401|unauthorized/i.test(reason);
        const hint = needAuth
          ? (zh ? '刷新页面重新登录' : 'refresh the page to sign in')
          : (zh ? '先运行 opc init && opc import' : 'run opc init && opc import');
        return wrap(h('div', { title: String(error), style: { opacity: 0.75 } },
          `🐙 ${zh ? '账本未接入' : 'ledger not connected'} · ${hint} · ${reason}`));
      }
      if (loading || !data) {
        return wrap(h('div', { style: { opacity: 0.6 } }, '🐙 …'));
      }

      const cap = Number(data.monthlyCap) || 0;
      const over = (cap && data.monthCost / cap >= 0.8) || (data.warnings || []).length > 0;
      const dot = over ? 'var(--dsw-alias-state-warn-primary, #d97706)' : 'var(--dsw-alias-state-success-primary, #16a34a)';

      return wrap([
        h('div', {
          key: 'row',
          role: 'button',
          tabIndex: 0,
          onClick: () => setOpen(v => !v),
          onKeyDown: e => { if (e.key === 'Enter' || e.key === ' ') setOpen(v => !v); },
          style: {
            display: 'inline-flex', alignItems: 'center', gap: 6, padding: '3px 8px',
            borderRadius: 999, border: '1px solid var(--dsw-alias-border-l1, #e5e5e5)',
            background: 'var(--dsw-alias-bg-layer-2, rgba(0,0,0,0.03))',
            cursor: 'pointer', userSelect: 'none',
          },
        }, [
          h('span', { key: 'dot', style: { width: 6, height: 6, borderRadius: 3, background: dot, display: 'inline-block' } }),
          h('span', { key: 'm' }, `${zh ? '本月' : 'Month'} ${money(data.monthCost)}${cap ? `/${money(cap)}` : ''}`),
          h('span', { key: 's1', style: { opacity: 0.5 } }, '·'),
          h('span', { key: 't' }, `${zh ? '今天' : 'Today'} ${money(data.todayCost)}`),
          h('span', { key: 's2', style: { opacity: 0.5 } }, '·'),
          h('span', { key: 'r' }, `${days(data.daysLeft)} ${zh ? '天' : 'd'}`),
          h('span', { key: 'c', style: { opacity: 0.55 } }, open ? '▾' : '▸'),
        ]),
        open ? h(Panel, { key: 'panel', data }) : null,
      ]);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        ctx.slots.inject('conversation.composer.dock', () => ctx.slots.register({
          name: 'conversation.composer.dock',
          id: 'opc-octopus-chip',
          order: 90,
        }, Chip));
      },
    };
  },
});
