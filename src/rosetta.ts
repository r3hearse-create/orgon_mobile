// Rosetta Stone Emergent Lexicon Decoder: tracks co-occurrence & Mutual Information between World stimuli and Layer-0 motor words

import { DIR_NAMES, OP_NAMES, unpackGenome } from './grammar.ts';
import type { InspectedBranch } from './network.ts';

export interface LexiconEntry {
  worldEvent: string;
  motorWord: string;
  count: number;
  mutualInfo: number;
  recipe: string;
  hexGenome: string;
}

export class RosettaStoneDecoder {
  private totalObs = 0;
  private worldCounts = new Map<string, number>();
  private motorCounts = new Map<string, number>();
  private pairCounts = new Map<string, number>();
  private pairRecipes = new Map<string, { recipe: string; hex: string }>();

  reset(): void {
    this.totalObs = 0;
    this.worldCounts.clear();
    this.motorCounts.clear();
    this.pairCounts.clear();
    this.pairRecipes.clear();
  }

  record(worldWord: string, motorWord: string, winningBranch?: InspectedBranch | null): void {
    const w = worldWord.trim() || 'A';
    const m = motorWord.trim() || 'A';
    const key = `${w}|||${m}`;

    this.totalObs++;
    this.worldCounts.set(w, (this.worldCounts.get(w) ?? 0) + 1);
    this.motorCounts.set(m, (this.motorCounts.get(m) ?? 0) + 1);
    this.pairCounts.set(key, (this.pairCounts.get(key) ?? 0) + 1);

    if (winningBranch) {
      const ops = unpackGenome(
        winningBranch.genomeLo,
        winningBranch.genomeHi,
        winningBranch.genomeLen,
      );
      const recipe =
        ops.length > 0
          ? ops.map((o) => `${OP_NAMES[o.op]}(${DIR_NAMES[o.dir]})`).join('→')
          : 'SEED(A)';
      const hex =
        '0x' +
        winningBranch.genomeLo.toString(16).toUpperCase().padStart(4, '0').slice(-4);
      this.pairRecipes.set(key, { recipe, hex });
    }
  }

  getTopEntries(limit = 8): LexiconEntry[] {
    if (this.totalObs === 0) return [];
    const entries: LexiconEntry[] = [];
    const N = this.totalObs;

    for (const [key, cPair] of this.pairCounts.entries()) {
      const [worldEvent, motorWord] = key.split('|||');
      const cW = this.worldCounts.get(worldEvent) ?? 1;
      const cM = this.motorCounts.get(motorWord) ?? 1;

      const pXY = cPair / N;
      const pX = cW / N;
      const pY = cM / N;
      const pmi = Math.max(0, Math.log2(pXY / (pX * pY) + 1e-9));
      const meta = this.pairRecipes.get(key) ?? { recipe: 'SEED(A)', hex: '0x0000' };

      entries.push({
        worldEvent,
        motorWord,
        count: cPair,
        mutualInfo: Number((pmi + pXY * 2).toFixed(2)),
        recipe: meta.recipe,
        hexGenome: meta.hex,
      });
    }

    return entries
      .sort((a, b) => b.count * (1 + b.mutualInfo) - a.count * (1 + a.mutualInfo))
      .slice(0, limit);
  }
}
