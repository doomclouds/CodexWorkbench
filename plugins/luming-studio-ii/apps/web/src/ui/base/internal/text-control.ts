export function enabledTextControl(control: HTMLInputElement | HTMLTextAreaElement | null) {
  return control?.disabled === false ? control : undefined;
}
