export interface DiffLine {
  type: 'added' | 'removed' | 'unchanged';
  text: string;
}

/**
 * Line-by-line Diff algorithm for JSON/text responses
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split('\n');
  const newLines = newText.split('\n');
  const diff: DiffLine[] = [];

  let i = 0;
  let j = 0;

  while (i < oldLines.length || j < newLines.length) {
    if (i < oldLines.length && j < newLines.length && oldLines[i] === newLines[j]) {
      diff.push({ type: 'unchanged', text: oldLines[i] });
      i++;
      j++;
    } else {
      // Look ahead to find matches
      let foundMatch = false;
      for (let offset = 1; offset < 5; offset++) {
        if (i + offset < oldLines.length && oldLines[i + offset] === newLines[j]) {
          for (let k = 0; k < offset; k++) {
            diff.push({ type: 'removed', text: oldLines[i + k] });
          }
          i += offset;
          foundMatch = true;
          break;
        } else if (j + offset < newLines.length && oldLines[i] === newLines[j + offset]) {
          for (let k = 0; k < offset; k++) {
            diff.push({ type: 'added', text: newLines[j + k] });
          }
          j += offset;
          foundMatch = true;
          break;
        }
      }

      if (!foundMatch) {
        if (i < oldLines.length) {
          diff.push({ type: 'removed', text: oldLines[i] });
          i++;
        }
        if (j < newLines.length) {
          diff.push({ type: 'added', text: newLines[j] });
          j++;
        }
      }
    }
  }

  return diff;
}
