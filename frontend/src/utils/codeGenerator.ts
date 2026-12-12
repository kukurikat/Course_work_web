import type { KeyValue } from '../types';

export type SnippetLanguage = 'curl' | 'fetch' | 'python' | 'axios';

export function generateCodeSnippet(
  lang: SnippetLanguage,
  method: string,
  url: string,
  headers: KeyValue[],
  body: string,
): string {
  const activeHeaders: Record<string, string> = {};
  for (const h of headers) {
    if (h.enabled && h.key.trim()) {
      activeHeaders[h.key.trim()] = h.value;
    }
  }

  const upperMethod = method.toUpperCase();
  const hasBody = !['GET', 'HEAD', 'OPTIONS'].includes(upperMethod) && Boolean(body.trim());

  switch (lang) {
    case 'curl': {
      const parts = [`curl -X ${upperMethod} "${url}"`];
      for (const [k, v] of Object.entries(activeHeaders)) {
        parts.push(`  -H "${k}: ${v}"`);
      }
      if (hasBody) {
        // Escape quotes
        const escaped = body.replace(/"/g, '\\"').replace(/\n/g, '');
        parts.push(`  -d "${escaped}"`);
      }
      return parts.join(' \\\n');
    }

    case 'fetch': {
      const options: Record<string, unknown> = {
        method: upperMethod,
      };
      if (Object.keys(activeHeaders).length > 0) {
        options.headers = activeHeaders;
      }
      if (hasBody) {
        try {
          options.body = JSON.parse(body);
        } catch {
          options.body = body;
        }
      }

      return `const response = await fetch("${url}", {
  method: "${upperMethod}",${
        Object.keys(activeHeaders).length > 0
          ? `\n  headers: ${JSON.stringify(activeHeaders, null, 4).replace(/\n/g, '\n  ')},`
          : ''
      }${hasBody ? `\n  body: JSON.stringify(${body.trim()}),` : ''}
});
const data = await response.json();
console.log(data);`;
    }

    case 'python': {
      const lines = ['import requests', ''];
      const headersStr =
        Object.keys(activeHeaders).length > 0
          ? `headers = ${JSON.stringify(activeHeaders, null, 4)}\n`
          : '';

      lines.push(headersStr ? headersStr : '# No custom headers');

      let reqCall = `response = requests.${upperMethod.toLowerCase()}(\n    "${url}",`;
      if (Object.keys(activeHeaders).length > 0) {
        reqCall += '\n    headers=headers,';
      }
      if (hasBody) {
        try {
          JSON.parse(body);
          reqCall += `\n    json=${body.trim()},`;
        } catch {
          reqCall += `\n    data="""${body}""",`;
        }
      }
      reqCall += '\n)';

      lines.push(reqCall);
      lines.push('print(response.status_code)');
      lines.push('print(response.text)');
      return lines.join('\n');
    }

    case 'axios': {
      const config: string[] = [`  method: '${upperMethod.toLowerCase()}'`, `  url: '${url}'`];
      if (Object.keys(activeHeaders).length > 0) {
        config.push(`  headers: ${JSON.stringify(activeHeaders, null, 4).replace(/\n/g, '\n  ')}`);
      }
      if (hasBody) {
        config.push(`  data: ${body.trim()}`);
      }

      return `import axios from 'axios';

const response = await axios({
${config.join(',\n')}
});
console.log(response.data);`;
    }

    default:
      return '';
  }
}
