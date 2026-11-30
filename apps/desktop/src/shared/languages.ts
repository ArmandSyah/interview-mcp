export const languages = {
  python: ['Python', 'py'],
  cpp: ['C++', 'cpp'],
  go: ['Go', 'go'],
  java: ['Java', 'java'],
  csharp: ['C#', 'cs'],
  rust: ['Rust', 'rs'],
  javascript: ['JavaScript', 'js'],
  typescript: ['TypeScript', 'ts'],
} as const;
export type Language = keyof typeof languages;
export function isLanguage(value: string): value is Language {
  return Object.hasOwn(languages, value);
}
export function sessionKey(session: { problem: { id: string }; language?: Language }): string {
  return session.language && session.language !== 'python'
    ? session.problem.id + ':' + session.language
    : session.problem.id;
}
export function solutionFile(language: Language = 'python'): string {
  return 'solution.' + languages[language][1];
}

export function composeProgram(
  language: Language,
  before: string,
  code: string,
  after: string,
): string {
  if (language === 'go') {
    code = code.replace(/^[ \t]*package[ \t]+main[ \t]*;?[ \t]*(?:\/\/[^\n]*)?$/m, '');
  }
  if (language === 'java') {
    const imports = /^[ \t]*import[ \t]+(?:static[ \t]+)?[\w.*]+[ \t]*;/gm;
    const declarations = code.match(imports);
    if (declarations) {
      before = declarations.join('\n') + '\n' + before;
      code = code.replace(imports, '');
    }
  }
  return before + code + after;
}
