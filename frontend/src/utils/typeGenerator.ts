/**
 * Recursive TypeScript Interface Generator from JSON
 * Converts arbitrary JSON response objects and arrays into structured, strongly typed TypeScript interfaces.
 */

function toPascalCase(str: string): string {
  return str
    .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr: string) => chr.toUpperCase())
    .replace(/^[a-z]/, (chr) => chr.toUpperCase());
}

export function generateTypeScriptTypes(jsonString: string, rootName = 'ApiResponse'): string {
  const trimmed = jsonString.trim();
  if (!trimmed) {
    return '// Empty response body';
  }

  let data: unknown;
  try {
    data = JSON.parse(trimmed);
  } catch {
    return '// Response is not valid JSON';
  }

  const interfaces: Map<string, string> = new Map();

  function inferType(val: unknown, keyHint: string): string {
    if (val === null) return 'null';
    if (val === undefined) return 'undefined';

    const t = typeof val;
    if (t === 'string' || t === 'number' || t === 'boolean') {
      return t;
    }

    if (Array.isArray(val)) {
      if (val.length === 0) return 'unknown[]';

      // Infer types of array items
      const itemTypes = new Set<string>();
      const sampleObjects: Record<string, unknown>[] = [];

      for (const item of val) {
        if (item !== null && typeof item === 'object' && !Array.isArray(item)) {
          sampleObjects.push(item as Record<string, unknown>);
        } else {
          itemTypes.add(inferType(item, `${keyHint}Item`));
        }
      }

      if (sampleObjects.length > 0) {
        // Merge multiple objects in array to ensure all optional properties are captured
        const mergedObj: Record<string, unknown> = {};
        for (const obj of sampleObjects) {
          Object.assign(mergedObj, obj);
        }
        const itemInterfaceName = toPascalCase(`${keyHint}Item`);
        parseObject(mergedObj, itemInterfaceName);
        itemTypes.add(itemInterfaceName);
      }

      const unionType = Array.from(itemTypes).join(' | ');
      return unionType.includes(' | ') ? `(${unionType})[]` : `${unionType}[]`;
    }

    if (t === 'object') {
      const interfaceName = toPascalCase(keyHint);
      parseObject(val as Record<string, unknown>, interfaceName);
      return interfaceName;
    }

    return 'unknown';
  }

  function parseObject(obj: Record<string, unknown>, interfaceName: string) {
    if (interfaces.has(interfaceName)) return;

    const lines: string[] = [];
    const entries = Object.entries(obj);

    if (entries.length === 0) {
      interfaces.set(interfaceName, `export interface ${interfaceName} {}\n`);
      return;
    }

    for (const [key, val] of entries) {
      const safeKey = /^[a-zA-Z_$][a-zA-Z0-9_$]*$/.test(key) ? key : JSON.stringify(key);
      const fieldType = inferType(val, `${interfaceName}_${key}`);
      lines.push(`  ${safeKey}: ${fieldType};`);
    }

    const code = `export interface ${interfaceName} {\n${lines.join('\n')}\n}\n`;
    interfaces.set(interfaceName, code);
  }

  if (Array.isArray(data)) {
    const itemType = inferType(data, rootName);
    const generated = Array.from(interfaces.values()).join('\n');
    return `${generated}\nexport type ${rootName}List = ${itemType};\n`.trim();
  } else if (typeof data === 'object' && data !== null) {
    parseObject(data as Record<string, unknown>, rootName);
    return Array.from(interfaces.values()).join('\n').trim();
  } else {
    return `export type ${rootName} = ${typeof data};\n`;
  }
}
