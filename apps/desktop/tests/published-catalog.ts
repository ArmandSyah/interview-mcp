import { readdir } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

export async function publishedProblemIds(): Promise<string[]> {
  const directories = ['examples', 'catalog'];
  const files = await Promise.all(
    directories.map((directory) => readdir(resolve('../../problems', directory))),
  );
  return files
    .flat()
    .filter((file) => file.endsWith('.json'))
    .map((file) => basename(file, '.json'))
    .sort();
}
