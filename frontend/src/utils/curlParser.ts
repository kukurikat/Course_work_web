import type { AuthConfig, HttpMethod, KeyValue } from '../types';
import { urlToParams } from './requestUtils';

export interface ParsedCurlRequest {
  method: HttpMethod;
  url: string;
  headers: KeyValue[];
  params: KeyValue[];
  body: string;
  bodyMode: 'none' | 'json' | 'text';
  auth?: Partial<AuthConfig>;
}

const VALID_METHODS: HttpMethod[] = [
  'GET',
  'POST',
  'PUT',
  'PATCH',
  'DELETE',
  'HEAD',
  'OPTIONS',
];

/**
 * Tokenize a shell cURL command supporting single quotes, double quotes,
 * backslash escapes, and multiline continuations (`\` or Windows `^`).
 */
function tokenizeCurlCommand(input: string): string[] {
  const normalized = input
    .replace(/\\\r?\n/g, ' ')
    .replace(/\^\r?\n/g, ' ')
    .trim();

  const tokens: string[] = [];
  let current = '';
  let quote: "'" | '"' | null = null;
  let i = 0;

  while (i < normalized.length) {
    const ch = normalized[i];

    if (quote) {
      if (ch === '\\' && quote === '"' && i + 1 < normalized.length) {
        const next = normalized[i + 1];
        if (next === '"' || next === '\\' || next === '$') {
          current += next;
          i += 2;
          continue;
        }
      }
      if (ch === quote) {
        quote = null;
        i++;
        continue;
      }
      current += ch;
      i++;
      continue;
    }

    if (ch === "'" || ch === '"') {
      quote = ch;
      i++;
      continue;
    }

    if (ch === '\\' && i + 1 < normalized.length) {
      current += normalized[i + 1];
      i += 2;
      continue;
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  if (current.length > 0) {
    tokens.push(current);
  }

  return tokens;
}

/**
 * Parse a cURL command string into structured request fields.
 * Throws an Error if the input is empty or does not contain a valid URL.
 */
export function parseCurlCommand(raw: string): ParsedCurlRequest {
  const tokens = tokenizeCurlCommand(raw);
  if (tokens.length === 0) {
    throw new Error('Empty cURL command.');
  }

  let startIdx = 0;
  if (tokens[0].toLowerCase() === 'curl') {
    startIdx = 1;
  }

  let method: HttpMethod | null = null;
  let url = '';
  const headers: KeyValue[] = [];
  const bodyParts: string[] = [];
  let auth: Partial<AuthConfig> | undefined;

  for (let i = startIdx; i < tokens.length; i++) {
    const tok = tokens[i];

    if (tok === '-X' || tok === '--request') {
      const val = tokens[++i]?.toUpperCase();
      if (val && VALID_METHODS.includes(val as HttpMethod)) {
        method = val as HttpMethod;
      }
    } else if (tok.startsWith('-X') && tok.length > 2) {
      const val = tok.slice(2).toUpperCase();
      if (VALID_METHODS.includes(val as HttpMethod)) {
        method = val as HttpMethod;
      }
    } else if (tok === '-H' || tok === '--header') {
      const headerLine = tokens[++i];
      if (headerLine) {
        const colonIdx = headerLine.indexOf(':');
        if (colonIdx > 0) {
          const key = headerLine.slice(0, colonIdx).trim();
          const value = headerLine.slice(colonIdx + 1).trim();

          if (key.toLowerCase() === 'authorization' && value.toLowerCase().startsWith('bearer ')) {
            auth = {
              type: 'bearer',
              bearerToken: value.slice(7).trim(),
            };
          } else {
            headers.push({ key, value, enabled: true });
          }
        }
      }
    } else if (
      tok === '-d' ||
      tok === '--data' ||
      tok === '--data-raw' ||
      tok === '--data-binary' ||
      tok === '--data-urlencode'
    ) {
      const dataVal = tokens[++i];
      if (dataVal !== undefined) {
        bodyParts.push(dataVal);
      }
    } else if (tok === '--url') {
      const urlVal = tokens[++i];
      if (urlVal) url = urlVal;
    } else if (tok === '-u' || tok === '--user') {
      const creds = tokens[++i];
      if (creds !== undefined) {
        const colonIdx = creds.indexOf(':');
        if (colonIdx >= 0) {
          auth = {
            type: 'basic',
            basicUsername: creds.slice(0, colonIdx),
            basicPassword: creds.slice(colonIdx + 1),
          };
        } else {
          auth = {
            type: 'basic',
            basicUsername: creds,
            basicPassword: '',
          };
        }
      }
    } else if (tok === '-A' || tok === '--user-agent') {
      const ua = tokens[++i];
      if (ua) headers.push({ key: 'User-Agent', value: ua, enabled: true });
    } else if (tok === '-I' || tok === '--head') {
      method = 'HEAD';
    } else if (tok === '-G' || tok === '--get') {
      method = 'GET';
    } else if (
      tok === '-L' ||
      tok === '--location' ||
      tok === '-k' ||
      tok === '--insecure' ||
      tok === '-s' ||
      tok === '--silent' ||
      tok === '-v' ||
      tok === '--verbose' ||
      tok === '--compressed'
    ) {
      // Flags without arguments — ignore safely
    } else if (!tok.startsWith('-') && !url) {
      url = tok;
    }
  }

  if (!url) {
    throw new Error('Could not find a target URL in the cURL command.');
  }

  // Ensure URL has protocol if user omitted it
  if (!/^https?:\/\//i.test(url) && !url.startsWith('{{')) {
    url = `https://${url}`;
  }

  const body = bodyParts.join('&');
  if (!method) {
    method = body.length > 0 ? 'POST' : 'GET';
  }

  let bodyMode: 'none' | 'json' | 'text' = 'none';
  let formattedBody = body;
  if (body.length > 0) {
    try {
      const parsed = JSON.parse(body);
      formattedBody = JSON.stringify(parsed, null, 2);
      bodyMode = 'json';
    } catch {
      bodyMode = 'text';
    }
  }

  return {
    method,
    url,
    headers,
    params: urlToParams(url),
    body: formattedBody,
    bodyMode,
    auth,
  };
}
