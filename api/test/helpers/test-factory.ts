import { FixedClock } from '../../src/clock';
import { ServiceFactory } from '../../src/factory';

/** A ServiceFactory whose services are replaced by the test. */
export class TestFactory extends ServiceFactory {
  constructor(private readonly overrides: Record<string, unknown> = {}) {
    super(undefined, new FixedClock(new Date('2026-12-01T18:00:00Z')));
  }

  protected override once<T>(key: string, make: () => T): T {
    if (key in this.overrides) return this.overrides[key] as T;
    return super.once(key, make);
  }
}
