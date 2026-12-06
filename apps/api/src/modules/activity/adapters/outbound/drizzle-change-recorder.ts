import type { Tx } from '../../../../platform/unit-of-work/index.js';
import type { ChangeRecord, ChangeRecorder } from '../../ports/index.js';
import { recordChanges } from './tables.js';

export class DrizzleChangeRecorder implements ChangeRecorder {
  async recordInTx(tx: Tx, change: ChangeRecord): Promise<void> {
    await tx.insert(recordChanges).values(change);
  }
}
