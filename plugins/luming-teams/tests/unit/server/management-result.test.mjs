import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProviderExecutionError } from '../../../src/contracts/provider.ts';
import { managed } from '../../../src/server/tools/management-result.ts';

test('provider management diagnostics give actionable guidance without exposing the underlying cause', async () => {
  const cause = new Error('private fixture credential and request parameters');
  const cases = [
    ['provider_auth_required', /凭据.*认证方式/u],
    ['provider_model_unavailable', /所选模型.*刷新模型目录/u],
    ['provider_reasoning_effort_unavailable', /推理强度.*刷新模型目录/u],
    ['credential_unavailable', /无法取得系统凭据.*DeepSeek API Key/u],
    ['credential_untrusted', /启动入口未获系统凭据授权.*核对 DSH 安装和启动路径/u],
  ];

  for (const [code, hint] of cases) {
    const error = new ProviderExecutionError(code, undefined, cause);
    assert.equal(error.cause, cause);
    const result = await managed(() => {
      throw error;
    });
    assert.equal(result.isError, true);
    assert.match(result.content[0].text, hint);
    assert.doesNotMatch(JSON.stringify(result), /private fixture|登录/u);
  }
});
