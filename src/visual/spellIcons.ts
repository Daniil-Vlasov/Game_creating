/**
 * Иконки заклинаний 9×9 (ключи icon-<id>). Каждая иконка — свой предмет: никаких «пустых» слотов.
 * Рисуются процедурно из строк; обводку добавляет pixelTexture({ outline: true }).
 */
type Icon = { rows: string[]; colors: Record<string, string> };

export const SPELL_ICONS: Record<string, Icon> = {
  bell: { rows: ['....a....', '...aba...', '..abbba..', '..abbba..', '.abbcbba.', '.abbbbba.', 'aaaaaaaaa', '...ada...', '....a....'], colors: { a: '#8a6418', b: '#e0b030', c: '#fff0a0', d: '#6a4a10' } },
  bellows: { rows: ['.aaaaa...', 'abbbbba..', 'abcbcba..', 'abbbbbbaa', '.abcbbaee', '..abba.e.', '...aa.e..', '....eee..', '.........'], colors: { a: '#4a3418', b: '#a07a3a', c: '#c8a868', e: '#8a8a98' } },
  bolt: { rows: ['....aaa..', '...abba..', '..abba...', '.abbbbba.', '..aabba..', '....bba..', '...bba...', '..bba....', '..aa.....'], colors: { a: '#b07a10', b: '#ffe860' } },
  bowl: { rows: ['.........', '..e.e.e..', '.e.e.e.e.', 'aaaaaaaaa', 'abbbbbbba', 'abbcbbbba', '.abbbbba.', '..aabbaa.', '...aaaa..'], colors: { a: '#5a3418', b: '#c08a50', c: '#e8c080', e: '#e0e0e0' } },
  candle: { rows: ['....c....', '...cdc...', '...cdc...', '...aba...', '...aba...', '...aba...', '...aba...', '..aaaaa..', '.aaaaaaa.'], colors: { a: '#6a2a8a', b: '#d8a0f0', c: '#ff9030', d: '#ffe060' } },
  hourglass: { rows: ['aaaaaaaaa', 'abbbbbbba', '.abbbbba.', '..abcba..', '...aca...', '..abcba..', '.abccbba.', 'abbbbbbba', 'aaaaaaaaa'], colors: { a: '#8a6418', b: '#e8dcb0', c: '#e0a030' } },
  lantern: { rows: ['...aaa...', '..a...a..', '.aaaaaaa.', 'abbcccbba', 'abcdddcba', 'abcdddcba', 'abbcccbba', '.aaaaaaa.', '..a...a..'], colors: { a: '#3a2a1a', b: '#8a6a3a', c: '#ffd060', d: '#fff4b0' } },
  mail: { rows: ['.aa...aa.', 'aabaaabaa', 'abbbbbbba', 'abcbcbcba', 'abbcbcbba', 'abcbcbcba', '.abbbbba.', '.abdbdba.', '..aaaaa..'], colors: { a: '#3a3a4a', b: '#8a8ea0', c: '#c8ccdc', d: '#e08030' } },
  maw: { rows: ['..aaaaa..', '.abbbbba.', 'abcbcbcba', 'abbbbbbba', 'abdddddba', 'abcbcbcba', '.abbbbba.', '..aaaaa..', '.........'], colors: { a: '#3a1a4a', b: '#7a3a9a', c: '#f0f0f0', d: '#d060ff' } },
  mirror: { rows: ['..aaaaa..', '.abbbbba.', 'abcbbbbba', 'abcbbbbba', 'abbcbbbba', 'abbbbbbba', '.abbbbba.', '..aaaaa..', '...ddd...'], colors: { a: '#8a6418', b: '#a8d8f0', c: '#ffffff', d: '#6a4a10' } },
  mountain: { rows: ['....a....', '...aca...', '..abcba..', '..abbba..', '.abbbbba.', '.abbdbba.', 'abbbbbbba', 'abddbbbba', 'aaaaaaaaa'], colors: { a: '#2a3a4a', b: '#7a8aa0', c: '#ffffff', d: '#5a6a80' } },
  pyre: { rows: ['..c...c..', '.cb.c.bc.', '.cbbcbbc.', 'cbbbbbbbc', '.abbbbba.', '.aaaaaaa.', '.adadada.', '.aaaaaaa.', '.........'], colors: { a: '#8a6418', b: '#f08030', c: '#ffe060', d: '#c0301a' } },
  scroll: { rows: ['.aaaaaaa.', 'abbbbbbba', 'abccccbba', 'abbbbbbba', 'abccccbba', 'abbbbdbba', 'abccbbbba', '.aaaaaaa.', '.........'], colors: { a: '#6a4a20', b: '#e8d8a8', c: '#8a7a5a', d: '#c02020' } },
  sprout: { rows: ['.........', '..bb.bb..', '.bbbbbbb.', '..bbabb..', '....a....', '....a....', '...ccc...', '..ccccc..', '.........'], colors: { a: '#3a7a2a', b: '#6ad060', c: '#7a4e2b' } },
  star: { rows: ['....a....', '...aba...', '...aba...', 'aaabbbaaa', 'abbbcbbba', '.abbbbba.', '..abbba..', '.aba.aba.', '.a.....a.'], colors: { a: '#b07a10', b: '#ffd040', c: '#fff4b0' } },
  steam: { rows: ['..a...a..', '.a.a.a.a.', '.a..a..a.', '..a.a.a..', '.a.a..a..', '.........', 'bbbbbbbbb', '.bcccccb.', '..bbbbb..'], colors: { a: '#e0e8f0', b: '#5a3a2a', c: '#8a6a4a' } },
  sword: { rows: ['......aa.', '.....aba.', '....aba..', '...aba...', '..aba....', '.dada....', '..dad....', '.dd.d....', '.d.......'], colors: { a: '#8a8aa0', b: '#e8ecf4', d: '#a06a2a' } },
  thorns: { rows: ['a.......a', 'ba.....ab', '.baaaaab.', '..bbbbb..', '.a..b..a.', 'a...b...a', '....b....', '...bbb...', '..a.b.a..'], colors: { a: '#4a7a2a', b: '#9ad060' } },
  tongs: { rows: ['a.......a', 'ab.....ba', '.ab...ba.', '..ab.ba..', '...aba...', '...aca...', '..ac.ca..', '.ad...da.', '.........'], colors: { a: '#6a6a78', b: '#a8a8b8', c: '#ff8030', d: '#ffd060' } },
  torch: { rows: ['....c....', '...cdc...', '..cdddc..', '...cdc...', '...aba...', '...aba...', '...aba...', '...aba...', '....a....'], colors: { a: '#4a2a10', b: '#8a5a2a', c: '#e05020', d: '#ffd040' } },
  waystone: { rows: ['...aaa...', '..abbba..', '.abbcbba.', '.abcbcba.', '.abbcbba.', '.abbbbba.', '.abbbbba.', 'aabbbbbaa', 'aaaaaaaaa'], colors: { a: '#3a3a48', b: '#8a8aa0', c: '#e8c040' } },
  feather: { rows: ['......aaa', '.....abba', '....abbba', '...abcba.', '..abcba..', '.abcba...', 'abba.....', 'aa.......', 'a........'], colors: { a: '#1a1a2a', b: '#4a4a6a', c: '#8a8ab0' } },
  kettle: { rows: ['..aaaaa..', '.a.....a.', 'aaaaaaaaa', 'abbbbbbba', 'abcbbbbba', 'abbbbbbba', '.abbbbba.', '.aaaaaaa.', '.dd...dd.'], colors: { a: '#2a2a30', b: '#6a6a78', c: '#a8a8b8', d: '#e05020' } },
  flint: { rows: ['....c....', '...cdc...', '..a.c.a..', '.aabbbaa.', 'abbbbbbba', 'abbcbbbba', 'abbbbbbba', '.abbbbba.', '..aaaaa..'], colors: { a: '#3a3a40', b: '#7a7a88', c: '#ffd040', d: '#fff0a0' } },
  leaf: { rows: ['.......aa', '.....aabb', '...aabbbb', '..abbbbb.', '.abbcbb..', 'abbcbb...', 'abcb.....', 'ab.......', 'a........'], colors: { a: '#2a6a2a', b: '#6ad060', c: '#b0f0a0' } },
  herb: { rows: ['.b..b..b.', '.bb.b.bb.', '..bbbbb..', '...bab...', '..ababa..', '.aaaaaaa.', 'abcccccba', 'abcccccba', '.aaaaaaa.'], colors: { a: '#4a3418', b: '#6ad060', c: '#a07a3a' } },
  oak: { rows: ['...bbb...', '.bbbbbbb.', 'bbbcbbbbb', 'bbbbbbcbb', '.bbbbbbb.', '...aaa...', '...aaa...', '..aaaaa..', '.........'], colors: { a: '#5a3a1a', b: '#3a8a3a', c: '#7ad060' } },
  dice: { rows: ['.aaaaaaa.', 'abbbbbbba', 'abcbbbcba', 'abbbbbbba', 'abbbcbbba', 'abbbbbbba', 'abcbbbcba', 'abbbbbbba', '.aaaaaaa.'], colors: { a: '#6a5a3a', b: '#f0e8d0', c: '#2a1a10' } },
  prism: { rows: ['....a....', '...aba...', '..abcba..', '..abbba..', '.abbcbba.', '.abbbbba.', 'abbbcbbba', 'aaaaaaaaa', '.........'], colors: { a: '#4a6a9a', b: '#a8d8f0', c: '#ffffff' } },
  urn: { rows: ['..aaaaa..', '...bbb...', '..abbba..', '.abccbba.', 'abbccbbba', 'abbbbbbba', 'abbbdbbba', '.abbbbba.', '..aaaaa..'], colors: { a: '#4a3a30', b: '#8a7a6a', c: '#c8b8a0', d: '#e06030' } },
  glove: { rows: ['.a.a.a...', 'abababa..', 'abbbbbba.', 'abbbbbbba', 'abcbbbbba', '.abbbbba.', '..abbba..', '..abbba..', '..aaaaa..'], colors: { a: '#4a2a10', b: '#a06a3a', c: '#d0a060' } },
  jar: { rows: ['..aaaaa..', '..abbba..', '.aabbbaa.', 'abbcbbbba', 'abbcdbbba', 'abbbcbbba', 'abbcbdbba', '.abbbbba.', '..aaaaa..'], colors: { a: '#4a6a8a', b: '#a8d0f0', c: '#ffe060', d: '#ffffff' } },
  wreath: { rows: ['..bb.bb..', '.bbbbbbb.', 'bb.....bb', 'b.......b', 'b.......b', 'bb.....bb', '.bbbbbbb.', '..bcbcb..', '.........'], colors: { b: '#4a8a3a', c: '#e04040' } },
  unknown: { rows: ['..aaaaa..', '.abbbbba.', 'abbcccbba', 'abbbbcbba', '...bcb...', '...bcb...', '.........', '...bcb...', '.........'], colors: { a: '#5a4a6a', b: '#a090c0', c: '#ffffff' } },
};
