import { checkMinBalance, chargeUsageFeeIfConfigured } from '../services/xrp';
import { loadEnv } from '../utils/env';

export class ChargeableActionGuard {
  static async wrap<T>(actionName: string, fn: () => Promise<T>): Promise<T> {
    const env = loadEnv();
    if (env.feeRequirement) {
      const ok = await checkMinBalance(env.feeRequirement);
      if (!ok) throw new Error('Insufficient token balance to perform this action');
    }

    const result = await fn();

    await chargeUsageFeeIfConfigured();

    return result;
  }
}


