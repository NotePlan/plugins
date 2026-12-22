// Minimal libdef for smartypants v0.2.2 (only what we use)

declare module 'smartypants' {
  declare export function smartypants(text?: string, attr?: string | number): string;
  declare export function smartypantsu(text?: string, attr?: string | number): string;
}
