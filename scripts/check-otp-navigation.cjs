// Run: node scripts/check-otp-navigation.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../src/services/otpNavigation.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
const session = { pendingToken: 'test-only', otpExpiresIn: 300, cooldownRemaining: 60, wrongRemaining: 5 };
for (const os of ['web', 'android', 'ios']) {
  const exports = {};
  vm.runInNewContext(js, { exports, require: () => ({ Platform: { OS: os } }) });
  let actual;
  exports.navigateToOtp({ navigate: (screen, params) => { actual = { screen, params }; } }, session);
  assert.equal(actual.screen, 'VerifyOtp');
  if (os === 'web') {
    assert.equal(Object.hasOwn(actual.params, 'pendingToken'), false);
    assert.equal(actual.params.otpExpiresIn, 300);
  } else {
    assert.equal(actual.params, session);
  }
}
assert.equal(session.pendingToken, 'test-only');
console.log('PASS: web omits pendingToken; Android/iOS keep original OTP params.');
