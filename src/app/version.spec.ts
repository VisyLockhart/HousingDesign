import pkg from '../../package.json';
import { APP_VERSION } from './version';

describe('APP_VERSION', () => {
  it('和 package.json 的版本一致', () => {
    expect(APP_VERSION).toBe(pkg.version);
  });
});
