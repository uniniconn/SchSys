import type { Config } from 'tailwindcss';

/**
 * 设计令牌：Auroraqua 冰态果冻（Iced Jelly）玻璃拟态
 * - 底色为极光粉紫（#fff6fb → #f1edfd），主色紫→粉渐变（#7c3aed → #db2777）
 * - 中性色带紫调：正文 #191233（15.8:1）、次要 #4a4168（8.4:1）、三级 #6a6188（5.3:1）
 * - 字号标尺下限抬高：中文不再出现 10–12px
 * - 语义类名保持 brand/ink/soft 不变，只换取值，组件层无需逐处改名
 */
const config: Config = {
  content: ['./src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      colors: {
        ink: { DEFAULT: '#191233', soft: '#4a4168', faint: '#6a6188' },
        line: { DEFAULT: '#e8ddf8', strong: '#d3c2f0' },
        brand: { DEFAULT: '#7c3aed', dark: '#6d28d9', light: '#ede9fe', tint: '#f6f0ff' },
        accent: { DEFAULT: '#db2777', dark: '#be185d', light: '#fce7f3' },
        aqua: { DEFAULT: '#0e7490', light: '#cffafe' },
        canvas: '#fbf6fd',
        soft: '#f6f1fd',
        danger: '#be123c',
        ok: '#0e7490',
      },
      fontFamily: {
        sans: [
          '-apple-system',
          'BlinkMacSystemFont',
          '"SF Pro Text"',
          '"Segoe UI"',
          '"PingFang SC"',
          '"Hiragino Sans GB"',
          '"Microsoft YaHei"',
          '"Noto Sans SC"',
          '"Noto Sans CJK SC"',
          '"Source Han Sans SC"',
          'Roboto',
          '"Helvetica Neue"',
          'Arial',
          'sans-serif',
        ],
        mono: ['"SF Mono"', '"Cascadia Mono"', 'Consolas', '"Courier New"', 'monospace'],
      },
      // 默认字号标尺整体上移，text-xs / text-sm 也能承载中文
      fontSize: {
        xs: ['13px', { lineHeight: '1.65' }],
        sm: ['14.5px', { lineHeight: '1.7' }],
        base: ['15.5px', { lineHeight: '1.7' }],
        lg: ['17px', { lineHeight: '1.6' }],
        xl: ['19px', { lineHeight: '1.5' }],
        '2xl': ['22px', { lineHeight: '1.4' }],
        '3xl': ['27px', { lineHeight: '1.3' }],
        '4xl': ['34px', { lineHeight: '1.2' }],
      },
      boxShadow: {
        // 果冻厚度：紫调、大扩散、低透明度 + 顶部内高光
        card: '0 12px 36px -16px rgba(76,29,149,0.30), 0 2px 8px -2px rgba(76,29,149,0.08), inset 0 1px 0 rgba(255,255,255,0.95)',
        pop: '0 24px 60px -20px rgba(76,29,149,0.38), 0 4px 14px -6px rgba(76,29,149,0.12), inset 0 1px 0 rgba(255,255,255,0.9)',
        btn: '0 8px 22px -8px rgba(124,58,237,0.55), inset 0 1px 0 rgba(255,255,255,0.35)',
        glow: '0 0 30px 2px rgba(219,39,119,0.30), 0 12px 40px 0 rgba(150,118,255,0.30)',
      },
      transitionTimingFunction: {
        apple: 'cubic-bezier(0.25, 0.1, 0.25, 1)',
      },
      opacity: {
        8: '0.08',
        12: '0.12',
        15: '0.15',
        18: '0.18',
        35: '0.35',
        45: '0.45',
        65: '0.65',
        85: '0.85',
      },
    },
  },
  plugins: [],
};

export default config;
