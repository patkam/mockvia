export const hiddenValue = "***";

export const secretHeaders: ReadonlySet<string> = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "set-cookie",
  "x-mockvia-token",
]);

const secretWord =
  /password|passwd|passphrase|passcode|pwd|token|secret|credential|authorization|apikey|accesskey|privatekey|sessionid|otp$|cvv/;

export function isSecretName(name: string): boolean {
  return secretWord.test(name.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

const passwordWord = /password|passwd|passphrase|passcode|pwd|otp$/;

export function isPasswordName(name: string): boolean {
  return passwordWord.test(name.toLowerCase().replace(/[^a-z0-9]/g, ""));
}

const variable = /\$\{([A-Za-z_]\w*)\}/g;

export function variablesIn(text: string): string[] {
  return [...text.matchAll(variable)].map(([, name]) => name as string);
}

export function fillVariables(
  text: string,
  values: Readonly<Record<string, string | undefined>>,
): string {
  return text.replace(variable, (_text, name: string) => values[name] ?? "");
}
