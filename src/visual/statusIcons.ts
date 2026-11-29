/**
 * Иконки статусов 9×9 (ключи status-<id>) — по одной на статус из statuses.json.
 * Рисуются из строк; обводку добавляет pixelTexture({ outline: true }).
 */
type Icon = { rows: string[]; colors: Record<string, string> };

export const STATUS_ICONS: Record<string, Icon> = {
  burn: { rows: ['....a....', '...aa....', '...aba.a.', '..abbbaa.', '.abbcbba.', '.abccdcba', '.abcdddba', '..abcdba.', '...aaaa..'], colors: { a: '#c0301a', b: '#f08030', c: '#ffc040', d: '#fff0a0' } },
  soak: { rows: ['....a....', '...aba...', '...aba...', '..abbba..', '.abcbbba.', '.abcbbba.', '.abbbbba.', '..abbba..', '...aaa...'], colors: { a: '#2a5a9a', b: '#5aa0f0', c: '#d0ecff' } },
  stun: { rows: ['....a....', '...aba...', '...aba...', 'aaabbbaaa', 'abbbcbbba', '.abbbbba.', '..abbba..', '.aba.aba.', '.a.....a.'], colors: { a: '#b07a10', b: '#ffe060', c: '#fff8c0' } },
  stunImmune: { rows: ['.aaaaaaa.', 'abbbabbba', 'abbbabbba', 'abaaaaaba', 'abbbabbba', '.abbabba.', '..abbba..', '...aba...', '....a....'], colors: { a: '#5a5a6a', b: '#b8b8c8' } },
  weak: { rows: ['.........', 'a.......a', '.a.....a.', '..a...a..', '...a.a...', '....b....', '...b.b...', '..bbbbb..', '.........'], colors: { a: '#7a9a50', b: '#c8d8a0' } },
  vuln: { rows: ['.aaaaaaa.', 'abbbbbbba', 'abbbab.ba', 'abbaab.ba', 'abbbaabba', 'abbbbabba', 'abbbaabba', '.abbbbba.', '..aaaaa..'], colors: { a: '#8a2a2a', b: '#ff7a7a' } },
  mire: { rows: ['.........', '...aaa...', '..abbba..', '.abbbbba.', 'abbcbbcba', 'abbbbbbba', 'aaaaaaaaa', 'a.aa.aa.a', '.........'], colors: { a: '#5a4020', b: '#a08050', c: '#d0b078' } },
  thorns: { rows: ['a.......a', 'ba.....ab', '.baaaaab.', '..bbbbb..', '.a..b..a.', 'a...b...a', '....b....', '...bbb...', '..a.b.a..'], colors: { a: '#4a7a2a', b: '#9ad060' } },
  fog: { rows: ['.........', '..aaa....', '.abbbaa..', 'abbbbbba.', '.aaaaaaaa', '...bbbbba', '..abbbbba', '...aaaaa.', '.........'], colors: { a: '#8a98a8', b: '#d8e4f0' } },
  evade: { rows: ['.........', '.bbbbb...', 'a.....b..', '.bbbbb.b.', '......b.b', '.bbbbbb..', 'a.....b..', '.bbbbb...', '.........'], colors: { b: '#a8e8ff', a: '#6aa0c0' } },
  frozenShield: { rows: ['aaaaaaaaa', 'abbbcbbba', 'abbbcbbba', 'abcccccba', 'abbbcbbba', '.abbcbba.', '..abbba..', '...aba...', '....a....'], colors: { a: '#4a5a78', b: '#9ab0d0', c: '#e8f4ff' } },
  silence: { rows: ['.aaaaaaa.', 'a.......a', 'a.b...b.a', 'a..b.b..a', 'a...b...a', 'a..b.b..a', 'a.b...b.a', '.aaaaaaa.', '...a.....'], colors: { a: '#7a3a9a', b: '#d060ff' } },
  drained: { rows: ['....aaa..', '...abba..', '..abba...', '.abbbbba.', '..aabba..', '....bba..', '...bba...', '..bba....', '..aa.....'], colors: { a: '#4a4a6a', b: '#8a8ab0' } },
};
