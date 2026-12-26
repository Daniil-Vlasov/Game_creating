import { Raster } from './spriteKit';
import { lerpColor, shade } from './palette';
import { ICONS13 } from './spellIcons13';
import { ICONS15 } from './spellIcons15';
import spellsJson from '../data/spells.json';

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
  skin: { rows: ['..aaaaa..', '.abbbbba.', 'abcbbcbba', 'abbbbbbba', 'abbcbbcba', 'abbbbbbba', '.abcbbba.', '..abbba..', '...aaa...'], colors: { a: '#4a3418', b: '#a07a3a', c: '#6a4a20' } },
  rod: { rows: ['...c.c...', '..cdc....', '...cdc...', '....a....', '....a....', '....a....', '....a....', '...aba...', '...aaa...'], colors: { a: '#5a5a6a', b: '#a8a8b8', c: '#ffe060', d: '#ffffff' } },
  doll: { rows: ['...aaa...', '..abcba..', '..abbba..', '.aaaaaaa.', 'a.abdba.a', '..abbba..', '..ab.ba..', '..a...a..', '.aa...aa.'], colors: { a: '#3a1a4a', b: '#c8a878', c: '#d060ff', d: '#e04040' } },
  daggers: { rows: ['a.......a', '.a.....a.', '..a...a..', '...b.b...', '....b....', '...b.b...', '..c...c..', '.cc...cc.', '.........'], colors: { a: '#e8ecf4', b: '#8a8aa0', c: '#a06a2a' } },
  staff: { rows: ['...ccc...', '..cdddc..', '...ccc...', '....a....', '...bab...', '....a....', '....a....', '....a....', '...aaa...'], colors: { a: '#6a4a2a', b: '#ffe060', c: '#5a9ae0', d: '#ffffff' } },
  brazier: { rows: ['..c.c.c..', '.cdcdcdc.', '..ccdcc..', 'aaaaaaaaa', '.abbbbba.', '..abbba..', '...aaa...', '..a...a..', '.aa...aa.'], colors: { a: '#3a3a40', b: '#7a7a88', c: '#e05020', d: '#ffd040' } },
  axe: { rows: ['..aaa....', '.abbba...', 'abbbbbc..', 'abbbbc...', '.abbc....', '..ac.....', '..c......', '.c.......', 'c........'], colors: { a: '#4a1a1a', b: '#c0c4d0', c: '#7a3a1a' } },
  'pack-spell': { rows: ['.aaaaaaa.', 'abbbbbbbe', 'abbcbbbbe', 'abcdcbbbe', 'abbcbbffe', 'abbbbbffe', 'abbbbbbbe', 'abbbbbbbe', '.aaaaaaa.'], colors: { a: '#2e1a14', b: '#6a3424', c: '#b0601a', d: '#ffb040', e: '#ddd0a8', f: '#a02a2a' } },
  'pack-rare': { rows: ['.........', '..aaaaa..', '.abbbbba.', 'accccccca', 'abbbdbbba', 'abbdedbba', 'abbbdbbba', 'abbbbbbba', 'aaaaaaaaa'], colors: { a: '#1a1418', b: '#3a3440', c: '#c9a227', d: '#e8c860', e: '#120a0e' } },
  'pack-mastery': { rows: ['.a.....a.', 'abbbbbbba', 'acccdccca', 'acccdccca', 'acceffcca', 'acccdccca', 'abbbbbbba', '.a.....a.', '.........'], colors: { a: '#3e2618', b: '#b8a47a', c: '#ddd0a8', d: '#5a3a22', e: '#2e6a4a', f: '#8ae0c0' } },
  'pack-rune': { rows: ['..a.a.a..', '...aaa...', '..cdddc..', '.abbbbba.', 'abbbebbba', 'abbeeebba', 'abbbebbba', '.abbbbba.', '..aaaaa..'], colors: { a: '#2e2620', b: '#6a5a48', c: '#3a5470', d: '#4a3a2a', e: '#7ae0ff' } },
  unknown: { rows: ['..aaaaa..', '.abbbbba.', 'abbcccbba', 'abbbbcbba', '...bcb...', '...bcb...', '.........', '...bcb...', '.........'], colors: { a: '#5a4a6a', b: '#a090c0', c: '#ffffff' } },
};

// =====================================================================================================
// v0.7: иконки заклинаний 16×16 (дарк-фэнтези: почерневший металл, кожа, кость, воск, тлеющие руны).
// Общая палитра I16 — одна на все иконки, контур и светотень добавляет icon16Raster (свет сверху-слева).
//   icon16-<key>   16×16 — чистый рисунок (окно предмета, карты пака), ключ = iconNew ?? icon заклинания;
//   sicon-<spellId> 20×20 — рисунок в рамке цвета редкости + значок стихии в левом нижнем углу (слот ×2 = 40).
// =====================================================================================================

const I16: Record<string, number> = {
  k: 0x140a10, d: 0x2a1c22, i: 0x3a3440, I: 0x5e5a66, j: 0x9a96a0, h: 0xe8e4d8,
  b: 0x3e2618, w: 0x6e4628, W: 0x9a6a3e, p: 0xb8a47a, P: 0xddd0a8,
  g: 0x7a5a1a, G: 0xb8902a, Y: 0xe8c860, r: 0x4a0c18, R: 0x8a2228, q: 0xc03a30, u: 0x1e0c12,
  o: 0xb04a18, O: 0xe8862a, y: 0xffd870, t: 0x1a2e48, T: 0x2e5a8a, c: 0x6aa0c8, a: 0xa8d8e8, A: 0xe0f4ff,
  e: 0x22381e, E: 0x3e6230, l: 0x7a9a4a, s: 0x34303a, S: 0x5a5660, n: 0x8a8690,
};
const CONTOUR = 0x0e070a;

/** Рисунки 16×16. Ключи — `iconNew ?? icon` из spells.json (v0.10.3: wisp … fang). */
export const ICON16: Record<string, string[]> = {
  ...ICONS13,
  ...ICONS15,
  wisp: ['................', '.......l........', '......EElEl.....', '....lEllllE.....', '....EllyyllE....', '....ElyhhylE....', '....ElyyyylE....', '....EllyyllE....', '.....EllllE.E...', '...E..EEEE..E...', '...E........E...', '.TTET....TTTET..', '..tEttttttttEt..', '....TTTTTTTTT...', '................', '................'],
  poison: ['................', '..........l.....', '.....l..........', '......llll......', '...l.llllll.l...', '....llhhhhll....', '..l.llhhhhllEl..', '...ElhkhhkhlEE..', '..EEElkhhklEEEE.', '..EEEEhhhhEEEEE.', '..EEEEhkhkEEEEE.', '...EEEEEEEEEEE..', '....EEEEEEEEE...', '.....EEEEEE.....', '................', '................'],
  bag: ['................', '......bbbb......', '......b...b.....', '....ppp..cc.....', '....ppp..cc.....', '..WWWWWWWWWWWW..', '..WWWWWWWWWWWW..', '..WWWWWWWWWWWW..', '..WWWWWYGWWWWW..', '..wbbbbGGbbbbw..', '..wwwwwGGwwwww..', '..wwbbwwwwbbww..', '..wwbbwwwwbbww..', '..wwwwwwwwwwww..', '...bbbbbbbbbb...', '................'],
  ambush: ['................', '................', '.....iiiiii.....', '....iiiiiiiij...', '...iiiikkiiijh..', '...iikkkkkkijh..', '...iikykkykijh..', '..iiikOkkOkijh..', '..iiikkkkkkijh..', '..iiikkkkkkijh..', '..iiikkkkkkijh..', '..iiiiikkiiijh..', '..iiiiiiiiGGGGG.', '..iiiiiiiiiibb..', '............bb..', '................'],
  book: ['................', '................', '................', '..PPPPPwwppppp..', '.bPPPPPwwpppppb.', '.bPgggPwwpppppb.', '.bPPPPPwwpqyqpb.', '.bPgggPwwpqqqpb.', '.bPPPPPwwpqqqpb.', '.bPggPPwwpppppb.', '.bPPPPPwwpppppb.', '.bPPPPPwwpppppb.', '.bbbbbbwwbbbbbb.', '..RRRRRRRRRRRR..', '................', '................'],
  raven: ['................', '................', '.....kkkk.......', '....kiiiik......', '...kikyiiik.....', '.GGkikkiiik.....', 'GGGkiiiiiikk....', '...kkiiiiiiikk..', '....kiiikkkiiik.', '....kiikiiikiik.', '.....kikiiiikiik', '.....kkiikkkkkik', '......kkkkk..kkk', '.......G.G......', '......GG.GG.....', '................'],
  purse: ['................', '.....b....b.....', '......bwwb......', '.....rrrrrr.....', '......wwww......', '.....wwWWww.....', '...wwWWWWWWww...', '..wWWoWWWWoWWw..', '..wWWWWWWWWWWw..', '.wWkkkkkkkkkkWw.', '.wWkhkhkhkhkkWw.', '.wWkkkkrrkkkkWw.', '.wWkkhkhkhkhkWw.', '..wWkkkkkkkkWw..', '...wwwwwwwwww...', '.....G....Y.....'],
  mark: ['................', '......p.p.......', '......pWpWp.....', '....p.pWpWp.....', '....pWpWpWp.....', '....pWpWpWp...p.', '....pWpWpWp..p..', '....pppppppp.p..', '....ppkkkkppp...', '....ppkrkkpp....', '....ppkkRkpp....', '....ppkkkkpp....', '....pppppppp....', '.....pppppp.....', '.....pppppp.....', '................'],
  shade: ['................', '................', '.....dddddd.....', '....diiiiiid....', '....diyiiyid....', '...diqqiiqqid...', '...diiiiiiiid...', '...diiiiiiiid...', '...ddhrhrhrdd...', '...ddrrrrrrdd...', '...ddrhrhrhdd...', '...dddddddddd...', '...dd..dd..dd...', '...d....d...d...', '........d.......', '................'],
  jug: ['................', '................', '....cWWWWW......', '...a.WWWWW......', '......www.w.....', '...c..www..ww...', '.....WWWWW...w..', '..a.WWWWWWW.w...', '....cccccccWw...', '...WTTTTTTTw....', '...WWWWWWWWW....', '....WWWWWWWW....', '....WWWWWWW.....', '....wwwwwww.....', '................', '................'],
  cup: ['................', '................', '.....aaaaaa.....', '...cccccccccc...', '..YYYYYYYYYYYY..', '.cYYYYYYYYYYYYc.', '.a.GGGGqqGGGG.c.', '.c.GGGGGGGGGG...', '....GGGGGGGG..a.', '......gggg....c.', '.......GG.......', '.......GG.......', '.....GGGGGG.....', '....YYYYYYYY....', '................', '................'],
  snow: ['................', '.......a........', '.....A.a.A......', '...c...a...c....', '....c..a..c.....', '..A..c.a.c..A...', '......cac.......', '.aaaaaaAaaqaaa..', '......cac.qq....', '..A..c.a.qqqq...', '....c..a.qqqq...', '...c...aqOqqqq..', '.....A.a.qqqq...', '.......a.qqRq...', '................', '................'],
  breath: ['................', '...........j.j..', '............j...', '.....R..k.R.....', '...RRORkRRRRR...', '...RORRkRRRRR...', '..RRRRkyRRRORR..', '...RRRRkkRRRR...', '...RRRRRykRRR...', '....RRRRkRR.....', '.....RRRkR......', '......RkR.......', '.......R........', '................', '................', '................'],
  wave: ['................', '................', '......aaaa......', '....aaTTTTaT....', '...ATTTTTTTTa...', '...TcTTTTTTTTaA.', '..TTccTTTtttTaT.', '..TTcTTttttAtta.', '..TcTTTtt...AtT.', '..TcTTTt.....AT.', '..TTTTT.......T.', '.TTTTccTTTTTTT..', '.TcccTTTcccTTT..', '.TTTTTTTTTTccT..', '..ttttttttttt...', '................'],
  vein: ['................', '................', '.............y..', '....SSnSSS..Y.Y.', '....SnGSSS...Y..', '....SSGSSSSS....', '...nSSGSSSSSyY..', '..SSSSSGSSSyYS..', '..SYyYSGSYYYSS..', '..SSSYYGyYSSSS..', '..SSSSYYGSSSSS..', '..SSSSSSGSSSSS..', '..sssssssGssss..', '..sssssssGssss..', '......SSSS......', '................'],
  toll: ['................', '................', '..jj............', '.n.jj...........', '..n.jj..y.......', '...n.jj.GGGG....', '....n.jGGGGGG...', '.....nGGYggYGG..', '.....yGYggggYGG.', '.....GGYYggYYGG.', '....OGGYYggYYGG.', '.....GGYYggYYGG.', '......GGYggYGG..', '.......GGGGGG...', '........GGGG....', '................'],
  hired: ['................', '............hh..', '...........hhj..', '..........hhj...', '.........hhj....', '........hhj.....', '.......hhj......', '...GG.hhj.......', '....GGhj........', '.....GG...GGGG..', '....bbGG.GGYYGG.', '...bb..GGGYyYYG.', '..bb.....GYYYYG.', '.bb......GGYYGG.', '..q.......GGGG..', '................'],
  hearth: ['................', '................', '.IIInIIIInIIIII.', '.IIIIIIIIIIIIII.', '.SSSkkkkkkkkSSS.', '.SnSkkkkkokkSSS.', '.SSSkkkoOkkkSSS.', '.SSSkkokokkkSnS.', '.SSSkkooookkSSS.', '.SnSkooOOookSSS.', '.SSSkoOyyOokSSS.', '.SSSkoOyyOokSnS.', '.SSSkoOyyOokSSS.', '.SSSbboOOobbSSS.', '.SSSkwwwwwwkSSS.', '................'],
  whet: ['................', '................', '........j.......', '........hjj.....', '.....SSSSh.j....', '....SSSnSShhjj..', '...SSnnnnnSSh.j.', '..SSnnnnnnnSSh..', '..SSnnnbnnnyS.O.', '..SnnnbbbnnnSy..', '..SSnnnbnnnSy...', '..SSnnnnnnnSS.O.', '...SSnnnnnSS....', '....SSSnSSS.....', '..bbbbbbbbbbb...', '................'],
  buckler: ['................', '.......jI.......', '....IIIIIIII....', '...IIwwbwwwII...', '..IIbwwbwwbwII..', '..IwbwwbwwbwwI..', '..IwbwwjjwbwwI..', '.jIwbwjhjjbwwII.', '.IIwbwjjjjbwwIj.', '..IwbwwjjwbwwI..', '..IwbwwbwwbwwI..', '..IIbwwbwwbwII..', '...IIwwbwwwII...', '....IIIIIIII....', '.......Ij.......', '................'],
  stew: ['................', '.........j......', '.....j....j.....', '....j....j....W.', '.....j....j..W..', '....j....j...W..', '............W...', '...OOqOlOqOl....', '.WWWWWWWWWWWWWW.', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '..wwwwwwwwwwww..', '...wwwwwwwwww...', '....wwwwwwww....', '.....bbbbbb.....', '................'],
  boots: ['................', '.........bbbb...', '..bbbb...bbbb...', '..bbbb...wwww...', '..WWWW...wwpw...', '..WWpW...wwww...', '..WWWW...wwpw...', '..WWpW...wwww...', '..WWWW...wwww...', '..WWWW...WWWWWW.', '..wwwwww.WWWWWW.', '..wwwwww.WWWWWW.', '..wwwwww.bbbbbb.', '..bbbbbbb.......', '................', '................'],
  coal: ['................', '........y.......', '.......O........', '.....y....O.....', '.......dd.......', '.....ddoodd.....', '.....doyoOd.....', '....doOoyood....', '.....doOood.....', '.pp..ddooddpp...', '.ppp...dd.ppp...', '..pppp..pppp....', '...pppppppp.....', '....pppppp......', '.....WWWW.......', '................'],
  snail: ['................', '................', '................', '.....WWWW.......', '....WWWWWW.h..h.', '...WWbbbbWWp..p.', '..WWbWWWWbWp..p.', '..WWbWbWWbWWpp..', '..WWbWWbWbWppp..', '..WWbWWWWbWppp..', '...WWbbbbWWpkp..', '....WWWWWW.ppp..', '..pppppppppppp..', '..pppppppppppp..', '................', '................'],
  hammer: ['................', '................', '..nnnnnnnnnnn...', '.ISSSSSOSSSSSI..', '.ISSSSOyOSSSSI..', '.ISSSSSOSSSSSI..', '.ISSSSSOSSSSSI..', '..SSSSSSSSSSS...', '.......ww.......', '.......ww.......', '.......ww.......', '.......ww.......', '.......ww.......', '.......bb.......', '.......bb.......', '................'],
  fang: ['................', '..b..........b..', '...bb......bb...', '.....b....b.....', '.....GGGGGG.....', '.....GGGGGG.....', '.....Phhhhh.....', '.....Phhhhh.....', '......Phhhh.....', '......Phhh......', '.......Phh......', '.......Ph.......', '........hq......', '........h.......', '........q.......', '................'],
  drop: ['................', '.......t........', '.......t........', '......tTt.......', '......tTt.......', '.....tTcTt......', '.....tTcTt......', '....tTcTTTt.....', '....tTcTTTt.....', '...tTcTTTTTt....', '...tTATTTTTt....', '...tTcTTTTdt....', '...ttTTTTdtt....', '....ttTTdtt.....', '.....tttt.......', '................'],
  thorns: ['................', '...........e....', '....e.....EE.e..', '.....e...EEeE...', '......E.EEe.....', '...e..EEEe..e...', '....EEEEE..E....', '......EEEEEE....', '....e.EEe.......', '...E.EEe..e.....', '....EEe..E......', '...EEEEEE.......', '..EEe..e........', '.EEe.......R....', '.Ee.......RqR...', '...........R....'],
  lantern: ['................', '.......ii.......', '......i..i......', '......iiii......', '.....iGGGGi.....', '....iiiiiiii....', '....iOyyyyOi....', '....iyyhhyyi....', '....iyhAAhyi....', '....iyyhhyyi....', '....iOyyyyOi....', '....iiiiiiii....', '.....iGGGGi.....', '......iiii......', '................', '................'],
  coin: ['................', '................', '.....gggggg.....', '....gGYYGGGg....', '...gGYGGGGGGg...', '...gYGgGGgGGg...', '..gGGGgGgGGGGg..', '..gGGGggGGGGGg..', '..gGGGgGgGGGGg..', '..gGGGgGGgGGGg..', '...gGGgGGGgGg...', '...gGGGGGGGGg...', '....gGGGGGGg....', '.....gggggg.....', '................', '................'],
  waystone: ['................', '......SSS.......', '.....SnnSS......', '....SnSSSSs.....', '....SnSOSSs.....', '....SSOySSs.....', '....SnSOSSs.....', '....SSSOSSs.....', '....SnOSOSs.....', '....SSSSSSs.....', '...SSnSSSSSs....', '...SSSSSSSSs....', '..eESSSSSSSsE...', '.eEEEEEEEEEEEe..', '................', '................'],
  bell: ['................', '.......gg.......', '......g..g......', '......GGGG......', '.....GYGGGg.....', '....GYGGGGGg....', '....GYGGGGGg....', '....GGGGEGGg....', '...GYGGGGGGGg...', '...GGEGGGGGGg...', '..GGGGGGGGGGGg..', '..gggggggggggg..', '.......ii.......', '.......ii.......', '................', '................'],
  deepbell: ['................', '.......tt.......', '......t..t......', '......TTTT......', '.....TcTTTt.....', '....TcTTTTTt....', '....TcTTTTTt....', '....TTTTETTt....', '...TcTTTTTTTt...', '...TTETTTTTTt...', '..TTTTTTTTTTTt..', '..tttttttttttt..', '.......ii.......', '.......ii.......', '................', '................'],
  feather: ['................', '............ii..', '...........iIIi.', '..........iIjIi.', '.........iIjIi..', '........iTjIi...', '.......iIjTi....', '......iTjIi.....', '.....iIjIi......', '....iIjTi.......', '...iIjIi........', '...iIii.........', '..wi............', '.w..............', 'w...............', '................'],
  flint: ['................', '.........y......', '......y.yOy.y...', '.......OyhyO....', '......y.yOy.y...', '.........y......', '....SSSS........', '...SnnSSSS......', '..SnSSSSSSs.....', '..SSSSnSSSSs....', '..SSSSSSSSSs....', '...SSSSSSSs.....', '....sSSSSs......', '......ss........', '................', '................'],
  leaf: ['................', '..........EEE...', '........EElllE..', '......EEllllEE..', '.....EllllEElE..', '....EllcEElllE..', '...EllcAcElllE..', '...ElllcEllEE...', '..EllllEllEE....', '..ElllEllEE.....', '..ElEEllEE......', '..EEEEEE........', '.e..............', 'e...............', '................', '................'],
  skin: ['................', '................', '....SSSSSSSS....', '...SnnnSSSSSS...', '..SnSSSkSSSSSs..', '..SnSSkSSSnSSs..', '..SSSSkkSnSSSs..', '..SnSSSSkSSSSs..', '..SSSSSSSkkSSs..', '...SSnSSSSSkSs..', '...SSSSSSSSSs...', '....SSSSSSSs....', '.....SSSSSs.....', '.......ss.......', '................', '................'],
  rod: ['.......A........', '....A..a..A.....', '.....a.A.a......', '.......j........', '.......j........', '......iji.......', '.......I........', '.......I........', '.....iiIii......', '.......I........', '.......I........', '.......I........', '......iIi.......', '.....SSSSS......', '....SnSSSSs.....', '................'],
  horn: ['................', '..P.............', '..PP............', '..pPP...........', '..pPPP..........', '...pPPP......a..', '...iIjIi....a.A.', '....pPPPP....PP.', '....ppPPPPPPPPdP', '.....ppPPPPPPdkP', '......ipPPPPPdkP', '.......iIjIPPPdP', '........pppppPP.', '................', '................', '................'],
  bellows: ['................', '................', '....bbbbbb......', '...bWWWWWWb.....', '..bWwwwwwwWb....', '..bwwGwwGwwbjj..', '..bwwwwwwwwbiIj.', '..bwwwOOwwwbiij.', '...bwwwwwwb.....', '....bwwwwb......', '.....bbbb.......', '......ww........', '......ww........', '......bb........', '................', '................'],
  moon: ['................', '.....PPP........', '....PPp.........', '...PPp..........', '...Pp...........', '..PPp...........', '..PPp.......h...', '..PPp...........', '...PPp..........', '...PPPp...PP....', '....PPPPPPP.....', '......PPP.......', '..TTcTTTcTTTcT..', '..tTTtTTTtTTTt..', '................', '................'],
  rock: ['................', '................', '......SSSS......', '....SSnnnSSS....', '...SnnSSSSSSs...', '..SnSSSSSSSSSs..', '..SnSSlSSSSSSs..', '..SSSEEESSSSSs..', '.SSSEEllESSSSSs.', '.SSSSSSEESSSSss.', '.SSSSSSSSSSSSss.', '..SSSSSSSSSSss..', '...sssssssss....', '................', '................', '................'],
  maw: ['................', '................', '...rrrrrrrrrr...', '..rRRRRRRRRRRr..', '.rRPrPrPPrPrPRr.', '.rRPuPuPPuPuPRr.', '.rRuuuuuuuuuuRr.', '.rRuuuEuuEuuuRr.', '.rRuuuuuuuuuuRr.', '.rRPuPuPPuPuPRr.', '.rRPrPrPPrPrPRr.', '..rRRRRRRRRRRr..', '...rrrrrrrrrr...', '................', '................', '................'],
  oak: ['................', '.....iiiiii.....', '...iiwWWWWwii...', '..iwWWwWWwWWwi..', '..iWWwWWWWwWWi..', '.iwWwWWEEWWwWwi.', '.iWWwWElEEWwWWi.', '.iWWwWEEElWwWWi.', '.iWWwWWEEWWwWWi.', '.iwWwWWbWWWwWwi.', '..iWWwWWWWwWWi..', '..iwWWwWWwWWwi..', '...iiwWWWWwii...', '.....iiiiii.....', '................', '................'],
  urn: ['................', '......iiii......', '.....ISSSSI.....', '......sSSs......', '.....SSnSSS.....', '....SnnSSSSs....', '...SnSSSSSSSs...', '...SnSPPPSSSs...', '...SSSPoPSSSs...', '...SSSPPPSSSs...', '....SSSSSSSs....', '.....SSSSSs.....', '......ssss......', '.....SSSSSS.....', '................', '................'],
  daggers: ['................', '.j............j.', '.hj..........jh.', '..hj........jh..', '...hj......jh...', '....hj....jh....', '.....hj..jh.....', '......hjjh......', '.......jj.......', '......GiiG......', '.....GwGGwG.....', '....Gww..wwG....', '...bww....wwb...', '..bb........bb..', '................', '................'],
  root: ['................', '.......ww.......', '.......Ww.......', '......wWwb......', '......Wwwb......', '.....wWwwbb.....', '....bwWwwwbb....', '...bwW.ww.wbb...', '..bw..wWw..wb...', '.bw..ww.wb..wb..', '.w..bw...wb..w..', '.w.bw....bw..w..', '...w......w.....', '..b........b....', '................', '................'],
  mail: ['................', '...iii....iii...', '..iIjIiiiiIjIi..', '.iIjIjIjIjIjIji.', '.iIIjIjIjIjIjIi.', '.iiIjIjIjIjIjii.', '...iIjIjIjIji...', '...iIjIjIjIji...', '...ijIjIjIjIi...', '...iIjIjIjIji...', '...ijIjOjIjIi...', '...iIjIjIjOji...', '...iiiiiiiiii...', '................', '................', '................'],
  steam: ['...A..A.........', '....a..a.A......', '...A..a.a.......', '....a.A..a......', '................', '.....GGGGGG.....', '....Gg.GG.gG....', '...Gg..GG..gG...', '...GGGGiiGGGG...', '...Gg..GG..gG...', '....Gg.GG.gG....', '.....GGGGGG.....', '.......ii.......', '.....iiIIii.....', '....iIIIIIIi....', '................'],
  bolt: ['................', '.........AAA....', '........AaaA....', '.......AaaA.....', '......AaaA......', '.....AaaAAAA....', '....AaaaaaaA....', '....AAAAaaA.....', '......AaaA......', '.....AaaA.......', '....AaaA........', '....AaA.........', '...AaA..........', '...AA...........', '................', '................'],
  sword: ['..............jj', '.............jhj', '............jhj.', '...........jhj..', '..........jhj...', '.........jhj....', '........jhj.....', '..g....jhj......', '...G..jhj.......', '....GGhj........', '.....GG.........', '....bwGG........', '...bw..Gg.......', '..bw............', '.GG.............', '................'],
  mountain: ['................', '.......P........', '......PPP.......', '.....PnSPP......', '....SnSSSPs.....', '...SnSSSSSSs.n..', '...SSSSsSSSsnPn.', '..SnSSssSSSSSSs.', '..SSSssSSSSSSSss', '.SnSSSSSSSSSSSss', '.SSSSSSSSSSSSSss', '................', '...a.........a..', '....aaaaaaaaa...', '................', '................'],
  jar: ['................', '.....wwwwww.....', '.....WWWWWW.....', '......cccc......', '.....cAttac.....', '....cAtAAttc....', '....catatAtc....', '....cttAattc....', '....ctaAtttc....', '....ctAattAc....', '....cAtatttc....', '....cttttttc....', '.....cccccc.....', '................', '................', '................'],
  staff: ['.......A........', '....A.AaA.A.....', '......aTa.......', '.....aTATa......', '......aTa.......', '.......i........', '......iIi.......', '.......w........', '.......w........', '.......W........', '.......w........', '.......w........', '.......W........', '.......w........', '.......w........', '......bbb.......'],
  ember: ['................', '.......y........', '......yO........', '......Oyo.......', '.....oOyO.......', '......oO........', '................', '.....rRoRr......', '....rRoOoRr.....', '...rRoOyOoRr....', '...rRRoOoRRr....', '....rRRoRRr.....', '..ssSSSSSSSss...', '.sSnSSsSSnSSss..', '................', '................'],
  compass: ['................', '.......Y........', '......gGg.......', '....gggGggg.....', '...gG..G..Gg....', '...g...G...g....', '..ggo..G..agg...', '.YGGGGGhGGGGGY..', '..ggT..G..Egg...', '...g...G...g....', '...gG..G..Gg....', '....gggGggg.....', '......gGg.......', '.......Y........', '................', '................'],
  cloak: ['................', '......bbbb......', '.....bwwwwb.....', '....bwdddwwb....', '....bwdddwwb....', '....bwddwwwb....', '...bwwwGwWwwb...', '...bwwwbwWwwb...', '..bwwwwbwWwwwb..', '..bwwwbwwWwwwb..', '..bwwwbwwwWwwb..', '.bwwwwbwwwWwwwb.', '.bwwwbwwwwwWwwb.', '.bbwbbwbbwbbwbb.', '................', '................'],
  'void-crown': ['................', '................', '................', '...i....i....i..', '...ii..iii..ii..', '...iIi.iIi.iIi..', '...iIIiIjIiIIi..', '...iIIIIIIIIIi..', '...ikIIkIIkIIi..', '...iIIIIIIIIIi..', '...iiiiiiiiiii..', '....d.d.d.d.d...', '................', '................', '................', '................'],
  prism: ['................', '.......A........', '......AaA.......', '......aAa.......', '.....aAhaa......', '.....aAaac......', '....aAhaacc.....', '....aAaaccc.....', '...aAhaaccTc....', '...aAaacccTc....', '..aaaaacccTTc...', '..cccccccTTTc...', '................', '....q.O.y.l.c...', '................', '................'],
  glove6: ['................', '..w.w.w.w.w.....', '..W.W.W.W.W.....', '..W.W.W.W.W.w...', '..WwWwWwWwW.Ww..', '..WWWWWWWWWwWw..', '..WWWWWWWWWWWw..', '..wWWWWWWWWWw...', '...wWWWWWWWw....', '...wWWWWWWWw....', '....iiiiiii.....', '....iIjIjIi.....', '....iiiiiii.....', '................', '................', '................'],
  tide: ['................', '.......TTTT.....', '.....TTccccT....', '....TccAAAccT...', '...TcAA...AcT...', '...TcA.....T....', '..TcA...........', '..TcA....T......', '..TccA..TcT.....', '.TTcccAAccTT....', '.TTTcccccTTTT...', 'tTTTTTTTTTTTTt..', 'ttttTTTttTTTtttt', '................', '................', '................'],
  forge: ['................', '.......RR.RR....', '......RqORqOR...', '......RqOOOOR...', '.......ROyOR....', '........ROR.....', '.........R......', '...iiiiiiiiiii..', '..iIjjjjjjjjIi..', '...iiIIIIIIii...', '......iIIi......', '......iIIi......', '....iiIIIIii....', '...iIIIIIIIIi...', '................', '................'],
  twinstone: ['................', '......SSTT......', '.....SnScTT.....', '....SnSSTcTt....', '....SnOSTcTt....', '....SSOSTATt....', '....SnOSTcTt....', '....SSSSTTTt....', '....SnSSTcTt....', '...SSSSSTTTTt...', '...SnSSSTTcTt...', '..sSSSSSTTTTtt..', '..ssssssttttt...', '................', '................', '................'],
  vault: ['................', '.....SSSSSS.....', '...SSnnnnnSSS...', '..SnS......SSs..', '..SnS.a..a.SSs..', '.SnS.a.aa.a.SSs.', '.SnS.a.aa.a.SSs.', '.SnS.a.aa.a.SSs.', '.SSS..a..a..SSs.', '.SnS........SSs.', '.SSS........SSs.', '.SnS........SSs.', 'SSSSS......SSSSS', 'ssssss....ssssss', '................', '................'],
  millstone: ['................', '.....ssssss.....', '...sSSnnnSSs....', '..sSnSSSSSSSs...', '.sSnSkSSSkSSSs..', '.sSSSSkSSkSSSs..', '.sSnSSSwwSSSSs..', '.sSSSkSwwSkSSs..', '.sSSSSkSSkSSSs..', '.sSSSkSSSSkSSs..', '..sSSSSSSSSSs...', '...sSSSSSSSs....', '.....ssssss.....', '................', '................', '................'],
  pyre: ['......y.........', '.....yO...y.....', '.....Oy..yO.....', '....oOyO.OyO..y.', '....oOyyOyyOoOy.', '...oOyyhyyyOOo..', '...oOyhhhyyOo...', '...ooOyhyyOOo...', '....ooOOOOoo....', '..bwwbwwbwwbww..', '...wbwwbwwbww...', '..bwwbwwbwwbwwb.', '................', '................', '................', '................'],
  eye: ['................', '................', '.....iiiiii.....', '...iiPPPPPPii...', '..iPPPTTTTPPPi..', '.iPPPTcAAcTPPPi.', '.iPPTcAkkAcTPPi.', '.iPPTcAkkAcTPPi.', '.iPPPTcAAcTPPPi.', '..iPPPTTTTPPPi..', '...iiPPPPPPii...', '.....iiiiii.....', '................', '................', '................', '................'],
  mirror: ['.....gGGGGg.....', '....gGcccaGg....', '...gGcaAaccGg...', '...gGcAaccTGg...', '...gGcaccTTGg...', '...gGcccTTTGg...', '....gGcTTTGg....', '.....gGGGGg.....', '.......gG.......', '.......Gg.......', '......gGGg......', '.......Gg.......', '.......Gg.......', '......gGGg......', '................', '................'],
  hourglass: ['..iiiiiiiiiii...', '..wwwwwwwwwww...', '...cPPPPPPPc....', '...cPpPPPpPc....', '....cPPPPPc.....', '.....cPPPc......', '......cPc.......', '.......p........', '......cpc.......', '.....c.p.c......', '....c..P..c.....', '...c..PPP..c....', '...cPPPPPPPc....', '..wwwwwwwwwww...', '..iiiiiiiiiii...', '................'],
  skull: ['................', '................', '.....PPPPPP.....', '....PPPPPPPPp...', '...PPPPPPPPPPp..', '...PPuuPPuuPPp..', '...PPuqPPuqPPp..', '...PPuuPPuuPPp..', '....PPPpPPPPp...', '.....PPuPPPp....', '.....PpPpPp.....', '.....P.P.P......', '................', '................', '................', '................'],
  crown: ['................', '................', '................', '..G....G....G...', '..GG..GGG..GG...', '..GYG.GYG.GYG...', '..GGGGGRGGGGG...', '..GgGGRqRGGgG...', '..GGGGGRGGGGG...', '..ggggggggggg...', '...R.....R......', '...R.....r......', '...r............', '................', '................', '................'],
  candle: ['................', '.......y........', '......yO........', '......OyO.......', '......qOq.......', '.......k........', '......uRu.......', '.....uuuuu......', '.....uRuuu......', '.....uRuuu......', '.....uuuRu......', '.....uuuRu......', '.....uuuuu......', '...ggGGGGGgg....', '....gggggg......', '................'],
  torch: ['.....y..........', '....yO..y.......', '....Oyo.Oy......', '...oOyOoOyo.....', '...oOyyyyOo.....', '....oOyhyOo.....', '.....ooOOo......', '......iii.......', '......wbw.......', '......wbw.......', '......iii.......', '......wbw.......', '......wbw.......', '......wbw.......', '.......w........', '................'],
  fuse: ['..........y..y..', '...........yOy..', '..........yOhOy.', '...........yOy..', '..........w.y...', '.........w......', '........wW......', '.......wW.......', '....ddwWdd......', '...diIIwiid.....', '..diIjIiiiid....', '..diIiiiiiid....', '..diiiiiiiid....', '..diiiiiiidd....', '...diiiiidd.....', '....dddddd......'],
  drum: ['..w..........w..', '...w........w...', '....w......w....', '...PPPPPPPPPP...', '..PppppppppppP..', '..wPPPPPPPPPPw..', '..RqRRRRRRRRqR..', '..wWWWWyWWWWWw..', '..wWWWyyWWWWWw..', '..wWWyyyyWWWWw..', '..wWWWWyyWWWWw..', '..wWWWWyWWWWWw..', '..wWWWyWWWWWWw..', '..RqRRRRRRRRqR..', '...wwwwwwwwww...', '................'],
  scroll: ['................', '..wPPPPPPPPPPw..', '..wPpppppppPPw..', '...PPPPPPPPPP...', '...PppppppPPP...', '...PPPPPPPPPP...', '...PpppppPPPP...', '...PPPPPPPPPP...', '...PpppPPRRPP...', '...PPPPPRqRRP...', '...PPPPPPRRPP...', '..wPPPPPPPPPPw..', '..wwwwwwwwwwww..', '................', '................', '................'],
};

/** Рисунок 16×16: светотень (верх светлее, низ/право темнее) + контур CONTOUR по пустым соседям. */
export function icon16Raster(key: string): Raster {
  const rows = ICON16[key] ?? ICON16.scroll;
  const r = new Raster(16, 16);
  const src = (x: number, y: number): number => {
    const ch = rows[y]?.[x];
    return ch && ch !== '.' && I16[ch] !== undefined ? I16[ch] : -1;
  };
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const c = src(x, y);
    if (c < 0) continue;
    let o = c;
    if (src(x, y - 1) < 0) o = shade(c, 0.2);
    else if (src(x, y + 1) < 0 || src(x + 1, y) < 0) o = shade(c, -0.22);
    r.set(x, y, o);
  }
  const out = new Raster(16, 16);
  out.c.set(r.c);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    if (r.has(x, y)) continue;
    if (r.has(x - 1, y) || r.has(x + 1, y) || r.has(x, y - 1) || r.has(x, y + 1)) out.set(x, y, CONTOUR);
  }
  return out;
}

type SpellLite = { id: string; icon: string; iconNew?: string; element?: string; rarity: string };
const SPELL_LIST = (spellsJson as unknown as { spells: SpellLite[] }).spells;
const RAR = spellsJson.rarities as Record<string, { color: string; ink: string; outline?: string }>;
const num = (h: string): number => parseInt(h.slice(1), 16);

/** Цвета редкости для рамок и свечения: base — color, ink — светлый, dark — тень/контур. */
export function rarityColors(rarity: string): { base: number; ink: number; dark: number } {
  const r = RAR[rarity] ?? RAR.common;
  const base = num(r.color), ink = num(r.ink);
  return { base, ink, dark: r.outline ? num(r.outline) : lerpColor(base, 0x0a0410, 0.7) };
}

/** Ключ рисунка заклинания: iconNew, если нарисован, иначе icon. */
export function icon16KeyOf(spell: { icon: string; iconNew?: string }): string {
  return spell.iconNew && ICON16[spell.iconNew] ? spell.iconNew : spell.icon;
}

/** Значки стихий 5×5 (в угловом медальоне 7×7). */
const ELEM_GLYPH: Record<string, { rows: string[]; c: [number, number] }> = {
  fire: { rows: ['..a..', '.ab..', '.abb.', 'abcba', '.aaa.'], c: [0xe0603a, 0xffd870] },
  air: { rows: ['.aaa.', '....a', '.aa.a', 'a..a.', '.aa..'], c: [0x7ec4e0, 0xe0f4ff] },
  earth: { rows: ['..a..', '.aba.', '.abba', 'abbba', 'aaaaa'], c: [0xa07a3a, 0xd8b070] },
  water: { rows: ['..a..', '.aba.', 'abbba', 'abcba', '.aaa.'], c: [0x3a7ad0, 0xa8d8f0] },
};

/** Медальон стихии 7×7 в точке (x0, y0) растра. */
export function drawElementBadge(r: Raster, x0: number, y0: number, element: string): void {
  const g = ELEM_GLYPH[element];
  if (!g) return;
  for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
    const d = Math.hypot(x - 3, y - 3);
    if (d > 3.5) continue;
    r.set(x0 + x, y0 + y, d > 2.6 ? lerpColor(g.c[0], 0x0a0410, 0.45) : 0x140a10);
  }
  g.rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch === '.') return;
    r.set(x0 + 1 + x, y0 + 1 + y, ch === 'a' ? g.c[0] : ch === 'b' ? lerpColor(g.c[0], g.c[1], 0.5) : g.c[1]);
  }));
}

/**
 * Иконка заклинания в рамке 20×20: контур, кольцо цвета редкости с фаской (эпик — фиолет, проклятое —
 * багрово-чёрное с шипами, легендарка — золото с заклёпками), тёмное гнездо с подсветкой редкости, рисунок 16×16,
 * медальон стихии слева снизу (у стихийных).
 */
export function spellIconRaster(spell: SpellLite): Raster {
  const r = new Raster(20, 20);
  const col = rarityColors(spell.rarity);
  const cursed = spell.rarity === 'cursed';
  const ring = cursed ? 0x5a0f1e : col.base;
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
    const edge = x === 0 || y === 0 || x === 19 || y === 19;
    const corner = (x === 0 || x === 19) && (y === 0 || y === 19);
    if (corner) continue;
    if (edge) { r.set(x, y, cursed ? 0x050203 : CONTOUR); continue; }
    if (x === 1 || y === 1 || x === 18 || y === 18) {
      const lit = (x === 1 || y === 1) && !(x === 18 || y === 18);
      r.set(x, y, lit ? shade(ring, cursed ? 0.12 : 0.28) : shade(ring, -0.38));
      continue;
    }
    // гнездо: тёмное, к центру — отсвет редкости (дизеринг)
    const d = Math.hypot(x - 9.5, y - 9.5) / 8;
    const t = Math.max(0, 0.32 - d * 0.3) + (((x + y) & 1) && d < 0.7 ? 0.04 : 0);
    r.set(x, y, lerpColor(cursed ? 0x120608 : 0x1a1218, cursed ? 0x5a0f1e : col.base, t));
  }
  if (spell.rarity === 'legendary') for (const [x, y] of [[1, 1], [18, 1], [1, 18], [18, 18]]) r.set(x, y, 0xfff0b0);
  if (spell.rarity === 'epic') for (const [x, y] of [[1, 1], [18, 1], [1, 18], [18, 18]]) r.set(x, y, col.ink);
  if (cursed) {
    for (const [x, y] of [[5, 1], [14, 1], [1, 6], [18, 13], [9, 18]]) r.set(x, y, col.ink);
    for (const [x, y] of [[0, 0], [19, 0], [0, 19], [19, 19]]) r.set(x, y, 0x5a0f1e);
  }
  const art = icon16Raster(icon16KeyOf(spell));
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) {
    const c = art.get(x, y);
    if (c >= 0) r.set(x + 2, y + 2, c);
  }
  if (spell.element) drawElementBadge(r, 0, 13, spell.element);
  return r;
}

/** Все растры иконок v0.7: icon16-<key> (16×16) и sicon-<spellId> (20×20). */
export function spellIconRasters(): { key: string; raster: Raster }[] {
  const out: { key: string; raster: Raster }[] = [];
  for (const k of Object.keys(ICON16)) out.push({ key: `icon16-${k}`, raster: icon16Raster(k) });
  for (const s of SPELL_LIST) out.push({ key: `sicon-${s.id}`, raster: spellIconRaster(s) });
  return out;
}
