import fs from 'node:fs';
import path from 'node:path';

import { getFilePath, isMockMode, stringify } from '../utils/helper.js';

export interface PropertyValidationIssue {
  propertyPath: string;
  errorMessage: string;
  inputValue: unknown;
  fallbackValue: unknown;
}

export interface ListItemValidationIssue {
  propertyPath: string;
  errorMessage: string;
  inputValue: unknown;
  itemIndex?: number;
}

export class ValidationError extends Error {
  constructor(
    message: string,
    public readonly exitCode?: number
  ) {
    super(message);
    this.name = 'ValidationError';
  }
}

/**
 * Resolves the given path of property keys on an initial object. That is, this function follows nested properties
 * within `root` according to the property keys listed in `path` and returns the **value of the property** reached at the end
 * of this path.
 *
 * If resolving the path reaches a primitive value at any point, the function simply returns the `root` object/value.
 * If resolving the path reaches an object that does not contain the next key in the path, the function returns `undefined`.
 */
export const resolveProperty = (root: unknown, path: readonly PropertyKey[] | undefined): unknown => {
  let current: unknown = root;

  if (path?.length) {
    for (const key of path) {
      if (typeof current !== 'object' || current === null) return root; // Failure: Current has no properties

      current = (current as Record<PropertyKey, unknown>)[key];
      if (current === undefined) return undefined; // Failure: Property [key] did not exist
    }
  }

  return current;
};

export const formatPropertyValidationIssue = (issue: PropertyValidationIssue, issueIndex: number): string => {
  const itemLabel: string = `  ${issueIndex + 1}.`;

  return (
    `${itemLabel} Property '${issue.propertyPath}' received invalid value ${stringify(issue.inputValue)} ` +
    `(${issue.errorMessage}).` +
    `\n${' '.repeat(itemLabel.length)} => Falling back to default: ${stringify(issue.fallbackValue, 2)}`
  );
};

export const formatListItemValidationIssue = (issue: ListItemValidationIssue, issueIndex: number): string => {
  const itemLabel: string = `  ${issueIndex + 1}.`;
  const indexText = issue.itemIndex !== -1 ? `Item ${issue.itemIndex}: ` : '';

  if (
    issue.errorMessage.includes('received undefined') ||
    (typeof issue.inputValue === 'object' && issue.inputValue !== null)
  ) {
    return `${itemLabel} ${indexText}Property '${issue.propertyPath}' is missing (Required).`;
  }

  return (
    `${itemLabel} ${indexText}Property '${issue.propertyPath}' received invalid value ${stringify(issue.inputValue)} ` +
    `(${issue.errorMessage}).`
  );
};

export const fileExistsAtValidLocation = (filesDir: string) =>
  [
    (fileName: string | undefined) => {
      if (!fileName) return true;

      const baseDir = getFilePath(filesDir);
      const targetPath = getFilePath(path.join(filesDir, fileName));

      // Ensure the target path stays inside the designated baseDir
      const relative = path.relative(baseDir, targetPath);
      const isSafe = !relative.startsWith('..') && !path.isAbsolute(relative);
      if (!isSafe) return false;

      // Check if the file actually exists on disk
      return isMockMode() || fs.existsSync(targetPath);
    },
    {
      message: `File path escapes the designated directory ('${filesDir}') or does not exist`,
    },
  ] as const;
