import type {
  AssertionResult,
  AssertionRule,
  ExtractionResult,
  ProxyResponse,
  VariableExtractor,
} from '../types';

/**
 * Resolve a dot/bracket path like `data.items[0].token` against a parsed JSON value.
 * Returns `undefined` if any segment cannot be resolved.
 */
export function getJsonPathValue(root: unknown, rawPath: string): unknown {
  const path = rawPath.trim();
  if (!path) return undefined;

  // Convert `items[0].id` -> `items.0.id`
  const segments = path
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter(Boolean);

  let current: unknown = root;
  for (const seg of segments) {
    if (current === null || current === undefined) return undefined;
    if (Array.isArray(current)) {
      const idx = Number(seg);
      if (Number.isNaN(idx)) return undefined;
      current = current[idx];
    } else if (typeof current === 'object') {
      current = (current as Record<string, unknown>)[seg];
    } else {
      return undefined;
    }
  }
  return current;
}

function tryParseJson(body: string): { ok: true; data: unknown } | { ok: false } {
  try {
    return { ok: true, data: JSON.parse(body) };
  } catch {
    return { ok: false };
  }
}

/**
 * Evaluate all enabled assertion rules against an HTTP response.
 */
export function evaluateAssertions(
  rules: AssertionRule[],
  response: ProxyResponse,
): AssertionResult[] {
  const activeRules = rules.filter((r) => r.enabled);
  if (activeRules.length === 0) return [];

  const jsonParsed = tryParseJson(response.body);

  return activeRules.map((rule) => {
    switch (rule.type) {
      case 'status_eq': {
        const expectedCode = Number(rule.expected.trim());
        const passed = !Number.isNaN(expectedCode) && response.status === expectedCode;
        return {
          ruleId: rule.id,
          type: rule.type,
          label: `Status == ${rule.expected}`,
          passed,
          actual: String(response.status),
          expected: rule.expected,
        };
      }

      case 'duration_lt': {
        const maxMs = Number(rule.expected.trim());
        const passed = !Number.isNaN(maxMs) && response.durationMs < maxMs;
        return {
          ruleId: rule.id,
          type: rule.type,
          label: `Duration < ${rule.expected} ms`,
          passed,
          actual: `${response.durationMs} ms`,
          expected: `< ${rule.expected} ms`,
        };
      }

      case 'body_contains': {
        const passed = response.body.includes(rule.expected);
        return {
          ruleId: rule.id,
          type: rule.type,
          label: `Body contains "${rule.expected}"`,
          passed,
          actual: passed ? 'Found' : 'Not found',
          expected: rule.expected,
        };
      }

      case 'json_exists': {
        if (!jsonParsed.ok) {
          return {
            ruleId: rule.id,
            type: rule.type,
            label: `JSON "${rule.target}" exists`,
            passed: false,
            actual: 'Invalid JSON body',
            expected: 'Non-null value',
          };
        }
        const val = getJsonPathValue(jsonParsed.data, rule.target);
        const passed = val !== undefined && val !== null;
        return {
          ruleId: rule.id,
          type: rule.type,
          label: `JSON "${rule.target}" exists`,
          passed,
          actual: val === undefined ? 'undefined' : JSON.stringify(val),
          expected: 'Exists',
        };
      }

      case 'json_eq': {
        if (!jsonParsed.ok) {
          return {
            ruleId: rule.id,
            type: rule.type,
            label: `JSON "${rule.target}" == "${rule.expected}"`,
            passed: false,
            actual: 'Invalid JSON body',
            expected: rule.expected,
          };
        }
        const val = getJsonPathValue(jsonParsed.data, rule.target);
        const actualStr =
          val === undefined
            ? 'undefined'
            : typeof val === 'string'
              ? val
              : JSON.stringify(val);
        const passed = val !== undefined && actualStr === rule.expected;
        return {
          ruleId: rule.id,
          type: rule.type,
          label: `JSON "${rule.target}" == "${rule.expected}"`,
          passed,
          actual: actualStr,
          expected: rule.expected,
        };
      }
    }
  });
}

/**
 * Extract environment variables from a response (JSON body path or header)
 * for Request Chaining.
 */
export function extractVariables(
  extractors: VariableExtractor[],
  response: ProxyResponse,
): { extracted: Record<string, string>; results: ExtractionResult[] } {
  const active = extractors.filter((e) => e.enabled && e.variableName.trim() && e.path.trim());
  const extracted: Record<string, string> = {};
  const results: ExtractionResult[] = [];

  if (active.length === 0) {
    return { extracted, results };
  }

  const jsonParsed = tryParseJson(response.body);
  const lowerHeaders = new Map<string, string>();
  for (const [k, v] of Object.entries(response.headers)) {
    lowerHeaders.set(k.toLowerCase(), v);
  }

  for (const ext of active) {
    const varName = ext.variableName.trim();
    const path = ext.path.trim();
    let value: string | null = null;

    if (ext.source === 'header') {
      const hVal = lowerHeaders.get(path.toLowerCase());
      if (hVal !== undefined) {
        value = hVal;
      }
    } else if (jsonParsed.ok) {
      const rawVal = getJsonPathValue(jsonParsed.data, path);
      if (rawVal !== undefined && rawVal !== null) {
        value = typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal);
      }
    }

    if (value !== null) {
      extracted[varName] = value;
      results.push({ extractorId: ext.id, variableName: varName, value, success: true });
    } else {
      results.push({ extractorId: ext.id, variableName: varName, value: null, success: false });
    }
  }

  return { extracted, results };
}
