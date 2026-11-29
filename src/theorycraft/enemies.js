// Deeper Item Thinking – Zielprofile aus den echten Gegnern der Champ Select.
// Leben und Magieresistenz: Grundwerte des Champions auf dem Level plus eine Schätzung der Items nach Klasse.
// Die Item-Schätzung ist bewusst grob (Durchschnitt typischer Items der Klasse) und steht in den Annahmen.
const { growth } = require('./stats');

// Werte pro fertigem Item nach Klasse (erste Klasse aus Data Dragon)
const PER_ITEM = {
  Tank: { hp: 400, mr: 20, armor: 30 },
  Fighter: { hp: 300, mr: 10, armor: 15 },
  Support: { hp: 150, mr: 5, armor: 5 },
  Mage: { hp: 60, mr: 0, armor: 5 },
  Assassin: { hp: 30, mr: 0, armor: 0 },
  Marksman: { hp: 0, mr: 0, armor: 0 },
};
// grobe Gruppe für die Kurzbeschreibung des Teams
const GROUP = { Tank: 'tank', Fighter: 'bruiser', Support: 'squishy', Mage: 'squishy', Assassin: 'squishy', Marksman: 'squishy' };

// Lebens-Splitter (10–180 nach Level), den fast jeder nimmt
const healthShard = (level) => Math.round(10 + (170 / 17) * (level - 1));

function classOf(champ) {
  const t = champ?.tags?.[0];
  return PER_ITEM[t] ? t : 'Fighter';
}

// champ: Champion aus den statischen Daten (mit base), level, items: Anzahl fertiger Items
function enemyProfile(champ, { level, items = 0 }) {
  const b = champ?.base;
  if (!b || !Number.isFinite(b.hp)) return null;
  const cls = classOf(champ);
  const per = PER_ITEM[cls];
  return {
    key: `enemy-${champ.id}`,
    champId: champ.id,
    label: champ.name,
    cls,
    group: GROUP[cls],
    hp: Math.round(growth(b.hp, b.hpperlevel || 0, level) + per.hp * items + healthShard(level)),
    mr: Math.round(growth(b.mr, b.mrperlevel || 0, level) + per.mr * items),
    // ältere Daten ohne Rüstung: Rüstung wie MR + 30 (typischer Abstand bei den Grundwerten)
    armor: Math.round(b.armor != null ? growth(b.armor, b.armorperlevel || 0, level) + per.armor * items : growth(b.mr, b.mrperlevel || 0, level) + 30),
    bonusHp: Math.round(per.hp * items + healthShard(level)),
    items,
  };
}

// "3 squishies, 1 bruiser, 1 tank"
function teamLabel(profiles) {
  if (!profiles.length) return null;
  const n = { squishy: 0, bruiser: 0, tank: 0 };
  for (const p of profiles) n[p.group]++;
  const word = { squishy: ['squishy', 'squishies'], bruiser: ['bruiser', 'bruisers'], tank: ['tank', 'tanks'] };
  return Object.entries(n).filter(([, c]) => c).map(([g, c]) => `${c} ${word[g][c === 1 ? 0 : 1]}`).join(', ');
}

module.exports = { enemyProfile, teamLabel, classOf, healthShard, PER_ITEM };
