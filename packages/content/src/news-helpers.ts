import type { Card, DeckKind, Effect } from '../../game/src/types.ts';

type Scenario = [id: string, title: string, text: string, effects: Effect[], icon?: string, stop?: boolean, sourceIds?: string[]];
export const pay = (amount: number): Effect => ({ type: 'pay', amount });
export const gain = (amount: number): Effect => ({ type: 'gain', amount });
export const skip = (): Effect => ({ type: 'skip', turns: 1 });
export const move = (target: string): Effect => ({ type: 'move', target });
const rupiah = (amount: number): string => `Rp${new Intl.NumberFormat('id-ID').format(amount)}`;
const destinations: Record<string, string> = {
  padang: 'Padang', medan: 'Medan', jakarta: 'Jakarta', solo: 'Solo',
  surabaya: 'Surabaya', yogyakarta: 'Yogyakarta', 'tol-3': 'Jalan Tol Timur',
  pertamina: 'Pertamina',
};

/** Rules are generated from the same effects the engine resolves, never from a news claim. */
function gameRules(effects: Effect[]): string {
  if (!effects.length) return 'Tidak ada pembayaran atau efek lain.';
  return effects.map(effect => {
    switch (effect.type) {
      case 'pay': return `Bayar ${rupiah(effect.amount)} ${effect.to === 'each' ? 'kepada setiap lawan yang masih bermain' : effect.to === 'player' ? 'kepada pemain tujuan' : 'ke Negara'}.`;
      case 'gain': return `Terima langsung ${rupiah(effect.amount)} ${effect.from === 'each' ? 'dari setiap lawan yang masih bermain' : 'dari Negara'}.`;
      case 'skip': return `Lewati ${effect.turns === 1 ? 'satu' : effect.turns} giliran berikutnya.`;
      case 'pay_percent': return `Bayar ${effect.percent}% dari uang tunai saat kartu diselesaikan ke Negara, dibulatkan ke bawah ke rupiah penuh.`;
      case 'move': {
        const name = destinations[effect.target];
        if (!name) throw new Error(`Tujuan kartu berita belum memiliki instruksi: ${effect.target}`);
        return `Pindah ke ${name} tanpa menerima gaji. ${effect.resolve ? 'Jalankan efek petak tujuan.' : 'Efek petak tujuan tidak dijalankan.'}`;
      }
      case 'build_ban': return `Seluruh pemain dilarang membeli tanah dan membangun selama hitungan ${effect.rounds === 1 ? 'satu' : effect.rounds} putaran meja, termasuk giliran ini.`;
      case 'remove_house': return 'Pilih satu bangunan milikmu untuk turun satu tingkat tanpa kompensasi. Jika tidak punya bangunan, tidak ada perubahan.';
      case 'free_build': return `Pilih ${effect.level === 1 ? 'tanah kosong milikmu untuk mendapat Rumah Subsidi' : 'tanah kosong atau Rumah Subsidi milikmu untuk menjadi Rumah OKB'} gratis. Jika tidak ada calon properti, tidak ada pembangunan.`;
      case 'roll': return `Lempar satu dadu: ${effect.outcomes.map(outcome => `${outcome.values.join('/')} ${gameRules(outcome.effects)}`).join(' ')}`;
      case 'choice': return `Pilih salah satu: ${effect.options.map(option => gameRules(option.effects)).join(' Atau: ')}`;
      default: throw new Error(`Efek kartu berita belum memiliki instruksi: ${effect.type}`);
    }
  }).join(' ');
}

function choiceLabel(effects: Effect[], fallback: string): string {
  const effect = effects[0];
  if (effects.length !== 1 || !effect) return fallback;
  if (effect.type === 'pay') return `Bayar ${rupiah(effect.amount)}`;
  if (effect.type === 'gain') return `Terima ${rupiah(effect.amount)}`;
  if (effect.type === 'skip') return `Tunggu ${effect.turns === 1 ? 'satu' : effect.turns} giliran`;
  if (effect.type === 'roll') return 'Lempar dadu';
  return fallback;
}

function gameEffects(effects: Effect[]): Effect[] {
  return effects.map(effect => {
    if (effect.type === 'roll') return {
      ...effect,
      outcomes: effect.outcomes.map(outcome => ({ ...outcome, text: `Hasil permainan: ${gameRules(outcome.effects)}`, effects: gameEffects(outcome.effects) })),
    };
    if (effect.type === 'choice') return {
      ...effect,
      options: effect.options.map(option => ({ ...option, label: choiceLabel(option.effects, option.label), description: `Efek permainan: ${gameRules(option.effects)}`, effects: gameEffects(option.effects) })),
    };
    return { ...effect };
  });
}
export const risk = (small: number, medium: number, large: number): Effect => ({
  type: 'roll', outcomes: [
    { values: [1, 2], text: `Bayar ${rupiah(large)} ke Negara.`, effects: [pay(large)] },
    { values: [3, 4], text: `Bayar ${rupiah(medium)} ke Negara.`, effects: [pay(medium)] },
    { values: [5, 6], text: small ? `Bayar ${rupiah(small)} ke Negara.` : 'Tidak ada pembayaran.', effects: small ? [pay(small)] : [] },
  ],
});
export const repairOrWait = (amount: number): Effect => ({
  type: 'choice', options: [
    { id: 'sekarang', label: `Bayar ${rupiah(amount)}`, description: `Bayar ${rupiah(amount)} ke Negara.`, effects: [pay(amount)] },
    { id: 'tunggu', label: 'Tunggu satu giliran', description: 'Lewati satu giliran berikutnya.', effects: [skip()] },
  ],
});
export const group = (deck: DeckKind, sentiment: NonNullable<Card['sentiment']>, tag: string, sources: string[], scenarios: Scenario[]): Card[] =>
  scenarios.map(([id, title, text, effects, icon, stop = false, sourceIds]) => ({
    id: `berita-${id}`, deck, sentiment, title, text: `${text.trim()} Efek permainan: ${gameRules(effects)}`, effects: gameEffects(effects), tag, icon: icon ?? 'file',
    stop, source: 'original', newsSourceIds: sourceIds ?? sources,
    sourceNote: 'Konteks diringkas dari sumber yang ditautkan. Efek permainan, nominal, pilihan, dan hasil dadu adalah aturan papan; bukan biaya resmi atau akibat yang diberitakan.',
  }));

