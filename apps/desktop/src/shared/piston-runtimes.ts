import type { Language } from './languages';

// Piston installs compiler packages. Its execution API also accepts language aliases.
export const pistonPackages = {
  python: { name: 'python', version: '3.12.0' },
  cpp: { name: 'gcc', version: '10.2.0' },
  go: { name: 'go', version: '1.16.2' },
  java: { name: 'java', version: '15.0.2' },
  csharp: { name: 'mono', version: '6.12.0' },
  rust: { name: 'rust', version: '1.68.2' },
  javascript: { name: 'node', version: '18.15.0' },
  typescript: { name: 'typescript', version: '5.0.3' },
} as const satisfies Record<Language, { name: string; version: string }>;
